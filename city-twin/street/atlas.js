import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { buildLandscape } from './landscape.js?v=3'

const $ = id => document.getElementById(id)
const body = document.body
const reduce = matchMedia('(prefers-reduced-motion: reduce)')
const deg = Math.PI / 180
const assets = './data/atlas/'
const featured = [1,3,4,11,24]
const landmarks = {
  // English caption, radius, heading, elevation, target height
  1: ['University Library',220,-29,12,12],
  3: ['Mingde Hall',262,56,28,6],
  4: ['Lide Hall',259,-52,28,6],
  11: ['Western Research Institute',160,17,17,8],
  24: ['West Athletics Field',263,31,49,0]
}
// Each shot has its own target, range, bearing and elevation. The hall court
// needs a shorter distance than an exterior shot to stay inside its wings.
const closeups = {
  1: ['南立面 · 铜色回纹',177,18,153,94,-8,4],
  3: ['内院 · 窗带与柱廊',81,9,462,42,169,3],
  4: ['广场侧 · 窗屏与石阶',240,11,443,85,-48,6],
  11:['南立面 · 格栅连廊',411,9,129,81,-7,12],
  24:['西看台 · 膜结构',-154,5,36,126,75,13]
}
const initial = new URLSearchParams(location.search)
const hallViews = {
  bridge:[240,10,390,47,-81,4],
  plaza:[240,8.2,402,61,-117,0],
  wing:closeups[4].slice(1),
  court:closeups[3].slice(1)
}
const hallDefault = {3:'court',4:'wing'}
let shot = Object.hasOwn(hallViews,initial.get('shot')) ? initial.get('shot') : null
const categories = {
  library:['文化','book-open'], classroom:['教学','graduation-cap'], lab:['科研','building-2'],
  dining:['餐饮','utensils'], dorm:['住宿','bed-double'], arena:['文体','trophy'],
  office:['公共服务','landmark'], store:['生活','house']
}
const overview = {id:0,name:'全校总览',x:0,z:-60,evidence:'校园示意'}
const directory = $('directory'), gallery = $('gallery')
const point = new THREE.Vector3()
let places = [], current = overview, photoIndex = 0, category = '全部'
let world, renderer, controls, camera, flight, frame, lastTime = 0
let manual = false, pinHeight = 0, detailed = false

