const $ = id => document.getElementById(id);
const all = selector => document.querySelectorAll(selector);
const asset = name => `./assets/t10/${name}`;
function icon(name) {
  const ns = 'http://www.w3.org/2000/svg';
  const svg = document.createElementNS(ns, 'svg');
  const use = document.createElementNS(ns, 'use');
  use.setAttribute('href', asset(`icons.svg#${name}`));
  for (const [key, value] of Object.entries({
    class: 'icon', fill: 'none', stroke: 'currentColor', 'stroke-width': 1.8,
    'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true'
  })) svg.setAttribute(key, value);
  svg.append(use);
  return svg;
}
all('[data-icon]').forEach(el => el.replaceWith(icon(el.dataset.icon)));

const clock = new Intl.DateTimeFormat('en-GB', {timeZone:'Asia/Shanghai', timeStyle:'medium'});
function showTime() {
  $('clock').textContent = clock.format(new Date());
}
showTime();
setInterval(showTime, 1000);

const navLinks = [...all('.main-nav a')];
const sections = navLinks.map(link => document.querySelector(link.hash));
function highlightSection() {
  const current = sections.findLastIndex(el => el.getBoundingClientRect().top <= innerHeight * .32);
  const bottom = scrollY + innerHeight >= document.documentElement.scrollHeight - 2;
  navLinks.forEach((link, i) => {
    if (i === (bottom ? navLinks.length - 1 : current)) link.setAttribute('aria-current', 'location');
    else link.removeAttribute('aria-current');
  });
}
window.addEventListener('scroll', highlightSection, {passive:true});
window.addEventListener('resize', highlightSection);
highlightSection();

function menu(open) {
  $('mobile-menu').hidden = !open;
  $('menu').setAttribute('aria-expanded', open);
  $('menu').replaceChildren(icon(open ? 'x' : 'menu'));
}
$('menu').onclick = () => menu($('mobile-menu').hidden);
document.addEventListener('click', e => {
  if (!$('mobile-menu').hidden && !e.composedPath().includes($('menu'))) menu(false);
});
document.addEventListener('keydown', e => {
  if (e.key === 'Escape') menu(false);
});
all('dialog:not(#awakening)').forEach(dialog => dialog.addEventListener('click', e => {
  if (e.target === dialog) dialog.close();
}));

function initCampus() {
  const shot = $('campus-shot');
  const slides = [...shot.querySelectorAll('[data-place]')];
  const pad = n => String(n).padStart(2, '0');
  let index = 0;
  function step(direction) {
    index = (index + direction + slides.length) % slides.length;
    for (const image of slides) {
      const selected = image === slides[index];
      image.classList.toggle('current', selected);
      image.setAttribute('aria-hidden', !selected);
    }
    const {place, light, title} = slides[index].dataset;
    const params = new URLSearchParams({place, view:'detail', light});
    shot.href = `./city-twin/?${params}`;
    $('campus-place').textContent = title;
    $('campus-count').textContent = `${pad(index+1)} / ${pad(slides.length)}`;
  }
  $('campus-prev').onclick = () => step(-1);
  $('campus-next').onclick = () => step(1);
  $('project-campus').addEventListener('keydown', event => {
    if (event.altKey || event.metaKey || !['ArrowLeft','ArrowRight'].includes(event.key)) return;
    event.preventDefault();
    step(event.key === 'ArrowLeft' ? -1 : 1);
  });
  let start, swiped = false;
  shot.addEventListener('pointerdown', event => {
    if (!event.isPrimary || event.button !== 0) return;
    swiped = false;
    start = event.clientX;
    shot.setPointerCapture(event.pointerId);
  });
  shot.addEventListener('pointerup', event => {
    if (!shot.hasPointerCapture(event.pointerId)) return;
    const dx = event.clientX - start;
    swiped = Math.abs(dx) > 32;
    if (swiped) step(dx < 0 ? 1 : -1);
  });
  shot.addEventListener('click', event => {
    if (swiped && event.detail) event.preventDefault();
    swiped = false;
  });
  document.querySelector('.campus-controls').hidden = false;
}
initCampus();

