// One metre per cell, heights in quarter metres. Rows run from north to south.
const size = 2048
export { size as fieldSize }
const maxHeight = 255 / 4
const lift = 1.25 // Clear narrow rails and trim lost between samples.

export function createHeightField(data) {
  const grid = new Uint8Array(data)
  if (grid.length !== size*size) throw new Error('Invalid campus height field')

  function surface(x,z) {
    const col = Math.floor(x + size/2), row = Math.floor(z + size/2)
    if (col<0 || col>=size || row<0 || row>=size) return 0
    return grid[row*size+col] / 4
  }

  function broadRoof(x,z,height) {
    return height>=6 && Math.min(surface(x-2,z),surface(x+2,z),surface(x,z-2),surface(x,z+2))>=height-1
  }

  function anchor(place) {
    const {x,z} = place
    // Account for thin features such as the flagpoles beside the south gate.
    const height = Math.max(surface(x,z),surface(x-1,z),surface(x+1,z),surface(x,z-1),surface(x,z+1))
    const point = {x,y:height+lift,z}
    if (!place.kind || broadRoof(x,z,height)) return point

    // Some building coordinates sit in a courtyard. Find the nearest broad roof
    // within the same block, leaving open fields and low buildings in place.
    let best = 24*24
    for (let a=Math.floor(x)-24; a<=x+24; a++) {
      for (let b=Math.floor(z)-24; b<=z+24; b++) {
        const u = a+.5, v = b+.5
        const distance = (u-x)**2 + (v-z)**2
        if (distance>=best) continue
        const roof = surface(u,v)
        if (roof<height-1 || !broadRoof(u,v,roof)) continue
        best = distance
        point.x = u
        point.z = v
        point.y = roof+lift
      }
    }
    return point
  }

  // At shallow angles the rim of a recessed roof can hide its own centre.
  // Follow only the connected roof towards the camera, stopping at the first gap.
  function roofEdge(point,camera) {
    const dx = camera.x-point.x, dz = camera.z-point.z
    const distance = Math.hypot(dx,dz)
    if (distance<=1) return point
    let edge = point, slope = (point.y-camera.y)/distance
    for (let i=1; i<Math.min(64,distance); i+=.5) {
      const x = point.x+dx*i/distance, z = point.z+dz*i/distance
      const y = surface(x,z)+lift
      if (Math.abs(y-point.y)>4) break
      const angle = (y-camera.y)/(distance-i)
      if (angle>slope) {
        slope = angle
        edge = {x,y,z}
      }
    }
    return edge
  }

  function visible(point,camera,clearance=0) {
    const dx = camera.x-point.x, dz = camera.z-point.z, dy = camera.y-point.y
    const distance = Math.hypot(dx,dz)
    const steps = Math.ceil(distance*2)
    for (let i=1; i<steps; i++) {
      const t = i/steps
      // Keep the dot clear of nearer silhouettes, tapering the margin at the anchor.
      const margin = clearance*distance*Math.min(t,1-t)
      const y = point.y + dy*t - margin
      if (y>maxHeight && dy>=clearance*distance) break
      if (surface(point.x+t*dx,point.z+t*dz)>y+.125) return false
    }
    return true
  }
  return {surface,anchor,roofEdge,visible}
}
