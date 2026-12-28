// The head. Sculpted in centimetres with the eye line at y = 0 and the face looking along +z.
import * as THREE from 'three';
import { smin, smax, ball, ell, cone, clamp, lerp, sstep, mesh, rng } from './sdf.js';
import { skinMaterial, patch } from './materials.js';

export const EYE = { x: 3.12, y: 0, z: 6.98, r: 1.42 };
const LID = 1.6;

// eye opening: upper and lower lid curves, u = distance from eye centre toward the ear
const eyeBase = (u) => 0.13 * u;
export const lidUp = (u) => { const t = Math.abs((u + 0.12) / 1.6); return eyeBase(u) + 0.68 * (1 - Math.pow(t, 2.3)); };
export const lidLo = (u) => { const t = Math.abs((u - 0.08) / 1.6); return eyeBase(u) - 0.52 * (1 - Math.pow(t, 2.2)); };
// line between the lips, corners lifted into a small smile
export const mouthY = (x) => { const a = Math.abs(x); return -6.42 + 0.14 * Math.exp(-(a * a) / 0.08) * -0.6 + 0.05 * Math.exp(-Math.pow((a - 0.75) / 0.5, 2)) + 0.36 * Math.pow(a / 2.3, 2.6); };

export function headSDF(x, y, z) {
  const ax = Math.abs(x);
  let d = ell(ax, y, z, 0, 3.0, -0.9, 7.15, 8.5, 8.9);
  d = smin(d, ell(ax, y, z, 0, 3.0, 2.9, 6.3, 5.7, 6.1), 2.0);
  d = smin(d, ell(ax, y, z, 0, -2.4, 2.9, 5.45, 6.0, 5.75), 2.0);
  d = smin(d, cone(ax, y, z, 4.1, -5.0, 1.2, 0.8, -8.75, 6.7, 1.35, 1.35), 2.4);
  d = smin(d, ell(ax, y, z, 0, -6.0, 5.2, 3.3, 3.2, 4.15), 1.8);
  d = smin(d, ball(ax, y, z, 0.25, -8.85, 7.6, 1.22), 1.3);
  d = smin(d, ell(ax, y, z, 4.1, -1.95, 4.8, 1.8, 1.4, 2.5), 2.0);
  d = smin(d, ell(ax, y, z, 3.0, -3.7, 5.75, 2.1, 2.2, 2.2), 1.9);
  d = smin(d, cone(ax, y, z, 1.3, 2.0, 8.15, 4.5, 2.3, 6.5, 0.72, 0.6), 1.3);
  // eye sockets
  d = smax(d, -ell(ax, y, z, 2.95, 0.25, 9.7, 2.15, 1.35, 1.85), 1.3);
  // neck
  d = smin(d, cone(ax, y, z, 0, -6.5, -1.9, 0, -19, -2.9, 3.95, 3.95), 2.2);
  d = smin(d, cone(ax, y, z, 3.7, -7.0, -1.6, 1.0, -18, 0.2, 0.85, 0.7), 2.2);
  // nose
  d = smin(d, ell(ax, y, z, 0, -2.9, 8.3, 1.05, 1.5, 1.5), 0.7);
  d = smin(d, cone(ax, y, z, 0, 1.3, 8.35, 0, -2.6, 9.85, 0.5, 0.6), 1.15);
  d = smin(d, ball(ax, y, z, 0, -2.95, 10.0, 0.72), 0.7);
  d = smin(d, ell(ax, y, z, 0.74, -3.38, 9.2, 0.48, 0.48, 0.9), 0.5);
  d = smin(d, cone(ax, y, z, 0, -3.4, 10.1, 0, -3.9, 9.2, 0.34, 0.4), 0.3);
  d = smax(d, -ell(ax, y, z, 0.42, -3.86, 9.6, 0.20, 0.20, 0.36), 0.18);
  // lips
  const fz = z - (9.72 - 0.21 * ax * ax);
  if (z > 5 && y < -4 && y > -9) {
    d = smin(d, cone(ax, y, z, 0.40, -6.02, 9.45, 1.75, -6.22, 8.55, 0.40, 0.16), 0.55);
    d = smin(d, ball(ax, y, z, 0, -6.13, 9.62, 0.38), 0.3);
    d = smin(d, cone(ax, y, z, 0.35, -6.84, 9.32, 1.45, -6.62, 8.6, 0.46, 0.2), 0.5);
    const my = mouthY(ax), near = Math.exp(-Math.pow(fz / 1.6, 2));
    d += 0.17 * Math.exp(-Math.pow((y - my) / 0.13, 2)) * sstep(2.45, 1.7, ax) * near;
    d += 0.16 * Math.exp(-(Math.pow(ax - 2.35, 2) + Math.pow(y + 6.05, 2)) / 0.12);
    d += 0.09 * Math.exp(-Math.pow(ax / 0.26, 2)) * sstep(-5.75, -5.3, y) * sstep(-4.2, -4.7, y);
    d += 0.16 * Math.exp(-Math.pow((y + 7.72) / 0.42, 2) - Math.pow(ax / 1.5, 2));
  }
  // eyelids wrap the eyeball, then the opening is cut
  if (ax > 0.8 && ax < 5.6 && Math.abs(y) < 2.6 && z > 5) {
    const u = ax - EYE.x;
    d = smin(d, ball(ax, y, z, EYE.x, EYE.y, EYE.z, LID), 0.55);
    const up = lidUp(u), cr = up + 0.40 + 0.05 * u;
    const m = sstep(1.85, 1.1, Math.abs(u)) * sstep(6.6, 7.4, z);
    d += 0.13 * Math.exp(-Math.pow((y - cr) / 0.12, 2)) * m;
    d += 0.05 * Math.exp(-Math.pow((y - lidLo(u) + 0.5) / 0.14, 2)) * m;
    const o = Math.max(y - up, lidLo(u) - y) * 0.86;
    d = smax(d, -Math.max(o, EYE.z - 0.3 - z), 0.13);
  }
  return d;
}

