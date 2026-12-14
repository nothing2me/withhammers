/**
 * Per-vertex 2D soft-body mesh deformer for the character sprite.
 * Combines spring-damper recovery, Gaussian point-pinch displacement,
 * volume-preserving lateral bulge, Laplacian smoothing, and hard contact clamping.
 */
export class SoftBodyMeshDeformer {
  /**
   * @param {THREE.PlaneGeometry} geometry
   * @param {number} segX
   * @param {number} segY
   */
  constructor(geometry, segX = 28, segY = 28) {
    this.geometry = geometry;
    this.cols = segX + 1;
    this.rows = segY + 1;
    this.count = this.cols * this.rows;

    const posAttr = geometry.attributes.position;
    this.baseX = new Float32Array(this.count);
    this.baseY = new Float32Array(this.count);
    this.offX = new Float32Array(this.count);
    this.offY = new Float32Array(this.count);
    this.velX = new Float32Array(this.count);
    this.velY = new Float32Array(this.count);
    this.tmpX = new Float32Array(this.count);
    this.tmpY = new Float32Array(this.count);
    this.pinned = new Uint8Array(this.count);

    for (let i = 0; i < this.count; i++) {
      this.baseX[i] = posAttr.getX(i);
      this.baseY[i] = posAttr.getY(i);
    }

    this.pinch = {
      active: false,
      localX: 0,
      localY: 0,
      targetWX: 0,
      targetWY: 0,
    };
  }

  /** Begin a localized surface pinch at a local character coordinate. */
  startPinch(localX, localY, wx, wy) {
    this.pinch.active = true;
    this.pinch.localX = localX;
    this.pinch.localY = localY;
    this.pinch.targetWX = wx;
    this.pinch.targetWY = wy;
  }

  /** Update the world-space target for an active surface pinch. */
  movePinch(wx, wy) {
    if (!this.pinch.active) return;
    this.pinch.targetWX = wx;
    this.pinch.targetWY = wy;
  }

  /** Release the active surface pinch. */
  endPinch() {
    this.pinch.active = false;
  }

  /**
   * Compute the minimum world-space separation vector for a point against
   * arena bounds and all active rigid box bodies.
   */
  _computeContactCorrection(wx, wy, rigidBoxBodies, bounds, lidAttached) {
    let corrWX = 0;
    let corrWY = 0;

    if (wy < bounds.bottom) corrWY += bounds.bottom - wy;
    else if (wy > bounds.top) corrWY += bounds.top - wy;

    if (wx < bounds.left) corrWX += bounds.left - wx;
    else if (wx > bounds.right) corrWX += bounds.right - wx;

    for (const rb of rigidBoxBodies) {
      const cosR = Math.cos(rb.angle);
      const sinR = Math.sin(rb.angle);
      const dwx = wx + corrWX - rb.x;
      const dwy = wy + corrWY - rb.y;
      const rlx = dwx * cosR + dwy * sinR;
      const rly = -dwx * sinR + dwy * cosR;

      let bestPen = 0;
      let bestPushLX = 0;
      let bestPushLY = 0;

      const boxes = rb.kind === 'blender' ? rb.getActiveBoxes(lidAttached) : rb.boxes;
      for (const box of boxes) {
        const dx = rlx - box.cx;
        const dy = rly - box.cy;
        const penX = box.hw - Math.abs(dx);
        const penY = box.hh - Math.abs(dy);
        if (penX > 0 && penY > 0) {
          const pen = penX < penY ? penX : penY;
          if (pen > bestPen) {
            bestPen = pen;
            if (penX < penY) {
              bestPushLX = dx >= 0 ? penX : -penX;
              bestPushLY = 0;
            } else {
              bestPushLX = 0;
              bestPushLY = dy >= 0 ? penY : -penY;
            }
          }
        }
      }

      if (bestPen > 0) {
        corrWX += bestPushLX * cosR - bestPushLY * sinR;
        corrWY += bestPushLX * sinR + bestPushLY * cosR;
      }
    }

    return { corrWX, corrWY };
  }