const concepts = [
  ['基础弧托', '第一版把托面加宽，前缘上翘，给头梁留出完整的接触面。取下耳机后，充电线仍会滑回桌下。'],
  ['理线夹', '第二版在右上角增加 U 形线夹，托座下方加斜面。线夹朝上开口，取线方向和提起耳机的动作容易重合。'],
  ['切角背板', $('concept-copy').textContent],
];
function choose(key, action) {
  const buttons = all(`[data-${key}]`);
  buttons.forEach(btn => btn.addEventListener('click', () => {
    buttons.forEach(el => el.setAttribute('aria-pressed', el === btn));
    action(btn.dataset[key]);
  }));
}
choose('version', version => {
  const [title, copy] = concepts[version - 1];
  $('concept').src = asset(`concept-${version}.webp`);
  $('concept').alt = title + '概念图';
  $('concept-copy').textContent = copy;
});
$('zoom-concept').onclick = () => {
  const img = $('large').querySelector('img');
  img.src = $('concept').src;
  img.alt = $('concept').alt;
  $('large').showModal();
};

let fill = '30';
function showLayer() {
  const layer = [1,19,33,40,72,160,299,336][$('layer').valueAsNumber];
  $('layer-id').textContent = String(layer).padStart(3, '0') + ' / 336';
  $('layer').setAttribute('aria-valuetext', `第 ${layer} 层`);
  $('z').textContent = `Z ${(layer / 5).toFixed(1)} mm`;
  $('layer-preview').src = asset(`${fill}-${layer}.webp`);
  $('layer-preview').alt = `${fill}% 填充的第 ${layer} 层挤出路径`;
}
choose('fill', value => {
  fill = value;
  $('mass').textContent = fill === '30' ? '79.48 g' : '69.19 g';
  $('duration').textContent = fill === '30' ? '3h 02m 34s' : '2h 25m 33s';
  showLayer();
});
$('layer').oninput = showLayer;