// Painted make-up and skin detail, projected from the front. Canvas spans x -9..9 cm, y -13..11 cm.
export function facePaint(size = 2048) {
  const W = size, H = Math.round((size * 24) / 18), s = W / 18, c = document.createElement('canvas');
  c.width = W; c.height = H;
  const g = c.getContext('2d'), R = rng(77);
  const X = (x) => (x + 9) * s, Y = (y) => (11 - y) * s;
  // neutral = no change; colours multiply the base skin (value * 2)
  g.fillStyle = '#808080'; g.fillRect(0, 0, W, H);
  const soft = (x, y, rx, ry, col, a, rot = 0) => {
    for (const q of [-1, 1]) {
      g.save(); g.translate(X(x * q), Y(y)); g.rotate(-rot * q); g.scale(rx * s, ry * s);
      const G = g.createRadialGradient(0, 0, 0, 0, 0, 1);
      for (let i = 0; i <= 8; i++) { const t = i / 8; G.addColorStop(t, `rgba(${col},${a * Math.pow(1 - t * t, 1.6)})`); }
      g.fillStyle = G; g.beginPath(); g.arc(0, 0, 1, 0, 7); g.fill(); g.restore();
      if (x === 0) break;
    }
  };
  // warmth: cheeks, nose, chin
  soft(4.1, -2.7, 2.9, 1.9, '156,96,92', 0.5, 0.35);
  soft(0, -3.1, 1.3, 1.2, '152,98,92', 0.5);
  soft(0, -9, 1.8, 1.2, '146,108,102', 0.4);
  // contour under the cheekbone and along the forehead
  soft(5.0, -4.6, 2.3, 1.1, '118,106,101', 0.3, 0.6);
  // freckles
  for (let i = 0; i < 260; i++) {
    const a = R() * 6.283, r = Math.sqrt(R()), q = R() < 0.5 ? -1 : 1, mid = R() < 0.3;
    const x = mid ? (R() - 0.5) * 2.4 : q * (3.1 + Math.cos(a) * r * 2.3), y = (mid ? -1.6 : -2.2) + Math.sin(a) * r * 1.2;
    g.fillStyle = `rgba(104,66,48,${0.10 + R() * 0.24})`; g.beginPath(); g.ellipse(X(x), Y(y), s * (0.03 + R() * 0.045), s * (0.03 + R() * 0.035), 0, 0, 7); g.fill();
  }
  // eye shadow, warm copper into the crease
  soft(3.25, 0.95, 2.15, 1.0, '112,70,58', 0.85, 0.12);
  soft(4.2, 0.75, 1.3, 0.75, '84,46,40', 0.75, 0.35);
  soft(3.0, -0.75, 1.7, 0.4, '118,80,72', 0.5);
  for (const q of [-1, 1]) {
    // liner with a small wing, following the real lid curve
    const line = (f, w0, w1, a, uA, uB) => {
      g.fillStyle = `rgba(16,9,8,${a})`; g.beginPath();
      for (let i = 0; i <= 40; i++) { const u = lerp(uA, uB, i / 40); g.lineTo(X(q * (EYE.x + u)), Y(f(u) - 0.10)); }
      for (let i = 40; i >= 0; i--) { const u = lerp(uA, uB, i / 40); g.lineTo(X(q * (EYE.x + u)), Y(f(u) + lerp(w0, w1, i / 40))); }
      g.fill();
    };
    line((u) => Math.max(lidUp(u), eyeBase(u) + 0.0), 0.05, 0.17, 0.95, -1.5, 1.38);
    g.fillStyle = 'rgba(16,9,8,.93)'; g.beginPath(); g.moveTo(X(q * (EYE.x + 1.05)), Y(lidUp(1.05) + 0.16)); g.quadraticCurveTo(X(q * (EYE.x + 1.6)), Y(0.34), X(q * (EYE.x + 2.15)), Y(0.72)); g.quadraticCurveTo(X(q * (EYE.x + 1.6)), Y(0.18), X(q * (EYE.x + 1.2)), Y(0.05)); g.fill();
    g.save(); g.filter = `blur(${s * 0.05}px)`;
    g.fillStyle = 'rgba(34,18,16,.6)'; g.beginPath();
    for (let i = 0; i <= 30; i++) { const u = lerp(-0.6, 1.45, i / 30); g.lineTo(X(q * (EYE.x + u)), Y(lidLo(u) + 0.08)); }
    for (let i = 30; i >= 0; i--) { const u = lerp(-0.6, 1.45, i / 30); g.lineTo(X(q * (EYE.x + u)), Y(lidLo(u) - 0.10)); }
    g.fill(); g.restore();
    // brows: a soft base then individual hairs
    const by = (t) => 2.05 + 0.75 * Math.sin(Math.min(1, t / 0.68) * 1.5) - (t > 0.68 ? Math.pow((t - 0.68) / 0.32, 1.5) * 0.62 : 0), bx = (t) => 1.25 + t * 4.15, bw = (t) => (0.34 * Math.pow(1 - t, 0.5) + 0.05) * sstep(-0.12, 0.12, t);
    g.save(); g.filter = `blur(${s * 0.10}px)`; g.fillStyle = 'rgba(40,20,13,.78)'; g.beginPath();
    for (let i = 0; i <= 30; i++) g.lineTo(X(q * bx(i / 30)), Y(by(i / 30) + bw(i / 30)));
    for (let i = 30; i >= 0; i--) g.lineTo(X(q * bx(i / 30)), Y(by(i / 30) - bw(i / 30)));
    g.fill(); g.restore();
    for (let i = 0; i < 420; i++) {
      const t = R(), v = (R() * 2 - 1) * 0.95, x = bx(t), y = by(t) + v * bw(t), L = lerp(0.55, 0.36, t), an = lerp(1.25, 0.12, Math.pow(t, 0.6)) - v * 0.45 - (t > 0.7 ? 0.35 : 0);
      g.strokeStyle = `rgba(${30 + R() * 26},${14 + R() * 12},${9 + R() * 8},${0.55 + R() * 0.35})`; g.lineWidth = s * (0.028 + R() * 0.02); g.lineCap = 'round';
      g.beginPath(); g.moveTo(X(q * x), Y(y)); g.quadraticCurveTo(X(q * (x + Math.cos(an) * L * 0.5)), Y(y + Math.sin(an) * L * 0.6), X(q * (x + Math.cos(an) * L)), Y(y + Math.sin(an) * L * 0.85)); g.stroke();
    }
  }
  // lips
  const upper = (x) => { const a = Math.abs(x); return mouthY(x) + (0.60 + 0.12 * Math.exp(-Math.pow((a - 0.52) / 0.3, 2)) - 0.10 * Math.exp(-(a * a) / 0.04)) * Math.pow(Math.max(0, 1 - Math.pow(a / 2.32, 2.1)), 0.72); };
  const lower = (x) => { const a = Math.abs(x); return mouthY(x) - 0.92 * Math.pow(Math.max(0, 1 - Math.pow(a / 2.22, 2.2)), 0.72); };
  const lip = (grow) => { g.beginPath(); for (let i = 0; i <= 80; i++) { const x = lerp(-2.3, 2.3, i / 80); g.lineTo(X(x), Y(upper(x) + grow)); } for (let i = 80; i >= 0; i--) { const x = lerp(-2.3, 2.3, i / 80); g.lineTo(X(x), Y(lower(x) - grow)); } g.closePath(); };
  g.save(); g.filter = `blur(${s * 0.045}px)`; lip(0.0); g.fillStyle = 'rgb(104,40,44)'; g.fill(); g.restore();
  g.save(); lip(-0.05); g.clip();
  for (let i = 0; i < 240; i++) { const x = (R() * 2 - 1) * 2.4; g.strokeStyle = R() < 0.5 ? 'rgba(70,14,20,.07)' : 'rgba(170,70,72,.07)'; g.lineWidth = s * 0.03; g.beginPath(); g.moveTo(X(x), Y(mouthY(x) + 0.6)); g.lineTo(X(x * 1.05), Y(mouthY(x) - 0.95)); g.stroke(); }
  g.filter = `blur(${s * 0.12}px)`; g.fillStyle = 'rgba(190,96,96,.45)'; g.beginPath(); g.ellipse(X(0), Y(-6.95), s * 1.0, s * 0.2, 0, 0, 7); g.fill(); g.restore();
  g.save(); g.filter = `blur(${s * 0.03}px)`; g.strokeStyle = 'rgba(38,8,10,.85)'; g.lineWidth = s * 0.09; g.beginPath(); for (let i = 0; i <= 60; i++) { const x = lerp(-2.34, 2.34, i / 60); g.lineTo(X(x), Y(mouthY(x))); } g.stroke(); g.restore();
  // nostrils
  soft(0.43, -3.95, 0.3, 0.2, '26,10,8', 0.8);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.NoColorSpace; t.anisotropy = 8;
  return t;
}

