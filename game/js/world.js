// Simulation: flight model, rings, pickups, hazards, landing, scoring.
import { COURSE, ZONES, zoneAt, buildCourse, clamp } from './data.js';

export class World {
  constructor(seed = 7) {
    this.seed = seed;
    this.reset();
  }

  reset() {
    const c = buildCourse(this.seed);
    this.rings = c.rings; this.pickups = c.pickups;
    this.hazards = c.hazards; this.scenery = c.scenery; this.clouds = c.clouds;
    this.phase = 'title'; // title | play | paused | end
    this.dist = 0; this.x = 0; this.alt = 52;
    this.vx = 0; this.vAlt = 0; this.bank = 0; this.pitch = 0;
    this.speed = COURSE.cruiseSpeed;
    this.heading = 90; // degrees, east along the route
    this.fuel = COURSE.startFuel;
    this.hull = COURSE.hull;
    this.score = 0; this.combo = 0; this.bestCombo = 0;
    this.ringsHit = 0; this.fish = 0; this.stars = 0;
    this.time = 0; this.rollT = 0; this.rollDir = 1;
    this.shield = false; this.magnet = false; this.wing = false;
    this.invuln = 0; this.shake = 0; this.gust = 0;
    this.zoneIndex = 0; this.toast = ''; this.toastT = 0;
    this.floaters = []; this.trail = [];
    this.result = null; this.landingGrade = '';
    this.mouseSteer = null;
  }

  start() {
    const keepSeed = this.seed;
    this.reset(); this.seed = keepSeed;
    const c = buildCourse(this.seed);
    this.rings = c.rings; this.pickups = c.pickups;
    this.hazards = c.hazards; this.scenery = c.scenery; this.clouds = c.clouds;
    this.phase = 'play';
    this.say('Zone 1 · Rooftop City — thread the golden rings!');
  }

  say(msg) { this.toast = msg; this.toastT = 3.2; }

  get zone() { return zoneAt(this.dist); }
  get ringsTotal() { return this.rings.length; }
  get nextRing() { return this.rings.find((r) => r.state === 'open') || null; }
  get onFinal() { return this.dist > COURSE.length - 650; }

  addScore(n, label, fx = 0, fy = 0) {
    this.score += n;
    this.floaters.push({ text: `+${n} ${label}`, x: fx, y: fy, t: 0 });
  }

