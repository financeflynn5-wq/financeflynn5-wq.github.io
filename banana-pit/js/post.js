// Final image: ambient occlusion, temporal anti-aliasing, bloom and a gentle film grade.
import * as THREE from 'three/webgpu';
import * as T from 'three/tsl';
import { ao } from 'three/addons/tsl/display/GTAONode.js';
import { traa } from 'three/addons/tsl/display/TRAANode.js';
import { bloom } from 'three/addons/tsl/display/BloomNode.js';
import { sharpen } from 'three/addons/tsl/display/SharpenNode.js';
const { pass, mrt, output, normalView, velocity, vec2, vec3, vec4, float, uniform, mix, smoothstep, screenUV, max, renderOutput, packNormalToRGB, unpackRGBToNormal, sample, Fn, dot, fract, sin, screenCoordinate, clamp } = T;

export function buildPost(renderer, scene, camera, q) {
  const rp = new THREE.RenderPipeline(renderer); const sp = pass(scene, camera, { samples: 0 }); const u = { under: uniform(0), fade: uniform(1), t: uniform(0) };
  sp.setMRT(mrt({ output, normal: packNormalToRGB(normalView), velocity })); const c = sp.getTextureNode('output'), d = sp.getTextureNode('depth'), nT = sp.getTextureNode('normal'), v = sp.getTextureNode('velocity'); sp.getTexture('normal').type = THREE.UnsignedByteType;
  const n = sample(uv => unpackRGBToNormal(nT.sample(uv)));
  let lit = c; let aoP = null;
  if (q.ao) { aoP = ao(d, n, camera); aoP.resolutionScale = q.aoScale ?? .5; aoP.radius.value = .16; aoP.thickness.value = .35; aoP.distanceExponent.value = 1.3; aoP.samples.value = 12; aoP.useTemporalFiltering = !!q.taa; const a = aoP.getTextureNode().r; const col = c.rgb; const lum = clamp(dot(col, vec3(.2, .7, .1)), 0, 1); const s = mix(a, 1, lum.mul(.35)); // bounced light tints crevices instead of greying them
    lit = vec4(col.mul(mix(vec3(s), vec3(s.pow(.72), s, s.pow(1.12)), .8)), c.a); }
  let img = lit; if (q.taa) { img = traa(lit, d, v, camera); }
  let o = img.rgb ?? img; const src = q.taa ? vec4(img.rgb, 1) : lit; let outN = src;
  if (q.bloom) { const b = bloom(src, .16, .55, 1.15); outN = vec4(src.rgb.add(b.rgb), 1); }
  const g = Fn(() => { let x = outN.rgb.toVar(); const vig = screenUV.sub(.5).length(); x.mulAssign(float(1).sub(smoothstep(.35, .95, vig).mul(.32))); x.assign(mix(x, x.mul(vec3(1.10, .86, .42)).mul(.9), u.under)); return vec4(x.mul(u.fade), 1); })();
  rp.outputColorTransform = false; let fin = renderOutput(g); if (q.taa) fin = sharpen(fin, .55);
  const grain = fract(sin(dot(screenCoordinate.xy.add(u.t.mul(61.7)), vec2(12.9898, 78.233))).mul(43758.5453)).sub(.5).mul(.012); rp.outputNode = vec4(fin.rgb.add(grain), 1);
  return { rp, u, sp, aoP };
}