function irisTexture() {
  const S = 1024, c = document.createElement('canvas'); c.width = c.height = S;
  const g = c.getContext('2d'), R = rng(5), k = S / 2 / 1.0; // canvas spans the front of a unit sphere
  g.fillStyle = '#e9e2dc'; g.fillRect(0, 0, S, S);
  let G = g.createRadialGradient(S / 2, S / 2, k * 0.45, S / 2, S / 2, k); G.addColorStop(0, 'rgba(214,150,136,0)'); G.addColorStop(1, 'rgba(196,110,98,.75)'); g.fillStyle = G; g.fillRect(0, 0, S, S);
  for (let i = 0; i < 40; i++) { let a = R() * 6.28, r = k * 0.98; g.strokeStyle = `rgba(190,70,60,${0.08 + R() * 0.16})`; g.lineWidth = 1 + R(); g.beginPath(); g.moveTo(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r); while (r > k * 0.62) { r -= 14; a += (R() - 0.5) * 0.08; g.lineTo(S / 2 + Math.cos(a) * r, S / 2 + Math.sin(a) * r); } g.stroke(); }
  const ir = k * 0.50;
  g.save(); g.translate(S / 2, S / 2);
  g.filter = 'blur(5px)'; g.fillStyle = '#10201c'; g.beginPath(); g.arc(0, 0, ir * 1.03, 0, 7); g.fill(); g.filter = 'none';
  G = g.createRadialGradient(0, 0, ir * 0.3, 0, 0, ir); G.addColorStop(0, '#a08a3c'); G.addColorStop(0.28, '#6f9a58'); G.addColorStop(0.7, '#3f8a68'); G.addColorStop(0.92, '#1c4a40'); G.addColorStop(1, '#0c1f1c');
  g.fillStyle = G; g.beginPath(); g.arc(0, 0, ir * 0.97, 0, 7); g.fill();
  for (let i = 0; i < 620; i++) { const a = R() * 6.283, r0 = ir * (0.36 + R() * 0.1), r1 = ir * (0.55 + R() * 0.38), w = (R() - 0.5) * 0.09; g.strokeStyle = R() < 0.62 ? `rgba(${190 + R() * 50},${225},${150 + R() * 40},${0.10 + R() * 0.22})` : `rgba(8,40,30,${0.12 + R() * 0.25})`; g.lineWidth = 1 + R() * 2; g.beginPath(); g.moveTo(Math.cos(a) * r0, Math.sin(a) * r0); g.quadraticCurveTo(Math.cos(a + w) * (r0 + r1) / 2, Math.sin(a + w) * (r0 + r1) / 2, Math.cos(a) * r1, Math.sin(a) * r1); g.stroke(); }
  G = g.createLinearGradient(0, -ir, 0, ir); G.addColorStop(0, 'rgba(0,0,0,.62)'); G.addColorStop(0.45, 'rgba(0,0,0,.05)'); G.addColorStop(1, 'rgba(200,255,200,.20)'); g.fillStyle = G; g.beginPath(); g.arc(0, 0, ir, 0, 7); g.fill();
  g.filter = 'blur(2px)'; g.fillStyle = '#040505'; g.beginPath(); g.arc(0, 0, ir * 0.40, 0, 7); g.fill();
  g.restore();
  // shade cast by the upper lid
  G = g.createLinearGradient(0, S * 0.18, 0, S * 0.52); G.addColorStop(0, 'rgba(50,20,16,.75)'); G.addColorStop(1, 'rgba(50,20,16,0)'); g.fillStyle = G; g.fillRect(0, 0, S, S);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 8; return t;
}