  // input: {left,right,up,down,boost,slow,roll}
  step(dt, input, sfx) {
    if (this.phase !== 'play') return;
    this.time += dt;
    if (this.toastT > 0) this.toastT -= dt;
    if (this.invuln > 0) this.invuln -= dt;
    if (this.shake > 0) this.shake = Math.max(0, this.shake - dt * 2.2);

    // --- steering -------------------------------------------------------
    let steerX = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    let steerY = (input.up ? 1 : 0) - (input.down ? 1 : 0);
    if (this.mouseSteer) {
      steerX = clamp(this.mouseSteer.x, -1, 1);
      steerY = clamp(this.mouseSteer.y, -1, 1);
    }
    const agility = this.wing ? 1.35 : 1;
    this.vx += (steerX * 30 * agility - this.vx) * Math.min(1, dt * 4.5);
    this.vAlt += (steerY * 26 * agility - this.vAlt) * Math.min(1, dt * 4.5);
    this.bank += (steerX * 0.85 - this.bank) * Math.min(1, dt * 6);
    this.pitch += (steerY * 0.5 - this.pitch) * Math.min(1, dt * 6);

    // Storm gusts push the paper plane around in zone 3.
    const zi = ZONES.indexOf(this.zone);
    if (zi !== this.zoneIndex) {
      this.zoneIndex = zi;
      this.say(`${this.zone.name} — ${this.zone.blurb}`);
      if (sfx) sfx.zone();
    }
    this.gust = zi === 2 ? Math.sin(this.time * 0.9) * 9 + Math.sin(this.time * 2.3) * 4 : 0;

    // --- speed & fuel ---------------------------------------------------
    const target = input.boost && this.fuel > 0 ? COURSE.boostSpeed
      : input.slow ? COURSE.slowSpeed : COURSE.cruiseSpeed + (this.wing ? 6 : 0);
    this.speed += (target - this.speed) * Math.min(1, dt * 1.6);
    const drain = input.boost ? COURSE.boostDrain : COURSE.fuelDrain;
    this.fuel = Math.max(0, this.fuel - drain * dt);
    if (this.fuel <= 0) { // glide: paper plane sinks, speed bleeds off
      this.vAlt -= 14 * dt;
      this.speed = Math.max(18, this.speed - 6 * dt);
    }

    const prevDist = this.dist;
    this.dist += this.speed * dt;
    this.x = clamp(this.x + (this.vx + this.gust) * dt, -COURSE.trackHalfWidth, COURSE.trackHalfWidth);
    this.alt += this.vAlt * dt;
    this.heading = 90 + this.bank * 28;
    if (this.alt > COURSE.maxAlt) { this.alt = COURSE.maxAlt; this.vAlt = Math.min(0, this.vAlt); }

    // Barrel roll (Space): brief invulnerability, big style points near hazards.
    if (input.roll && this.rollT <= 0) {
      this.rollT = 0.62; this.rollDir = steerX < 0 ? -1 : 1;
      if (sfx) sfx.roll();
    }
    if (this.rollT > 0) this.rollT -= dt;

    // Paper trail breadcrumbs for the renderer.
    this.trail.push({ dist: this.dist, x: this.x, alt: this.alt });
    if (this.trail.length > 42) this.trail.shift();
    for (const f of this.floaters) f.t += dt;
    this.floaters = this.floaters.filter((f) => f.t < 1.4);

    this.checkRings(prevDist, sfx);
    this.checkPickups(prevDist, sfx);
    this.checkHazards(prevDist, sfx);
    this.checkGround(sfx);
  }

  crossed(prev, objDist) { return prev < objDist && this.dist >= objDist; }

  checkRings(prev, sfx) {
    for (const r of this.rings) {
      if (r.state !== 'open' || !this.crossed(prev, r.dist)) continue;
      const dx = this.x - r.x, da = this.alt - r.alt;
      const d = Math.hypot(dx, da);
      if (d <= r.r) {
        r.state = 'hit'; this.ringsHit++;
        this.combo++; this.bestCombo = Math.max(this.bestCombo, this.combo);
        const centre = d <= r.r * 0.38;
        const pts = (centre ? 150 : 100) * Math.min(5, 1 + Math.floor(this.combo / 3));
        this.addScore(pts, centre ? 'CENTRE RING!' : 'ring', dx, da);
        this.fuel = Math.min(100, this.fuel + 3);
        if (sfx) sfx.ring(this.combo);
        if (this.combo > 0 && this.combo % 5 === 0) this.say(`Combo x${this.combo} — Mochi is purring!`);
      } else {
        r.state = 'missed';
        if (this.combo >= 3) this.say('Ring missed — combo lost.');
        this.combo = 0;
        if (sfx) sfx.miss();
      }
    }
  }

  checkPickups(prev, sfx) {
    for (const p of this.pickups) {
      if (p.taken) continue;
      const reach = this.magnet ? 26 : 15;
      const near = Math.abs(this.dist - p.dist) < reach &&
        Math.hypot(this.x - p.x, this.alt - p.alt) < (this.magnet ? 17 : 11);
      if (!near) continue;
      p.taken = true;
      if (p.kind === 'fish') {
        this.fish++; this.fuel = Math.min(100, this.fuel + 14);
        this.addScore(40, 'flying fish +fuel', p.x - this.x, p.alt - this.alt);
        if (sfx) sfx.fish();
      } else if (p.kind === 'star') {
        this.stars++; this.addScore(90, 'star', p.x - this.x, p.alt - this.alt);
        if (sfx) sfx.star();
      } else {
        if (p.upgrade === 'shield') { this.shield = true; this.say('Shield up — one free bump!'); }
        if (p.upgrade === 'magnet') { this.magnet = true; this.say('Fish magnet fitted!'); }
        if (p.upgrade === 'wing') { this.wing = true; this.say('Swift wings — faster, sharper turns!'); }
        this.addScore(60, p.upgrade, p.x - this.x, p.alt - this.alt);
        if (sfx) sfx.upgrade();
      }
    }
  }

