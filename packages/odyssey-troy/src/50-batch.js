
let RIG_CAPTURE = null;
const shadowPart = new THREE.Sphere(), shadowMatrix = new THREE.Matrix4();
function uploadInstances(attr, count) {
  attr.clearUpdateRanges();
  attr.addUpdateRange(0, count * attr.itemSize);
  attr.needsUpdate = true;
}
class PartBatch {
  constructor(build, cap, o = {}) {
    const S = new Soup(); build(S); const geo = S.build();
    this.cap = cap; this.n = 0;
    const m = this.mesh = new THREE.InstancedMesh(geo, MAT.inst, cap);
    m.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    m.instanceColor = new THREE.InstancedBufferAttribute(new Float32Array(cap * 3), 3); m.instanceColor.setUsage(THREE.DynamicDrawUsage);
    this.flash = new THREE.InstancedBufferAttribute(new Float32Array(cap), 1); this.flash.setUsage(THREE.DynamicDrawUsage); geo.setAttribute('aFlash', this.flash);
    m.frustumCulled = false; m.castShadow = o.shadow !== false; m.receiveShadow = true; m.count = 0;
    // A cube face only sees part of the column. Trim its invisible tail
    // without copying or reordering any instance matrices, then restore
    // the full batch for the other five views and the player's camera.
    m.onBeforeShadow = (renderer, object, camera, shadowCamera) => {
      const shadow = LT.beacon.shadow;
      if (shadowCamera !== shadow.camera) return;
      const frustum = shadow.getFrustum();
      while (m.count) {
        m.getMatrixAt(m.count - 1, shadowMatrix);
        shadowPart.copy(geo.boundingSphere).applyMatrix4(shadowMatrix);
        shadowPart.radius += .001;
        if (frustum.intersectsSphere(shadowPart)) break;
        m.count--;
      }
    };
    m.onAfterShadow = () => { m.count = this.n; };
    this.colorDirty = this.flashDirty = false;
    m.instanceColor.array.fill(1);
    R.scene.add(m); PartBatch.all.push(this);
  }
  put(mat, flash = 0, tint = null) {
    if (RIG_CAPTURE) { RIG_CAPTURE(this, mat, tint); return; }
    if (this.n >= this.cap) return; const i = this.n++;
    mat.toArray(this.mesh.instanceMatrix.array, i * 16);
    const c = this.mesh.instanceColor.array, j = i * 3;
    const r = tint ? tint[0] : 1, g = tint ? tint[1] : 1, b = tint ? tint[2] : 1;
    if (c[j] !== r || c[j + 1] !== g || c[j + 2] !== b) {
      c[j] = r; c[j + 1] = g; c[j + 2] = b;
      this.colorDirty = true;
    }
    if (this.flash.array[i] !== flash) {
      this.flash.array[i] = flash;
      this.flashDirty = true;
    }
  }
  end() {
    const m = this.mesh; m.count = this.n; m.visible = this.n > 0;
    if (this.n) {
      uploadInstances(m.instanceMatrix, this.n);
      if (this.colorDirty) uploadInstances(m.instanceColor, this.n);
      if (this.flashDirty) uploadInstances(this.flash, this.n);
      this.colorDirty = this.flashDirty = false;
    }
  }
}
PartBatch.all = [];
function beginParts() { for (const b of PartBatch.all) b.n = 0; }
function endParts() { for (const b of PartBatch.all) b.end(); }

const _rq = new THREE.Quaternion(), _re = new THREE.Euler(), _rv = new THREE.Vector3(), _rs = new THREE.Vector3(), _rm = new THREE.Matrix4();
const _M = []; for (let i = 0; i < 28; i++) _M.push(new THREE.Matrix4());
function xf(out, parent, px, py, pz, rx, ry, rz, sx = 1, sy = 1, sz = 1) {
  _rq.setFromEuler(_re.set(rx, ry, rz, 'XYZ')); _rm.compose(_rv.set(px, py, pz), _rq, _rs.set(sx, sy, sz));
  if (parent) out.multiplyMatrices(parent, _rm); else out.copy(_rm); return out;
}
