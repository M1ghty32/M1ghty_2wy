const $ = id => document.getElementById(id);
const dialog = $('awakening');
const stage = $('boot-stage');
const frame = $('hologram');
const portrait = frame.parentElement;
const face = portrait.querySelector('.expression');
const placeholder = document.createElement('div');
placeholder.className = 'hologram';
const reduce = matchMedia('(prefers-reduced-motion: reduce)');
let start, exit, end, previous, lastCommand, onCue, onEnd, deadline;
let revealed = false;

function command(method, args = '') {
  if (lastCommand === method + args) return;
  $('boot-method').textContent = method;
  $('boot-args').textContent = args;
  lastCommand = method + args;
}

function open() {
  revealed = false;
  start = exit = previous = 0;
  end = 4450;
  command('awake');
  dialog.style.setProperty('--leave', 0);
  $('boot-progress').style.transform = 'scaleX(0)';
  dialog.showModal();
  dialog.focus({preventScroll:true});
  // The empty slot preserves the destination even during a phone rotation.
  frame.replaceWith(placeholder);
  stage.append(frame,face);
  deadline = setTimeout(closeEntrance, 5500);
}

export function closeEntrance() {
  if (!dialog.open) return;
  clearTimeout(deadline);
  placeholder.replaceWith(frame);
  frame.after(face);
  stage.style.transform = '';
  dialog.close();
  onEnd?.();
}

function leave() {
  if (!start || reduce.matches || exit) return closeEntrance();
  exit = performance.now();
  document.querySelectorAll('.hello,#name b,.role,.identity-links').forEach((line,index) => {
    line.animate([
      {clipPath:'inset(0 0 100% 0)',transform:'translateY(14px)',opacity:0},
      {clipPath:'inset(-5% -5% -5% -5%)',transform:'none',opacity:1}
    ], {duration:535,delay:530+index*64,easing:'cubic-bezier(.2,.72,.2,1)',fill:'backwards'});
  });
}

$('skip-boot').addEventListener('click', leave);
dialog.addEventListener('cancel', event => {
  event.preventDefault();
  closeEntrance();
});
dialog.addEventListener('wheel', event => {
  if (!exit && event.deltaY > 12) leave();
}, {passive:true});
window.addEventListener('hashchange', closeEntrance);
window.addEventListener('pagehide', closeEntrance);
reduce.addEventListener('change', closeEntrance);

export function cueEntrance(method) {
  if (!dialog.open || !start || exit) return;
  const elapsed = performance.now() - start;
  end = Math.max(end, elapsed + 1850);
  previous = elapsed + 1480;
  revealed = true;
  command(method);
}

export function connectEntrance(cue, finish, replay) {
  onCue = cue;
  onEnd = finish;
  for (const button of dialog.querySelectorAll('[data-cue]')) {
    button.onclick = () => {
      cueEntrance(button.dataset.cue);
      cue(button.dataset.cue);
    };
  }
  $('replay').onclick = () => {
    open();
    replay();
  };
}

// Use wall time for the handoff so slow graphics devices never hold the page.
export function entranceFrame(now, gaze) {
  if (!dialog.open) return null;
  if (!start) {
    clearTimeout(deadline);
    start = now;
  }
  const elapsed = now - start;
  if (elapsed >= end && !exit) {
    leave();
    if (!dialog.open) return null;
  }
  if (!revealed && elapsed > 2700 && !exit) {
    onCue('smile');
    revealed = true;
  }
  if (elapsed >= previous) {
    if (revealed || exit) command('say', '"你好，我是王伟业"');
    else if (elapsed > 550) command('lookAt', `${gaze.x.toFixed(2)}, ${gaze.y.toFixed(2)}`);
    previous = elapsed + 85;
  }
  $('boot-progress').style.transform = `scaleX(${Math.min(1,elapsed/end)})`;
  const t = exit ? Math.min(1,Math.max(0,(now-exit)/1050)) : 0;
  if (t === 1) {
    closeEntrance();
    return null;
  }
  const ease = t*t*t*(10+t*(-15+6*t));
  if (exit) {
    const dest = placeholder.getBoundingClientRect();
    const dx = dest.x + dest.width/2 - innerWidth/2;
    const dy = dest.y + dest.height/2 - stage.offsetTop - stage.offsetHeight/2;
    const scale = dest.height/stage.offsetHeight;
    stage.style.transform = `translate(${dx*ease}px,${dy*ease}px) scale(${1+(scale-1)*ease})`;
    dialog.style.setProperty('--leave', ease**2.6);
  }
  return {elapsed:elapsed/1000, ease, revealed};
}

if (!location.hash && !reduce.matches && !scrollY &&
    performance.getEntriesByType('navigation')[0]?.type !== 'back_forward') {
  open();
}