// A flattened, tapering ribbon of hair along sampled points (used for lashes)
function lashGeometry(upper) {
  const R = rng(upper ? 11 : 12), pos = [], idx = [], n = upper ? 74 : 36, seg = 6;
  for (let i = 0; i < n; i++) {
    const t = (i + R() * 0.6) / n, u = lerp(upper ? -1.25 : -0.7, upper ? 1.42 : 1.3, t), y = (upper ? lidUp(u) : lidLo(u)), rr = LID + 0.02;
    const z = Math.sqrt(Math.max(0.05, rr * rr - u * u - y * y));
    const L = (upper ? lerp(0.34, 0.86, Math.pow(t, 0.8)) : lerp(0.16, 0.30, t)) * (0.8 + R() * 0.35), side = lerp(-0.38, 0.95, t) + (R() - 0.5) * 0.25;
    const w = upper ? 0.030 : 0.017, base = pos.length / 3;
    for (let s = 0; s <= seg; s++) {
      const q = s / seg, fwd = L * (upper ? 0.85 : 0.6) * Math.sin(q * 1.35), lift = upper ? L * (-0.18 * q + 0.95 * q * q) : -L * (0.35 * q + 0.35 * q * q);
      const px = u + side * L * 0.55 * q, py = y + lift + (upper ? 0.0 : 0.02), pz = z + fwd * 0.75, ww = w * (1 - q * 0.92);
      pos.push(px - ww, py, pz, px + ww, py, pz, px, py + ww * 1.2, pz);
      if (s) for (const [a, b] of [[0, 1], [1, 2], [2, 0]]) { const p = base + (s - 1) * 3, r = base + s * 3; idx.push(p + a, p + b, r + a, p + b, r + b, r + a); }
    }
  }
  const G = new THREE.BufferGeometry(); G.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3)); G.setIndex(idx); G.computeVertexNormals(); return G;
}

