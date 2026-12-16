import * as THREE from 'three'
import { ginkgos, shadeTrees } from './plaza.js'

// One local texture for the fine twigs. Its base is at UV (.5, 0).
function sprayTexture(random) {
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = 256
  const ctx = canvas.getContext('2d')
  ctx.translate(128,255)
  for (let i=0;i<11;i++) {
    const angle=(i-5)*.218
    const length=(214-99*Math.abs(angle))*(.78+random()*.22)
    const x=Math.sin(angle)*length, y=-Math.cos(angle)*length
    ctx.strokeStyle='#716451'
    ctx.lineWidth=1.8
    ctx.beginPath()
    ctx.moveTo(0,0)
    ctx.quadraticCurveTo(x*.24,y*.56,x,y)
    ctx.stroke()
    for (let j=0;j<18;j++) {
      const t=.21+.8*random(), side=j%2?1:-1
      ctx.save()
      ctx.translate(x*t*(.48+.52*t),y*t*(1.12-.12*t))
      ctx.rotate(angle+side*(.47+1.42*random()))
      const r=11+random()*17
      const value=135+Math.floor(random()*120)
      ctx.fillStyle=`rgb(${value},${value},${value})`
      ctx.beginPath()
      ctx.moveTo(0,0)
      ctx.quadraticCurveTo(-r*.16,-r*.62,-r*.72,-r*.81)
      ctx.quadraticCurveTo(-r*.45,-r*1.19,-r*.09,-r*1.14)
      ctx.lineTo(0,-r*.92)
      ctx.lineTo(r*.06,-r*1.16)
      ctx.quadraticCurveTo(r*.44,-r*1.24,r*.68,-r*.77)
      ctx.quadraticCurveTo(r*.18,-r*.56,0,0)
      ctx.fill()
      ctx.restore()
    }
  }
  const texture = new THREE.CanvasTexture(canvas)
  texture.anisotropy=4
  return texture
}

export function ginkgoMesh(uniforms, sharedShader) {
  let seed=275
  const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296)
  const points=[], coords=[], tint=[], indices=[]
  const up=new THREE.Vector3(0,1,0)
  const wood=[.35,.284,.209]
  function quad(a,b,c,d,rgb,leaf=false) {
    const first=points.length/3
    for (const p of [a,b,c,d]) {
      points.push(p.x,p.y,p.z)
      tint.push(...rgb)
    }
    if(leaf) coords.push(0,0,1,0,1,1,0,1)
    else coords.push(-1,0,-1,0,-1,0,-1,0)
    indices.push(first,first+1,first+2,first,first+2,first+3)
  }
  function branch(a,b,r) {
    const axis=b.clone().sub(a).normalize()
    const side=axis.clone().cross(up).normalize()
    for(const dir of [side,side.clone().cross(axis)]){
      quad(a.clone().addScaledVector(dir,-r),a.clone().addScaledVector(dir,r),
           b.clone().addScaledVector(dir,r*.44),b.clone().addScaledVector(dir,-r*.44),wood)
    }
  }
  function spread(base,angle,tilt,length,rgb) {
    const side=new THREE.Vector3(-Math.sin(angle),0,Math.cos(angle)).multiplyScalar(length*.57)
    const tip=base.clone().addScaledVector(new THREE.Vector3(
      Math.cos(angle)*Math.cos(tilt),Math.sin(tilt),Math.sin(angle)*Math.cos(tilt)),length)
    quad(base.clone().sub(side),base.clone().add(side),tip.clone().add(side),tip.clone().sub(side),rgb,true)
  }
  for(const [x,z,h,tx=x,tz=z] of [...ginkgos,...shadeTrees]){
    const evergreen=x<132||x>225
    const gold=random(), width=evergreen?2.35:2.1+.72*random()
    const twist=random()*6.28
    for(let i=0;i<26;i++){
      const level=i/26, t=.29+.685*level
      const a=twist+i*2.4+.45*random()
      const r=width*(evergreen?.59+.44*Math.sin(level*Math.PI):1.-.84*level)*(.65+.48*random())
      const root=new THREE.Vector3(x+(tx-x)*t,h*t,z+(tz-z)*t)
      const end=root.clone().add(new THREE.Vector3(Math.cos(a)*r,.85+.52*random(),Math.sin(a)*r))
      const joint=root.clone().lerp(end,.55)
      joint.y-=.24
      branch(root,joint,.068-level*.031)
      branch(joint,end,.039-level*.016)
      for(let j=0;j<5;j++){
        const angle=a+(j%2?-1:1)*(.28+random()*1.02)
        const start=joint.clone().lerp(end,j*.25)
        const tip=start.clone().add(new THREE.Vector3(.52*Math.cos(angle),.22+.53*random(),.52*Math.sin(angle)))
        branch(start,tip,.022)
        if(!evergreen&&random()<.07+level**4*.68)continue
        const amber=gold*.5+random()*.5
        const color=evergreen?[.23+.19*amber,.455+.19*random(),.21]:[.62+.56*amber,.68+.15*random(),.10+.095*(1-amber)]
        const size=(evergreen?.85:.58)+.46*random()
        spread(start,angle,.63+random()*.88,size,color)
        spread(tip,angle+1.1,.25+random()*1.42,size*.8,color)
        spread(tip,angle-.85,-.66+random()*.93,size*.81,color)
      }
    }
  }
  const geometry=new THREE.BufferGeometry()
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(coords,2))
  geometry.setAttribute('tint',new THREE.Float32BufferAttribute(tint,3))
  geometry.setIndex(indices)
  const options={
    uniforms:{...uniforms,sprayTex:{value:sprayTexture(random)}},
    side:THREE.DoubleSide,
    vertexShader:`attribute vec3 tint; varying vec3 pos, rgb; varying vec2 st;
      void main(){
        pos=position; rgb=tint; st=uv;
        gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
      }`
  }
  const mask=`uniform sampler2D sprayTex; varying vec2 st;
    vec3 sampleSpray(){
      if(st.x<0.)return vec3(1.);
      vec4 tex=texture2D(sprayTex,st);
      if(tex.a<.39)discard;
      return tex.rgb/max(.74,tex.a);
    }`
  const material=new THREE.ShaderMaterial({...options,fragmentShader:sharedShader+mask+`
    varying vec3 pos, rgb;
    void main(){
      vec3 c=rgb*sampleSpray();
      vec3 n=normalize(cross(dFdx(pos),dFdy(pos)));
      float sunlit=shadow(pos,n)*(.45+.55*abs(dot(n,sun)));
      float ao=.69+.31*smoothstep(3.,9.,pos.y);
      vec3 color=c*irradiance(sunlit,n.y)*ao;
      color+=c*vec3(.48,.32,.16)*night*(1.-smoothstep(2.,8.,pos.y));
      gl_FragColor=vec4(air(color,pos),1.);
    }`})
  const depth=new THREE.ShaderMaterial({...options,colorWrite:false,
    fragmentShader:mask+`void main(){gl_FragColor=vec4(sampleSpray(),1.);}`})
  return {mesh:new THREE.Mesh(geometry,material),material,depth}
}