  checkHazards(prev, sfx) {
    for (const h of this.hazards) {
      if (h.passed || !this.crossed(prev, h.dist)) continue;
      h.passed = true;
      let hx = h.x;
      if (h.kind === 'crow') hx = h.x + Math.sin(this.time * 1.7 + h.phase) * 14;
      const hitAlt = h.kind === 'chimney' ? this.alt < 36 : Math.abs(this.alt - h.alt) < 9;
      const hit = Math.abs(this.x - hx) < 8 && hitAlt;
      if (!hit) {
        if (Math.abs(this.x - hx) < 15 && this.rollT > 0) {
          this.addScore(75, 'barrel-roll dodge!', hx - this.x, 6);
          if (sfx) sfx.dodge();
        }
        continue;
      }
      if (this.rollT > 0) { // rolled clean past it
        this.addScore(75, 'barrel-roll dodge!', hx - this.x, 6);
        if (sfx) sfx.dodge();
        continue;
      }
      if (this.invuln > 0) continue;
      if (this.shield) {
        this.shield = false; this.invuln = 1.6; this.shake = 0.6;
        this.say('Shield absorbed the bump!');
        if (sfx) sfx.bump();
        continue;
      }
      this.hull--; this.combo = 0; this.invuln = 1.6; this.shake = 1;
      this.say(h.kind === 'crow' ? 'A crow clipped the wing!'
        : h.kind === 'kite' ? 'Tangled in a kite string!' : 'Scraped a chimney!');
      if (sfx) sfx.hit();
      if (this.hull <= 0) this.finish(false, 'The paper plane came apart mid-sky.');
    }
  }

  checkGround(sfx) {
    if (this.phase !== 'play') return;
    const overRunway = this.dist >= COURSE.length && this.dist <= COURSE.runwayEnd;
    if (this.alt <= COURSE.minAlt) {
      if (overRunway && Math.abs(this.x) <= 16) {
        const gentle = this.vAlt > -13 && this.speed < 58;
        this.landingGrade = gentle && Math.abs(this.x) < 6 ? 'Purr-fect landing!'
          : gentle ? 'Smooth rooftop landing.' : 'Bumpy, but down in one piece.';
        this.addScore(gentle ? 500 : 250, 'landing');
        if (sfx) sfx.land();
        this.finish(true, this.landingGrade);
      } else if (this.dist > COURSE.runwayEnd) {
        this.finish(false, 'Overshot the runway into the harbour.');
      } else {
        this.finish(false, this.fuel <= 0
          ? 'Out of fuel — glided down onto the rooftops.'
          : 'Came down on the rooftops short of the runway.');
      }
    } else if (this.dist > COURSE.runwayEnd + 260) {
      this.finish(false, 'Flew past the runway and out to sea.');
    }
  }

  finish(won, message) {
    if (this.phase === 'end') return;
    this.phase = 'end';
    const ringShare = this.ringsTotal ? this.ringsHit / this.ringsTotal : 0;
    let rank = 'C';
    if (won && ringShare >= 0.72 && this.hull >= 2) rank = 'S';
    else if (won && ringShare >= 0.5) rank = 'A';
    else if (won || ringShare >= 0.45) rank = 'B';
    this.result = {
      won, message, rank,
      score: this.score, ringsHit: this.ringsHit, ringsTotal: this.ringsTotal,
      fish: this.fish, stars: this.stars, bestCombo: this.bestCombo,
      time: this.time, hull: this.hull,
    };
  }
}