async function initModel() {
  const [T, { GLTFLoader }] = await Promise.all([import('three'), import('../vendor/gltf-loader.js')]);
  const viewport = $('viewer');
  const gltf = await new GLTFLoader().loadAsync(asset('night.glb'));
  const model = gltf.scene.children[0];
  const renderer = new T.WebGLRenderer({alpha:true, antialias:true});
  const canvas = renderer.domElement;
  canvas.tabIndex = 0;
  canvas.setAttribute('aria-label', 'T10 壁挂三维模型，方向键旋转，加减键缩放');
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
  const scene = new T.Scene();
  const camera = new T.PerspectiveCamera(26, 1, 5, 1100);
  const surface = new T.MeshStandardMaterial({color:0x47494c, roughness:.42, metalness:.22, vertexColors:true});
  const wire = new T.MeshBasicMaterial({color:0x1447e5,wireframe:true});
  model.material = surface;
  model.position.set(0, -5.5, -30);
  const pivot = new T.Group();
  pivot.add(model);
  scene.add(pivot, new T.HemisphereLight(0xf3f6ff, 0xadb7c9, 1.08));
  function light(x, y, z, power, color=0xffffff) {
    const source = new T.DirectionalLight(color, power);
    source.position.set(x,y,z);
    scene.add(source);
  }
  light(-4, 7, 3, 3.8);
  light(-6, 1, 1, .95, 0xe1edff);
  light(3, 2, -3, 4.8, 0xcadfff);
  light(6, -2, 2, .58, 0xffffff);
  const pins = [
    [document.querySelector('.pin-clip'), new T.Vector3(29,23,17)],
    [document.querySelector('.pin-seat'), new T.Vector3(-25,7,53)]
  ];
  let yaw, pitch, zoom, drag, visible = true, frame, t0 = performance.now(), pristine;
  const reduced = matchMedia('(prefers-reduced-motion: reduce)');
  function reset() {
    yaw = -.63;
    pitch = .36;
    zoom = 1;
    pristine = true;
    t0 = performance.now();
  }
  reset();
  function render(now) {
    frame = null;
    if (!visible) return;
    const idle = pristine && !reduced.matches;
    const sway = idle ? .055 * Math.sin((now-t0)/2600) : 0;
    pivot.rotation.set(pitch, yaw+sway, -.11, 'ZXY');
    camera.zoom = zoom;
    camera.updateProjectionMatrix();
    renderer.render(scene, camera);
    for (const [pin, xyz] of pins) {
      pin.hidden = !pristine || model.material === wire;
      if (!pin.hidden) {
        const pos = model.localToWorld(xyz.clone()).project(camera);
        pin.style.left = `${50+pos.x*50}%`;
        pin.style.top = `${50-pos.y*50}%`;
      }
    }
    if (idle) request();
  }
  function request() {
    if (frame == null) frame = requestAnimationFrame(render);
  }
  function resize() {
    const {clientWidth:w,clientHeight:h} = viewport;
    if (!(w && h)) return;
    renderer.setSize(w,h,false);
    camera.aspect = w/h;
    const large = viewport.classList.contains('enlarged');
    camera.position.z = large ? Math.max(289, 272/camera.aspect) : Math.max(330, 332/camera.aspect);
    camera.setViewOffset(w,h,0,!large && matchMedia('(max-width:760px)').matches ? h*.045 : 0,w,h);
    request();
  }
  new ResizeObserver(resize).observe(viewport);
  new IntersectionObserver(([entry]) => {
    visible = entry.isIntersecting;
    if (visible) request();
  }).observe(viewport);
  function move(dx,dy,scale=1) {
    pristine = false;
    yaw += dx;
    pitch = T.MathUtils.clamp(pitch + dy, -1.5, 1.5);
    zoom = T.MathUtils.clamp(zoom * scale, .66, 1.85);
    request();
  }
  canvas.onpointerdown = e => {
    if (e.button !== 0 || !e.isPrimary) return;
    canvas.setPointerCapture(e.pointerId);
    drag = [e.clientX, e.clientY];
  };
  canvas.onpointermove = e => {
    if (!drag || !canvas.hasPointerCapture(e.pointerId)) return;
    move((e.clientX-drag[0])*.009, (e.clientY-drag[1])*.009);
    drag = [e.clientX,e.clientY];
  };
  canvas.onlostpointercapture = () => { drag = null; };
  canvas.addEventListener('wheel', e => {
    if (e.ctrlKey || (!viewport.classList.contains('enlarged') && document.activeElement !== canvas)) return;
    e.preventDefault();
    move(0,0,Math.exp(-e.deltaY*.001));
  },{passive:false});
  canvas.onkeydown = e => {
    const delta = {ArrowLeft:[-.14,0], ArrowRight:[.14,0], ArrowUp:[0,-.14], ArrowDown:[0,.14], '+':[0,0,1.12], '=':[0,0,1.12], '-':[0,0,.88]}[e.key];
    if (delta) { e.preventDefault(); move(...delta); }
  };
  choose('color', hex => {
    surface.color.set(hex);
    model.material = surface;
    $('wire').setAttribute('aria-pressed','false');
    request();
  });
  $('wire').onclick = () => {
    model.material = model.material === wire ? surface : wire;
    $('wire').setAttribute('aria-pressed', model.material === wire);
    request();
  };
  $('reset').onclick = () => { reset(); request(); };
  function expand(open) {
    viewport.classList.toggle('enlarged', open);
    const button = $('expand');
    button.setAttribute('aria-pressed',open);
    button.title = open ? '退出放大' : '放大查看';
    button.setAttribute('aria-label',button.title);
    button.replaceChildren(icon(open ? 'minimize' : 'expand'));
    all('main > :not(.hero), .hero-copy, footer, header').forEach(el => { el.inert = open; });
    (open ? canvas : button).focus({ preventScroll:true });
    resize();
  }
  $('expand').onclick = () => expand(!viewport.classList.contains('enlarged'));
  document.addEventListener('keydown', e => {
    if (e.key === 'Escape' && viewport.classList.contains('enlarged')) expand(false);
  });
  reduced.onchange = request;
  $('model').append(canvas);
  resize();
  render(performance.now());
  $('poster').hidden = true;
  viewport.querySelector('.viewer-tools').hidden = false;
  canvas.addEventListener('webglcontextlost', () => {
    if (viewport.classList.contains('enlarged')) expand(false);
    $('poster').hidden = false;
    canvas.hidden = true;
    viewport.querySelector('.viewer-tools').hidden = true;
    pins.forEach(([el]) => { el.hidden = true; });
    visible = false;
  });
}
new IntersectionObserver(([entry], observer) => {
  if (!entry.isIntersecting) return;
  observer.disconnect();
  initModel().catch(error => console.warn('使用静态模型预览',error));
}, {rootMargin:'300px'}).observe($('viewer'));
