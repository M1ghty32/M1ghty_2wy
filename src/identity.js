import * as T from 'three';
import { closeEntrance, connectEntrance, cueEntrance, entranceFrame } from './entrance.js?v=2';

const frame = document.getElementById('hologram');
const panel = document.querySelector('.portrait-tools');
const greeting = document.querySelector('.expression');
const motion = document.getElementById('motion');
const reduced = matchMedia('(prefers-reduced-motion: reduce)');
const asset = name => new URL(`../assets/identity/${name}`, import.meta.url).href;

// One atlas for the characters on the face and the fragments drifting off it.
function glyphTexture() {
  const atlas = document.createElement('canvas');
  atlas.width = 32*16;
  atlas.height = 48;
  const ctx = atlas.getContext('2d');
  ctx.fillStyle = 'white';
  ctx.font = 'bold 39px Consolas, monospace';
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  Array.from('.:+-=~/<>01{}W#@').forEach((char,i) => ctx.fillText(char,16+i*32,24));
  const texture = new T.CanvasTexture(atlas);
  texture.minFilter = T.LinearFilter;
  texture.generateMipmaps = false;
  return texture;
}

// The registered relief stores depth in R, and the custom facial proportions in GB.
async function buildHead() {
  const image = new Image();
  image.src = asset('relief.png');
  await image.decode();
  const {width, height} = image;
  const buffer = document.createElement('canvas');
  buffer.width = width;
  buffer.height = height;
  const ctx = buffer.getContext('2d');
  ctx.drawImage(image, 0, 0);
  const data = ctx.getImageData(0, 0, width, height).data;
  const mesh = new T.PlaneGeometry(1, 1, width - 1, height - 1);
  const {position, uv} = mesh.attributes;
  const expressions = new Float32Array(position.count * 4);
  const eyelids = new Float32Array(position.count * 3);
  const gaussian = (x,y) => Math.exp(-.5 * (x*x + y*y));
  const smooth = T.MathUtils.smoothstep;
  // Smooth the quantized depths before computing normals. Ease the abrupt
  // drop from the fitted cheek to the ears and neck at oblique angles.
  const depth = new Float32Array(position.count);
  for (let i=0;i<depth.length;i++) depth[i]=(data[i*4]-128)/3;
  const pass = new Float32Array(depth.length);
  for (let i=0;i<depth.length;i++) {
    const x=i%width;
    pass[i] = x<2 || x>=width-2 ? depth[i] :
      (depth[i-2]+4*depth[i-1]+6*depth[i]+4*depth[i+1]+depth[i+2])/16;
  }
  for (let i = 0; i < position.count; i++) {
    const px = uv.getX(i) * 1199;
    const py = (1 - uv.getY(i)) * 1312;
    const x = (px - 605) / 8.64 + (data[i*4+1]-128)/25;
    const y = (526 - py) / 8.64 + (data[i*4+2]-128)/25;
    const z = i<2*width || i>=depth.length-2*width ? pass[i] :
      (pass[i-2*width]+4*pass[i-width]+6*pass[i]+4*pass[i+width]+pass[i+2*width])/16;
    const jaw = 31 - 12*smooth(-y,15,51);
    const contour = smooth(Math.abs(x),jaw-8,jaw+4)*smooth(y,-58,-37)*(1-smooth(y,12,25));
    const sideDepth = -5-.94*Math.max(0,Math.abs(x)-jaw+7);
    const sculpt = z + contour*.87*Math.max(0,sideDepth-z);
    const side = Math.sign(x);
    const corner = gaussian((Math.abs(x)-11.6)/5.8, (py-810)/56);
    const cheek = gaussian((Math.abs(x)-17)/7, (y+11)/7.6);
    const brow = gaussian((Math.abs(x)-15)/7.5, (y-9)/3.7);
    const mouth = gaussian((px-605)/67,(py-828)/70);
    expressions.set([mouth, corner, cheek, brow], i * 4);

    // Converge both lids on a curved lash line, keeping the eye corners fixed.
    const eyeX = (px - (x < 0 ? 471 : 732)) * side;
    const eyeY = py - (x < 0 ? 525 : 524);
    const u = eyeX/63;
    const arc = Math.max(0,1-u*u);
    const line = 10 - 7*u + 2*arc;
    const close = T.MathUtils.clamp(eyeY-line,-27*arc,6*arc);
    const blink = close * (1-smooth(Math.abs(eyeY),26,69));
    const socket = gaussian(eyeX/31,eyeY/21);
    eyelids.set([blink/8.64,socket,side],i*3);
    position.setXYZ(i,x,y,sculpt + socket*.95);
  }
  mesh.setAttribute('expression', new T.BufferAttribute(expressions, 4));
  mesh.setAttribute('eyelid', new T.BufferAttribute(eyelids, 3));
  mesh.computeVertexNormals();
  return mesh;
}

