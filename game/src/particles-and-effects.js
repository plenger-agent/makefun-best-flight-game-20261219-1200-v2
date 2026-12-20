// particles-and-effects.js — spray, dust, smoke, ring sparks, rain and confetti
// stamps. One pooled particle system with named emitters; particles are drawn as
// depth-sorted sprites through the same batch as the polygons so a dust cloud
// behind the wing stays behind the wing.

import { clamp, cssColor, hexColor, makeRng } from './math-and-rng.js';

const MAX_PARTICLES = 1400;

export class ParticleSystem {
  constructor(seed = 99) {
    this.particles = [];
    this.rng = makeRng(seed);
  }
  emit(kind, x, y, z, options = {}) {
    if (this.particles.length >= MAX_PARTICLES) this.particles.splice(0, 60);
    const rng = this.rng;
    const spread = options.spread ?? 1;
    this.particles.push({
      kind, x, y, z,
      vx: (options.vx ?? 0) + rng.range(-spread, spread),
      vy: (options.vy ?? 0) + rng.range(-spread * 0.5, spread * 0.5),
      vz: (options.vz ?? 0) + rng.range(-spread, spread),
      age: 0,
      life: options.life ?? rng.range(0.7, 1.6),
      size: options.size ?? rng.range(1.2, 2.6),
      grow: options.grow ?? 0,
      gravity: options.gravity ?? 0,
      drag: options.drag ?? 0.4,
      color: options.color || hexColor('#ffffff'),
      alpha: options.alpha ?? 0.8,
    });
  }
  burst(kind, centre, count, options = {}) {
    for (let i = 0; i < count; i++) {
      this.emit(kind, centre.x, centre.y, centre.z, options);
    }
  }
  // Named emitters — call sites read as what they are.
  ringSparks(centre) {
    this.burst('spark', centre, 46, {
      spread: 13, life: 0.9, size: 1.5, gravity: -4,
      color: hexColor('#ffd23c'), alpha: 0.95,
    });
    this.burst('spark', centre, 18, {
      spread: 7, life: 1.3, size: 2.2, color: hexColor('#fff3c4'), alpha: 0.9,
    });
  }
  landingDust(x, y, z, speed) {
    this.burst('dust', { x, y: y + 1, z }, Math.round(clamp(speed, 6, 30)), {
      spread: 6, vy: 2.5, life: 1.5, size: 3.2, grow: 5,
      color: hexColor('#d9c49a'), alpha: 0.5,
    });
  }
  waterSpray(x, y, z, speed) {
    this.burst('spray', { x, y: y + 0.5, z }, Math.round(clamp(speed * 1.2, 8, 42)), {
      spread: 8, vy: 6, life: 0.9, size: 2.0, gravity: -13,
      color: hexColor('#dff4ff'), alpha: 0.85,
    });
  }
  engineSmoke(plane, rate) {
    if (this.rng.next() > rate) return;
    this.emit('smoke', plane.x, plane.y + 0.4, plane.z, {
      vx: -Math.sin(plane.heading) * 6, vz: Math.cos(plane.heading) * 6,
      vy: 2.2, spread: 1.2, life: 2.4, size: 1.8, grow: 4.5,
      color: hexColor('#2e2a28'), alpha: 0.55,
    });
  }
  volcanoSmoke(vent, wind) {
    this.emit('smoke', vent.x + this.rng.range(-90, 90), vent.y, vent.z + this.rng.range(-90, 90), {
      vx: wind.x * 0.7, vz: wind.z * 0.7, vy: 17, spread: 3,
      life: 7, size: 42, grow: 26, color: hexColor('#4a423e'), alpha: 0.34,
    });
  }
  thermalMotes(column) {
    const angle = this.rng.range(0, Math.PI * 2);
    const radius = Math.sqrt(this.rng.next()) * column.radius * 0.55;
    this.emit('mote',
      column.x + Math.cos(angle) * radius,
      this.rng.range(60, 300),
      column.z + Math.sin(angle) * radius,
      { vy: 15, spread: 1.5, life: 4.5, size: 2.4, color: hexColor('#ffe9b8'), alpha: 0.5 });
  }
  parcelConfetti(centre) {
    const colors = ['#ffd23c', '#e8871e', '#7fe08a', '#8fd8ff', '#ff8ab0'];
    for (let i = 0; i < 60; i++) {
      this.emit('confetti', centre.x, centre.y + 3, centre.z, {
        spread: 9, vy: 11, life: 1.8, size: 1.6, gravity: -10,
        color: hexColor(colors[i % colors.length]), alpha: 0.95,
      });
    }
  }
  scrapeSparks(centre) {
    this.burst('spark', centre, 30, {
      spread: 15, vy: 5, life: 0.55, size: 1.3, gravity: -16,
      color: hexColor('#ffb84d'), alpha: 1,
    });
  }
  step(dt, wind) {
    const alive = [];
    for (const p of this.particles) {
      p.age += dt;
      if (p.age >= p.life) continue;
      const dragK = Math.exp(-p.drag * dt);
      p.vx = p.vx * dragK + wind.x * dt * 0.35;
      p.vz = p.vz * dragK + wind.z * dt * 0.35;
      p.vy += p.gravity * dt;
      p.x += p.vx * dt; p.y += p.vy * dt; p.z += p.vz * dt;
      p.size += p.grow * dt;
      alive.push(p);
    }
    this.particles = alive;
  }
  pushToBatch(batch) {
    for (const p of this.particles) {
      const fade = 1 - p.age / p.life;
      const alpha = p.alpha * clamp(fade * 1.6, 0, 1);
      const color = p.color;
      const kind = p.kind;
      batch.pushSprite({ x: p.x, y: p.y, z: p.z }, p.size, (ctx, screen, radius) => {
        if (radius < 0.4) return;
        ctx.save();
        if (kind === 'spark' || kind === 'confetti') {
          ctx.shadowColor = cssColor(color);
          ctx.shadowBlur = 8;
        }
        ctx.fillStyle = cssColor(color, alpha);
        ctx.beginPath();
        ctx.arc(screen.x, screen.y, Math.max(0.8, radius), 0, Math.PI * 2);
        ctx.fill();
        ctx.restore();
      }, 1);
    }
  }
  get count() { return this.particles.length; }
}

