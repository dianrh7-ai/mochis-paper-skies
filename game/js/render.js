// Canvas renderer: chase view behind Mochi's paper plane.
// Pseudo-3D projection of rings, pickups, hazards, rooftops and the runway,
// plus lit flight instruments (speed, altitude, heading, fuel, hull).
import { COURSE, ZONES, clamp, lerp } from './data.js';

const W = 1280, H = 720, HORIZON = 318;

export class Renderer {
  constructor(canvas) {
    this.ctx = canvas.getContext('2d');
    this.t = 0;
  }

  // Project a world point (dist ahead of plane, lateral x, altitude) to screen.
  project(world, dist, x, alt) {
    const z = Math.max(6, dist - world.dist + 16);
    const k = 880 / z;
    return {
      x: W / 2 + (x - world.x) * k * 0.92,
      y: HORIZON + (world.alt - alt) * k * 0.92 + world.pitch * 26,
      k, z,
    };
  }

  draw(world, dt) {
    this.t += dt;
    const c = this.ctx;
    const zone = world.zone;
    c.save();
    if (world.shake > 0) {
      const s = world.shake * 9;
      c.translate((Math.random() - 0.5) * s, (Math.random() - 0.5) * s);
    }
    this.sky(world, zone);
    this.ground(world, zone);
    this.scenery(world, zone);
    this.clouds(world, zone);
    this.runway(world);
    this.objects(world, zone);
    this.trail(world);
    this.plane(world);
    c.restore();
    this.hud(world, zone);
    if (world.phase === 'title') this.title(world);
    if (world.phase === 'paused') this.paused();
    if (world.phase === 'end') this.end(world);
  }

  sky(world, zone) {
    const c = this.ctx;
    const g = c.createLinearGradient(0, 0, 0, HORIZON + 90);
    g.addColorStop(0, zone.skyTop); g.addColorStop(0.62, zone.skyMid); g.addColorStop(1, zone.skyLow);
    c.fillStyle = g; c.fillRect(0, 0, W, H);
    // Sun / moon, drifting slowly against heading.
    const sunX = W * 0.72 - world.bank * 60, sunY = 128 + world.pitch * 30;
    const glow = c.createRadialGradient(sunX, sunY, 8, sunX, sunY, 190);
    glow.addColorStop(0, zone.sun); glow.addColorStop(0.25, 'rgba(255,220,160,0.55)');
    glow.addColorStop(1, 'rgba(255,220,160,0)');
    c.fillStyle = glow; c.fillRect(sunX - 200, sunY - 200, 400, 400);
    c.fillStyle = zone.sun;
    c.beginPath(); c.arc(sunX, sunY, world.zoneIndex === 2 ? 30 : 42, 0, Math.PI * 2); c.fill();
    // Stars in the darker zones.
    if (world.zoneIndex > 0) {
      c.fillStyle = 'rgba(255,255,255,0.8)';
      for (let i = 0; i < 70; i++) {
        const sx = ((i * 173.3) % W), sy = ((i * 97.7) % 240);
        c.globalAlpha = 0.25 + 0.55 * Math.abs(Math.sin(this.t * 1.3 + i));
        c.fillRect(sx, sy, 2, 2);
      }
      c.globalAlpha = 1;
    }
    // Distant skyline silhouette.
    c.fillStyle = 'rgba(20,16,44,0.55)';
    const off = (world.dist * 0.12) % 160;
    for (let i = -1; i < 10; i++) {
      const bw = 90 + ((i * 53) % 70), bh = 54 + ((i * 37) % 66);
      c.fillRect(i * 160 - off, HORIZON - bh + 26, bw, bh);
    }
    // Lightning flicker in the storm.
    if (world.zoneIndex === 2 && Math.sin(this.t * 0.7) > 0.985) {
      c.fillStyle = 'rgba(230,235,255,0.35)'; c.fillRect(0, 0, W, HORIZON + 60);
    }
  }

  ground(world, zone) {
    const c = this.ctx;
    const g = c.createLinearGradient(0, HORIZON, 0, H);
    g.addColorStop(0, zone.groundFar); g.addColorStop(1, zone.ground);
    c.fillStyle = g; c.fillRect(0, HORIZON, W, H - HORIZON);
    // Street grid rushing past: lateral lines + cross streets.
    c.strokeStyle = 'rgba(255,205,140,0.20)'; c.lineWidth = 2;
    for (const gx of [-120, -80, -48, -24, 0, 24, 48, 80, 120]) {
      const a = this.project(world, world.dist + 900, gx, 0);
      const b = this.project(world, world.dist - 10, gx, 0);
      c.beginPath(); c.moveTo(a.x, Math.max(HORIZON, a.y)); c.lineTo(b.x, b.y); c.stroke();
    }
    const step = 60, base = Math.floor(world.dist / step) * step;
    for (let d = base; d < world.dist + 900; d += step) {
      const a = this.project(world, d, -130, 0), b = this.project(world, d, 130, 0);
      if (a.y < HORIZON || a.y > H + 40) continue;
      c.strokeStyle = 'rgba(255,205,140,0.16)';
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
    }
    // Harbour water sheen in zone 2.
    if (world.zoneIndex === 1) {
      c.fillStyle = 'rgba(127,231,220,0.10)';
      for (let i = 0; i < 26; i++) {
        const d = world.dist + ((i * 137 + Math.floor(this.t * 30)) % 800);
        const p = this.project(world, d, (i % 2 ? 1 : -1) * (55 + (i * 29) % 70), 0);
        if (p.y > HORIZON && p.y < H) c.fillRect(p.x, p.y, 26 * p.k * 0.14, 3);
      }
    }
  }

