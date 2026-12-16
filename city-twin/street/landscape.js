import * as THREE from 'three'
import { createHeightField } from './height-field.js'
import { replacedTree, lampRows, lampStations } from './plaza.js'
import { ginkgoMesh } from './ginkgo.js'

const root = './data/atlas/'
const shaders = {
  shared: `
    uniform sampler2D skyTex, shadowTex, plazaDepth;
    uniform mat4 sunMatrix, plazaMatrix;
    uniform vec3 sun;
    uniform float dusk, night;
    const float PI = 3.14159265;
    float hash(vec2 p){
      vec3 q = fract(p.xyx * .1031);
      q += dot(q, q.yzx+33.33);
      return fract((q.x+q.y)*q.z);
    }
    vec3 daylight(vec3 day, vec3 evening, vec3 blue){
      return mix(mix(day, evening, dusk), blue, night);
    }
    vec3 haze(){
      return daylight(vec3(.81,.874,.917),vec3(1.,.728,.577),vec3(.107,.156,.246));
    }
    vec3 air(vec3 c, vec3 p){
      float dist=length(cameraPosition-p);
      float fog = max(0.,dist-90.) * .00097 * mix(1.,.085,smoothstep(135.,1200.,cameraPosition.y));
      return mix(c, haze(), 1.-exp(-pow(fog,1.35)));
    }
    vec3 sky(vec3 d, float lod){
      vec2 uv=vec2(.5-atan(d.z,d.x)/(2.*PI),.5+asin(clamp(d.y,-1.,1.))/PI);
      vec3 tex=textureLod(skyTex,uv,lod).rgb;
      float h=smoothstep(.0,.63,d.y);
      vec3 noon=tex*vec3(.83,.983,1.075)+vec3(.03,.025,.0);
      vec3 evening=mix(vec3(.97,.564,.292),vec3(.45,.49,.76),h)*tex+vec3(.21,.13,.108);
      vec3 midnight=vec3(.028,.052,.125)+tex*vec3(.059,.088,.157)-h*.034;
      vec3 light=daylight(noon,evening,midnight);
      light=mix(haze(),light,smoothstep(.006,.173,d.y));
      float glow=max(dot(d,sun),0.);
      light+=(1.-night)*vec3(1.,.78,.5)*(.32*pow(glow,15.)+.4*pow(glow,260.)+1.2*pow(glow,3000.));
      return light;
    }
    float shadowFilter(sampler2D map,vec3 st,float size,float bias){
      vec2 uv=st.xy*size-.5;
      vec2 base=(floor(uv)+.5)/size;
      vec2 f=fract(uv);
      float z=st.z-bias;
      vec4 samples=vec4(textureLod(map,base,0.).r,
                        textureLod(map,base+vec2(1./size,0.),0.).r,
                        textureLod(map,base+vec2(0.,1./size),0.).r,
                        textureLod(map,base+vec2(1./size),0.).r);
      vec4 lit=step(vec4(z),samples);
      return mix(mix(lit.x,lit.y,f.x),mix(lit.z,lit.w,f.x),f.y);
    }
    float shadow(vec3 p,vec3 n){
      float slope=1.-abs(dot(n,sun));
      vec2 offset=abs(p.xz-vec2(178.5,390.));
      vec3 local=(plazaMatrix*vec4(p+n*.085,1.)).xyz*.5+.5;
      float lit=1.;
      if(offset.x<123.&&offset.y<116.&&all(lessThan(abs(local-.5),vec3(.497)))){
        lit=shadowFilter(plazaDepth,local,1536.,.00018+.0003*slope);
      }else{
        vec3 st=(sunMatrix*vec4(p+n*.18,1.)).xyz*.5+.5;
        if(all(lessThan(abs(st.xy-.5),vec2(.498))))
          lit=shadowFilter(shadowTex,st,4096.,.00014+.00025*slope);
      }
      return lit;
    }
    vec3 irradiance(float sunlit,float up){
      vec3 skylight=daylight(vec3(.601,.668,.781),vec3(.498,.491,.615),vec3(.23,.299,.443));
      vec3 direct=daylight(vec3(.704,.617,.448),vec3(.966,.539,.179),vec3(.076,.09,.123));
      return skylight*(.88+.12*up)+direct*sunlit;
    }
  `,
  building: `
    uniform sampler2D grainTex, turfTex, shadeTex, baysTex, letteringTex;
    uniform float lampStations[${lampStations.length}];
    varying vec3 pos, norm;
    varying vec4 paint;
    float joint(vec2 uv, float width){
      vec2 aa=max(fwidth(uv),vec2(.0001));
      vec2 g=abs(fract(uv+.5)-.5);
      vec2 a=1.-smoothstep(width-aa*.5,width+aa*.5,g);
      a*=min(vec2(1.),vec2(width*3.)/aa);
      return max(a.x,a.y);
    }
    vec2 lampOffset(vec2 p){
      float dz=1000.;
      for(int i=0;i<${lampStations.length};i++)dz=min(dz,abs(p.y-lampStations[i]));
      return vec2(abs(p.x-(p.x<178.5?${lampRows[0]}.0:${lampRows[1]}.0)),dz);
    }
    float pitchMarkings(vec2 p) {
      vec2 q=abs(p);
      // Match the existing 68 x 104 metre boundary in the base mesh.
      vec2 outer=q-vec2(34.,52.);
      float lines=min(abs(max(outer.x,outer.y)), max(q.y,outer.x));
      lines=min(lines,abs(length(q)-9.15));
      lines=min(lines,abs(length(outer)-1.));
      float area=abs(max(q.x-20.16,35.5-q.y));
      float goal=abs(max(q.x-9.16,46.5-q.y));
      float spot=length(q-vec2(0.,41.));
      float arc=max(abs(spot-9.15),q.y-35.5);
      lines=min(lines,min(min(area,goal),min(arc,min(spot,length(q))-.18)));
      lines=max(lines,max(outer.x,outer.y));
      float aa=max(.025,.55*length(fwidth(p)));
      return (1.-smoothstep(.095-aa,.095+aa,lines))*min(1.,.36/aa);
    }
    void main(){
      vec3 n=normalize(norm);
      if(!gl_FrontFacing)n=-n;
      vec3 view=normalize(cameraPosition-pos);
      vec3 c=paint.rgb;
      vec2 uv=abs(n.y)>.7?pos.xz:abs(n.x)>.6?pos.zy:pos.xy;
      vec3 grain=texture2D(grainTex,uv*.38).rgb-.5;
      float hallX=abs(pos.x-178.5)+178.5;
      float hallZ=abs(pos.z-390.);
      bool plaza=hallX<246.1&&hallZ<113.;
      bool stair=plaza&&hallX>=230.95&&hallZ<15.01&&pos.y<5.01;
      bool entry=plaza&&hallX>239.6&&hallZ<15.985&&pos.y>4.95&&pos.y<7.91;
      bool ground=pos.y<2.&&n.y>.66;
      bool green=c.g>c.r+.009&&c.g>c.b+.071;
      bool library=pos.x>129.&&pos.x<225.&&pos.z>57.&&pos.z<155.;
      // The library's dark mullions and the backing behind the lettering are blue too.
      bool signBoard=library&&pos.z>150.9&&pos.z<151.7&&pos.x>182.&&pos.x<206.;
      bool glass=abs(n.y)<.5&&c.b>c.r+.055&&c.r>.20&&c.r<.43&&pos.y>.28&&!signBoard;
      float ao=ground?.34+.66*texture2D(shadeTex,vec2(pos.x,-pos.z)/2048.+.5).r:.57+.43*paint.a;
      float sunlit=shadow(pos,n);
      float ndl=max(dot(n,sun),0.);
      vec3 light=irradiance(sunlit*ndl,n.y);
      // Warm light reflected from the pale paving inside the teaching courts.
      if(pos.y<24. && pos.z>305. && pos.z<465. && min(abs(pos.x-81.),abs(pos.x-276.))<20.){
        light+=vec3(.33,.28,.21)*(1.-night)*(.95-.4*dusk)*(1.-ndl*sunlit);
      }
      vec3 glow=vec3(0.);
      vec3 warm=vec3(1.,.677,.356)*(.29*dusk+night);
      if(entry){
        light+=vec3(.18,.145,.105)*(1.-night);
        glow+=warm*(.115+.21*smoothstep(5.,7.7,pos.y));
      }
      if(plaza&&hallX<226.&&pos.y<6.){
        vec2 delta=lampOffset(pos.xz);
        if(pos.y<.35){
          float pool=exp(-dot(delta,delta)*.048);
          glow+=warm*pool*.39*smoothstep(.12,.72,length(delta));
          ao*=1.-.49*exp(-dot(delta,delta)*1.4);
        }else if(delta.x<.035&&delta.y>.11&&delta.y<.79&&pos.y>2.29&&pos.y<4.66){
          vec2 st=vec2((delta.y-.14)/.63,(pos.y-2.3)/2.35);
          if(c.r>.7){
            vec2 signUV=vec2(.75+(st.x-.5)*.48*sign(n.x)*(c.g>.6?1.:-1.),.75+(st.y-.5)*.49);
            vec4 logo=texture2D(letteringTex,signUV);
            c=mix(c,c.g>.6?vec3(.65,.12,.11):vec3(.99,.91,.66),logo.g);
            glow+=warm*.145;
          }
        }
      }
      if(green){
        vec3 turf=texture2D(turfTex,uv/12.).rgb;
        float clouds=texture2D(grainTex,uv/237.).g-.5;
        if(c.r>.35&&pos.y> -1.)c=mix(c,vec3(.425,.482,.264),.86);
        c=c*vec3(.905,.95,1.08)*(1.+.82*clouds)+(turf-vec3(.35,.36,.195))*.83;
        if(ground&&pos.y> -1.)c*=1.+.038*sin(uv.x*.42+uv.y*.065);
        if(plaza&&hallX<203.&&ground&&pos.y>.12){
          c=mix(c,c*vec3(1.48,1.14,.84),.62+.28*grain.r);
          c+=(texture2D(turfTex,uv*.41).rgb-vec3(.35,.36,.195))*.46;
        }
        if(ground&&abs(pos.x+104.71)<35.&&abs(pos.z-35.58)<54.1&&abs(pos.y-.19)<.01){
          vec2 p=pos.xz-vec2(-104.71,35.58);
          c=mix(c,vec3(.19,.42,.25),.24);
          c=mix(c,vec3(.97,.985,.95),pitchMarkings(p));
          light+=vec3(.25,.28,.31)*night;
        }
      }else if(glass){
        bool front=library&&n.z>.9&&pos.z>152.4&&pos.y>3.1;
        vec2 pane=front?(uv-vec2(130.5,3.36))/vec2(1.75,4.088):uv/vec2(1.72,3.88);
        if(entry&&abs(n.x)>.9)pane=(uv-vec2(386.12,4.96))/vec2(1.294,2.36);
        vec2 footprint=max(fwidth(pane),vec2(.001));
        vec2 strip=floor(vec2(pane.x/(library?4.:2.),pane.y));
        float room=hash(strip+round(n.xz*12.));
        vec3 d=reflect(-view,n);
        d.y=abs(d.y)*.76+.065;
        vec3 env=sky(normalize(d),2.);
        if(plaza&&hallX>238.&&abs(n.x)>.9){
          float horizon=smoothstep(.04,.21,d.y);
          env=mix(vec3(.18,.21,.235)+env*.17,env,horizon);
          if(entry)env+=vec3(.06,.11,.13);
        }
        float fresnel=pow(1.-max(0.,dot(view,n)),3.);
        float frame=joint(pane,.025);
        float edge=max(.01,footprint.y*.5);
        float blind=smoothstep(.705-edge,.705+edge,fract(pane.y)+room*.24);
        float reveal=.64+.36*smoothstep(0.,max(.08,footprint.x),min(fract(pane.x),1.-fract(pane.x)));
        c=c*(.55+.63*room+.18*blind)*reveal;
        if(front){
          float level=(pos.y-3.2)/4.08;
          vec3 bay=texture2D(baysTex,vec2((pos.x-131.)/23.8+floor(level)*.382,level)).rgb;
          c=mix(c,bay*vec3(.53,.67,.71),.68);
        }
        vec3 paneColor=mix(c*light,env*vec3(.59,.71,.74),.27+.56*fresnel);
        c=mix(paneColor,vec3(.164,.196,.23)*light,frame);
        // Blend subpixel rooms into a dim facade instead of flashing individual lights.
        float detail=1.-smoothstep(.14,.76,max(footprint.x,footprint.y));
        float lit=smoothstep(.36,.59,room)*(.76-.27*blind)*reveal*(1.-frame);
        vec3 lamp=mix(vec3(1.,.748,.455),vec3(.76,.867,.97),smoothstep(.84,.99,room));
        glow+=(.21*dusk+.87*night)*mix(vec3(.149,.118,.082),lamp*lit,detail);
        light=vec3(1.);
      }else{
        if(stair&&c.r>.55&&n.y>-.1){
          // Each tread is 46 cm deep. Give the projecting edge a pale lip
          // and occlude the joint between the tread and the next riser.
          float stepNo=round(pos.y/.16)-1.;
          float u=hallX-231.-stepNo*.46;
          vec2 slab=vec2((pos.z-390.)/1.34+mod(stepNo,2.)*.5,stepNo+.5);
          float fleck=texture2D(grainTex,pos.xz*.113).r-.5;
          c*=.945+.19*fleck+.22*grain.g+.16*(hash(floor(slab))-.5);
          if(abs(n.y)>.7){
            c*=1.-.32*joint(slab,.012);
            if(stepNo<30.)ao*=1.-.28*smoothstep(.29,.47,u);
            c+=.067*(1.-smoothstep(.015,.052,u));
          }else{
            float v=fract(pos.y/.16);
            ao*=.82+.18*smoothstep(.0,.51,v);
            c+=.08*smoothstep(.72,.97,v);
          }
          float edge=15.-hallZ;
          float pool=exp(-edge*1.38)*(.7+.3*cos((hallX-231.86)*2.73));
          glow+=warm*(.56*pool+.18*smoothstep(239.,245.,hallX));
        }else if(plaza&&pos.y<.11&&ground&&c.r>.56){
          vec2 slab=uv/vec2(1.52,.76);
          vec2 band=abs(fract((pos.xz-vec2(178.5,387.))/vec2(7.6,8.)+.5)-.5);
          float trim=1.-smoothstep(.018,.026,min(band.x,band.y));
          c*=.98-.22*joint(slab,.011)+.146*(hash(floor(slab))-.5)+.27*grain.g;
          c=mix(c,c*vec3(.73,.77,.81),trim);
        }else if(ground&&c.r>.56&&abs(c.g-c.r)<.09){
          c*=1.-.205*joint(uv/vec2(1.2,.84),.014);
          c*=1.+.083*(hash(floor(uv/vec2(1.2,.84)))-.5);
        }else if(ground&&c.r<.36){
          c=c*vec3(1.1,1.13,1.18)+grain.g*.22;
        }else if(pos.y>1.&&abs(n.y)<.5&&c.r>.52){
          c*=1.-.16*joint(uv/vec2(1.22,.68),.011);
          if(plaza&&hallX>230.&&paint.r>.77){
            c*=1.-.14*joint(uv/vec2(1.22,.68),.011)+grain.g*.14;
            ao*=.86+.14*smoothstep(.08,.66,pos.y);
          }
        }else if(n.y>.75&&pos.y>5.&&c.r>.45){
          c*=.93-.08*joint(uv/vec2(2.1,3.8),.018);
        }
        if(abs(n.x)>.98 && abs(abs(pos.z-390.)-86.)<1.2 &&
           (abs(pos.x-117.19)<.025||abs(pos.x-239.81)<.025) && pos.y>15.2 && pos.y<21.9){
          bool east=pos.x>200.;
          float across=pos.z-(pos.z<390.?304.:476.);
          vec2 st=vec2(.25+(east?.5:0.)+across*(east?1.:-1.)/4.8,(pos.y-15.2)/13.4);
          float ink=texture2D(letteringTex,st).a;
          c=mix(c,vec3(.105,.088,.084),ink);
        }
        if(abs(n.z)>.98 && abs(pos.z-132.04)<.02 && abs(pos.x-447.6)<.8 &&
           pos.y>10.2 && pos.y<18.25){
          vec2 st=vec2(.25+(pos.x-447.6)/5.9,.5+.5*(pos.y-10.2)/8.05);
          float ink=texture2D(letteringTex,st).r;
          c=mix(c,vec3(.99,.989,.965),ink);
          glow+=vec3(.39,.32,.29)*ink*night;
        }
        if(abs(abs(pos.z-390.)-91.125)<.05&&abs(n.z)>.98&&
           min(abs(pos.x-245.),abs(pos.x-112.))<4.7){
          vec2 grid=fract(uv*vec2(2.7,2.9))-.5;
          float aa=min(1.,length(fwidth(uv))*2.);
          float hole=1.-smoothstep(.28-aa,.36+aa,abs(grid.x)+abs(grid.y));
          c*=mix(1.-hole*.93,.8,aa);
        }
        bool inscription=library&&pos.x>189.&&pos.x<203.&&pos.z>151.5&&pos.z<151.7&&c.r>.96;
        if(inscription)glow+=vec3(1.,.93,.78)*(.2+night*.73);
        if(ground){
          vec2 edge=vec2(pos.x+104.7,max(0.,abs(pos.z-35.6)-39.8));
          float lane=(length(edge)-42.9)/1.22;
          if(c.r>.47&&c.g<.46&&lane>-.4&&lane<8.4){
            float aa=max(.025,fwidth(lane)*.55);
            float stripe=1.-smoothstep(.035-aa,.035+aa,abs(fract(lane+.5)-.5));
            c=mix(c,vec3(.97,.946,.85),stripe*min(1.,.195/aa));
          }
          vec2 lamps=pos.xz-vec2(pos.x>176.?201.:151.,187.+clamp(round((pos.z-187.)/16.),0.,4.)*16.);
          glow+=vec3(1.,.668,.287)*(.23*dusk+.74*night)*exp(-.048*dot(lamps,lamps));
        }else if(pos.y>4.4&&pos.y<4.51&&pos.z>185.&&pos.z<254.&&c.r>.97){
          glow+=vec3(1.,.82,.475)*(.5*dusk+1.2*night);
        }else if(pos.x< -50.&&pos.x> -160.&&pos.y>20.&&pos.z> -30.&&pos.z<101.&&c.r>.98){
          glow+=vec3(.86,.94,1.)*(.43*dusk+1.1*night);
        }
      }
      if(distance(paint.rgb,vec3(255.,237.,181.)/255.)<.003)glow+=warm*1.65;
      vec3 result=c*light*(1.+grain.r*.18)*ao+glow;
      result=(result-.35)*1.065+.35;
      gl_FragColor=vec4(air(result,pos),1.);
    }
  `,
  treeVertex: `
    attribute vec4 seed;
    attribute float variant;
    varying vec2 leafUV;
    varying vec3 pos, crown;
    varying float type;
    void main(){
      float a=variant*25.1;
      vec2 v=mat2(cos(a),-sin(a),sin(a),cos(a))*position.xz;
      float width=.92+.55*fract(variant*43.8);
      if(variant>.936)width*=.78;
      pos=seed.xyz+vec3(v.x*width,position.y,v.y*width)*seed.w;
      crown=vec3(v.x,(position.y-.64)*.91,v.y);
      type=variant;
      leafUV=vec2((uv.x+min(2.,floor(variant*3.)))/3.,uv.y);
      gl_Position=projectionMatrix*viewMatrix*vec4(pos,1.);
    }
  `,
  treeFragment: `
    varying vec3 pos, crown;
    varying float type;
    void main(){
      vec4 tex=texture2D(treesTex,leafUV);
      if(tex.a<.33)discard;
      vec3 eye=normalize(cameraPosition-pos);
      vec3 side=crown-eye*dot(eye,crown);
      vec3 n=normalize(side+eye*sqrt(max(.008,.101-dot(side,side)))+vec3(0.,.05,0.));
      float diffuse=dot(n,sun)*.5+.5;
      vec3 c=tex.rgb;
      float leaf=smoothstep(.26,.39,leafUV.y);
      vec3 green=mix(vec3(.46,.746,.84),vec3(1.26,1.24,.81),fract(type*11.));
      if(type>.936)green=mix(vec3(1.54,.77,.46),vec3(2.,1.65,.57),fract(type*57.));
      c*=mix(vec3(.79),green,leaf);
      float bright=clamp(.9+1.16*crown.y,.38,1.18);
      float lit=diffuse*(.69+.31*shadow(pos,n));
      gl_FragColor=vec4(air(c*irradiance(lit,n.y)*bright,pos),1.);
    }
  `
}

