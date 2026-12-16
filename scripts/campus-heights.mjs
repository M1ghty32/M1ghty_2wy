import { readFileSync, writeFileSync } from 'node:fs'
import { gunzipSync, gzipSync } from 'node:zlib'
import { fieldSize as size } from '../city-twin/street/height-field.js'

const atlas = new URL('../city-twin/data/atlas/',import.meta.url)
const mesh = Buffer.concat(['campus','details'].map(name =>
  gunzipSync(readFileSync(new URL(`${name}.pck`,atlas)))))
const heights = new Uint8Array(size*size)
if (mesh.length%30) throw new Error('Incomplete campus triangle')

// Match campusGeometry in landscape.js, in grid coordinates and quarter metres.
function vertex(offset) {
  return {
    x: size/2 + mesh.readInt16LE(offset)/24,
    z: size/2 - mesh.readInt16LE(offset+2)/24,
    h: mesh.readInt16LE(offset+4)/96
  }
}

function record(x,z,h) {
  if (x<0 || z<0 || x>=size || z>=size) return
  const index = Math.floor(z)*size+Math.floor(x)
  if (h>heights[index]) heights[index] = Math.min(255,Math.round(h))
}

// Thin vertical walls and railings can miss every cell centre.
function edge(a,b) {
  const steps = Math.max(1,Math.ceil(Math.max(Math.abs(a.x-b.x),Math.abs(a.z-b.z))*2))
  for (let i=0; i<steps; i++) {
    const t = i/steps
    record(a.x+t*(b.x-a.x),a.z+t*(b.z-a.z),a.h+t*(b.h-a.h))
  }
}

function triangle(a,b,c) {
  if (Math.max(a.h,b.h,c.h)<.5) return
  edge(a,b)
  edge(b,c)
  edge(c,a)
  const bx = b.x-a.x, bz = b.z-a.z, cx = c.x-a.x, cz = c.z-a.z
  const det = bx*cz-bz*cx
  if (Math.abs(det)<1e-8) return
  const left = Math.max(0,Math.floor(Math.min(a.x,b.x,c.x)))
  const right = Math.min(size,Math.max(a.x,b.x,c.x))
  const top = Math.max(0,Math.floor(Math.min(a.z,b.z,c.z)))
  const bottom = Math.min(size,Math.max(a.z,b.z,c.z))
  for (let z=top+.5; z<=bottom; z++) {
    for (let x=left+.5; x<=right; x++) {
      const u = ((x-a.x)*cz-(z-a.z)*cx)/det
      const v = ((z-a.z)*bx-(x-a.x)*bz)/det
      if (u>=0 && v>=0 && u+v<=1) record(x,z,a.h+u*(b.h-a.h)+v*(c.h-a.h))
    }
  }
}

for (let i=0; i<mesh.length; i+=30) triangle(vertex(i),vertex(i+10),vertex(i+20))
writeFileSync(process.argv[2] || new URL('heights.pck',atlas),gzipSync(heights,{level:9}))