function icon(name) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg','svg')
  const use = document.createElementNS(svg.namespaceURI,'use')
  use.setAttribute('href',`${assets}icons.svg#${name}`)
  svg.setAttribute('aria-hidden','true')
  svg.append(use)
  return svg
}
function make(tag, css, text) {
  const node = document.createElement(tag)
  if (css) node.className = css
  if (text) node.textContent = text
  return node
}
function pressed(button, value) {
  button.setAttribute('aria-pressed',String(value))
}
function visibleName(place) {
  return place.name+(place.evidence==='规划'?' · 规划':'')
}
function meta(place) {
  if (categories[place.kind]) return categories[place.kind]
  if (/球场|田径/.test(place.name)) return ['运动','trophy']
  if (/草地|广场/.test(place.name)) return ['景观','trees']
  return ['交通','map-pin']
}
function locate(el, place) {
  el.style.left = `${50+place.x/18}%`
  el.style.top = `${50+place.z/18}%`
}
function pick(id) {
  return places.find(p=>p.id===id) || overview
}
function rotate(enabled) {
  if (!controls) return
  controls.autoRotate = enabled
  pressed($('orbit'),enabled)
  if (enabled) requestDraw()
}
function view(place) {
  const aspect = innerWidth/innerHeight
  if (detailed) {
    const [x,y,z,r,angle,pitch] = shot ? hallViews[shot] : closeups[place.id].slice(1)
    const mirror = shot && (shot==='court' ? place.id===4 : place.id===3)
    const scale = shot==='court' ? 1 : Math.min(1.85,Math.max(1,(shot==='bridge' ? .81 : .65)/aspect))
    const target = new THREE.Vector3(mirror ? 357-x : x,y,z)
    if (shot==='wing') target.z+=Math.min(20,(scale-1)*51)
    if (shot==='plaza') target.z+=Math.min(8,(scale-1)*21)
    const radius=r*scale
    const elevation=shot==='plaza' ? Math.asin((2.15-y)/radius) : pitch*deg
    return {target,radius,theta:(mirror?-angle:angle)*deg,phi:Math.PI/2-elevation}
  }
  let [,radius,angle,pitch,y] = landmarks[place.id] || ['',place.kind ? 203 : 175,-29,place.kind ? 32 : 48,place.kind ? 9 : 1]
  const target = new THREE.Vector3(place.x,y,place.z)
  if (!place.id) {
    radius = 2300 / Math.min(1,aspect)
    angle = 0
    pitch = 89.98
  } else if (aspect<1.15) {
    radius *= Math.max(1,.655/aspect)
    if (place.id===1) {angle = -20;pitch = 16;target.y = 10}
  } else if (place.id===1) target.set(170,12,121)
  if (place.id===11) target.set(411,8,105)
  return {target, radius, theta:angle*deg, phi:(90-pitch)*deg}
}
function pose() {
  return {target:controls.target.clone(),radius:controls.getDistance(),theta:controls.getAzimuthalAngle(),phi:controls.getPolarAngle()}
}
function applyPose(p) {
  controls.target.copy(p.target)
  camera.position.setFromSphericalCoords(p.radius,p.phi,p.theta).add(p.target)
  controls.update()
}
function fly(to, duration=1080) {
  rotate(false)
  controls.enableDamping = false
  controls.update()
  controls.enableDamping = true
  if (reduce.matches || !duration) {
    flight = null
    applyPose(to)
  } else {
    const from = pose()
    const delta = to.theta-from.theta
    to.theta = from.theta + Math.atan2(Math.sin(delta),Math.cos(delta))
    flight = {from,to,duration,start:performance.now(),rise:Math.min(235,from.target.distanceTo(to.target)*.35)}
  }
  requestDraw()
}
function syncLocation() {
  const url = new URL(location.href)
  const light = ['day','sunset','night'][Number(body.dataset.time || 0)]
  const params = {place:current.id,view:detailed?'detail':null,shot,light}
  for(const [key,value] of Object.entries(params)){
    if(value===null) url.searchParams.delete(key)
    else url.searchParams.set(key,value)
  }
  if(url.href!==location.href) history.replaceState(history.state,'',url)
}
function navigate(id, duration, close=false) {
  current = pick(id)
  manual = false
  detailed = Boolean(world && closeups[id] && close)
  shot = detailed && hallDefault[id] ? shot || hallDefault[id] : null
  $('angles').hidden = !shot
  $('subtitle').hidden = Boolean(shot)
  for(const el of $('angles').children) pressed(el,el.dataset.shot===shot)
  const button = $('detail')
  button.hidden = !world || !closeups[id]
  button.setAttribute('aria-label',detailed?'返回地标全景':'查看地标近景')
  button.querySelector('span').textContent = detailed?'地标全景':'地标近景'
  pressed(button,detailed)
  const index = featured.indexOf(id)
  $('name').textContent = current.name
  $('name').classList.toggle('long',current.name.length>5)
  $('count').textContent = !id ? 'GUC' : index<0 ? `NO. ${String(id).padStart(2,'0')}` : `0${index+1} / 05`
  $('kind').textContent = id ? meta(current)[0]+(current.evidence==='规划'?' · 规划':'') : '校园鸟瞰'
  $('subtitle').textContent = detailed ? closeups[id][0] : landmarks[id]?.[0] || (id ? current.evidence : `Geely University · ${places.length} 地点`)
  $('photo').hidden = index<0
  for(const el of $('strip').children) pressed(el,Number(el.dataset.id)===id)
  body.classList.toggle('overhead',id!==1)
  body.classList.remove('moving')
  if (world) {
    if(duration!==0) syncLocation()
    controls.minDistance=detailed ? 27 : 66
    controls.maxPolarAngle=Math.PI*(shot==='plaza' ? .55 : .495)
    fly(view(current),duration)
    $('overview').setAttribute('aria-label', id ? '全校鸟瞰' : '返回图书馆')
    $('overview').querySelector('span').lastChild.textContent = id ? '全校总览' : '返回图书馆'
  } else if (body.classList.contains('fallback')) {
    locate($('flat-dot'),current)
    $('subtitle').textContent='平面示意图 · '+current.evidence
  }
}