async function unpack(name) {
  const version = name==='details' || name==='heights' ? '?v=3' : ''
  const response = await fetch(`${root}${name}.pck${version}`)
  if (!response.ok) throw new Error(`Missing ${name}`)
  const data = new Uint8Array(await response.arrayBuffer())
  if (data[0] !== 31 || data[1] !== 139) return data.buffer
  const gzip = new Blob([data]).stream().pipeThrough(new DecompressionStream('gzip'))
  return new Response(gzip).arrayBuffer()
}

function campusGeometry(...parts) {
  // Each corner stores a survey point (east, north, elevation), sRGB and baked visibility.
  const count = parts.reduce((n,part)=>n+part.byteLength,0) / 10
  const points = new Float32Array(count * 3)
  const paint = new Uint8Array(count * 4)
  let i = 0
  for(const part of parts) {
    const bytes = new DataView(part)
    for (let offset=0; offset<part.byteLength; offset+=10,i++) {
      points[i * 3] = bytes.getInt16(offset, true) / 24
      points[i * 3 + 1] = bytes.getInt16(offset + 4, true) / 384
      points[i * 3 + 2] = -bytes.getInt16(offset + 2, true) / 24
      for (let k = 0; k < 4; k++) paint[i * 4 + k] = bytes.getUint8(offset + k + 6)
    }
  }
  const geometry = new THREE.BufferGeometry()
  geometry.setAttribute('position', new THREE.BufferAttribute(points, 3))
  geometry.setAttribute('pigment', new THREE.BufferAttribute(paint, 4, true))
  geometry.computeVertexNormals()
  return geometry
}