  scenery(world, zone) {
    const c = this.ctx;
    const items = world.scenery
      .filter((s) => s.dist > world.dist - 30 && s.dist < world.dist + 950)
      .sort((a, b) => b.dist - a.dist);
    for (const s of items) {
      const base = this.project(world, s.dist, s.x, 0);
      const top = this.project(world, s.dist, s.x, s.h);
      const wpx = s.w * base.k * 0.92;
      if (base.x < -260 || base.x > W + 260) continue;
      const depth = clamp(1 - (s.dist - world.dist) / 950, 0.25, 1);
      c.globalAlpha = 0.35 + depth * 0.65;
      // Front face.
      c.fillStyle = zone.building[s.tone];
      c.fillRect(base.x - wpx / 2, top.y, wpx, Math.max(2, base.y - top.y));
      // Roof slab.
      c.fillStyle = zone.roof;
      const lip = Math.max(2, 3.2 * base.k * 0.3);
      c.fillRect(base.x - wpx / 2 - lip, top.y - lip, wpx + lip * 2, lip * 1.6);
      // Lit windows.
      if (s.dist - world.dist < 520) {
        c.fillStyle = 'rgba(255,214,130,0.95)';
        const cols = Math.max(2, Math.floor(wpx / 26));
        for (let i = 0; i < s.windows * 3; i++) {
          const wx = base.x - wpx / 2 + ((i * 37 + s.seed * 90) % Math.max(8, wpx - 10));
          const wy = top.y + 8 + ((i * 53 + s.seed * 60) % Math.max(8, base.y - top.y - 16));
          c.fillRect(wx, wy, Math.max(2, base.k * 0.55), Math.max(2, base.k * 0.75));
        }
        void cols;
      }
      // Harbour masts / storm antennae silhouettes.
      if (world.zoneIndex === 1 && s.seed > 0.55) {
        c.strokeStyle = 'rgba(10,26,40,0.8)'; c.lineWidth = Math.max(1, base.k * 0.22);
        c.beginPath(); c.moveTo(base.x, top.y); c.lineTo(base.x, top.y - 34 * base.k * 0.32); c.stroke();
        c.fillStyle = '#ff8c69';
        c.beginPath(); c.arc(base.x, top.y - 34 * base.k * 0.32, Math.max(1.6, base.k * 0.4), 0, Math.PI * 2); c.fill();
      }
    }
    c.globalAlpha = 1;
  }

  clouds(world, zone) {
    const c = this.ctx;
    const items = world.clouds
      .filter((cl) => cl.dist > world.dist - 40 && cl.dist < world.dist + 1000)
      .sort((a, b) => b.dist - a.dist);
    for (const cl of items) {
      const p = this.project(world, cl.dist, cl.x, cl.alt);
      const r = cl.s * p.k * 0.34;
      if (r < 3 || p.x < -320 || p.x > W + 320) continue;
      c.fillStyle = world.zoneIndex === 2 ? 'rgba(52,54,92,0.82)' : 'rgba(255,214,190,0.34)';
      for (const [ox, oy, orr] of [[0, 0, 1], [-0.62, 0.14, 0.66], [0.62, 0.12, 0.72], [0.1, -0.3, 0.6]]) {
        c.beginPath(); c.ellipse(p.x + ox * r, p.y + oy * r * 0.5, r * orr, r * orr * 0.42, 0, 0, Math.PI * 2); c.fill();
      }
    }
    void zone;
  }

  runway(world) {
    const c = this.ctx;
    if (world.dist < COURSE.length - 1150) return;
    const nearL = this.project(world, COURSE.length, -15, 0);
    const nearR = this.project(world, COURSE.length, 15, 0);
    const farL = this.project(world, COURSE.runwayEnd, -15, 0);
    const farR = this.project(world, COURSE.runwayEnd, 15, 0);
    c.fillStyle = '#2c2f3a';
    c.beginPath();
    c.moveTo(nearL.x, nearL.y); c.lineTo(nearR.x, nearR.y);
    c.lineTo(farR.x, farR.y); c.lineTo(farL.x, farL.y); c.closePath(); c.fill();
    // Threshold stripes + centreline dashes.
    c.fillStyle = '#f5f2e8';
    for (let i = -2; i <= 2; i++) {
      const a = this.project(world, COURSE.length + 8, i * 5.4, 0);
      const b = this.project(world, COURSE.length + 66, i * 5.4, 0);
      c.lineWidth = Math.max(1, a.k * 0.8); c.strokeStyle = '#f5f2e8';
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
    }
    for (let d = COURSE.length + 110; d < COURSE.runwayEnd - 30; d += 64) {
      const a = this.project(world, d, 0, 0), b = this.project(world, d + 34, 0, 0);
      c.lineWidth = Math.max(1, a.k * 0.55);
      c.beginPath(); c.moveTo(a.x, a.y); c.lineTo(b.x, b.y); c.stroke();
    }
    // Edge lights + PAPI glide lights + big runway number.
    for (let d = COURSE.length; d <= COURSE.runwayEnd; d += 72) {
      for (const sx of [-16.5, 16.5]) {
        const p = this.project(world, d, sx, 0);
        c.fillStyle = Math.floor(this.t * 2 + d / 72) % 2 ? '#ffe45e' : '#ffb703';
        c.beginPath(); c.arc(p.x, p.y, Math.max(1.6, p.k * 0.42), 0, Math.PI * 2); c.fill();
      }
    }
    const num = this.project(world, COURSE.length + 150, 0, 0);
    c.fillStyle = 'rgba(245,242,232,0.92)';
    c.font = `900 ${Math.max(10, num.k * 7)}px system-ui, sans-serif`;
    c.textAlign = 'center'; c.fillText('09', num.x, num.y);
    // Approach banner.
    if (world.onFinal && world.phase === 'play') {
      c.fillStyle = 'rgba(10,12,30,0.72)';
      this.roundRect(W / 2 - 262, 96, 524, 44, 12); c.fill();
      c.fillStyle = '#ffe45e'; c.font = '800 24px system-ui, sans-serif';
      const toGo = Math.max(0, Math.round(COURSE.length - world.dist));
      c.fillText(toGo > 0 ? `RUNWAY 09 AHEAD · ${toGo} m · descend gently` : 'FLARE… touch down soft, Mochi', W / 2, 126);
    }
  }

