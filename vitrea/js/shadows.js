// One 4-tile depth atlas: three cascades that follow the camera and one that
// covers the whole world. The lamp never moves, so the last is drawn once.
import * as THREE from 'three';
import { U, casters, sharedDepth } from './core.js';

export class Shadows {
  constructor(size = 4096) {
    const d = new THREE.DepthTexture(size, size, THREE.UnsignedIntType); d.compareFunction = THREE.LessEqualCompare; d.minFilter = d.magFilter = THREE.LinearFilter;
    this.rt = new THREE.WebGLRenderTarget(size, size, { depthTexture: d, depthBuffer: true, format: THREE.RedFormat, type: THREE.UnsignedByteType, minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter });
    this.size = size; U.uShadow.value = d;
    this.radius = [13, 46, 170, 1000];
    this.cams = this.radius.map((r) => { const c = new THREE.OrthographicCamera(-r, r, r, -r, 1, 1600); c.layers.set(1); c.matrixAutoUpdate = false; return c; });
    U.uShadowTexel.value.set(...this.radius.map((r) => r * 2 / (size / 2) * 1.6));
    this.bias = new THREE.Matrix4().set(.5, 0, 0, .5, 0, .5, 0, .5, 0, 0, .5, .5, 0, 0, 0, 1);
    this.staticDirty = true; this.frame = 0; this.rot = new THREE.Matrix4(); this.inv = new THREE.Matrix4(); this.v = new THREE.Vector3(); this.f = new THREE.Vector3();
    this.setDir(U.uLightDir.value);
  }
  resize(size) { if (size === this.size) return; this.size = size; this.rt.setSize(size, size); U.uShadowTexel.value.set(...this.radius.map((r) => r * 2 / (size / 2) * 1.6)); this.staticDirty = true; this.frame = 0; }
  setDir(d) { this.dir = d.clone(); this.rot.lookAt(d, new THREE.Vector3(), new THREE.Vector3(0, 1, 0)); this.inv.copy(this.rot).invert(); this.staticDirty = true; this.frame = 0; }
  place(i, center) {
    const r = this.radius[i], c = this.cams[i], texel = r * 2 / (this.size / 2), v = this.v.copy(center).applyMatrix4(this.inv);
    v.x = Math.round(v.x / texel) * texel; v.y = Math.round(v.y / texel) * texel; v.applyMatrix4(this.rot);
    c.matrix.copy(this.rot).setPosition(v.addScaledVector(this.dir, i === 3 ? 900 : 420)); c.matrixWorld.copy(c.matrix); c.matrixWorldInverse.copy(c.matrix).invert();
    c.near = 1; c.far = i === 3 ? 1900 : 900; c.updateProjectionMatrix();
    U.uShadowM.value[i].copy(this.bias).multiply(c.projectionMatrix).multiply(c.matrixWorldInverse);
  }
  draw(renderer, scene, i) {
    const h = this.size / 2, x = (i & 1) * h, y = (i >> 1) * h;
    this.rt.viewport.set(x, y, h, h); this.rt.scissor.set(x, y, h, h); this.rt.scissorTest = true;
    renderer.setRenderTarget(this.rt); renderer.clear(true, true, false); renderer.render(scene, this.cams[i]);
  }
  update(renderer, scene, camera, focus) {
    const f = camera.getWorldDirection(this.f), c = camera.position, t = new THREE.Vector3();
    const near = focus && focus.distanceTo(c) < 26 ? focus : null;
    if (near) t.copy(near).lerp(t.copy(near).addScaledVector(f, 4), .5); else t.copy(c).addScaledVector(f, 9);
    this.place(0, t);
    t.copy(c).addScaledVector(f, 30); t.y -= 2; this.place(1, t);
    const lists = casters.filter((m) => m.visible || m.userData.far);
    const vis = lists.map((m) => m.visible), mats = lists.map((m) => m.material);
    const ac = renderer.autoClear, prev = renderer.getRenderTarget(); renderer.autoClear = false;
    lists.forEach((m) => { m.material = m.userData.depthMat || sharedDepth; });
    const pass = (i, want) => { lists.forEach((m, k) => { m.visible = want(m) && (vis[k] || (i === 3 && m.userData.far)); }); this.draw(renderer, scene, i); };
    pass(0, (m) => !m.userData.farOnly); pass(1, (m) => !m.userData.farOnly);
    if (this.frame % 2 === 0) { t.copy(c).addScaledVector(f, 105); this.place(2, t); pass(2, (m) => !m.userData.nearOnly && !m.userData.farOnly); }
    if (this.staticDirty) { this.place(3, new THREE.Vector3(0, 0, 0)); pass(3, (m) => m.userData.far || m.userData.farOnly); this.staticDirty = false; }
    lists.forEach((m, k) => { m.material = mats[k]; m.visible = vis[k]; });
    renderer.setRenderTarget(prev); renderer.autoClear = ac; this.frame++;
  }
}