export function buildHead({ h = 0.19 } = {}) {
  const group = new THREE.Group();
  const geo = mesh(headSDF, [-8.5, -19, -10.5, 8.5, 12.2, 12.2], h, { aoRadius: 2.6, eps: 0.05 });
  const paint = facePaint();
  const mat = skinMaterial({
    scale: '1.', pore: '.0000085',
    uniforms: { paint: { value: paint } },
    fPars: 'uniform sampler2D paint;vec3 gPaint;float gLip;',
    fColor: /* glsl */`
      float fr=smoothstep(.02,.30,vBN.z)*smoothstep(2.,4.,vB.z);
      gPaint=mix(vec3(.5),texture2D(paint,vec2((vB.x+9.)/18.,(vB.y+13.)/24.)).rgb,fr);
      gLip=0.;
      { float a=abs(vB.x); float my=-6.42+.36*pow(a/2.3,2.6); float e=sqrt(max(0.,1.-pow(min(a/2.3,1.),2.2)));
        gLip=smoothstep(.0,.12,(vB.y-(my-.9*e)))*smoothstep(.0,.12,((my+.66*e)-vB.y))*step(7.,vB.z); }
      skin*=pow(gPaint*2.,vec3(1.25));
      // the scalp and nape sink into shadow under the hair
      skin*=mix(vec3(.30,.14,.09),vec3(1.),smoothstep(-2.5,1.,vB.z+smoothstep(-7.,-10.,vB.y)*8.));`,
    fRough: 'roughnessFactor=mix(roughnessFactor,.27,gLip);roughnessFactor*=mix(1.,.84,smoothstep(1.8,0.,abs(vB.x))*step(-5.,vB.y));',
  });
  const face = new THREE.Mesh(geo, mat); face.castShadow = face.receiveShadow = true; group.add(face);

  const iris = irisTexture(), eyes = [];
  const eyeMat = patch(new THREE.MeshPhysicalMaterial({ map: iris, roughness: 0.32, clearcoat: 1, clearcoatRoughness: 0.03, envMapIntensity: 1.1 }), {});
  const eg = new THREE.SphereGeometry(1, 48, 32); eg.rotateX(Math.PI / 2);
  { const p = eg.attributes.position, uv = eg.attributes.uv; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i), z = p.getZ(i); uv.setXY(i, z > 0 ? 0.5 + x * 0.5 : 0.01, z > 0 ? 0.5 + y * 0.5 : 0.01); const r = Math.hypot(x, y), b = z > 0 ? 0.075 * Math.max(0, 1 - Math.pow(r / 0.52, 2)) : 0; p.setXYZ(i, x * (1 + b), y * (1 + b), z * (1 + b)); } eg.computeVertexNormals(); }
  const lashMat = new THREE.MeshStandardMaterial({ color: 0x0c0706, roughness: 0.55, side: THREE.DoubleSide });
  const lidGeo = new THREE.SphereGeometry(1.515, 40, 20, 0, Math.PI * 2, 0, Math.PI * 0.40); // cap around +y
  const lidMat = skinMaterial({ pore: '.000004', fColor: 'skin*=vec3(.86,.68,.64);' });
  lidGeo.setAttribute('aoBake', new THREE.Float32BufferAttribute(new Float32Array(lidGeo.attributes.position.count).fill(1), 1));
  const upL = lashGeometry(true), loL = lashGeometry(false);
  for (const q of [1, -1]) {
    const e = new THREE.Group(); e.position.set(q * EYE.x, EYE.y, EYE.z); group.add(e);
    const b = new THREE.Mesh(eg, eyeMat); b.scale.setScalar(EYE.r); b.receiveShadow = true; e.add(b);
    const lid = new THREE.Group(); e.add(lid);
    const cap = new THREE.Mesh(lidGeo, lidMat); lid.add(cap);
    const l = new THREE.Mesh(upL, lashMat); l.scale.x = q; lid.add(l);
    const l2 = new THREE.Mesh(loL, lashMat); l2.scale.x = q; e.add(l2);
    const car = new THREE.Mesh(new THREE.SphereGeometry(0.2, 12, 10), new THREE.MeshPhysicalMaterial({ color: 0xc4766a, roughness: 0.25, clearcoat: 1 })); car.position.set(-q * 1.36, -0.2, 0.42); e.add(car);
    eyes.push({ ball: b, lid, cap });
  }
  // blink 0..1 rolls the lid cap over the eyeball
  const set = (blink, lx, ly) => { for (const e of eyes) { e.cap.rotation.x = lerp(-0.42, 0.62, blink); e.lid.children[1].rotation.x = blink * 0.74; e.ball.rotation.set(-ly, lx, 0); } };
  set(0, 0, 0);
  return { group, face, eyes, set };
}