const articulation = `
  attribute vec4 expression;
  attribute vec3 eyelid;
  uniform vec2 gaze, blink, turn;
  uniform float smile, lift, speech;
  mat3 orientation() {
    float neck = smoothstep(-85., -34., position.y);
    vec2 c = cos(turn*neck), s = sin(turn*neck);
    return mat3(c.x,-s.x*s.y,-s.x*c.y, 0.,c.y,-s.y, s.x,c.x*s.y,c.x*c.y);
  }
  vec3 animateFace(mat3 pose) {
    vec3 p = position;
    float side = eyelid.z;
    float shut = side < 0. ? blink.x : blink.y;
    float grin = smile*(1.-side*.105);
    float wink = blink.x-blink.y;
    p.y += eyelid.x * shut;
    p.y += gaze.y * .27 * (1.-shut) * eyelid.y;
    p.z += eyelid.y * (.27 * shut - dot(gaze,gaze)*.1);
    p.x += side * expression.y * 1.94 * grin;
    p.y += (expression.y * 3.36 + expression.z * 1.52) * grin;
    p.y += expression.w * (lift*(1.+.16*side) + side*wink*.96);
    p.z += (expression.z * 1.58 - expression.y * 1.15) * grin;
    float lower = smoothstep(804.,817.,(1.-uv.y)*1312.);
    float open = speech * 1.62 + smile*.33;
    p.y -= open * (lower-.22) * expression.x;
    p.z += (.32*speech - .61*smile) * expression.x;
    vec2 chin = (p.xy-vec2(0.,-43.))/14.;
    p.y -= speech * .8 * exp(-dot(chin,chin));
    p.z += 17.;
    return pose*p;
  }
`;

const headVertex = `
  ${articulation}
  varying vec2 st;
  varying vec3 surface, n;
  varying float lidTravel;
  void main() {
    st = uv;
    mat3 pose = orientation();
    surface = animateFace(pose);
    n = pose * normal;
    lidTravel = eyelid.x * 8.64 * (eyelid.z < 0. ? blink.x : blink.y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(surface,1.);
  }
`;