function hallLettering() {
  const canvas=document.createElement('canvas')
  canvas.width=384
  canvas.height=1024
  const ctx=canvas.getContext('2d')
  ctx.font='bold 132px "Microsoft YaHei","PingFang SC",sans-serif'
  ctx.textAlign='center'
  ctx.textBaseline='middle'
  for(const [i,title] of ['明德楼','立德楼'].entries()){
    Array.from(title).forEach((char,row)=>ctx.fillText(char,96+i*192,600+row*164))
  }
  ctx.font='bold 53px "Microsoft YaHei","PingFang SC",sans-serif'
  ctx.fillStyle='#fff'
  Array.from('北京大学西部研究院').forEach((char,row)=>ctx.fillText(char,96,28+row*56))
  ctx.fillStyle='#0f0'
  ctx.font='bold 71px "Microsoft YaHei","PingFang SC",sans-serif'
  Array.from('吉利学院').forEach((char,row)=>ctx.fillText(char,288,107+row*93))
  for(const y of [47,452])ctx.fillRect(227,y,122,4)
  const texture=new THREE.CanvasTexture(canvas)
  texture.anisotropy=4
  return texture
}

function groveGeometry(data) {
  const raw = new Int16Array(data)
  const count = raw.length / 5
  const seed = new Float32Array(count * 4)
  const type = new Float32Array(count)
  let used=0
  for (let i = 0; i < count; i++) {
    const x=raw[i*5]/10, z=-raw[i*5+1]/10
    if(replacedTree(x,z))continue
    seed.set([x, raw[i*5+2]/100, z, raw[i*5+3]/100], used*4)
    type[used++] = raw[i*5+4]/1000
  }
  const geometry = new THREE.InstancedBufferGeometry()
  const points = [], coords = [], indices = []
  // Three upright branches and a pair of oblique crowns keep trees full from overhead.
  for (const [a, tilt] of [[0,0],[2.094,0],[4.189,0],[.62,1.13],[3.76,1.13]]) {
    const start = points.length/3
    for (const [u,v] of [[0,0],[1,0],[1,1],[0,1]]) {
      const height = tilt ? .326+v*.674 : v
      const x = u-.5, z = (height-.62)*Math.sin(tilt)
      points.push(x*Math.cos(a)-z*Math.sin(a),.62+(height-.62)*Math.cos(tilt),x*Math.sin(a)+z*Math.cos(a))
      coords.push(u,height)
    }
    indices.push(start,start+1,start+2,start+2,start+3,start)
  }
  geometry.setIndex(indices)
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(points,3))
  geometry.setAttribute('uv',new THREE.Float32BufferAttribute(coords,2))
  geometry.setAttribute('seed',new THREE.InstancedBufferAttribute(seed,4))
  geometry.setAttribute('variant',new THREE.InstancedBufferAttribute(type,1))
  geometry.instanceCount = used
  return geometry
}