// Birds: three small flocks circling thermal tops and the harbour. Each bird is
// two triangles flapping — at distance, that is exactly what a bird is.
export function createBirdFlocks() {
  const rng = makeRng(4242);
  const flocks = [];
  const centres = [
    { x: -6800, y: 1500, z: -5200, r: 700 },
    { x: 300, y: 420, z: -500, r: 900 },
    { x: 5400, y: 560, z: 4200, r: 800 },
    { x: -9600, y: 260, z: 1400, r: 650 },
  ];
  for (const centre of centres) {
    const birds = [];
    for (let i = 0; i < 9; i++) {
      birds.push({ phase: rng.range(0, Math.PI * 2), radius: centre.r * rng.range(0.55, 1.15), height: rng.range(-50, 70), speed: rng.range(0.05, 0.085) });
    }
    flocks.push({ centre, birds });
  }
  return flocks;
}

export function pushBirds(batch, flocks, time, palette) {
  for (const flock of flocks) {
    for (const bird of flock.birds) {
      const a = bird.phase + time * bird.speed;
      const x = flock.centre.x + Math.cos(a) * bird.radius;
      const z = flock.centre.z + Math.sin(a) * bird.radius;
      const y = flock.centre.y + bird.height + Math.sin(time * 0.6 + bird.phase) * 14;
      const heading = a + Math.PI / 2;
      const flap = Math.sin(time * 9 + bird.phase * 7) * 0.85;
      const rx = Math.cos(heading), rz = Math.sin(heading);
      const fx = Math.sin(heading), fz = -Math.cos(heading);
      const body = { x, y, z };
      const nose = { x: x + fx * 2.6, y, z: z + fz * 2.6 };
      const tail = { x: x - fx * 2.2, y: y + 0.3, z: z - fz * 2.2 };
      for (const side of [-1, 1]) {
        const tip = { x: x + rx * side * 4.6, y: y + flap * 2.2, z: z + rz * side * 4.6 };
        batch.push([nose, tip, tail], [38, 36, 44], { alpha: 0.9 });
      }
      void body; void palette;
    }
  }
}