const headFragment = `
  uniform sampler2D alloy, glyphs;
  uniform float clock, pulse, code, opening, density, speech, smile;
  uniform vec2 gaze, blink, turn;
  uniform vec3 cursor;
  uniform vec3 mode;
  varying vec2 st;
  varying vec3 surface, n;
  varying float lidTravel;
  float hash(vec2 p) {
    vec3 a = fract(p.xyx * vec3(.1031,.103,.0973));
    a += dot(a,a.yzx+33.33);
    return fract((a.x+a.y)*a.z);
  }
  // Sample a rotating spherical iris through the opening between the lids.
  // Surface highlights follow the light independently of the pupil.
  vec3 cornea(vec2 pixel, vec3 skin) {
    bool left = pixel.x<605.;
    vec2 eye = pixel-(left ? vec2(471.,525.) : vec2(732.,524.));
    float u = eye.x*(left?-1.:1.)/63.;
    float upper = -14.+19.*u*u-7.*u;
    float lower = 16.-11.*u*u-7.*u;
    float gap = min(eye.y-upper,lower-eye.y);
    float shut = left ? blink.x : blink.y;
    vec2 xy = vec2(eye.x,lidTravel-eye.y)/68.;
    vec3 sphere = vec3(xy,sqrt(max(.001,1.-dot(xy,xy))));
    vec2 aim = gaze*vec2(.31,.17)-turn*.38;
    vec3 axis = normalize(vec3(aim,1.));
    float radius = length(cross(sphere,axis))*2.77;
    vec2 delta = sphere.xy-axis.xy;
    float angle = atan(delta.y,delta.x+.00001);
    float fiber = .5+.25*sin(angle*38.+radius*5.)+.25*sin(angle*71.-radius*7.);
    float pupil = .43+.036*sin(clock*1.6)+.07*opening;
    float glow = exp(-pow(abs(radius-.78)*7.,2.));
    vec3 amber = vec3(.95,.46,.12);
    vec3 iris = vec3(.037,.026,.024) + amber*(.33+.38*fiber+.21*glow)
      *smoothstep(pupil-.04,pupil+.04,radius)*(1.-smoothstep(.74,.99,radius));
    iris += amber*(.28+.55*opening)*glow*step(.19,fract(angle*1.91+clock*.13));
    vec3 sclera = vec3(.59,.56,.53)*(.62-.35*abs(u));
    vec3 eyeColor = mix(iris,sclera,smoothstep(.94,1.07,radius));
    eyeColor *= .36+.64*smoothstep(-2.,23.,eye.y-upper);
    vec2 spot = sphere.xy-aim*.69-vec2(-.088,.09);
    eyeColor += vec3(.89,.95,1.)*(exp(-dot(spot,spot)*250.)*1.17+
      exp(-dot(spot+vec2(-.18,.18),spot+vec2(-.18,.18))*840.)*.48);
    return mix(skin,eyeColor,smoothstep(-2.,2.,gap)*(1.-smoothstep(.68,1.,shut)));
  }
  float segment(vec2 p, vec2 a, vec2 b) {
    vec2 ab=b-a;
    return length(p-a-ab*clamp(dot(p-a,ab)/dot(ab,ab),0.,1.));
  }
  void main() {
    vec2 pixel=vec2(st.x*1199.,(1.-st.y)*1312.);
    vec3 pigment = texture2D(alloy, st).rgb;
    float gray = dot(pigment, vec3(.28,.56,.16));
    float metal = smoothstep(.025,.18,gray);
    float fade = smoothstep(.003,.21,st.y);
    float edge = smoothstep(.12,.43,abs(st.x-.5));
    vec3 normal = normalize(n);
    float rim = pow(1.-clamp(normal.z,0.,1.),2.);
    vec3 warm = vec3(1.,.265,.045);
    vec3 steel = vec3(.89,.945,1.);
    vec3 base = mix(gray * steel, pigment, .50);
    base += max(pigment.r - pigment.b,0.) * warm * 1.28;
    vec3 key = normalize(vec3(-.37+.42*gaze.x,.4+.24*gaze.y,.87));
    float specular = pow(max(0.,dot(normal,key)),21.);
    base += metal * (.13*rim + .16*specular) * steel;
    float sheen = exp(-.085*abs(surface.x - surface.y*.28 - 43.*gaze.x));
    base += warm * (.13*sheen*metal) * (rim+.18);
    if(abs(pixel.y-525.)<38. && abs(abs(pixel.x-602.)-131.)<73.) {
      base = cornea(pixel,base);
    }
    vec2 lip = (pixel-vec2(605.,810.))/vec2(96.,5.);
    float part = (1.-smoothstep(.52,1.,abs(lip.x)))*(1.-smoothstep(.19,.9,abs(lip.y)));
    base *= 1.-part*(.74*speech+.18*smile);
    float scan = abs(surface.y - (68.-mod(clock*35.+50.,155.)));
    float wave = abs(length(surface.xy)-pulse*94.);
    vec2 cell = st*vec2(192.,210.);
    vec2 footprint = fwidth(cell);
    float blur = smoothstep(.28,.8,max(footprint.x,footprint.y));
    float dots = mix(1.-smoothstep(.13,.50,length(fract(cell)-.5)),.37,blur);
    float stipple = smoothstep(.04,.33,abs(st.x-.41)+.12*(1.-st.y));
    float feature = 1.-smoothstep(.0,45.,abs(pixel.y-525.)+max(0.,abs(pixel.x-602.)-162.));
    float cover = mode.x * stipple * (1.-feature*.76) * smoothstep(.12,.73,normal.z);
    vec3 lights = mix(base,base*(.34+1.22*dots),cover);
    lights += cover * (rim+.12) * dots * metal * .56;
    float level = (surface.y+.21*surface.z)*.52;
    float line = 1.-smoothstep(.0,max(.085,fwidth(level)),abs(fract(level)-.5));
    vec3 wire = steel * (gray*.47+line*(.13+.85*gray)+rim*.13) + warm * (exp(-.21*scan)*.52+exp(-1.6*scan)) * metal;
    lights = mix(lights,wire,mode.z);
    lights += (mode.y * .11 * rim + exp(-.46*wave)*.32) * metal * warm;
    float focus = length(surface.xy-cursor.xy);
    float lens = cursor.z*(1.-smoothstep(6.,20.,focus));
    float ray = 1.-smoothstep(.0,.7,abs(focus-13.));
    float band = surface.y - mix(-102.,85.,code);
    if (code>.001 || lens>.0 || opening>.001) {
      vec2 grid = st*vec2(107.,84.)*density;
      float id = hash(floor(grid)+floor(clock*4.)*.013);
      float front = band + id*6. + 3.*sin(surface.x*.16+clock*2.);
      float type = 1.-smoothstep(-5.,5.,front);
      type = mix(type,1.-type,lens*.92);
      float token = floor(clamp(gray*13. + id*4.,0.,15.));
      vec2 letter = vec2((token+fract(grid.x))/16.,fract(grid.y));
      float ink = texture2D(glyphs,letter).a;
      vec3 tint = mix(vec3(.63,.86,1.),warm,step(.9,id));
      vec3 encoded = tint * (gray*.25+ink*(.21+gray*2.25));
      encoded += base*.26 + warm*ink*rim*.4;
      lights = mix(lights,encoded,type);
      lights += (exp(-.31*abs(front))*1.22*opening + cursor.z*ray*.32)*warm*metal;
    }
    // The cheek plates light up along the machined seams on the alloy.
    vec2 cheek=vec2(abs(pixel.x-600.),pixel.y);
    if(cheek.x>162. && cheek.y>515. && cheek.y<922.) {
      vec2 joint=vec2(274.,620.);
      float seam=min(segment(cheek,vec2(282.,522.),joint),
                     segment(cheek,joint,vec2(231.,673.)));
      seam=min(seam,segment(cheek,vec2(231.,673.),vec2(184.,877.)));
      float charge=exp(-abs(cheek.y-915.+mod(clock*139.,770.))*.022);
      float flash=exp(-abs(cheek.y-537.-pulse*459.)*.014);
      float energy=.11+charge*.87+flash+mode.z*.37+opening*.29;
      lights += warm * energy * (exp(-seam*.52)+.18*exp(-seam*.094))*(1.-code*.7);
    }
    float cut = smoothstep(.0,.075,st.y) * smoothstep(0.,.035,1.-st.y);
    gl_FragColor = vec4(lights, fade * cut * (1.-.4*cover*edge) * smoothstep(.001,.082,gray));
  }
`;

