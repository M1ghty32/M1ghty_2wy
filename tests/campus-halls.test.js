import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { ginkgos, lampRows, lampStations } from '../city-twin/street/plaza.js'

const packed = gunzipSync(readFileSync(new URL('../city-twin/data/atlas/details.pck',import.meta.url)))
const fronts = [[],[]]
const seats = [], lamps = []
for (let i=0;i<packed.length;i+=30) {
  const vertices = [i,i+10,i+20].map(j=>[
    packed.readInt16LE(j)/24,packed.readInt16LE(j+4)/384,-packed.readInt16LE(j+2)/24
  ])
  const side = vertices[0][0]>178.5 ? 0 : 1
  const [x,y,z] = vertices[0]
  const color = packed.readUIntBE(i+6,3)
  if(color===0x845742 && Math.abs(y-.49)<.01)seats.push([x,z])
  if(color===0xffedb5 && Math.abs(y-5.49)<.01)lamps.push([x,z])
  if (side) {
    for (const v of vertices) v[0]=357-v[0]
    vertices.reverse()
  }
  if (vertices.every(([x,,z])=>x>=231 && x<=246.1 && z>=300 && z<=480)) {
    fronts[side].push({vertices,color})
  }
}

test('each ginkgo has a seat on all four edges and each plaza lamp has two diffusers', () => {
  for(const [x,z] of ginkgos){
    for(const s of [-1,1]){
      assert.ok(seats.some(([u,v])=>s*(u-x)>1 && s*(u-x)<1.35 && Math.abs(v-z)<1))
      assert.ok(seats.some(([u,v])=>s*(v-z)>1 && s*(v-z)<1.35 && Math.abs(u-x)<1))
    }
  }
  for(const x of lampRows){
    for(const z of lampStations){
      for(const s of [-1,1]){
        assert.ok(lamps.some(([u,v])=>Math.abs(u-x)<.2 && Math.abs(v-z-s*.64)<.27))
      }
    }
  }
})

test('both stairways have six recessed lights per side and an open middle doorway', () => {
  for (const faces of fronts) {
    for (const s of [-1,1]){
      const lights = new Set()
      for(const {color,vertices} of faces){
        const [x,y,z]=vertices[0]
        if(color===0xffedb5 && y<5 && Math.abs(z-390-15*s)<.1){
          const index=Math.round((x-231.86)/2.3)
          assert.ok(Math.abs(x-(231.86+index*2.3))<.23)
          lights.add(index)
        }
      }
      assert.deepEqual([...lights].sort(),[0,1,2,3,4,5])
    }
    assert.ok(!faces.some(({vertices})=>vertices.every(([x])=>x>245&&x<246)
      && Math.min(...vertices.map(v=>v[1]))<7.2 && Math.max(...vertices.map(v=>v[1]))>5
      && Math.min(...vertices.map(v=>v[2]))<391 && Math.max(...vertices.map(v=>v[2]))>389))
  }
})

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