function directoryFilter(p) {
  if (!$('query').value.trim().toLowerCase().split(/\s+/).every(word =>
    `${p.id} ${p.name} ${meta(p)[0]} ${landmarks[p.id]?.[0]||''} ${p.evidence}`.toLowerCase().includes(word))) return false
  const filters = {教学:['教学','科研','文化'],生活:['住宿','餐饮','生活','公共服务'],文体:['运动','文体','景观'],交通:['交通']}
  return category==='全部' || filters[category].includes(meta(p)[0])
}
function listPlaces() {
  $('results').replaceChildren()
  $('dots').replaceChildren()
  const matched = places.filter(directoryFilter)
  if (!matched.length) $('results').append(make('p','','没有匹配的地点'))
  for (const place of matched) {
    const row = make('button','row',place.name)
    row.prepend(icon(meta(place)[1]))
    row.append(make('small','',place.evidence))
    if(place.evidence==='规划') row.dataset.plan = ''
    const dot = make('button','dot')
    dot.setAttribute('aria-label',visibleName(place))
    dot.title = visibleName(place)
    locate(dot,place)
    for(const button of [row,dot]) {
      button.setAttribute('aria-current',String(current.id===place.id))
      button.onclick = () => {directory.close();navigate(place.id)}
    }
    row.onmouseenter = () => dot.classList.add('highlight')
    row.onmouseleave = () => dot.classList.remove('highlight')
    $('results').append(row)
    $('dots').append(dot)
  }
  $('results').scrollTop = 0
}
function openDirectory() {
  $('query').value = ''
  document.querySelector('.filters button').click()
  directory.showModal()
  if (innerWidth>560) $('query').focus()
}
function showPhoto(index) {
  photoIndex = (index+featured.length)%featured.length
  const place = pick(featured[photoIndex])
  $('photo-name').textContent = place.name
  $('reference').src = `${assets}photo-${place.id}.webp`
  $('reference').alt = `${place.name}现场照片局部`
  $('photo-index').textContent = `0${photoIndex+1} / 05`
  if (!gallery.open) gallery.showModal()
}
function initDirectory() {
  for(const name of ['全部','教学','生活','文体','交通']) {
    const filter = make('button','',name)
    filter.onclick = () => {
      category = name
      for(const el of filter.parentElement.children) pressed(el,el===filter)
      listPlaces()
    }
    document.querySelector('.filters').append(filter)
  }
  for (const id of featured) {
    const place = pick(id)
    const slide = make('button','slide')
    const image = new Image()
    image.alt = ''
    image.src = `${assets}thumb-${id}.webp`
    slide.dataset.id = id
    slide.append(image,make('span','',place.name))
    slide.onclick = () => navigate(id,undefined,detailed)
    $('strip').append(slide)
  }
  $('previous').onclick = () => navigate(featured[(Math.max(0,featured.indexOf(current.id))+4)%5],undefined,detailed)
  $('next').onclick = () => navigate(featured[(featured.indexOf(current.id)+1)%5],undefined,detailed)
  $('photo').onclick = () => {rotate(false);showPhoto(featured.indexOf(current.id))}
  $('photo-previous').onclick = () => showPhoto(photoIndex-1)
  $('photo-next').onclick = () => showPhoto(photoIndex+1)
  $('focus').onclick = () => {gallery.close();navigate(featured[photoIndex],undefined,detailed)}
  const search = $('search')
  search.onclick = openDirectory
  // Closing the dialog returns focus to the opener while Enter can still be held.
  search.onkeydown = event => {
    if (event.key==='Enter' && event.repeat) event.preventDefault()
  }
  $('query').oninput = listPlaces
  directory.onkeydown = event => {
    if (event.key!=='Enter' || event.isComposing) return
    if (event.repeat || event.target===$('query')) event.preventDefault()
    if (!event.repeat && event.target===$('query')) $('results').querySelector('.row')?.click()
  }
  for(const dialog of [gallery,directory]){
    dialog.querySelector('.close').onclick = () => dialog.close()
    dialog.onclick = event => {
      const rect = dialog.getBoundingClientRect()
      if(event.target===dialog && (event.clientX<rect.left || event.clientX>rect.right || event.clientY<rect.top || event.clientY>rect.bottom)) dialog.close()
    }
  }
  gallery.onkeydown = event => {
    if (event.key==='ArrowLeft') showPhoto(photoIndex-1)
    if (event.key==='ArrowRight') showPhoto(photoIndex+1)
  }
}