// Seed each fragment on the animated mesh before applying drift.
function makeCloud(mesh, uniforms) {
  const {position, uv, expression, eyelid} = mesh.attributes;
  const points = [], source = [], random = [], faces = [], lids = [];
  let seed = 81;
  const rand = () => (seed = (Math.imul(1664525,seed)+1013904223)>>>0) / 4294967296;
  for (let i = 0; i < 42000; i++) {
    const index = Math.floor(rand() * position.count);
    const x = position.getX(index), y = position.getY(index);
    if (y < -80 || Math.abs(x) > 54 || (Math.abs(x)<19 && rand()>.09)) continue;
    points.push(x,y,position.getZ(index));
    source.push(uv.getX(index), uv.getY(index));
    faces.push(expression.getX(index),expression.getY(index),expression.getZ(index),expression.getW(index));
    lids.push(eyelid.getX(index),eyelid.getY(index),eyelid.getZ(index));
    random.push(rand(), rand(), rand());
  }
  const dust = new T.BufferGeometry();
  dust.setAttribute('position', new T.Float32BufferAttribute(points,3));
  dust.setAttribute('uv', new T.Float32BufferAttribute(source,2));
  dust.setAttribute('expression', new T.Float32BufferAttribute(faces,4));
  dust.setAttribute('eyelid', new T.Float32BufferAttribute(lids,3));
  dust.setAttribute('randoms', new T.Float32BufferAttribute(random,3));
  return new T.Points(dust, new T.ShaderMaterial({
    uniforms, transparent:true, depthWrite:false, depthTest:false, blending:T.AdditiveBlending,
    vertexShader:`
      uniform sampler2D alloy;
      ${articulation}
      uniform float clock, size, pulse, opening, code, intensity;
      uniform vec3 cursor;
      uniform vec3 mode;
      attribute vec3 randoms;
      varying vec4 tint;
      varying float token;
      void main() {
        vec3 p = animateFace(orientation());
        float edge = smoothstep(10.,36.,abs(position.x));
        float t = fract(randoms.x + clock*(.045+.075*randoms.y));
        float drift = t*t*(.2+randoms.z)*edge;
        float burst = exp(-.085*abs(length(p.xy)-pulse*94.));
        float spread = drift*(.1+.9*mode.x+mode.z*.28) + burst * .31;
        float glyph = step(.927,randoms.z)*max(opening,code);
        float launch = code*(.38+.62*opening)*intensity;
        p.x += sign(p.x)*drift*launch*(42.+98.*randoms.y);
        p.y += launch*drift*(randoms.x-.5)*93.;
        p.x += sign(p.x)*spread*(p.x>0.?43.:30.);
        p.y += spread*(29.*randoms.y-9.) + sin(4.*randoms.z + clock)*t*2.;
        p.xy += gaze*drift*vec2(12.,9.);
        vec2 away = p.xy-cursor.xy;
        p.xy += cursor.z*away*exp(-dot(away,away)/340.)*2.8*randoms.z;
        p.z += randoms.y*32.;
        float brightness = texture2D(alloy,uv).r;
        float spark = step(.83, randoms.z) * smoothstep(-20.,30.,p.x);
        vec3 color = mix(vec3(.82,.9,1.),vec3(1.,.22,.025),spark);
        float alpha = (brightness+.08) * sin(t*3.14159) * (.11+mode.x*1.12+burst);
        alpha += (glyph*.57+launch*.21)*sin(t*3.14159);
        alpha *= 1.-smoothstep(48.,68.,p.y);
        tint = vec4(color,alpha * (.1+.9*edge)*smoothstep(-81.,-58.,p.y));
        token = glyph>.1 ? floor(16.*randoms.x) : -1.;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(p,1.);
        gl_PointSize = max(1.,size * (.22+.48*randoms.y*randoms.y+spark*.1+glyph*2.25));
      }`,
    fragmentShader:`
      uniform sampler2D glyphs;
      varying float token;
      varying vec4 tint;
      void main() {
        float a = 1.-smoothstep(.12,.5,length(gl_PointCoord-.5));
        if(token>=0.) a = texture2D(glyphs,vec2((token+gl_PointCoord.x)/16.,1.-gl_PointCoord.y)).a;
        gl_FragColor=vec4(tint.rgb,tint.a*a);
      }`
  }));
}