  objects(world, zone) {
    const c = this.ctx;
    const draw = [];
    for (const r of world.rings) if (r.dist > world.dist - 24 && r.dist < world.dist + 980) draw.push({ d: r.dist, fn: () => this.ring(world, r) });
    for (const p of world.pickups) if (!p.taken && p.dist > world.dist - 20 && p.dist < world.dist + 900) draw.push({ d: p.dist, fn: () => this.pickup(world, p) });
    for (const h of world.hazards) if (h.dist > world.dist - 20 && h.dist < world.dist + 900) draw.push({ d: h.dist, fn: () => this.hazard(world, h) });
    draw.sort((a, b) => b.d - a.d);
    for (const item of draw) item.fn();
    void zone;
  }

  ring(world, r) {
    const c = this.ctx;
    const p = this.project(world, r.dist, r.x, r.alt);
    const rad = r.r * p.k * 0.92;
    if (rad < 2) return;
    const isNext = world.nextRing === r;
    const pulse = isNext ? 1 + Math.sin(this.t * 5) * 0.045 : 1;
    c.save();
    c.globalAlpha = r.state === 'missed' ? 0.35 : clamp(1.15 - (r.dist - world.dist) / 900, 0.3, 1);
    c.lineWidth = Math.max(2, rad * 0.14);
    c.strokeStyle = r.state === 'hit' ? '#7fe7a8' : isNext ? '#ffe45e' : '#ffb703';
    c.shadowColor = c.strokeStyle; c.shadowBlur = isNext ? 22 : 8;
    c.beginPath(); c.arc(p.x, p.y, rad * pulse, 0, Math.PI * 2); c.stroke();
    c.shadowBlur = 0;
    c.lineWidth = Math.max(1, rad * 0.05);
    c.strokeStyle = 'rgba(255,255,255,0.85)';
    c.beginPath(); c.arc(p.x, p.y, rad * 0.82 * pulse, 0, Math.PI * 2); c.stroke();
    // Guide chevrons on the next ring.
    if (isNext && rad > 16) {
      c.fillStyle = '#fff3b0';
      for (const a of [0, Math.PI / 2, Math.PI, Math.PI * 1.5]) {
        const cx = p.x + Math.cos(a + this.t * 1.4) * rad * 1.18;
        const cy = p.y + Math.sin(a + this.t * 1.4) * rad * 1.18;
        c.beginPath(); c.arc(cx, cy, Math.max(2, rad * 0.07), 0, Math.PI * 2); c.fill();
      }
      const metres = Math.max(0, Math.round(r.dist - world.dist));
      c.font = `800 ${clamp(rad * 0.34, 13, 30)}px system-ui, sans-serif`;
      c.textAlign = 'center'; c.fillStyle = '#fff8d6';
      c.fillText(`${metres} m`, p.x, p.y - rad - 12);
    }
    c.restore();
  }

