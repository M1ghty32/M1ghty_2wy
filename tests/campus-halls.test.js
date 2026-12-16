import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'

const packed = gunzipSync(readFileSync(new URL('../city-twin/data/atlas/details.pck',import.meta.url)))
const fronts = [[],[]]
for (let i=0;i<packed.length;i+=30) {
  const vertices = [i,i+10,i+20].map(j=>[
    packed.readInt16LE(j)/24,packed.readInt16LE(j+4)/384,-packed.readInt16LE(j+2)/24
  ])
  const side = vertices[0][0]>178.5 ? 0 : 1
  if (side) {
    for (const v of vertices) v[0]=357-v[0]
    vertices.reverse()
  }
  if (vertices.every(([x,,z])=>x>=231 && x<=246.1 && z>=300 && z<=480)) {
    fronts[side].push({vertices,color:packed.readUIntBE(i+6,3)})
  }
}

test('the plaza facades share matching screens, stairways and balcony rails', () => {
  // Compare on the same fixed-point grid, independent of the start vertex.
  const keys = faces => faces.map(({color,vertices})=>{
    const points = vertices.map(([x,y,z])=>[Math.round(x*24),y,z].join(','))
    const i = points.indexOf([...points].sort()[0])
    return [color,...points.slice(i),...points.slice(0,i)].join('/')
  }).sort()
  assert.ok(fronts[0].length>0)
  const east=keys(fronts[0]), west=keys(fronts[1])
  assert.equal(east.length,west.length)
  for (let i=0;i<east.length;i++) assert.equal(east[i],west[i])
})

test('bronze fins span both bridges below the two silver wing screens', () => {
  for (const faces of fronts) {
    for (const [color,from,to,base,top] of [
      [0x936e58,374,406,8.51,17.7],
      [0xdee0db,316,373.75,11.26,19.66],
      [0xdee0db,406.25,464,11.26,19.66]
    ]) {
      const spans = new Set()
      for (const face of faces) {
        if (face.color!==color) continue
        const heights = face.vertices.map(v=>v[1])
        if (Math.abs(Math.min(...heights)-base)>.01 || Math.abs(Math.max(...heights)-top)>.01) continue
        for (const [x,,z] of face.vertices) {
          if (x<239 && z>=from && z<to) spans.add(Math.floor(z-from))
        }
      }
      assert.equal(spans.size,Math.ceil(to-from))
    }
  }
})