function makeDial() {
  const vertices = [], colors = [];
  for (let i=0; i<240; i++) {
    const angle = i*Math.PI/120;
    if (Math.abs(Math.sin(angle)) > .77) continue;
    const major = i%20 === 0;
    const length = major ? 2.8 : i%5 === 0 ? 1.5 : .58;
    const intensity = i%5 === 0 ? .41 : .22;
    for (const r of [64,64+length]) {
      vertices.push(Math.cos(angle)*r,Math.sin(angle)*r,-60);
      if (i%120 === 0) colors.push(1,.24,.07);
      else colors.push(intensity,intensity,intensity);
    }
  }
  const geometry = new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(vertices,3));
  geometry.setAttribute('color',new T.Float32BufferAttribute(colors,3));
  return new T.LineSegments(geometry,new T.LineBasicMaterial({
    vertexColors:true, transparent:true, opacity:.7, depthWrite:false
  }));
}

async function start() {
  const [mesh, texture] = await Promise.all([
    buildHead(), new T.TextureLoader().loadAsync(asset('alloy.webp'))
  ]);
  const renderer = new T.WebGLRenderer({alpha:true, antialias:true, powerPreference:'low-power'});
  const canvas = renderer.domElement;
  const scene = new T.Scene();
  const camera = new T.OrthographicCamera(-1,1,69,-97,1,500);
  camera.position.z = 250;
  const uniforms = {
    alloy:{value:texture}, turn:{value:new T.Vector2(-.09,.01)}, gaze:{value:new T.Vector2()},
    glyphs:{value:glyphTexture()}, opening:{value:0}, code:{value:0}, density:{value:1},
    cursor:{value:new T.Vector3(0,0,0)}, speech:{value:0},
    intensity:{value:reduced.matches ? .6 : 1},
    blink:{value:new T.Vector2()}, smile:{value:0}, lift:{value:0}, pulse:{value:5},
    clock:{value:0}, size:{value:0}, mode:{value:new T.Vector3(1,0,0)}
  };
  const surface = new T.Mesh(mesh, new T.ShaderMaterial({
    uniforms, vertexShader:headVertex, fragmentShader:headFragment, transparent:true,
    blending:T.AdditiveBlending, depthWrite:true
  }));
  const fragments = makeCloud(mesh,uniforms);
  fragments.renderOrder = 1;
  const dial = makeDial();
  scene.add(surface,fragments,dial);
  frame.append(canvas);
  const identity = document.querySelector('.identity');
  const pointer = new T.Vector2();
  const probe = new T.Vector3();
  const target = new T.Vector2();
  const focus = new T.Vector2();
  const turn = new T.Vector2();
  const look = new T.Vector3(1,0,0);
  let codeMode = false, codeAmount = 0;
  let active = true, paused = false, lost = false, raf = 0;
  let time = 0, last = 0, nextBlink = 2.8, hello = -20, wink = -20, lastMove = -20;
  let nextLook = 0, glance = 0, nextSmile = 3, idleSmile = -20;
  let stillSmile = false, drag, dragged = false;

  function requestFrame() {
    if (!raf && active && !document.hidden && !lost) raf = requestAnimationFrame(draw);
  }
  function updatePlayback() {
    identity.classList.toggle('playing', !paused && active && !document.hidden && !lost);
    requestFrame();
  }
  function draw(now) {
    raf = 0;
    if (lost || !active || document.hidden) return;
    if (!paused && now-last < 1000/62) {
      requestFrame();
      return;
    }
    const dt = paused ? 0 : Math.min(.06, (now-last)/1000);
    time += dt;
    last = now;
    const boot = entranceFrame(now,uniforms.gaze.value);
    const opening = boot ? 1-boot.ease : 0;
    uniforms.opening.value = opening;
    codeAmount = T.MathUtils.lerp(codeAmount, Number(codeMode), paused ? 1 : 1-Math.exp(-8*dt));
    uniforms.code.value = boot
      ? opening*(1-T.MathUtils.smoothstep(boot.elapsed,1.32,3.28)) + boot.ease*codeAmount
      : codeAmount;
    if (time-nextBlink > .25) nextBlink = time + 2.5 + Math.random()*3.3;
    const pulse = time-hello;
    const wave = (t,width) => Math.exp(-((t/width)**2));
    if (time>=nextSmile && !boot) {
      idleSmile=time+.76;
      nextSmile=time+5.9+Math.random()*6;
    }
    const idle = .12+.38*wave(time-idleSmile,.94);
    const smile = stillSmile ? 1 : Math.max(idle,T.MathUtils.smoothstep(pulse,0,.32) * (1-T.MathUtils.smoothstep(pulse,1.1,2.15)));
    const blink = wave(time-nextBlink,time<nextBlink ? .064 : .105);
    const squint = smile*.15;
    uniforms.blink.value.set(Math.max(squint,blink,wave(time-wink-.23,.162)),Math.max(squint,blink));
    // Six mouth beats for the silent greeting, separated by a brief pause.
    const word = boot ? boot.elapsed-2.7 : -20;
    uniforms.speech.value = opening*(.6*wave(word-.1,.07)+.96*wave(word-.29,.1)
      +.74*wave(word-.67,.085)+.47*wave(word-.86,.09)+.87*wave(word-1.08,.095)+.57*wave(word-1.32,.12));
    uniforms.pulse.value = pulse;
    uniforms.smile.value = smile;
    uniforms.lift.value = smile * 1.1 + .34*Math.sin(time*1.24) + .55*wave(pulse-.21,.21);
    const tracking = 1 - T.MathUtils.smoothstep(time - lastMove,2,4);
    const intensity = uniforms.intensity.value;
    const response = Math.min(pulse,time-wink);
    const reveal = T.MathUtils.smoothstep(response,0,.17) * (1-T.MathUtils.smoothstep(response,1.05,1.77));
    uniforms.code.value *= 1-reveal;
    if (time>=nextLook) {
      // Alternate between a short glance and eye contact. The neck follows later.
      const away=glance++%2===0;
      if (away) focus.set((glance%4===1?-1:1)*(.43+Math.random()*.33),Math.random()*.46-.23);
      else focus.set(-.07,.052);
      nextLook=time+(away?1.1:2.3)+Math.random()*1.1;
    }
    if (boot) {
      target.set(-.71+.99*T.MathUtils.smoothstep(boot.elapsed,.64,1.22)
        -.28*T.MathUtils.smoothstep(boot.elapsed,2.06,2.38),-.39+.42*T.MathUtils.smoothstep(boot.elapsed,.48,1.36));
    } else {
      target.copy(focus);
    }
    target.x+=.032*Math.sin(time*3.1);
    target.y+=.041*Math.sin(time*2.3);
    target.multiplyScalar(intensity).lerp(pointer,tracking);
    target.multiplyScalar(1-.91*wave(pulse-.56,.68));
    probe.z = drag ? 0 : tracking * (1-reveal) * (1-T.MathUtils.smoothstep(time-lastMove,.4,1.3));
    uniforms.cursor.value.lerp(probe,1-Math.exp(-12*dt));
    if (drag && dragged) {
      uniforms.turn.value.lerp(turn, paused ? 1 : 1-Math.exp(-18*dt));
      uniforms.gaze.value.lerp(target.set(turn.x*1.6,turn.y*2.4),paused ? 1 : 1-Math.exp(-14*dt));
    } else {
      uniforms.gaze.value.lerp(target, 1-Math.exp(-22*dt));
      target.set(target.x*.28-.024, target.y*.15+.012-.111*wave(pulse-.29,.2)+.038*wave(pulse-.61,.29));
      uniforms.turn.value.lerp(target,1-Math.exp(-4.65*dt));
    }
    uniforms.mode.value.lerp(look,paused ? 1 : 1-Math.exp(-10*dt));
    uniforms.clock.value = time;
    dial.rotation.z = uniforms.turn.value.y * 1.45 + .065*Math.sin(time*.47) + .35*uniforms.code.value;
    dial.position.x = uniforms.turn.value.x * -8;
    scene.position.y = .94*Math.sin(time*1.68)*intensity;
    scene.rotation.z = (.019*Math.sin(time*.76) + .055*smile - .042*wave(time-wink-.29,.26))*intensity;
    renderer.render(scene,camera);
    if (!paused) requestFrame();
  }
  function resize() {
    const {clientWidth:w, clientHeight:h} = frame;
    if (!w || !h) return;
    const ratio = Math.min(2,devicePixelRatio,1250/h);
    renderer.setPixelRatio(ratio);
    renderer.setSize(w,h,false);
    uniforms.size.value = h*ratio/166;
    uniforms.density.value = T.MathUtils.clamp(h/870,.55,1.12);
    camera.left = -83*w/h;
    camera.right = -camera.left;
    camera.updateProjectionMatrix();
    requestFrame();
  }
  function setMotion(stop) {
    paused = stop;
    if (stop) {
      drag = null;
      hello = -20;
      wink = -20;
      uniforms.cursor.value.z = 0;
      nextBlink = time+3;
      uniforms.turn.value.set(-.09,.01);
      uniforms.gaze.value.set(-.18,0);
      lastMove = -20;
    }
    stillSmile = false;
    motion.title = stop ? '播放动画' : '暂停动画';
    motion.setAttribute('aria-label',motion.title);
    motion.querySelector('use').setAttribute('href',`./assets/t10/icons.svg#${stop?'play':'pause'}`);
    updatePlayback();
  }
  motion.addEventListener('click', () => setMotion(!paused));
  reduced.addEventListener('change', () => {
    uniforms.intensity.value = reduced.matches ? .6 : 1;
    requestFrame();
  });
  function express(method) {
    uniforms.cursor.value.z = 0;
    if (method !== 'wink') hello = time;
    if (method !== 'smile') wink = time;
    nextBlink = time+3;
    requestFrame();
  }
  let wasPaused = paused;
  connectEntrance(express, () => {
    active = true;
    resize();
    setMotion(wasPaused);
  }, () => {
    wasPaused = paused;
    active = true;
    setMotion(false);
    resize();
  });
  setMotion(paused);
  const buttons = panel.querySelectorAll('[data-look]');
  buttons.forEach((button,i) => button.addEventListener('click', () => {
    buttons.forEach(b => b.setAttribute('aria-pressed', b === button));
    codeMode = button.dataset.look === 'code';
    look.set(0,0,0).setComponent(codeMode ? 0 : i,1);
    requestFrame();
  }));
  function track(e) {
    if (!active || !e.isPrimary) return;
    if (drag && e.pointerId === drag.id) {
      const dx = e.clientX-drag.x, dy = e.clientY-drag.y;
      if (Math.abs(dx) > 6) dragged = true;
      if (dragged) {
        // Limit rotation to the photographed portion of the relief.
        turn.set(T.MathUtils.clamp(drag.yaw+dx/drag.scale,-.39,.39),
          T.MathUtils.clamp(drag.pitch-dy/drag.scale,-.16,.16));
        requestFrame();
      }
      return;
    }
    if (paused) return;
    const rect = frame.getBoundingClientRect();
    probe.x = (e.clientX-rect.left-rect.width*.5)*166/rect.height;
    probe.y = 69-(e.clientY-rect.top)*166/rect.height;
    pointer.set((e.clientX-rect.left-rect.width*.5)/(rect.height*.53),
      (rect.top+rect.height*.414-e.clientY)/(rect.height*.45)).clampScalar(-1,1);
    lastMove = time;
  }
  window.addEventListener('pointermove', track, {passive:true});
  greeting.addEventListener('pointerdown', e => {
    if (!e.isPrimary || e.button !== 0) return;
    dragged = false;
    lastMove = -20;
    uniforms.cursor.value.z = 0;
    greeting.setPointerCapture(e.pointerId);
    drag = {id:e.pointerId,x:e.clientX,y:e.clientY,scale:greeting.clientWidth*1.18,
      yaw:uniforms.turn.value.x,pitch:uniforms.turn.value.y};
  });
  greeting.addEventListener('lostpointercapture', e => {
    if (e.pointerId !== drag?.id) return;
    drag = null;
    if (dragged) lastMove = -20;
  });
  greeting.addEventListener('click', e => {
    if (dragged && e.detail) return;
    if (paused) stillSmile = !stillSmile;
    else {
      cueEntrance('smile');
      express('greet');
    }
    requestFrame();
  });
  function fallback() {
    lost = true;
    closeEntrance();
    updatePlayback();
    frame.classList.remove('live');
    panel.hidden = greeting.hidden = canvas.hidden = true;
  }
  function show() {
    lost = false;
    updatePlayback();
    panel.hidden = greeting.hidden = canvas.hidden = false;
    frame.classList.add('live');
    resize();
  }
  canvas.addEventListener('webglcontextlost',fallback);
  canvas.addEventListener('webglcontextrestored',show);
  new ResizeObserver(resize).observe(frame);
  new IntersectionObserver(([entry]) => {
    active = entry.isIntersecting;
    updatePlayback();
  }).observe(frame);
  document.addEventListener('visibilitychange',updatePlayback);
  resize();
  renderer.render(scene,camera);
  show();
}

start().catch(error => {
  closeEntrance();
  console.warn('使用静态肖像',error);
});