  pickup(world, p) {
    const c = this.ctx;
    const bob = Math.sin(this.t * 3 + p.dist * 0.05) * 2.2;
    const s = this.project(world, p.dist, p.x, p.alt + bob);
    const r = Math.max(3, 5.2 * s.k * 0.92);
    if (s.x < -80 || s.x > W + 80) return;
    c.save(); c.translate(s.x, s.y);
    if (p.kind === 'fish') {
      c.fillStyle = '#7fe7dc'; c.strokeStyle = '#0e5a6d'; c.lineWidth = Math.max(1, r * 0.1);
      c.beginPath(); c.ellipse(0, 0, r * 1.25, r * 0.62, 0, 0, Math.PI * 2); c.fill(); c.stroke();
      c.fillStyle = '#ffb703';
      c.beginPath(); c.moveTo(r * 1.1, 0); c.lineTo(r * 1.95, -r * 0.75); c.lineTo(r * 1.95, r * 0.75); c.closePath(); c.fill();
      c.fillStyle = '#123'; c.beginPath(); c.arc(-r * 0.55, -r * 0.12, r * 0.16, 0, Math.PI * 2); c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.8)';
      c.beginPath(); c.arc(r * 0.1, 0, r * 0.5, -1, 1); c.stroke();
    } else if (p.kind === 'star') {
      c.fillStyle = '#ffe45e'; c.strokeStyle = '#b8860b'; c.lineWidth = Math.max(1, r * 0.09);
      c.shadowColor = '#ffe45e'; c.shadowBlur = 14;
      c.beginPath();
      for (let i = 0; i < 10; i++) {
        const a = -Math.PI / 2 + i * Math.PI / 5, rr = i % 2 ? r * 0.48 : r * 1.15;
        const px = Math.cos(a) * rr, py = Math.sin(a) * rr;
        if (i === 0) c.moveTo(px, py); else c.lineTo(px, py);
      }
      c.closePath(); c.fill(); c.stroke();
    } else {
      const colors = { wing: '#c77dff', magnet: '#ff6b9d', shield: '#4cc9f0' };
      c.fillStyle = colors[p.upgrade]; c.strokeStyle = '#fff'; c.lineWidth = Math.max(1.4, r * 0.14);
      c.shadowColor = colors[p.upgrade]; c.shadowBlur = 16;
      c.beginPath(); c.arc(0, 0, r * 1.05, 0, Math.PI * 2); c.fill(); c.stroke();
      c.shadowBlur = 0; c.fillStyle = '#fff';
      c.font = `900 ${r * 1.15}px system-ui, sans-serif`; c.textAlign = 'center'; c.textBaseline = 'middle';
      c.fillText({ wing: 'W', magnet: 'M', shield: 'S' }[p.upgrade], 0, r * 0.06);
      c.textBaseline = 'alphabetic';
    }
    c.restore();
  }

  hazard(world, h) {
    const c = this.ctx;
    if (h.kind === 'chimney') {
      const base = this.project(world, h.dist, h.x, 0);
      const top = this.project(world, h.dist, h.x, 36);
      const wpx = Math.max(4, 7 * base.k * 0.92);
      c.fillStyle = '#7a3b3b'; c.fillRect(base.x - wpx / 2, top.y, wpx, base.y - top.y);
      c.fillStyle = '#9c4a42'; c.fillRect(base.x - wpx * 0.68, top.y - wpx * 0.22, wpx * 1.36, wpx * 0.3);
      c.fillStyle = 'rgba(240,240,245,0.55)';
      for (let i = 0; i < 3; i++) {
        const yy = top.y - wpx * (0.5 + i * 0.55) - (this.t * 14 + h.phase * 20) % (wpx * 0.5);
        c.beginPath(); c.arc(base.x + Math.sin(this.t + i) * wpx * 0.2, yy, wpx * (0.32 + i * 0.14), 0, Math.PI * 2); c.fill();
      }
      return;
    }
    const hx = h.kind === 'crow' ? h.x + Math.sin(world.time * 1.7 + h.phase) * 14 : h.x;
    const bob = h.kind === 'kite' ? Math.sin(this.t * 2.2 + h.phase) * 3 : Math.sin(this.t * 6 + h.phase) * 1.4;
    const p = this.project(world, h.dist, hx, h.alt + bob);
    const r = Math.max(3, 5.6 * p.k * 0.92);
    if (p.x < -90 || p.x > W + 90) return;
    c.save(); c.translate(p.x, p.y);
    if (h.kind === 'crow') {
      const flap = Math.sin(this.t * 11 + h.phase) * r * 0.75;
      c.fillStyle = '#191926';
      c.beginPath(); c.ellipse(0, 0, r * 1.05, r * 0.55, 0, 0, Math.PI * 2); c.fill();
      for (const sgn of [-1, 1]) {
        c.beginPath();
        c.moveTo(sgn * r * 0.3, 0);
        c.quadraticCurveTo(sgn * r * 1.7, -r * 0.5 - flap, sgn * r * 2.5, -flap * 0.4);
        c.quadraticCurveTo(sgn * r * 1.4, r * 0.35, sgn * r * 0.3, r * 0.3);
        c.closePath(); c.fill();
      }
      c.fillStyle = '#ffb703';
      c.beginPath(); c.moveTo(-r * 1.0, -r * 0.1); c.lineTo(-r * 1.65, r * 0.08); c.lineTo(-r * 1.0, r * 0.28); c.closePath(); c.fill();
      c.fillStyle = '#ff5964'; c.beginPath(); c.arc(-r * 0.72, -r * 0.2, r * 0.15, 0, Math.PI * 2); c.fill();
    } else { // kite
      c.rotate(Math.sin(this.t * 2 + h.phase) * 0.24);
      c.fillStyle = '#ff5964';
      c.beginPath(); c.moveTo(0, -r * 1.5); c.lineTo(r, 0); c.lineTo(0, r * 1.7); c.lineTo(-r, 0); c.closePath(); c.fill();
      c.fillStyle = '#ffe45e';
      c.beginPath(); c.moveTo(0, -r * 1.5); c.lineTo(r, 0); c.lineTo(0, 0); c.lineTo(-r, 0); c.closePath(); c.fill();
      c.strokeStyle = 'rgba(255,255,255,0.75)'; c.lineWidth = Math.max(1, r * 0.07);
      c.beginPath(); c.moveTo(0, r * 1.7);
      c.quadraticCurveTo(r * 0.7, r * 2.8, -r * 0.3, r * 4.1); c.stroke();
      c.fillStyle = '#4cc9f0';
      for (let i = 1; i <= 3; i++) c.fillRect(-r * 0.16 + Math.sin(i * 2 + this.t * 3) * r * 0.3, r * (1.7 + i * 0.75), r * 0.32, r * 0.2);
    }
    c.restore();
  }

  trail(world) {
    const c = this.ctx;
    if (world.trail.length < 3) return;
    c.strokeStyle = 'rgba(255,255,255,0.5)'; c.lineWidth = 3; c.setLineDash([2, 9]);
    c.beginPath();
    world.trail.filter((tp) => world.dist - tp.dist < 170).forEach((tp, i) => {
      const p = this.project(world, tp.dist, tp.x, tp.alt);
      if (i === 0) c.moveTo(p.x, p.y + 26); else c.lineTo(p.x, p.y + 26);
    });
    c.stroke(); c.setLineDash([]);
  }

  plane(world) {
    const c = this.ctx;
    const cx = W / 2 + world.bank * 46;
    const cy = 512 - world.pitch * 54 + Math.sin(this.t * 2.4) * 4;
    const roll = world.rollT > 0 ? (0.62 - world.rollT) / 0.62 * Math.PI * 2 * world.rollDir : 0;
    c.save(); c.translate(cx, cy); c.rotate(world.bank * 0.55 + roll);
    if (world.invuln > 0 && Math.floor(this.t * 12) % 2 === 0) c.globalAlpha = 0.45;
    // Shield bubble.
    if (world.shield) {
      c.strokeStyle = 'rgba(76,201,240,0.85)'; c.lineWidth = 3;
      c.shadowColor = '#4cc9f0'; c.shadowBlur = 18;
      c.beginPath(); c.arc(0, -6, 118, 0, Math.PI * 2); c.stroke(); c.shadowBlur = 0;
    }
    // Paper wings (chase view: big swept delta, folded centre keel).
    const wing = (sgn, shade, lift) => {
      c.fillStyle = shade; c.strokeStyle = '#8d99ae'; c.lineWidth = 2.4;
      c.beginPath();
      c.moveTo(0, -64);                       // nose
      c.lineTo(sgn * 168, 44 - lift);         // wingtip
      c.lineTo(sgn * 58, 30);                 // trailing edge
      c.lineTo(0, 58);                        // tail keel
      c.closePath(); c.fill(); c.stroke();
    };
    wing(-1, '#f8f9fa', world.bank * -26);
    wing(1, '#e9edf2', world.bank * 26);
    // Fold lines + painted stripes + paw print.
    c.strokeStyle = 'rgba(120,135,160,0.65)'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(0, -64); c.lineTo(0, 58); c.stroke();
    c.beginPath(); c.moveTo(0, -20); c.lineTo(-104, 36); c.moveTo(0, -20); c.lineTo(104, 36); c.stroke();
    c.fillStyle = '#ff8fab';
    c.beginPath(); c.moveTo(-150, 38); c.lineTo(-104, 40); c.lineTo(-58, 28); c.lineTo(-96, 18); c.closePath(); c.fill();
    c.beginPath(); c.moveTo(150, 38); c.lineTo(104, 40); c.lineTo(58, 28); c.lineTo(96, 18); c.closePath(); c.fill();
    // Mochi riding the keel: head, ears, scarf streaming behind.
    const scarfWave = Math.sin(this.t * 9) * 7;
    c.fillStyle = '#e63946';
    c.beginPath();
    c.moveTo(-16, 2); c.quadraticCurveTo(-58, 26 + scarfWave, -96, 52 + scarfWave);
    c.lineTo(-78, 66 + scarfWave); c.quadraticCurveTo(-44, 44, -8, 20); c.closePath(); c.fill();
    c.fillStyle = '#fff7ea'; c.strokeStyle = '#8d6e63'; c.lineWidth = 2.4;
    for (const sgn of [-1, 1]) { // ears
      c.beginPath();
      c.moveTo(sgn * 12, -38); c.lineTo(sgn * 30, -66); c.lineTo(sgn * 36, -34); c.closePath();
      c.fill(); c.stroke();
      c.fillStyle = '#ffb3c1';
      c.beginPath(); c.moveTo(sgn * 18, -40); c.lineTo(sgn * 28, -57); c.lineTo(sgn * 31, -38); c.closePath(); c.fill();
      c.fillStyle = '#fff7ea';
    }
    c.beginPath(); c.arc(0, -22, 31, 0, Math.PI * 2); c.fill(); c.stroke();
    c.fillStyle = '#f4a261'; // ginger patch
    c.beginPath(); c.arc(15, -38, 13, 0, Math.PI * 2); c.fill();
    c.strokeStyle = '#5d4037'; c.lineWidth = 2.6; c.lineCap = 'round';
    for (const sgn of [-1, 1]) { // happy closed eyes (back-of-head peek)
      c.beginPath(); c.arc(sgn * 13, -24, 6, Math.PI * 1.08, Math.PI * 1.92); c.stroke();
    }
    c.fillStyle = '#ff8fab'; c.beginPath(); c.arc(0, -13, 3.4, 0, Math.PI * 2); c.fill();
    c.strokeStyle = 'rgba(93,64,55,0.7)'; c.lineWidth = 1.8;
    for (const sgn of [-1, 1]) for (let i = 0; i < 3; i++) {
      c.beginPath(); c.moveTo(sgn * 20, -16 + i * 5); c.lineTo(sgn * 42, -20 + i * 7); c.stroke();
    }
    // Paws gripping the fold.
    c.fillStyle = '#fff7ea'; c.strokeStyle = '#8d6e63';
    for (const sgn of [-1, 1]) {
      c.beginPath(); c.ellipse(sgn * 34, 12, 13, 9, sgn * 0.4, 0, Math.PI * 2); c.fill(); c.stroke();
    }
    c.restore();
  }

  // --- HUD -----------------------------------------------------------------
  roundRect(x, y, w, h, r) {
    const c = this.ctx;
    c.beginPath();
    c.moveTo(x + r, y); c.arcTo(x + w, y, x + w, y + h, r); c.arcTo(x + w, y + h, x, y + h, r);
    c.arcTo(x, y + h, x, y, r); c.arcTo(x, y, x + w, y, r); c.closePath();
  }

  panel(x, y, w, h) {
    const c = this.ctx;
    c.fillStyle = 'rgba(9,11,28,0.66)'; this.roundRect(x, y, w, h, 14); c.fill();
    c.strokeStyle = 'rgba(255,228,94,0.5)'; c.lineWidth = 1.6; c.stroke();
  }

  gauge(cx, cy, r, frac, label, value, color) {
    const c = this.ctx;
    c.fillStyle = 'rgba(9,11,28,0.78)';
    c.beginPath(); c.arc(cx, cy, r, 0, Math.PI * 2); c.fill();
    c.strokeStyle = color; c.lineWidth = 3; c.stroke();
    for (let i = 0; i <= 10; i++) {
      const a = Math.PI * 0.75 + i / 10 * Math.PI * 1.5;
      c.strokeStyle = i >= 8 ? '#ff5964' : 'rgba(255,255,255,0.75)';
      c.lineWidth = i % 5 === 0 ? 3 : 1.6;
      c.beginPath();
      c.moveTo(cx + Math.cos(a) * (r - 9), cy + Math.sin(a) * (r - 9));
      c.lineTo(cx + Math.cos(a) * (r - 17), cy + Math.sin(a) * (r - 17));
      c.stroke();
    }
    const a = Math.PI * 0.75 + clamp(frac, 0, 1) * Math.PI * 1.5;
    c.strokeStyle = '#ffe45e'; c.lineWidth = 4; c.lineCap = 'round';
    c.shadowColor = '#ffe45e'; c.shadowBlur = 8;
    c.beginPath(); c.moveTo(cx, cy); c.lineTo(cx + Math.cos(a) * (r - 14), cy + Math.sin(a) * (r - 14)); c.stroke();
    c.shadowBlur = 0;
    c.fillStyle = '#fff'; c.beginPath(); c.arc(cx, cy, 5, 0, Math.PI * 2); c.fill();
    c.textAlign = 'center';
    c.fillStyle = '#ffe45e'; c.font = '900 25px system-ui, sans-serif';
    c.fillText(value, cx, cy + r * 0.52);
    c.fillStyle = 'rgba(255,255,255,0.85)'; c.font = '700 12px system-ui, sans-serif';
    c.fillText(label, cx, cy + r * 0.52 + 17);
  }

  hud(world, zone) {
    const c = this.ctx;
    if (world.phase === 'title') return;
    // Score / combo / zone (top-left).
    this.panel(18, 16, 300, 104);
    c.textAlign = 'left';
    c.fillStyle = '#ffe45e'; c.font = '900 34px system-ui, sans-serif';
    c.fillText(`${world.score}`, 36, 58);
    c.fillStyle = 'rgba(255,255,255,0.9)'; c.font = '700 15px system-ui, sans-serif';
    c.fillText(`SCORE   rings ${world.ringsHit}/${world.ringsTotal}   fish ${world.fish}   stars ${world.stars}`, 36, 84);
    c.fillStyle = world.combo >= 3 ? '#7fe7a8' : 'rgba(255,255,255,0.75)';
    c.font = '800 16px system-ui, sans-serif';
    c.fillText(world.combo > 0 ? `COMBO x${world.combo}` : zone.name, 36, 108);
    // Compass strip (top-centre): heading always lit.
    this.panel(W / 2 - 190, 16, 380, 58);
    c.textAlign = 'center';
    const hdg = ((Math.round(world.heading) % 360) + 360) % 360;
    c.fillStyle = '#ffe45e'; c.font = '900 26px system-ui, sans-serif';
    c.fillText(`HDG ${String(hdg).padStart(3, '0')}°`, W / 2, 44);
    c.font = '700 13px system-ui, sans-serif'; c.fillStyle = 'rgba(255,255,255,0.85)';
    const pts = ['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW'];
    for (let i = -3; i <= 3; i++) {
      const deg = ((hdg + i * 15) % 360 + 360) % 360;
      const label = deg % 45 === 0 ? pts[deg / 45] : `${deg}`;
      c.fillText(label, W / 2 + i * 52, 66);
    }
    c.fillStyle = '#ff5964';
    c.beginPath(); c.moveTo(W / 2 - 7, 18); c.lineTo(W / 2 + 7, 18); c.lineTo(W / 2, 30); c.closePath(); c.fill();
    // Route minimap (top-right).
    this.panel(W - 318, 16, 300, 104);
    c.fillStyle = 'rgba(255,255,255,0.9)'; c.font = '800 14px system-ui, sans-serif'; c.textAlign = 'left';
    c.fillText('ROUTE · city → harbour → storm → RWY', W - 300, 40);
    const mx = W - 300, mw = 264, my = 76;
    const zoneColors = ['#ffb36b', '#4cc9f0', '#8d99e8'];
    ZONES.forEach((z, i) => {
      c.fillStyle = zoneColors[i];
      c.fillRect(mx + mw * z.from / COURSE.runwayEnd, my - 7, mw * (z.to - z.from) / COURSE.runwayEnd, 14);
    });
    c.fillStyle = '#2c2f3a';
    c.fillRect(mx + mw * COURSE.length / COURSE.runwayEnd, my - 9, mw * (COURSE.runwayEnd - COURSE.length) / COURSE.runwayEnd, 18);
    for (const r of world.rings) {
      c.fillStyle = r.state === 'hit' ? '#7fe7a8' : r.state === 'missed' ? 'rgba(255,255,255,0.3)' : '#ffe45e';
      c.beginPath(); c.arc(mx + mw * r.dist / COURSE.runwayEnd, my - 18, 3, 0, Math.PI * 2); c.fill();
    }
    const px = mx + mw * clamp(world.dist, 0, COURSE.runwayEnd) / COURSE.runwayEnd;
    c.fillStyle = '#fff'; c.strokeStyle = '#e63946'; c.lineWidth = 2;
    c.beginPath(); c.moveTo(px + 9, my); c.lineTo(px - 7, my - 7); c.lineTo(px - 7, my + 7); c.closePath(); c.fill(); c.stroke();
    c.fillStyle = 'rgba(255,255,255,0.85)'; c.font = '700 13px system-ui, sans-serif';
    c.fillText(`${Math.round(world.dist)} m flown · ${Math.max(0, Math.round(COURSE.length - world.dist))} m to runway`, mx, 108);
    // Instruments (bottom-left): speed + altitude gauges, lit.
    this.gauge(96, H - 96, 76, world.speed / 90, 'SPEED kt', `${Math.round(world.speed * 1.94)}`, '#4cc9f0');
    this.gauge(258, H - 96, 76, world.alt / COURSE.maxAlt, 'ALTITUDE ft', `${Math.round(world.alt * 9.6)}`, '#7fe7a8');
    // Fuel / hull / upgrades (bottom-right).
    this.panel(W - 318, H - 138, 300, 120);
    c.textAlign = 'left'; c.fillStyle = 'rgba(255,255,255,0.92)';
    c.font = '800 15px system-ui, sans-serif';
    c.fillText('FUEL', W - 298, H - 106);
    c.fillStyle = 'rgba(255,255,255,0.18)'; this.roundRect(W - 298, H - 98, 260, 18, 9); c.fill();
    c.fillStyle = world.fuel < 24 ? '#ff5964' : '#ffb703';
    if (world.fuel > 0) { this.roundRect(W - 298, H - 98, 260 * world.fuel / 100, 18, 9); c.fill(); }
    c.fillStyle = '#fff'; c.font = '800 15px system-ui, sans-serif';
    c.fillText('HULL', W - 298, H - 56);
    for (let i = 0; i < COURSE.hull; i++) {
      c.fillStyle = i < world.hull ? '#ff6b9d' : 'rgba(255,255,255,0.22)';
      const hx = W - 238 + i * 34, hy = H - 62;
      c.beginPath();
      c.moveTo(hx, hy + 12);
      c.bezierCurveTo(hx - 13, hy - 2, hx - 6, hy - 14, hx, hy - 6);
      c.bezierCurveTo(hx + 6, hy - 14, hx + 13, hy - 2, hx, hy + 12);
      c.fill();
    }
    const ups = [world.wing && 'SWIFT WINGS', world.magnet && 'FISH MAGNET', world.shield && 'SHIELD'].filter(Boolean);
    c.fillStyle = '#c77dff'; c.font = '800 14px system-ui, sans-serif';
    c.fillText(ups.length ? ups.join(' · ') : 'grab W / M / S orbs for upgrades', W - 298, H - 30);
    // Controls hint (bottom-centre, small).
    c.textAlign = 'center'; c.fillStyle = 'rgba(255,255,255,0.72)';
    c.font = '600 14px system-ui, sans-serif';
    c.fillText('←→↑↓ / WASD steer · Shift boost · Ctrl slow · Space barrel roll · P pause · M mute', W / 2, H - 16);
    // Toast + score floaters.
    if (world.toastT > 0 && world.phase === 'play') {
      c.globalAlpha = clamp(world.toastT, 0, 1);
      c.font = '800 25px system-ui, sans-serif';
      const tw = c.measureText(world.toast).width + 44;
      c.fillStyle = 'rgba(9,11,28,0.72)'; this.roundRect(W / 2 - tw / 2, 148, tw, 46, 14); c.fill();
      c.fillStyle = '#fff3b0'; c.fillText(world.toast, W / 2, 179);
      c.globalAlpha = 1;
    }
    c.font = '900 24px system-ui, sans-serif';
    for (const f of world.floaters) {
      c.globalAlpha = 1 - f.t / 1.4;
      c.fillStyle = '#7fe7a8';
      c.fillText(f.text, W / 2 + f.x * 7, 430 - f.t * 64 + f.y * 3);
    }
    c.globalAlpha = 1;
    // Next-ring direction arrow at screen edge when ring is off-centre.
    const nr = world.nextRing;
    if (nr && world.phase === 'play') {
      const dx = nr.x - world.x, da = nr.alt - world.alt;
      if (Math.hypot(dx, da) > 16) {
        const a = Math.atan2(-da, dx);
        const ax = W / 2 + Math.cos(a) * 210, ay = 400 + Math.sin(a) * 130;
        c.save(); c.translate(ax, ay); c.rotate(a);
        c.fillStyle = 'rgba(255,228,94,0.92)';
        c.beginPath(); c.moveTo(20, 0); c.lineTo(-12, -11); c.lineTo(-5, 0); c.lineTo(-12, 11); c.closePath(); c.fill();
        c.restore();
      }
    }
  }

  title(world) {
    const c = this.ctx;
    c.fillStyle = 'rgba(8,9,26,0.42)'; c.fillRect(0, 0, W, H);
    c.textAlign = 'center';
    c.fillStyle = '#ffe45e'; c.font = '900 76px system-ui, sans-serif';
    c.shadowColor = 'rgba(0,0,0,0.55)'; c.shadowBlur = 16;
    c.fillText("Mochi's Paper Skies", W / 2, 128);
    c.shadowBlur = 0;
    c.fillStyle = '#fff'; c.font = '700 25px system-ui, sans-serif';
    c.fillText('One paper plane, one brave cat, three zones of sky — land on Runway 09.', W / 2, 170);
    this.panel(W / 2 - 430, 196, 860, 168);
    c.fillStyle = '#fff3b0'; c.font = '800 23px system-ui, sans-serif';
    c.fillText(`Thread ${world.ringsTotal} golden rings · catch flying fish for fuel · dodge crows, kites & chimneys`, W / 2, 238);
    c.fillStyle = 'rgba(255,255,255,0.94)'; c.font = '600 21px system-ui, sans-serif';
    c.fillText('Zone 1 Rooftop City → Zone 2 Lantern Harbor → Zone 3 Storm Clouds → rooftop runway', W / 2, 276);
    c.fillText('← → ↑ ↓ or WASD / mouse steer · Shift boost · Ctrl slow · Space barrel roll', W / 2, 312);
    c.fillText('Watch ALT · SPEED · HDG · FUEL — centre rings and combos multiply your score', W / 2, 344);
    const pulse = 1 + Math.sin(this.t * 4) * 0.03;
    c.save(); c.translate(W / 2, 628); c.scale(pulse, pulse);
    c.fillStyle = '#e63946'; this.roundRect(-210, -34, 420, 68, 34); c.fill();
    c.fillStyle = '#fff'; c.font = '900 30px system-ui, sans-serif';
    c.fillText('▶  Press ENTER to fly', 0, 11);
    c.restore();
  }

  paused() {
    const c = this.ctx;
    c.fillStyle = 'rgba(8,9,26,0.55)'; c.fillRect(0, 0, W, H);
    c.textAlign = 'center'; c.fillStyle = '#fff';
    c.font = '900 54px system-ui, sans-serif'; c.fillText('Paused', W / 2, 340);
    c.font = '700 23px system-ui, sans-serif';
    c.fillText('Press P to keep flying · M mute', W / 2, 388);
  }

  end(world) {
    const c = this.ctx, r = world.result;
    if (!r) return;
    c.fillStyle = 'rgba(8,9,26,0.52)'; c.fillRect(0, 0, W, H);
    this.panel(W / 2 - 380, 92, 760, 520);
    c.textAlign = 'center';
    c.fillStyle = r.won ? '#7fe7a8' : '#ff8fab';
    c.font = '900 56px system-ui, sans-serif';
    c.fillText(r.won ? 'Touchdown! 🐾' : 'Flight over', W / 2, 168);
    c.fillStyle = '#fff'; c.font = '700 24px system-ui, sans-serif';
    c.fillText(r.message, W / 2, 208);
    // Rank medallion.
    c.fillStyle = '#ffe45e'; c.strokeStyle = '#b8860b'; c.lineWidth = 5;
    c.shadowColor = '#ffe45e'; c.shadowBlur = 24;
    c.beginPath(); c.arc(W / 2, 300, 56, 0, Math.PI * 2); c.fill(); c.stroke();
    c.shadowBlur = 0; c.fillStyle = '#5c4300'; c.font = '900 64px system-ui, sans-serif';
    c.fillText(r.rank, W / 2, 324);
    c.fillStyle = 'rgba(255,255,255,0.8)'; c.font = '800 16px system-ui, sans-serif';
    c.fillText('PILOT RANK', W / 2, 382);
    const rows = [
      ['Score', `${r.score}`],
      ['Rings threaded', `${r.ringsHit} / ${r.ringsTotal}`],
      ['Flying fish · stars', `${r.fish} · ${r.stars}`],
      ['Best combo', `x${r.bestCombo}`],
      ['Hull left · flight time', `${r.hull} hearts · ${r.time.toFixed(0)} s`],
    ];
    c.font = '700 23px system-ui, sans-serif';
    rows.forEach(([k, v], i) => {
      const y = 418 + i * 33;
      c.textAlign = 'left'; c.fillStyle = 'rgba(255,255,255,0.82)'; c.fillText(k, W / 2 - 300, y);
      c.textAlign = 'right'; c.fillStyle = '#ffe45e'; c.fillText(v, W / 2 + 300, y);
    });
    c.textAlign = 'center'; c.fillStyle = '#fff'; c.font = '900 27px system-ui, sans-serif';
    c.fillText('Press ENTER to fly again', W / 2, 598);
  }
}
