// software-3d-renderer.js — a hand-written polygon pipeline on Canvas 2D.
// No engine, no WebGL: world polygons are transformed into camera space, clipped
// against the near plane, projected, depth-sorted and filled back-to-front.
// It is fast enough for a heightfield archipelago because the terrain is drawn
// as a camera-centred grid and props are culled hard by distance. Writing the
// pipeline by hand is also what makes the look — flat facets, fog-blended,
// sun-shaded — unmistakably this game's own.

import { clamp, orientationBasis, cssColor, vecSub, vecDot } from './math-and-rng.js';

export class Camera {
  constructor(width, height) {
    this.width = width;
    this.height = height;
    this.focal = height * 0.92; // ~58 degree vertical field of view
    this.position = { x: 0, y: 300, z: 0 };
    this.heading = 0; this.pitch = 0; this.bank = 0;
    this.basis = orientationBasis(0, 0, 0);
    this.shake = 0;
    this.shakePhase = 0;
  }
  setPose(position, heading, pitch, bank) {
    this.position = position;
    this.heading = heading; this.pitch = pitch; this.bank = bank;
    this.basis = orientationBasis(heading, pitch, bank);
  }
  addShake(amount) { this.shake = Math.min(1, this.shake + amount); }
  // World point -> camera space {x right, y up, z forward}. Points with z below
  // the near plane are behind or beside the lens.
  toCameraSpace(point) {
    const rel = vecSub(point, this.position);
    return {
      x: vecDot(rel, this.basis.right),
      y: vecDot(rel, this.basis.up),
      z: vecDot(rel, this.basis.forward),
    };
  }
  project(camPoint) {
    const scale = this.focal / Math.max(0.1, camPoint.z);
    let sx = this.width / 2 + camPoint.x * scale;
    let sy = this.height / 2 - camPoint.y * scale;
    if (this.shake > 0.003) {
      sx += Math.sin(this.shakePhase * 47.3) * this.shake * 7;
      sy += Math.cos(this.shakePhase * 39.1) * this.shake * 6;
    }
    return { x: sx, y: sy, scale, depth: camPoint.z };
  }
  projectWorld(point) {
    const cam = this.toCameraSpace(point);
    if (cam.z < 0.5) return null;
    return { ...this.project(cam), camZ: cam.z };
  }
  stepShake(dt) {
    this.shakePhase += dt;
    this.shake = Math.max(0, this.shake - dt * 1.9);
  }
}

// Sutherland–Hodgman clip of a camera-space polygon against z >= near.
export function clipPolygonNear(points, near = 1.2) {
  const out = [];
  for (let i = 0; i < points.length; i++) {
    const current = points[i];
    const previous = points[(i + points.length - 1) % points.length];
    const currentIn = current.z >= near;
    const previousIn = previous.z >= near;
    if (currentIn !== previousIn) {
      const t = (near - previous.z) / (current.z - previous.z);
      out.push({
        x: previous.x + (current.x - previous.x) * t,
        y: previous.y + (current.y - previous.y) * t,
        z: near,
      });
    }
    if (currentIn) out.push(current);
  }
  return out;
}

// A batch of world-space polygons for one frame. The scene painter pushes
// thousands of these; flush() sorts far-to-near and fills them. Translucent
// polygons (thermal pillars, lighthouse beam, prop disc) sort in the same pass
// by depth, which reads correctly for this art style.
export class PolygonBatch {
  constructor(camera) {
    this.camera = camera;
    this.items = [];
    this.lines = [];
    this.sprites = [];
  }
  push(points, color, options = {}) {
    if (points.length < 3) return;
    const camPoints = points.map((p) => this.camera.toCameraSpace(p));
    const clipped = clipPolygonNear(camPoints, options.near ?? 1.2);
    if (clipped.length < 3) return;
    let depth = 0;
    for (const p of clipped) depth += p.z;
    depth /= clipped.length;
    if (options.maxDepth && depth > options.maxDepth) return;
    const screen = clipped.map((p) => this.camera.project(p));
    // Cheap off-screen rejection on the projected bounds.
    let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
    for (const s of screen) {
      if (s.x < minX) minX = s.x;
      if (s.x > maxX) maxX = s.x;
      if (s.y < minY) minY = s.y;
      if (s.y > maxY) maxY = s.y;
    }
    if (maxX < -80 || minX > this.camera.width + 80 || maxY < -80 || minY > this.camera.height + 80) return;
    this.items.push({
      screen, depth, color,
      alpha: options.alpha ?? 1,
      stroke: options.stroke || null,
      strokeWidth: options.strokeWidth || 1,
      glow: options.glow || 0,
      layer: options.layer || 0,
    });
  }
  pushLine(a, b, color, width = 1, alpha = 1) {
    const ca = this.camera.toCameraSpace(a);
    const cb = this.camera.toCameraSpace(b);
    if (ca.z < 1.2 && cb.z < 1.2) return;
    const clipped = clipPolygonNear([ca, cb, cb], 1.2);
    if (clipped.length < 2) return;
    this.lines.push({
      a: this.camera.project(clipped[0]),
      b: this.camera.project(clipped[1]),
      depth: (ca.z + cb.z) / 2, color, width, alpha,
    });
  }
  pushSprite(point, radiusWorld, draw, layer = 0) {
    const cam = this.camera.toCameraSpace(point);
    if (cam.z < 1.5) return;
    const screen = this.camera.project(cam);
    this.sprites.push({ screen, depth: cam.z, radius: radiusWorld * screen.scale, draw, layer });
  }
  flush(ctx) {
    const drawables = [];
    for (const item of this.items) drawables.push({ depth: item.depth, layer: item.layer, kind: 'poly', item });
    for (const line of this.lines) drawables.push({ depth: line.depth, layer: 1, kind: 'line', item: line });
    for (const sprite of this.sprites) drawables.push({ depth: sprite.depth, layer: sprite.layer, kind: 'sprite', item: sprite });
    drawables.sort((a, b) => (a.layer - b.layer) || (b.depth - a.depth));
    for (const drawable of drawables) {
      if (drawable.kind === 'poly') drawPolygon(ctx, drawable.item);
      else if (drawable.kind === 'line') drawLine(ctx, drawable.item);
      else drawable.item.draw(ctx, drawable.item.screen, drawable.item.radius, drawable.item.depth);
    }
    this.items.length = 0;
    this.lines.length = 0;
    this.sprites.length = 0;
  }
  get polygonCount() { return this.items.length; }
}