function preparePins() {
  for(const p of places) {
    const el = make('button','pin',visibleName(p))
    el.prepend(icon(meta(p)[1]))
    $('pins').append(el)
    el.onclick = () => navigate(p.id)
    p.pin = el
    p.anchor = world.anchor(p)
  }
}
function updatePins() {
  if ($('pins').hidden) return
  const w = innerWidth, h = innerHeight
  const compact = w<=800
  const clearance = 10 * 2 * Math.tan(camera.fov*deg/2) / h
  const header = document.querySelector('header')
  const top = header.getBoundingClientRect().top
  const bottom = document.querySelector('footer').getBoundingClientRect().top
  const boxes = [$('controls'),...header.children].map(el=>{
    const rect = el.getBoundingClientRect()
    return [rect.left-9,rect.top-9,rect.right+9,rect.bottom+9]
  })
  const priority = [current.id,1,3,4,11,24,6,14,33,36,30,7,9,12,15,16,53,74,2]
  const limit = controls.getDistance()>850 ? compact ? 7 : 16 : compact ? 3 : 6
  const maxBoxes = boxes.length+limit
  const candidates = []
  for(const p of places) {
    p.pin.hidden = true
    if (detailed && !manual && p===current) continue
    const distance = Math.hypot(controls.target.x-p.x, controls.target.z-p.z)
    if (distance>Math.max(560,controls.getDistance()*1.35)) continue
    const order = priority.indexOf(p.id)
    candidates.push({p,rank:order<0?35+distance:order+distance/140})
  }
  candidates.sort((a,b)=>a.rank-b.rank)
  for(const {p} of candidates) {
    const anchor = p===current && p.anchor.y>6 ? world.roofEdge(p.anchor,camera.position) : p.anchor
    point.copy(anchor).project(camera)
    if(point.z>1 || point.z<0) continue
    const x = Math.round((1+point.x)*w*.5)
    const y = Math.round((1-point.y)*h*.5)
    const l = x-p.width/2, r = x+p.width/2, t = y-pinHeight
    if(l<13||r>w-13||t<top||y>bottom-19) continue
    if(p!==current && controls.getDistance()<430 && Math.abs(x-w/2)<w*.24 && y>h*.31 && t<h*.64) continue
    if(boxes.some(([x1,y1,x2,y2])=>l<x2 && r>x1 && t<y2 && y>y1)) continue
    if(!world.visible(anchor,camera.position,p===current ? 0 : clearance)) continue
    p.pin.hidden = false
    p.pin.toggleAttribute('data-active',p===current)
    p.pin.style.transform=`translate(${x}px,${t}px) translateX(-50%)`
    boxes.push([l-22,t-23,r+22,y+23])
    if(boxes.length>=maxBoxes)break
  }
}
function draw(now) {
  frame = 0
  const elapsed = Math.min(.045,(now-lastTime)/1000)
  lastTime = now
  if(flight) {
    const {from,to,duration,start,rise} = flight
    const t = THREE.MathUtils.clamp((now-start)/duration,0,1)
    const s = t*t*(3-2*t)
    const arch = Math.sin(s*Math.PI)*rise
    const target = from.target.clone().lerp(to.target,s)
    target.y += arch*.22
    applyPose({
      target,
      radius:THREE.MathUtils.lerp(from.radius,to.radius,s)+arch,
      theta:THREE.MathUtils.lerp(from.theta,to.theta,s),
      phi:THREE.MathUtils.lerp(from.phi,to.phi,s)
    })
    if (t>=1) flight=null
  }
  const moving = controls.update(elapsed)
  const floor = world.surface(camera.position.x,camera.position.z)+(shot==='plaza' ? 1.8 : 3)
  if(camera.position.y<floor){
    camera.position.y=floor
    camera.lookAt(controls.target)
  }
  camera.updateMatrixWorld()
  renderer.render(world.scene,camera)
  updatePins()
  const angle = controls.getAzimuthalAngle()
  $('north').querySelector('i').style.transform=`rotate(${-angle}rad)`
  const z = controls.target.z
  $('locator').style.left = `${THREE.MathUtils.clamp(50+controls.target.x/18,4,96)}%`
  $('locator').style.top = `${THREE.MathUtils.clamp(50+(z/18-3)*1.55,7,86)}%`
  if(moving || flight || controls.autoRotate) requestDraw()
}
function requestDraw() {
  if(!frame && world) frame = requestAnimationFrame(draw)
}
function resize() {
  const {innerWidth:w,innerHeight:h} = window
  camera.aspect = w/h
  camera.fov = w/h<1.15 ? 54 : 42
  camera.updateProjectionMatrix()
  renderer.setPixelRatio(Math.min(2,Math.max(1.25,devicePixelRatio),Math.sqrt(4300000/(w*h))))
  renderer.setSize(w,h)
  if(!manual) navigate(current.id,0,detailed)
  const hidden = $('pins').hidden
  $('pins').hidden=false
  for(const p of places) p.pin.hidden=false
  const pin = places[0].pin
  pinHeight = pin.offsetHeight + parseFloat(getComputedStyle(pin,'::before').height)
  for(const p of places) p.width=p.pin.offsetWidth
  $('pins').hidden=hidden
  requestDraw()
}
function zoom(factor) {
  const to = pose()
  to.radius *= factor
  manual = true
  fly(to,340)
}
function initControls() {
  camera = new THREE.PerspectiveCamera(42,1,.9,12000)
  camera.position.set(1,200,220)
  const canvas = renderer.domElement
  $('scene').append(canvas)
  controls = new OrbitControls(camera,canvas)
  Object.assign(controls,{
    enableDamping:true, dampingFactor:.13, rotateSpeed:.55, maxDistance:8000,
    minDistance:66, maxPolarAngle:Math.PI*.495, screenSpacePanning:false,
    maxTargetRadius:1050, autoRotateSpeed:.58
  })
  controls.addEventListener('start',()=>{
    manual = true
    flight = null
    rotate(false)
    body.classList.add('moving')
  })
  controls.addEventListener('change',requestDraw)
  const ray = new THREE.Raycaster()
  let down
  canvas.addEventListener('pointerdown',event=>{down = {x:event.clientX,y:event.clientY}})
  canvas.addEventListener('click',event=>{
    if(!down || Math.hypot(event.clientX-down.x,event.clientY-down.y)>5)return
    ray.setFromCamera({x:event.clientX/innerWidth*2-1,y:1-event.clientY/innerHeight*2},camera)
    const hit = ray.intersectObject(world.campus,false)[0]
    if(!hit)return
    const {x,y,z} = hit.point
    let best = y>3 ? 92 : 49, selected
    for(const p of places) {
      if(y>3&&!p.kind) continue
      const d = Math.hypot(p.x-x,p.z-z)
      if (d<best) {selected=p;best=d}
    }
    if (selected) navigate(selected.id)
  })
  $('home').onclick = () => navigate(current.id,undefined,detailed)
  $('detail').onclick = () => navigate(current.id,850,!detailed)
  for(const button of $('angles').children){
    button.onclick = () => {
      shot = button.dataset.shot
      navigate(current.id,900,true)
    }
  }
  $('overview').onclick = () => navigate(current.id ? 0 : 1,1420)
  $('zoom-in').onclick = () => zoom(.72)
  $('zoom-out').onclick = () => zoom(1.39)
  $('labels').onclick = () => {
    $('pins').hidden = !$('pins').hidden
    pressed($('labels'),!$('pins').hidden)
    requestDraw()
  }
  $('north').onclick = () => {manual=true;fly({...pose(),theta:0},640)}
  $('orbit').onclick = () => {manual=true;flight=null;rotate(!controls.autoRotate)}
  $('expand').hidden = !document.fullscreenEnabled
  $('expand').onclick = () => document.fullscreenElement ? document.exitFullscreen() : document.documentElement.requestFullscreen()
  document.addEventListener('fullscreenchange',()=>{
    const full = !!document.fullscreenElement
    $('expand').replaceChildren(icon(full?'minimize':'maximize'))
    $('expand').setAttribute('aria-label',full?'退出全屏':'全屏')
  })
  Array.from($('light').children).forEach((button,index)=>{
    button.onclick = () => {
      world.setSun(index)
      for(const btn of $('light').children) pressed(btn,btn===button)
      body.dataset.time = index
      if(body.classList.contains('ready')) syncLocation()
      requestDraw()
    }
  })
  window.addEventListener('resize',resize)
  canvas.addEventListener('webglcontextlost',event=>event.preventDefault())
  canvas.addEventListener('webglcontextrestored',()=>{
    world.setSun(Number(body.dataset.time || 0))
    requestDraw()
  })
  preparePins()
  const place = initial.get('place')
  current = place==='0' ? overview : places.find(p=>p.id===Number(place)) || pick(1)
  detailed = Boolean(closeups[current.id] && initial.get('view')==='detail')
  const light = ['day','sunset','night'].indexOf(initial.get('light'))
  if (light>0) $('light').children[light].click()
  resize()
}