  /** Advance per-vertex deformation for the current frame and upload to GPU. */
  update(dt, momonga, rigidBoxBodies, bounds, lidAttached = true) {
    const clampedDt = Math.min(dt, 0.033);
    const cosM = Math.cos(momonga.angle);
    const sinM = Math.sin(momonga.angle);
    const invCosM = cosM;
    const invSinM = -sinM;

    let totalPenX = 0;
    let totalPenY = 0;
    let totalPenMag = 0;
    this.pinned.fill(0);

    const kSpring = 300;
    const dSpring = 18;
    const pinchSigmaSq2 = 2 * 0.42 * 0.42;

    let pinchPullLX = 0;
    let pinchPullLY = 0;
    if (this.pinch.active) {
      const dxW = this.pinch.targetWX - momonga.x;
      const dyW = this.pinch.targetWY - momonga.y;
      const targetLX = dxW * invCosM - dyW * invSinM;
      const targetLY = dxW * invSinM + dyW * invCosM;
      pinchPullLX = targetLX - this.pinch.localX;
      pinchPullLY = targetLY - this.pinch.localY;
      const pullLen = Math.hypot(pinchPullLX, pinchPullLY);
      const maxStretch = 1.05;
      if (pullLen > maxStretch) {
        pinchPullLX = (pinchPullLX / pullLen) * maxStretch;
        pinchPullLY = (pinchPullLY / pullLen) * maxStretch;
      }
    }

    for (let i = 0; i < this.count; i++) {
      let targetOffX = 0;
      let targetOffY = 0;
      if (this.pinch.active) {
        const dpx = this.baseX[i] - this.pinch.localX;
        const dpy = this.baseY[i] - this.pinch.localY;
        const w = Math.exp(-(dpx * dpx + dpy * dpy) / pinchSigmaSq2);
        targetOffX = pinchPullLX * w;
        targetOffY = pinchPullLY * w;
      }

      const ax = (targetOffX - this.offX[i]) * kSpring - this.velX[i] * dSpring;
      const ay = (targetOffY - this.offY[i]) * kSpring - this.velY[i] * dSpring;
      this.velX[i] += ax * clampedDt;
      this.velY[i] += ay * clampedDt;
      this.offX[i] += this.velX[i] * clampedDt;
      this.offY[i] += this.velY[i] * clampedDt;

      const lx = this.baseX[i] + this.offX[i];
      const ly = this.baseY[i] + this.offY[i];
      const wx = momonga.x + lx * cosM - ly * sinM;
      const wy = momonga.y + lx * sinM + ly * cosM;

      const { corrWX, corrWY } = this._computeContactCorrection(
        wx,
        wy,
        rigidBoxBodies,
        bounds,
        lidAttached
      );

      if (corrWX !== 0 || corrWY !== 0) {
        this.pinned[i] = 1;
        const corrLX = corrWX * invCosM - corrWY * invSinM;
        const corrLY = corrWX * invSinM + corrWY * invCosM;
        this.offX[i] += corrLX;
        this.offY[i] += corrLY;
        this.velX[i] *= 0.4;
        this.velY[i] *= 0.4;

        totalPenX += corrLX;
        totalPenY += corrLY;
        totalPenMag += Math.hypot(corrLX, corrLY);
      }
    }

    // Volume-preserving lateral bulge perpendicular to average compression normal
    if (totalPenMag > 0.01) {
      const dirLen = Math.hypot(totalPenX, totalPenY);
      if (dirLen > 1e-4) {
        const nx = totalPenX / dirLen;
        const ny = totalPenY / dirLen;
        const tx = -ny;
        const ty = nx;
        const bulgeStrength = Math.min(0.32, totalPenMag * 0.0022);

        for (let i = 0; i < this.count; i++) {
          const projT = this.baseX[i] * tx + this.baseY[i] * ty;
          const bulge = projT * bulgeStrength;
          this.offX[i] += tx * bulge * 0.35;
          this.offY[i] += ty * bulge * 0.35;
        }
      }
    }

    // Laplacian neighbor smoothing
    const cols = this.cols;
    const rows = this.rows;
    for (let iter = 0; iter < 3; iter++) {
      this.tmpX.set(this.offX);
      this.tmpY.set(this.offY);
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const idx = r * cols + c;
          const blend = this.pinned[idx] ? 0.18 : 0.48;
          let sumX = 0;
          let sumY = 0;
          let n = 0;
          if (c > 0) { sumX += this.tmpX[idx - 1]; sumY += this.tmpY[idx - 1]; n++; }
          if (c < cols - 1) { sumX += this.tmpX[idx + 1]; sumY += this.tmpY[idx + 1]; n++; }
          if (r > 0) { sumX += this.tmpX[idx - cols]; sumY += this.tmpY[idx - cols]; n++; }
          if (r < rows - 1) { sumX += this.tmpX[idx + cols]; sumY += this.tmpY[idx + cols]; n++; }
          if (n > 0) {
            this.offX[idx] = this.tmpX[idx] * (1 - blend) + (sumX / n) * blend;
            this.offY[idx] = this.tmpY[idx] * (1 - blend) + (sumY / n) * blend;
          }
        }
      }
    }

    // Final hard contact clamp after smoothing so no vertex remains inside an obstacle
    const posAttr = this.geometry.attributes.position;
    for (let i = 0; i < this.count; i++) {
      let ox = Math.max(-1.1, Math.min(1.1, this.offX[i]));
      let oy = Math.max(-1.1, Math.min(1.1, this.offY[i]));

      const lx = this.baseX[i] + ox;
      const ly = this.baseY[i] + oy;
      const wx = momonga.x + lx * cosM - ly * sinM;
      const wy = momonga.y + lx * sinM + ly * cosM;

      const { corrWX, corrWY } = this._computeContactCorrection(
        wx,
        wy,
        rigidBoxBodies,
        bounds,
        lidAttached
      );

      if (corrWX !== 0 || corrWY !== 0) {
        ox += corrWX * invCosM - corrWY * invSinM;
        oy += corrWX * invSinM + corrWY * invCosM;
        this.offX[i] = ox;
        this.offY[i] = oy;
      }
      posAttr.setXY(i, this.baseX[i] + ox, this.baseY[i] + oy);
    }
    posAttr.needsUpdate = true;
  }
}