function drawPolygon(ctx, item) {
  const pts = item.screen;
  ctx.beginPath();
  ctx.moveTo(pts[0].x, pts[0].y);
  for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i].x, pts[i].y);
  ctx.closePath();
  if (item.glow > 0) {
    ctx.save();
    ctx.shadowColor = cssColor(item.color, 0.9);
    ctx.shadowBlur = item.glow;
    ctx.fillStyle = cssColor(item.color, item.alpha);
    ctx.fill();
    ctx.restore();
  } else {
    ctx.fillStyle = cssColor(item.color, item.alpha);
    ctx.fill();
  }
  if (item.stroke) {
    ctx.strokeStyle = cssColor(item.stroke, Math.min(1, item.alpha + 0.15));
    ctx.lineWidth = item.strokeWidth;
    ctx.stroke();
  }
}
function drawLine(ctx, item) {
  ctx.beginPath();
  ctx.moveTo(item.a.x, item.a.y);
  ctx.lineTo(item.b.x, item.b.y);
  ctx.strokeStyle = cssColor(item.color, item.alpha);
  ctx.lineWidth = item.width;
  ctx.lineCap = 'round';
  ctx.stroke();
}

// Face normal of a world polygon, for sun shading. Winding is not guaranteed by
// callers, so the normal is flipped to face up-ish / toward the camera side.
export function polygonNormal(points) {
  const a = points[0], b = points[1], c = points[2];
  const ux = b.x - a.x, uy = b.y - a.y, uz = b.z - a.z;
  const vx = c.x - a.x, vy = c.y - a.y, vz = c.z - a.z;
  let nx = uy * vz - uz * vy, ny = uz * vx - ux * vz, nz = ux * vy - uy * vx;
  const len = Math.hypot(nx, ny, nz) || 1;
  nx /= len; ny /= len; nz /= len;
  if (ny < -0.35) { nx = -nx; ny = -ny; nz = -nz; }
  return { x: nx, y: ny, z: nz };
}

export function quadPoints(cx, cy, cz, heading, halfLength, halfWidth) {
  const fx = Math.sin(heading), fz = -Math.cos(heading);
  const rx = Math.cos(heading), rz = Math.sin(heading);
  return [
    { x: cx - fx * halfLength - rx * halfWidth, y: cy, z: cz - fz * halfLength - rz * halfWidth },
    { x: cx - fx * halfLength + rx * halfWidth, y: cy, z: cz - fz * halfLength + rz * halfWidth },
    { x: cx + fx * halfLength + rx * halfWidth, y: cy, z: cz + fz * halfLength + rz * halfWidth },
    { x: cx + fx * halfLength - rx * halfWidth, y: cy, z: cz + fz * halfLength - rz * halfWidth },
  ];
}

// Axis-aligned-ish box with a heading: houses, towers, hangars, crates. Only the
// faces that can face the camera are emitted; shading comes from the caller.
export function boxPolygons(cx, groundY, cz, w, h, d, heading) {
  const fx = Math.sin(heading), fz = -Math.cos(heading);
  const rx = Math.cos(heading), rz = Math.sin(heading);
  const corner = (along, across, up) => ({
    x: cx + fx * along + rx * across,
    y: groundY + up,
    z: cz + fz * along + rz * across,
  });
  const hw = d / 2, hd = w / 2;
  return [
    { face: 'front', points: [corner(hw, -hd, 0), corner(hw, hd, 0), corner(hw, hd, h), corner(hw, -hd, h)] },
    { face: 'back', points: [corner(-hw, hd, 0), corner(-hw, -hd, 0), corner(-hw, -hd, h), corner(-hw, hd, h)] },
    { face: 'right', points: [corner(hw, hd, 0), corner(-hw, hd, 0), corner(-hw, hd, h), corner(hw, hd, h)] },
    { face: 'left', points: [corner(-hw, -hd, 0), corner(hw, -hd, 0), corner(hw, -hd, h), corner(-hw, -hd, h)] },
    { face: 'roof', points: [corner(-hw, -hd, h), corner(-hw, hd, h), corner(hw, hd, h), corner(hw, -hd, h)] },
  ];
}

export function circlePoints(centre, heading, radius, segments = 28, tilt = 0) {
  const rx = Math.cos(heading), rz = Math.sin(heading);
  const points = [];
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const across = Math.cos(a) * radius;
    const up = Math.sin(a) * radius;
    points.push({
      x: centre.x + rx * across,
      y: centre.y + up * Math.cos(tilt),
      z: centre.z + rz * across + up * Math.sin(tilt) * 0.2,
    });
  }
  return points;
}

export function clampScreenPoint(point, width, height, margin = 46) {
  return {
    x: clamp(point.x, margin, width - margin),
    y: clamp(point.y, margin, height - margin),
    clamped: point.x < margin || point.x > width - margin || point.y < margin || point.y > height - margin,
  };
}