function hillsGeometry() {
  const plane = new THREE.PlaneGeometry(7800,7800,210,210).rotateX(-Math.PI/2)
  const attr = plane.attributes.position
  for (let i=0; i<attr.count; i++) {
    const x = attr.getX(i), z = attr.getZ(i)
    const radius = Math.hypot(x,z)
    const h = 157 + 74*Math.cos(x*.0068+z*.0034)+42*Math.sin(z*.0092-x*.004)+23*Math.sin(z*.027+x*.022)+12*Math.cos(x*.09)
    attr.setY(i,-6+h*THREE.MathUtils.smoothstep(radius,1230,2230))
  }
  plane.computeVertexNormals()
  const colors = new Uint8Array(attr.count*4)
  for(let i=0; i<attr.count; i++) colors.set([78,108,70,255], i*4)
  plane.setAttribute('pigment',new THREE.BufferAttribute(colors,4,true))
  return plane
}

export async function buildLandscape(renderer) {
  const scene = new THREE.Scene()
  const sun = new THREE.Vector3(), sunMatrix = new THREE.Matrix4(), plazaMatrix = new THREE.Matrix4()
  const uniforms = {sun:{value:sun}, sunMatrix:{value:sunMatrix}, dusk:{value:0}, night:{value:0}, shadowTex:{value:null}}
  uniforms.plazaMatrix={value:plazaMatrix}
  uniforms.plazaDepth={value:null}
  const loader = new THREE.TextureLoader()
  uniforms.letteringTex={value:hallLettering()}
  uniforms.lampStations={value:lampStations}
  const [world, grove, heights, details] = await Promise.all([
    unpack('campus'),unpack('grove'),unpack('heights'),unpack('details'),
    ...['trees','grain','turf','shade','bays','sky'].map(async name => {
      const map = await loader.loadAsync(`${root}${name}.webp`)
      if (name !== 'trees' && name !== 'shade') map.wrapS = map.wrapT = THREE.RepeatWrapping
      if (['turf','bays'].includes(name)) map.anisotropy = 4
      uniforms[name+'Tex'] = {value:map}
    })
  ])
  const structures = new THREE.ShaderMaterial({
    uniforms, side: THREE.DoubleSide,
    vertexShader: `
      attribute vec4 pigment;
      varying vec3 pos, norm;
      varying vec4 paint;
      void main(){
        pos=position; norm=normal; paint=pigment;
        gl_Position=projectionMatrix*viewMatrix*vec4(position,1.);
      }`,
    fragmentShader: shaders.shared+shaders.building
  })
  const campus = new THREE.Mesh(campusGeometry(world,details),structures)
  const trees = new THREE.Mesh(groveGeometry(grove), new THREE.ShaderMaterial({
    uniforms, side:THREE.DoubleSide, vertexShader:shaders.treeVertex,
    fragmentShader:shaders.shared+'uniform sampler2D treesTex; varying vec2 leafUV;'+shaders.treeFragment
  }))
  trees.frustumCulled = false
  const hills = new THREE.Mesh(hillsGeometry(),structures)
  const sky = new THREE.Mesh(new THREE.SphereGeometry(4900,48,22),new THREE.ShaderMaterial({
    side:THREE.BackSide, depthWrite:false, uniforms,
    vertexShader:`varying vec3 ray; void main(){
      ray=position;
      gl_Position=projectionMatrix*vec4(mat3(viewMatrix)*position,1.);
    }`,
    fragmentShader:shaders.shared+`varying vec3 ray;void main(){
      vec3 d=normalize(ray);
      vec3 c=sky(d,0.);
      c+=night*.72*step(.99923,hash(floor(d.xy*970.)))*smoothstep(.06,.3,d.y);
      gl_FragColor=vec4(c,1.);
    }`
  }))
  sky.frustumCulled = false
  sky.renderOrder = 5
  const ginkgo=ginkgoMesh(uniforms,shaders.shared)
  scene.add(campus,trees,hills,sky,ginkgo.mesh)

  // The campus is static. Render the directional depth only when the sun changes.
  const shadowCamera = new THREE.OrthographicCamera(-1050,1050,1050,-1050,1,3400)
  const target = new THREE.WebGLRenderTarget(4096,4096,{depthTexture:new THREE.DepthTexture(4096,4096)})
  // The full campus map samples every half metre, which misses lamp arms and branches.
  const plazaCamera = new THREE.OrthographicCamera(-132,132,132,-132,1,620)
  const plazaCenter = new THREE.Vector3(178.5,8,390)
  const closeTarget = new THREE.WebGLRenderTarget(1536,1536,{depthTexture:new THREE.DepthTexture(1536,1536)})
  const depth = new THREE.MeshBasicMaterial({colorWrite:false,side:THREE.DoubleSide})
  const leafDepth = new THREE.ShaderMaterial({
    uniforms, side:THREE.DoubleSide, colorWrite:false, vertexShader:shaders.treeVertex,
    fragmentShader:`uniform sampler2D treesTex;varying vec2 leafUV;
      void main(){if(texture2D(treesTex,leafUV).a<.38)discard; gl_FragColor=vec4(1.);}`
  })
  const foliage = trees.material
  function setSun(mode) {
    sun.set(...[[-.59,.8,.52],[-.914,.295,.29],[.34,.92,-.43]][mode]).normalize()
    uniforms.dusk.value = Number(mode===1)
    uniforms.night.value = Number(mode===2)
    shadowCamera.position.copy(sun).multiplyScalar(1700)
    shadowCamera.lookAt(0,0,0)
    shadowCamera.updateMatrixWorld()
    sunMatrix.multiplyMatrices(shadowCamera.projectionMatrix,shadowCamera.matrixWorldInverse)
    campus.material = depth
    trees.material = leafDepth
    ginkgo.mesh.material=ginkgo.depth
    hills.visible = sky.visible = false
    renderer.setRenderTarget(target)
    renderer.render(scene,shadowCamera)
    plazaCamera.position.copy(plazaCenter).addScaledVector(sun,310)
    plazaCamera.lookAt(plazaCenter)
    plazaCamera.updateMatrixWorld()
    plazaMatrix.multiplyMatrices(plazaCamera.projectionMatrix,plazaCamera.matrixWorldInverse)
    renderer.setRenderTarget(closeTarget)
    renderer.render(scene,plazaCamera)
    renderer.setRenderTarget(null)
    uniforms.shadowTex.value = target.depthTexture
    uniforms.plazaDepth.value = closeTarget.depthTexture
    campus.material = structures
    trees.material = foliage
    ginkgo.mesh.material=ginkgo.material
    hills.visible = sky.visible = true
  }
  setSun(0)
  return {scene,setSun,campus,...createHeightField(heights)}
}
