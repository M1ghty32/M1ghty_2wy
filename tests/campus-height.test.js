import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { gunzipSync } from 'node:zlib'
import { createHeightField } from '../city-twin/street/height-field.js'
import { ginkgos, lampRows, lampStations, replacedTree, shadeTrees } from '../city-twin/street/plaza.js'

const read = file => readFileSync(new URL(`../city-twin/data/atlas/${file}`,import.meta.url))
const places = JSON.parse(read('places.json'))
const field = createHeightField(gunzipSync(read('heights.pck')))
const place = name => places.find(p => p.name===name)

test('the grid uses the same east and south axes as the campus model', () => {
  assert.equal(field.surface(177,107),37.25)
  assert.equal(field.surface(154,64),39)
  assert.equal(field.surface(189.4,217.1),.25)
  assert.equal(field.surface(1024,0),0)
  assert.equal(field.surface(0,-1025),0)
  assert.throws(() => createHeightField(new ArrayBuffer(0)),/height field/)
})

test('detail mesh contributes to the same height grid as the base buildings', () => {
  // Floodlights and crossbars are narrow enough to miss a cell-centre sample.
  for (const x of [-157,-54]) {
    for (const z of [-27,98]) assert.equal(field.surface(x,z),22.75)
  }
  for (const z of [-17,87]) assert.equal(field.surface(-105,z),2.75)
  assert.equal(field.surface(-105,36),.25)
  assert.equal(field.surface(376,132),19)
})

test('local crowns meet the trunk tips and replace only the obsolete grove instances', () => {
  const grove = gunzipSync(read('grove.pck'))
  let replaced=0
  for(let i=0;i<grove.length;i+=10){
    if(replacedTree(grove.readInt16LE(i)/10,-grove.readInt16LE(i+2)/10))replaced++
  }
  assert.equal(replaced,32)
  assert.equal(ginkgos.length,26)
  for(const [x,z,h,tx=x,tz=z] of [...ginkgos,...shadeTrees]){
    assert.ok(Math.hypot(tx-x,tz-z)<.3)
    assert.ok(Math.abs(field.surface(tx,tz)-h)<=.125,`trunk at ${x},${z}`)
  }
})

test('street lights clear the trees and leave the central crossing open', () => {
  for(const x of lampRows){
    for(const z of lampStations){
      assert.equal(field.surface(x,z),5.75)
      for(const [tx,tz] of ginkgos)assert.ok(Math.hypot(x-tx,z-tz)>4)
    }
  }
  for(let x=127;x<230;x++){
    for(let z=384;z<396;z++)assert.ok(field.surface(x,z)<.3)
  }
})

test('courtyard labels move onto roofs without moving the directory or ground locations', () => {
  const dorm = place('俊园2号公寓')
  const original = {...dorm}
  assert.ok(field.surface(dorm.x,dorm.z)<1)
  assert.ok(field.anchor(dorm).y>20)
  assert.deepEqual(dorm,original)
  for (const p of places) {
    const anchor = field.anchor(p)
    const offset = Math.hypot(p.x-anchor.x,p.z-anchor.z)
    assert.ok(offset<=24,p.name)
    if (!p.kind) assert.equal(offset,0,p.name)
    assert.ok(anchor.y>field.surface(anchor.x,anchor.z),p.name)
  }
  assert.ok(field.anchor(place('南门')).y>20)
  const stadium = place('主体育场')
  assert.equal(field.anchor(stadium).y,field.surface(stadium.x,stadium.z)+1.25)
})

test('a foreground building hides a pin until the camera clears the roof', () => {
  const square = field.anchor(place('图书馆广场'))
  assert.equal(field.visible(square,{x:177,y:22,z:20}),false)
  assert.equal(field.visible(square,{x:177,y:190,z:20}),true)
  assert.equal(field.visible(square,{x:square.x,y:100,z:square.z}),true)
})

test('zooming in keeps the library roof visible and clears distant dots from its silhouette', () => {
  const library = field.anchor(place('图书馆'))
  const hall = field.anchor(place('厚德楼'))
  const camera = {x:94.88,y:44.93,z:256.51}
  const close = {x:115.92,y:35.71,z:218.57}
  assert.equal(field.visible(library,close),false)
  assert.equal(field.visible(field.roofEdge(library,close),close),true)
  assert.equal(field.visible(hall,camera),true)
  const margin = 20*Math.tan(21*Math.PI/180)/900
  assert.equal(field.visible(hall,camera,margin),false)
  assert.equal(field.visible(hall,{x:65.67,y:57.74,z:309.21},margin),true)
  assert.equal(field.visible(field.anchor(place('东区实验实训楼')),camera),false)
})

test('the north railing blocks distant labels when circling the library', () => {
  const lab = field.anchor(place('新工科实验楼'))
  const camera = {x:302.81,y:44.93,z:41.20}
  const margin = 20*Math.tan(21*Math.PI/180)/900
  assert.equal(field.visible(lab,camera,margin),false)
})