function tooltips() {
  const tip = $('tip')
  for (const button of document.querySelectorAll('[data-icon],#north,#overview')) {
    const id = button.dataset.icon
    if (id) button.prepend(icon(id))
    if (!button.hasAttribute('aria-label') || button.closest('dialog')) continue
    button.onmouseenter = () => {
      if (!matchMedia('(hover:hover)').matches) return
      tip.textContent=button.getAttribute('aria-label')
      tip.hidden=false
      const b = button.getBoundingClientRect()
      const side = !!button.closest('#controls')
      const x = side ? b.left-12-tip.offsetWidth : b.left+(b.width-tip.offsetWidth)/2
      tip.style.left = `${THREE.MathUtils.clamp(x,6,innerWidth-tip.offsetWidth-6)}px`
      tip.style.top = `${side ? b.top+(b.height-tip.offsetHeight)/2 : b.top>innerHeight*.7 ? b.top-38 : b.bottom+8}px`
    }
    button.onmouseleave=button.onpointerdown=()=>{tip.hidden=true}
  }
}
async function start() {
  tooltips()
  const response = await fetch(assets+'places.json')
  if (!response.ok) throw new Error('地点数据加载失败')
  places = await response.json()
  initDirectory()
  try {
    const canvas = document.createElement('canvas')
    const context = canvas.getContext('webgl2',{antialias:true,alpha:false})
    if(!context) throw new Error('WebGL 2 unavailable')
    renderer = new THREE.WebGLRenderer({canvas,context,antialias:true})
    world = await buildLandscape(renderer)
    initControls()
  } catch(error) {
    console.warn(error)
    world = null
    body.classList.add('fallback')
    const map = make('div','flat-map')
    const marker = make('i','dot')
    marker.id='flat-dot'
    map.append(marker)
    $('scene').replaceChildren(map)
    navigate(pick(Number(initial.get('place'))).id || 1)
  }
  requestAnimationFrame(()=>body.classList.add('ready'))
}
start().catch(error=>{
  console.error(error)
  const retry = make('button','','载入失败，重新加载')
  retry.onclick = () => location.reload()
  $('loading').firstElementChild.replaceChildren(retry)
  $('loading').style.pointerEvents = 'auto'
})
