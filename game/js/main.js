// Loop, input (keyboard + mouse), shot staging for screenshots.
import { World } from './world.js';
import { Renderer } from './render.js';
import { Sfx } from './sound.js';
import { COURSE, clamp } from './data.js';

const canvas = document.getElementById('sky');
const params = new URLSearchParams(location.search);
const seed = Number(params.get('seed') || 7);
const world = new World(seed);
const renderer = new Renderer(canvas);
const sfx = new Sfx();
window.__skies = world; // playtest hook

const keys = {};
let rollQueued = false;
addEventListener('keydown', (e) => {
  const k = e.key.toLowerCase();
  if (['arrowup', 'arrowdown', 'arrowleft', 'arrowright', ' '].includes(k)) e.preventDefault();
  if (e.repeat) return;
  keys[k] = true;
  sfx.ensure();
  if (k === ' ') rollQueued = true;
  if (k === 'enter') {
    if (world.phase === 'title' || world.phase === 'end') { world.start(); sfx.click(); }
  }
  if (k === 'p') {
    if (world.phase === 'play') world.phase = 'paused';
    else if (world.phase === 'paused') world.phase = 'play';
  }
  if (k === 'm') { sfx.muted = !sfx.muted; sfx.setWind(0); }
});
addEventListener('keyup', (e) => { keys[e.key.toLowerCase()] = false; });

let mouseDown = false;
canvas.addEventListener('pointerdown', (e) => {
  sfx.ensure(); mouseDown = true; steerTo(e);
  if (world.phase === 'title' || world.phase === 'end') world.start();
});
addEventListener('pointerup', () => { mouseDown = false; world.mouseSteer = null; });
canvas.addEventListener('pointermove', (e) => { if (mouseDown) steerTo(e); });
canvas.addEventListener('dblclick', () => { rollQueued = true; });
function steerTo(e) {
  const r = canvas.getBoundingClientRect();
  const nx = ((e.clientX - r.left) / r.width) * 2 - 1;
  const ny = ((e.clientY - r.top) / r.height) * 2 - 1;
  world.mouseSteer = { x: clamp(nx * 1.5, -1, 1), y: clamp(-ny * 1.5, -1, 1) };
}

function readInput() {
  return {
    left: !!(keys.arrowleft || keys.a),
    right: !!(keys.arrowright || keys.d),
    up: !!(keys.arrowup || keys.w),
    down: !!(keys.arrowdown || keys.s),
    boost: !!(keys.shift),
    slow: !!(keys.control),
    roll: rollQueued,
  };
}

// --- Screenshot staging: drive the real sim to a named moment. -------------
function stage(name) {
  world.start();
  const fly = (seconds, steer) => {
    const steps = Math.round(seconds * 60);
    for (let i = 0; i < steps; i++) {
      const input = steer ? steer(i / 60) : {};
      world.step(1 / 60, input, null);
      if (world.phase !== 'play') break;
    }
  };
  // Autopilot toward the next ring so staged shots show real progress.
  const autopilot = () => {
    const nr = world.nextRing;
    if (!nr) return {};
    return {
      right: nr.x - world.x > 3, left: nr.x - world.x < -3,
      up: nr.alt - world.alt > 3, down: nr.alt - world.alt < -3,
    };
  };
  if (name === 'play') {
    fly(11, autopilot);
    world.say('Centre ring! Combo building…');
  } else if (name === 'storm') {
    // Fast-forward honestly through zones 1-2 with the autopilot.
    let guard = 0;
    while (world.dist < 4150 && world.phase === 'play' && guard++ < 60 * 180) {
      world.fuel = Math.max(world.fuel, 55);
      world.step(1 / 60, autopilot(), null);
    }
    world.rollT = 0.34; world.shield = true; world.magnet = true;
    world.say('Barrel roll past the crows!');
    fly(0.4, autopilot);
    world.rollT = 0.34;
  } else if (name === 'landing') {
    let guard = 0;
    while (world.dist < COURSE.length - 150 && world.phase === 'play' && guard++ < 60 * 240) {
      world.fuel = Math.max(world.fuel, 55);
      world.step(1 / 60, autopilot(), null);
    }
    world.x = 2; world.alt = 14; world.vAlt = -4; world.speed = 40;
    world.say('Final approach — Runway 09 in sight.');
    fly(0.5, () => ({}));
    world.alt = 13; world.toastT = 0; world.floaters = [];
  } else if (name === 'end') {
    let guard = 0;
    while (world.phase === 'play' && guard++ < 60 * 300) {
      world.fuel = Math.max(world.fuel, 55);
      if (world.dist > COURSE.length - 700) {
        const glideAlt = Math.max(3, (COURSE.length + 160 - world.dist) * 0.085);
        world.step(1 / 60, {
          down: world.alt > glideAlt + 1, up: world.alt < glideAlt - 4,
          left: world.x > 2, right: world.x < -2, slow: true,
        }, null);
      } else {
        world.step(1 / 60, autopilot(), null);
      }
    }
    if (world.phase !== 'end') world.finish(true, 'Purr-fect landing!');
  } else if (name === 'title') {
    world.phase = 'title';
    // Park the camera in a pretty sunset moment behind the title.
    world.dist = 420; world.alt = 54; world.bank = 0.18;
  }
  if (name !== 'landing') world.toastT = Math.max(world.toastT, 2.5);
}

const shot = params.get('shot');
if (shot) stage(shot);

let last = performance.now();
function frame(now) {
  const dt = clamp((now - last) / 1000, 0, 0.05);
  last = now;
  const input = readInput();
  if (!shot) world.step(dt, input, sfx);
  else if (world.phase === 'play') { /* staged shot: hold the moment, animate sky */ }
  rollQueued = false;
  sfx.setWind(world.phase === 'play' ? (world.speed - 18) / 60 : 0);
  renderer.draw(world, dt);
  requestAnimationFrame(frame);
}
requestAnimationFrame(frame);
