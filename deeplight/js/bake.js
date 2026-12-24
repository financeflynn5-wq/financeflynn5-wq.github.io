// Merge the static meshes of a model into a few vertex-coloured meshes to cut draw calls.
import * as THREE from 'three';
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js';

const matCache = new Map();
const geoCache = new Map();
function bakedMat(key, proto) {
  if (matCache.has(key)) return matCache.get(key);
  let m;
  if (proto.isMeshBasicMaterial) {
    m = new THREE.MeshBasicMaterial({ vertexColors: true, transparent: proto.transparent, opacity: proto.opacity, side: proto.side, blending: proto.blending, depthWrite: proto.depthWrite });
  } else {
    m = new THREE.MeshStandardMaterial({
      vertexColors: true, roughness: proto.roughness, metalness: proto.metalness, transparent: proto.transparent,
      opacity: proto.opacity, side: proto.side, flatShading: proto.flatShading, depthWrite: proto.depthWrite,
    });
    m.onBeforeCompile = (s) => {
      s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec3 aEmis;\nvarying vec3 vEmis;')
        .replace('#include <begin_vertex>', '#include <begin_vertex>\nvEmis = aEmis;');
      s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\nvarying vec3 vEmis;')
        .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vEmis;');
    };
    m.customProgramCacheKey = () => 'baked';
  }
  matCache.set(key, m);
  return m;
}
const _c = new THREE.Color();
export function bake(root, keep = []) {
  const keepSet = new Set(keep);
  const groups = [];
  root.traverse((o) => { if (o.isGroup || o === root) groups.push(o); });
  for (const grp of groups) {
    const buckets = new Map();
    for (const ch of grp.children) {
      if (!ch.isMesh || ch.isInstancedMesh || keepSet.has(ch) || !ch.visible) continue;
      const m = ch.material;
      if (Array.isArray(m) || m.map || m.wireframe) continue;
      ch.updateMatrix();
      let key;
      if (m.isMeshBasicMaterial) key = 'B' + (m.transparent ? 't' + m.opacity.toFixed(2) : '') + m.side + m.blending;
      else if (m.isMeshStandardMaterial && !m.onBeforeCompile.toString().includes('vGlow')) {
        if (m.side === THREE.FrontSide && ch.matrix.determinant() < 0) continue;
        key = 'S' + (m.transparent ? 't' + m.opacity.toFixed(2) : '') + m.side + (m.flatShading ? 'f' : '') + (m.metalness > 0.5 ? 'm' : '') + (m.roughness < 0.3 ? 'r' : '');
      } else continue;
      if (!buckets.has(key)) buckets.set(key, []);
      buckets.get(key).push(ch);
    }
    for (const [key, list] of buckets) {
      if (list.length < 2) continue;
      const sig = key + '|' + list.map((ms) => ms.geometry.uuid + ms.material.uuid + ms.matrix.elements.map((v) => v.toFixed(3)).join(',')).join(';');
      let merged = geoCache.get(sig);
      if (!merged) {
        const allIdx = list.every((ms) => ms.geometry.index);
        const geos = list.map((ms) => {
          const src = allIdx ? ms.geometry : ms.geometry.index ? ms.geometry.toNonIndexed() : ms.geometry;
          const g = new THREE.BufferGeometry();
          g.setAttribute('position', src.attributes.position.clone());
          g.setAttribute('normal', src.attributes.normal.clone());
          if (allIdx) g.setIndex(src.index.clone());
          g.applyMatrix4(ms.matrix);
          const n = g.attributes.position.count;
          const col = new Float32Array(n * 3), em = new Float32Array(n * 3);
          const mt = ms.material;
          const e = mt.emissive ? _c.copy(mt.emissive).multiplyScalar(mt.emissiveIntensity) : _c.setRGB(0, 0, 0);
          const er = e.r, eg = e.g, eb = e.b;
          for (let i = 0; i < n; i++) {
            col[i * 3] = mt.color.r; col[i * 3 + 1] = mt.color.g; col[i * 3 + 2] = mt.color.b;
            em[i * 3] = er; em[i * 3 + 1] = eg; em[i * 3 + 2] = eb;
          }
          g.setAttribute('color', new THREE.BufferAttribute(col, 3));
          g.setAttribute('aEmis', new THREE.BufferAttribute(em, 3));
          return g;
        });
        merged = mergeGeometries(geos);
        geos.forEach((g) => g.dispose());
        merged.computeBoundingSphere();
        geoCache.set(sig, merged);
      }
      const mesh = new THREE.Mesh(merged, bakedMat(key, list[0].material));
      grp.add(mesh);
      list.forEach((ms) => grp.remove(ms));
    }
  }
  return root;
}
