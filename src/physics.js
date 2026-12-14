// Custom 2D rigid + soft-body squish physics engine for Momonga, Anvil, Hammers, Blender & Lid
import { MomongaLiquid } from './liquid.js';

export class PhysicsWorld {
  constructor(sfx) {
    this.sfx = sfx;
    this.bounds = { left: -8, right: 8, bottom: -5, top: 5 };
    this.gravity = -25;

    this.momongaState = 'solid'; // 'solid' | 'blending' | 'liquid'
    this.blendTimer = 0;
    this.liquid = new MomongaLiquid(sfx);

    this.momonga = {
      id: 'momonga',
      kind: 'momonga',
      x: -1.6,
      y: 1.5,
      vx: 0,
      vy: 0,
      angle: 0,
      angVel: 0,
      mass: 1.0,
      invMass: 1.0,
      invInertia: 1.8,
      radius: 0.96,
      renderW: 2.3,
      renderH: 2.18,
      restitution: 0.36,
      friction: 0.5,
      squish: 1.0,
      squishVel: 0.0,
      squishAngle: 0.0,
      squishPressure: 0.0,
      wasSquished: false,
    };

    this.anvil = {
      id: 'anvil',
      kind: 'anvil',
      x: 0.8,
      y: 1.5,
      vx: 0,
      vy: 0,
      angle: 0,
      angVel: 0,
      mass: 15.0,
      invMass: 1.0 / 15.0,
      invInertia: 1.0 / 18.0,
      renderW: 3.2,
      renderH: 1.67,
      restitution: 0.06,
      friction: 0.85,
      boxes: [
        { cx: 0.0, cy: 0.42, hw: 1.52, hh: 0.34 },
        { cx: -0.08, cy: -0.06, hw: 0.44, hh: 0.36 },
        { cx: -0.08, cy: -0.54, hw: 0.72, hh: 0.25 },
      ],
    };

    const makeHammer = (id, x, y, angle) => ({
      id,
      kind: 'hammer',
      x,
      y,
      vx: 0,
      vy: 0,
      angle,
      angVel: 0,
      mass: 5.5,
      invMass: 1.0 / 5.5,
      invInertia: 1.0 / 4.2,
      renderW: 1.255,
      renderH: 3.0,
      restitution: 0.16,
      friction: 0.75,
      flipAngle: 0,
      targetFlipAngle: 0,
      boxes: [
        { cx: 0.0, cy: 1.24, hw: 0.60, hh: 0.24 },
        { cx: -0.02, cy: 0.92, hw: 0.22, hh: 0.16 },
        { cx: -0.03, cy: -0.26, hw: 0.15, hh: 1.22 },
      ],
    });

    this.hammers = [
      makeHammer('hammer-1', -4.5, 2.2, 0.12),
    ];

    this.blender = {
      id: 'blender',
      kind: 'blender',
      x: 4.3,
      y: -2.2,
      vx: 0,
      vy: 0,
      angle: 0,
      angVel: 0,
      mass: 8.5,
      invMass: 1.0 / 8.5,
      invInertia: 1.0 / 10.0,
      renderW: 2.843,
      renderH: 5.4,
      restitution: 0.08,
      friction: 0.85,
      baseBoxes: [
        { cx: -0.10, cy: -1.24, hw: 1.12, hh: 1.46 }, // motor base
        { cx: -1.16, cy: 1.42, hw: 0.26, hh: 1.22 },  // left jar wall (inner edge = -0.90)
        { cx: 0.88, cy: 1.42, hw: 0.26, hh: 1.22 },   // right jar wall (inner edge = +0.62)
      ],
      lidBox: { cx: -0.14, cy: 2.74, hw: 0.98, hh: 0.14 },
      get boxes() {
        return this.baseBoxes;
      },
      getActiveBoxes(lidAttached) {
        return lidAttached ? [...this.baseBoxes, this.lidBox] : this.baseBoxes;
      },
    };

    this.lid = {
      id: 'lid',
      kind: 'lid',
      attached: true,
      localOffsetX: -0.14,
      localOffsetY: 2.82,
      x: 4.3 - 0.14,
      y: -2.2 + 2.82,
      vx: 0,
      vy: 0,
      angle: 0,
      angVel: 0,
      mass: 0.8,
      invMass: 1.0 / 0.8,
      invInertia: 1.0 / 0.6,
      renderW: 2.23,
      renderH: 0.42,
      restitution: 0.2,
      friction: 0.7,
      boxes: [{ cx: 0, cy: 0, hw: 1.08, hh: 0.15 }],
    };

    this.rigidBoxBodies = [this.anvil, ...this.hammers];
    this.allBodies = [this.momonga, ...this.rigidBoxBodies, this.blender, this.lid];

    this.drag = {
      active: false,
      body: null,
      localX: 0,
      localY: 0,
      targetX: 0,
      targetY: 0,
      samples: [],
      shakeAccum: 0,
      lastVelX: 0,
      lastVelY: 0,
    };
  }

  setBounds(halfW, halfH) {
    this.bounds.left = -halfW;
    this.bounds.right = halfW;
    this.bounds.bottom = -halfH;
    this.bounds.top = halfH;

    for (const b of this.allBodies) {
      if (b === this.lid && b.attached) continue;
      const margin = b.kind === 'momonga' ? 1.0 : b.kind === 'blender' ? 1.5 : 1.3;
      b.x = Math.max(this.bounds.left + margin, Math.min(this.bounds.right - margin, b.x));
      b.y = Math.max(this.bounds.bottom + margin, Math.min(this.bounds.top - margin, b.y));
    }
    this._syncAttachedLid();
  }

  _syncAttachedLid() {
    if (!this.lid.attached) return;
    const bl = this.blender;
    const cos = Math.cos(bl.angle);
    const sin = Math.sin(bl.angle);
    this.lid.x = bl.x + this.lid.localOffsetX * cos - this.lid.localOffsetY * sin;
    this.lid.y = bl.y + this.lid.localOffsetX * sin + this.lid.localOffsetY * cos;
    this.lid.angle = bl.angle;
    this.lid.vx = bl.vx;
    this.lid.vy = bl.vy;
    this.lid.angVel = bl.angVel;
  }

  _isBlenderButton(lx, ly) {
    return lx >= -0.85 && lx <= 0.65 && ly >= -1.18 && ly <= -0.42;
  }

  isMomongaInsideJar() {
    const m = this.momonga;
    const bl = this.blender;
    const cos = Math.cos(-bl.angle);
    const sin = Math.sin(-bl.angle);
    const dx = m.x - bl.x;
    const dy = m.y - bl.y;
    const lx = dx * cos - dy * sin;
    const ly = dx * sin + dy * cos;
    return lx > -1.05 && lx < 0.78 && ly > 0.15 && ly < 2.68;
  }

  triggerBlend() {
    this.sfx.playButtonClick();
    if (this.lid.attached && this.momongaState === 'solid' && this.isMomongaInsideJar()) {
      this.momongaState = 'blending';
      this.blendTimer = 1.75;
      this.sfx.playBlenderRun(1.75);
      // Cancel any drag on Momonga
      if (this.drag.active && this.drag.body === this.momonga) {
        this.drag.active = false;
        this.drag.body = null;
      }
    } else {
      // Short tactile motor pulse even when empty or lid open
      this.sfx.playBlenderRun(0.32);
    }
  }

  hitTest(wx, wy) {
    // 1. Check Lid first (sits on top)
    const lid = this.lid;
    {
      const cos = Math.cos(-lid.angle);
      const sin = Math.sin(-lid.angle);
      const lx = (wx - lid.x) * cos - (wy - lid.y) * sin;
      const ly = (wx - lid.x) * sin + (wy - lid.y) * cos;
      if (Math.abs(lx) <= 1.18 && Math.abs(ly) <= 0.30) {
        return { body: lid, dist: 0 };
      }
    }

    // 2. Check Momonga if solid
    if (this.momongaState === 'solid') {
      const m = this.momonga;
      const dxm = wx - m.x;
      const dym = wy - m.y;
      const distSq = dxm * dxm + dym * dym;
      if (distSq <= (m.radius * 1.32) * (m.radius * 1.32)) {
        return { body: m, dist: Math.sqrt(distSq) };
      }
    }

    // 3. Check Blender (button panel or body/handle)
    {
      const bl = this.blender;
      const cos = Math.cos(-bl.angle);
      const sin = Math.sin(-bl.angle);
      const lx = (wx - bl.x) * cos - (wy - bl.y) * sin;
      const ly = (wx - bl.x) * sin + (wy - bl.y) * cos;
      if (this._isBlenderButton(lx, ly)) {
        return { body: bl, isButton: true };
      }
      // Handle or jar or base
      if (
        (Math.abs(lx - (-0.10)) <= 1.18 && Math.abs(ly - (-1.24)) <= 1.50) ||
        (lx >= -1.25 && lx <= 1.38 && ly >= 0.18 && ly <= 2.70)
      ) {
        return { body: bl, isButton: false };
      }
    }

    // 4. Check Hammers & Anvil
    const testList = [...this.hammers, this.anvil];
    for (const b of testList) {
      const cos = Math.cos(-b.angle);
      const sin = Math.sin(-b.angle);
      const lx = (wx - b.x) * cos - (wy - b.y) * sin;
      const ly = (wx - b.x) * sin + (wy - b.y) * cos;
      for (const box of b.boxes) {
        if (Math.abs(lx - box.cx) <= box.hw + 0.16 && Math.abs(ly - box.cy) <= box.hh + 0.16) {
          return { body: b, dist: 0 };
        }
      }
    }

    // 5. Check Liquid puddle
    if (this.momongaState === 'liquid' && this.liquid.hitTest(wx, wy)) {
      return { mode: 'liquid' };
    }

    return null;
  }

  startDrag(wx, wy) {
    const hit = this.hitTest(wx, wy);
    if (!hit) return null;

    if (hit.mode === 'liquid') {
      this.liquid.startPointer(wx, wy);
      return { mode: 'liquid' };
    }

    const body = hit.body;
    if (body === this.blender && hit.isButton) {
      this.triggerBlend();
      return { mode: 'button' };
    }

    if (body === this.lid && this.lid.attached) {
      this.lid.attached = false;
      this.lid.y += 0.22; // Clear the jar rim immediately
      this.sfx.playLidPop();
    }

    const cos = Math.cos(-body.angle);
    const sin = Math.sin(-body.angle);
    const dx = wx - body.x;
    const dy = wy - body.y;
    const localX = dx * cos - dy * sin;
    const localY = dx * sin + dy * cos;

    // Outer region of Momonga -> pinch & stretch that specific point
    if (body === this.momonga && hit.dist > 0.48) {
      this.sfx.playPinch();
      return { mode: 'pinch', localX, localY };
    }

    this.drag.active = true;
    this.drag.body = body;
    this.drag.localX = localX;
    this.drag.localY = localY;
    this.drag.targetX = wx;
    this.drag.targetY = wy;
    this.drag.samples = [{ x: wx, y: wy, t: performance.now() }];
    this.drag.shakeAccum = 0;
    this.drag.lastVelX = 0;
    this.drag.lastVelY = 0;

    if (body.kind === 'momonga') {
      this.sfx.playGrab();
      this.momonga.squishVel += 3.2;
    } else if (body.kind === 'hammer') {
      this.sfx.playHammerGrab();
    } else if (body.kind === 'anvil') {
      this.sfx.playAnvilGrab();
    }
    return { mode: 'body' };
  }

  moveDrag(wx, wy) {
    if (!this.drag.active) return;
    this.drag.targetX = wx;
    this.drag.targetY = wy;
    const now = performance.now();
    this.drag.samples.push({ x: wx, y: wy, t: now });
    while (this.drag.samples.length > 2 && now - this.drag.samples[0].t > 90) {
      this.drag.samples.shift();
    }
  }

  endDrag() {
    if (!this.drag.active) return;
    const body = this.drag.body;
    const samples = this.drag.samples;

    // Check if Lid is released near the Blender top rim -> snap back on!
    if (body === this.lid) {
      const bl = this.blender;
      const cos = Math.cos(bl.angle);
      const sin = Math.sin(bl.angle);
      const rimX = bl.x + this.lid.localOffsetX * cos - this.lid.localOffsetY * sin;
      const rimY = bl.y + this.lid.localOffsetX * sin + this.lid.localOffsetY * cos;
      if (Math.hypot(this.lid.x - rimX, this.lid.y - rimY) < 0.72) {
        this.lid.attached = true;
        this._syncAttachedLid();
        this.sfx.playLidPop();
        this.drag.active = false;
        this.drag.body = null;
        return;
      }
    }

    if (samples.length >= 2) {
      const first = samples[0];
      const last = samples[samples.length - 1];
      const dt = Math.max(0.016, (last.t - first.t) / 1000);
      let vx = (last.x - first.x) / dt;
      let vy = (last.y - first.y) / dt;

      const maxSpeed = body.kind === 'momonga' ? 32 : body.kind === 'hammer' ? 28 : 22;
      const speed = Math.hypot(vx, vy);
      if (speed > maxSpeed) {
        vx = (vx / speed) * maxSpeed;
        vy = (vy / speed) * maxSpeed;
      }

      body.vx = body.vx * 0.25 + vx * 0.75;
      body.vy = body.vy * 0.25 + vy * 0.75;

      if (body.kind === 'momonga' && speed > 7.5) {
        this.sfx.playThrow(speed);
      }
    }

    this.drag.active = false;
    this.drag.body = null;
  }

  applyPinchTug(localX, localY, targetWX, targetWY, dt) {
    if (this.momongaState !== 'solid') return;
    const m = this.momonga;
    const cos = Math.cos(m.angle);
    const sin = Math.sin(m.angle);
    const wx = m.x + localX * cos - localY * sin;
    const wy = m.y + localX * sin + localY * cos;
    const dx = targetWX - wx;
    const dy = targetWY - wy;
    const tugK = 14.0;
    const fx = dx * tugK;
    const fy = dy * tugK;
    m.vx += fx * dt;
    m.vy += fy * dt;
    const rx = wx - m.x;
    const ry = wy - m.y;
    m.angVel += (rx * fy - ry * fx) * 0.16 * dt;
  }

  step(dt) {
    const clampedDt = Math.min(dt, 0.033);

    // Handle blending countdown -> spawn liquid
    if (this.momongaState === 'blending') {
      this.blendTimer -= clampedDt;
      // Keep Momonga centered & spinning inside the jar while blending
      const bl = this.blender;
      const cos = Math.cos(bl.angle);
      const sin = Math.sin(bl.angle);
      const jarCX = bl.x + (-0.14) * cos - (1.25) * sin;
      const jarCY = bl.y + (-0.14) * sin + (1.25) * cos;
      this.momonga.x = jarCX + (Math.random() - 0.5) * 0.15;
      this.momonga.y = jarCY + (Math.random() - 0.5) * 0.15;
      this.momonga.vx = 0;
      this.momonga.vy = 0;
      this.momonga.angle += clampedDt * 24;
      this.momonga.squish = 0.72 + Math.sin(this.blendTimer * 35) * 0.18;

      if (this.blendTimer <= 0) {
        this.momongaState = 'liquid';
        this.liquid.spawn(this.blender, 30.0);
      }
    }

    // Step liquid & reform after 30s
    if (this.momongaState === 'liquid') {
      const shouldReform = this.liquid.step(clampedDt, this);
      if (shouldReform) {
        const com = this.liquid.getCenterOfMass();
        this.liquid.clear();
        this.momongaState = 'solid';
        this.momonga.x = Math.max(this.bounds.left + 1.0, Math.min(this.bounds.right - 1.0, com.x));
        this.momonga.y = Math.max(this.bounds.bottom + 1.0, Math.min(this.bounds.top - 1.0, com.y));
        this.momonga.vx = 0;
        this.momonga.vy = 4.5;
        this.momonga.angle = 0;
        this.momonga.angVel = 0;
        this.momonga.squish = 0.65;
        this.momonga.squishVel = 5.5;
        this.sfx.playReform();
      }
    }

    const substeps = 8;
    const subDt = clampedDt / substeps;

    this.momonga.squishPressure = 0;
    let frameSquishNormalX = 0;
    let frameSquishNormalY = 0;
    let frameSquishWeight = 0;

    const activeBoxesBodies = [...this.rigidBoxBodies, this.blender];
    if (!this.lid.attached) activeBoxesBodies.push(this.lid);

    for (let s = 0; s < substeps; s++) {
      this._integrateForces(subDt);
      this._applyDragSpring(subDt);

      for (const b of this.allBodies) {
        if (b === this.momonga && this.momongaState !== 'solid') continue;
        if (b === this.lid && b.attached) continue;
        b.x += b.vx * subDt;
        b.y += b.vy * subDt;
        b.angle += b.angVel * subDt;
      }
      this._syncAttachedLid();

      if (this.momongaState === 'solid') {
        const mFloor = this._collideMomongaBounds();
        if (mFloor.pressure > 0) {
          frameSquishNormalX += mFloor.nx * mFloor.pressure;
          frameSquishNormalY += mFloor.ny * mFloor.pressure;
          frameSquishWeight += mFloor.pressure;
        }

        for (const rb of activeBoxesBodies) {
          const mb = this._collideMomongaBoxes(rb);
          if (mb.pressure > 0) {
            frameSquishNormalX += mb.nx * mb.pressure;
            frameSquishNormalY += mb.ny * mb.pressure;
            frameSquishWeight += mb.pressure;
          }
        }
      }

      for (const rb of activeBoxesBodies) {
        this._collideBoxesBounds(rb);
      }

      for (let i = 0; i < activeBoxesBodies.length; i++) {
        for (let j = i + 1; j < activeBoxesBodies.length; j++) {
          this._collideBoxBodies(activeBoxesBodies[i], activeBoxesBodies[j]);
        }
      }
      this._syncAttachedLid();
    }

    // Update Momonga's soft-body squish spring
    const m = this.momonga;
    if (this.momongaState === 'solid') {
      let targetSquish = 1.0;

      if (frameSquishWeight > 0.001) {
        const len = Math.hypot(frameSquishNormalX, frameSquishNormalY);
        if (len > 0.0001) {
          const nx = frameSquishNormalX / len;
          const ny = frameSquishNormalY / len;
          const worldNormalAngle = Math.atan2(nx, ny);
          const relAngle = worldNormalAngle + m.angle;
          m.squishAngle = this._lerpAngle(m.squishAngle, relAngle, 0.45);
        }

        const avgPressure = frameSquishWeight / substeps;
        targetSquish = Math.max(0.36, 1.0 - Math.min(0.64, avgPressure * 0.85));

        if (targetSquish < 0.82 && !m.wasSquished) {
          this.sfx.playSquish(1.0 - targetSquish, targetSquish < 0.5);
          m.wasSquished = true;
        } else if (targetSquish < 0.62 && Math.random() < 0.06) {
          this.sfx.playSquish(1.0 - targetSquish, true);
        }
      } else {
        m.wasSquished = false;
      }

      const kSquish = targetSquish < m.squish ? 420 : 240;
      const dSquish = 15;
      const accel = (targetSquish - m.squish) * kSquish - m.squishVel * dSquish;
      m.squishVel += accel * clampedDt;
      m.squish += m.squishVel * clampedDt;
      m.squish = Math.max(0.32, Math.min(1.22, m.squish));

      if (this.drag.active && this.drag.body === m) {
        const dvx = m.vx - this.drag.lastVelX;
        const dvy = m.vy - this.drag.lastVelY;
        const jerk = Math.hypot(dvx, dvy);
        if (jerk > 18) {
          this.drag.shakeAccum += jerk * clampedDt;
          if (this.drag.shakeAccum > 2.4) {
            this.sfx.playShake();
            this.drag.shakeAccum = 0;
          }
        }
        this.drag.lastVelX = m.vx;
        this.drag.lastVelY = m.vy;
      }
    }

    for (const h of this.hammers) {
      const isHeld = this.drag.active && this.drag.body === h;
      if (isHeld) {
        if (h.vx > 1.6) h.targetFlipAngle = Math.PI;
        else if (h.vx < -1.6) h.targetFlipAngle = 0;
      }
      h.flipAngle += (h.targetFlipAngle - h.flipAngle) * Math.min(1, clampedDt * 15);
    }
  }

  _integrateForces(dt) {
    for (const b of this.allBodies) {
      if (b === this.momonga && this.momongaState !== 'solid') continue;
      if (b === this.lid && b.attached) continue;
      const isDragged = this.drag.active && this.drag.body === b;
      const gravScale = isDragged ? (b.kind === 'hammer' || b.kind === 'blender' ? 0.12 : 0.25) : 1.0;
      b.vy += this.gravity * gravScale * dt;
      b.vx *= Math.pow(0.96, dt * 60);
      b.vy *= Math.pow(0.985, dt * 60);
      b.angVel *= Math.pow(0.94, dt * 60);
    }

    const m = this.momonga;
    if (this.momongaState === 'solid' && !(this.drag.active && this.drag.body === m)) {
      const wrapped = Math.atan2(Math.sin(m.angle), Math.cos(m.angle));
      m.angVel += (-wrapped * 4.5 - m.angVel * 0.8) * dt;
    }

    // Gentle uprighting for Blender when sitting free on the floor
    const bl = this.blender;
    if (!(this.drag.active && this.drag.body === bl)) {
      const wrapped = Math.atan2(Math.sin(bl.angle), Math.cos(bl.angle));
      if (Math.abs(wrapped) < 0.8) {
        bl.angVel += (-wrapped * 7.5 - bl.angVel * 1.4) * dt;
      }
    }
  }

  _applyDragSpring(dt) {
    if (!this.drag.active) return;
    const b = this.drag.body;
    const cos = Math.cos(b.angle);
    const sin = Math.sin(b.angle);
    const grabWorldX = b.x + this.drag.localX * cos - this.drag.localY * sin;
    const grabWorldY = b.y + this.drag.localX * sin + this.drag.localY * cos;

    const dx = this.drag.targetX - grabWorldX;
    const dy = this.drag.targetY - grabWorldY;

    const stiffness = b.kind === 'momonga' ? 320 : b.kind === 'hammer' ? 380 : b.kind === 'blender' ? 280 : b.kind === 'lid' ? 360 : 140;
    const damping = b.kind === 'momonga' ? 22 : b.kind === 'hammer' ? 26 : b.kind === 'blender' ? 22 : b.kind === 'lid' ? 24 : 17;

    const rx = grabWorldX - b.x;
    const ry = grabWorldY - b.y;
    const velAtGrabX = b.vx - b.angVel * ry;
    const velAtGrabY = b.vy + b.angVel * rx;

    const fx = dx * stiffness - velAtGrabX * damping;
    const fy = dy * stiffness - velAtGrabY * damping;

    b.vx += fx * dt;
    b.vy += fy * dt;

    if (b.kind === 'hammer') {
      const pivotTorque = (rx * fy - ry * fx) * 0.72;
      const wrapped = Math.atan2(Math.sin(b.angle), Math.cos(b.angle));
      const faceDir = b.targetFlipAngle > 1.5 ? -1 : 1;
      let strikeAssist = 0;
      if (fy < -35) {
        strikeAssist = faceDir * Math.min(28, (-fy - 35) * 0.16);
      }
      let limitTorque = 0;
      const maxAng = 2.15;
      if (wrapped > maxAng) limitTorque = -(wrapped - maxAng) * 26;
      else if (wrapped < -maxAng) limitTorque = -(wrapped + maxAng) * 26;

      b.angVel += (pivotTorque + strikeAssist + limitTorque - b.angVel * 3.6) * dt;
    } else if (b.kind === 'blender') {
      // Grabbing upper jar/handle lets you tilt & pour cleanly; grabbing base keeps it upright
      const wrapped = Math.atan2(Math.sin(b.angle), Math.cos(b.angle));
      if (this.drag.localY > 0.25) {
        const pivotTorque = (rx * fy - ry * fx) * 0.28;
        let limitTorque = 0;
        const maxTilt = 2.25;
        if (wrapped > maxTilt) limitTorque = -(wrapped - maxTilt) * 24;
        else if (wrapped < -maxTilt) limitTorque = -(wrapped + maxTilt) * 24;
        b.angVel += (pivotTorque + limitTorque - b.angVel * 4.8) * dt;
      } else {
        b.angVel += (-wrapped * 12.0 - b.angVel * 6.0) * dt;
      }
    } else {
      const torqueScale = b.kind === 'momonga' ? 0.18 : 0.08;
      b.angVel += (rx * fy - ry * fx) * torqueScale * dt;
    }
  }

  _playRigidHit(body, impact) {
    if (body.kind === 'anvil') this.sfx.playAnvilHit(impact);
    else if (body.kind === 'hammer') this.sfx.playHammerHit(impact);
  }

  _getBoxesFor(b) {
    return b.kind === 'blender' ? b.getActiveBoxes(this.lid.attached) : b.boxes;
  }

  _collideMomongaBounds() {
    const m = this.momonga;
    const r = m.radius;
    const result = { nx: 0, ny: 0, pressure: 0 };

    const checkPlane = (pen, nx, ny) => {
      if (pen <= 0) return;
      const isDragged = this.drag.active && this.drag.body === m;
      let push = pen * 3.8;
      if (isDragged) {
        const intoWall = -(this.drag.targetX - m.x) * nx - (this.drag.targetY - m.y) * ny;
        if (intoWall > 0) push += intoWall * 0.95;
      }
      result.nx += nx * push;
      result.ny += ny * push;
      result.pressure += push;

      const sinkAllowance = Math.min(0.45, push * 0.18);
      const corr = Math.max(0, pen - sinkAllowance);
      m.x += nx * corr;
      m.y += ny * corr;

      const vn = m.vx * nx + m.vy * ny;
      if (vn < 0) {
        const impact = -vn;
        if (impact > 4.0) {
          this.sfx.playBounce(impact);
          m.squishVel -= Math.min(8, impact * 0.45);
          m.squishAngle = Math.atan2(nx, ny) + m.angle;
        }
        const e = impact > 1.8 ? m.restitution : 0;
        m.vx -= (1 + e) * vn * nx;
        m.vy -= (1 + e) * vn * ny;

        const tx = -ny;
        const ty = nx;
        const vt = m.vx * tx + m.vy * ty;
        m.vx -= vt * m.friction * 0.15 * tx;
        m.vy -= vt * m.friction * 0.15 * ty;
        m.angVel -= vt * 0.12;
      }
    };

    checkPlane(this.bounds.bottom + r - m.y, 0, 1);
    checkPlane(m.y + r - this.bounds.top, 0, -1);
    checkPlane(this.bounds.left + r - m.x, 1, 0);
    checkPlane(m.x + r - this.bounds.right, -1, 0);

    return result;
  }

  _collideBoxesBounds(b) {
    const cos = Math.cos(b.angle);
    const sin = Math.sin(b.angle);

    const resolveCorner = (wx, wy, pen, nx, ny) => {
      if (pen <= 0) return;
      b.x += nx * pen;
      b.y += ny * pen;

      const rx = wx - b.x;
      const ry = wy - b.y;
      const vx = b.vx - b.angVel * ry;
      const vy = b.vy + b.angVel * rx;
      const vn = vx * nx + vy * ny;

      if (vn < 0) {
        const impact = -vn;
        if (impact > 2.4) this._playRigidHit(b, impact);
        const e = impact > 1.2 ? b.restitution : 0;
        const rCrossN = rx * ny - ry * nx;
        const denom = b.invMass + rCrossN * rCrossN * b.invInertia;
        const j = (-(1 + e) * vn) / denom;

        b.vx += j * nx * b.invMass;
        b.vy += j * ny * b.invMass;
        b.angVel += rCrossN * j * b.invInertia;

        const tx = -ny;
        const ty = nx;
        const vt = vx * tx + vy * ty;
        const rCrossT = rx * ty - ry * tx;
        const denomT = b.invMass + rCrossT * rCrossT * b.invInertia;
        let jt = -vt / denomT;
        const maxJt = b.friction * Math.abs(j);
        jt = Math.max(-maxJt, Math.min(maxJt, jt));

        b.vx += jt * tx * b.invMass;
        b.vy += jt * ty * b.invMass;
        b.angVel += rCrossT * jt * b.invInertia;
      }
    };

    for (const box of this._getBoxesFor(b)) {
      const signs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (const [sx, sy] of signs) {
        const lx = box.cx + sx * box.hw;
        const ly = box.cy + sy * box.hh;
        const wx = b.x + lx * cos - ly * sin;
        const wy = b.y + lx * sin + ly * cos;

        if (wy < this.bounds.bottom) resolveCorner(wx, wy, this.bounds.bottom - wy, 0, 1);
        if (wy > this.bounds.top) resolveCorner(wx, wy, wy - this.bounds.top, 0, -1);
        if (wx < this.bounds.left) resolveCorner(wx, wy, this.bounds.left - wx, 1, 0);
        if (wx > this.bounds.right) resolveCorner(wx, wy, wx - this.bounds.right, -1, 0);
      }
    }
  }

  _collideMomongaBoxes(b) {
    const m = this.momonga;
    const cos = Math.cos(b.angle);
    const sin = Math.sin(b.angle);
    const invCos = cos;
    const invSin = -sin;

    const dx = m.x - b.x;
    const dy = m.y - b.y;
    const localMx = dx * invCos - dy * invSin;
    const localMy = dx * invSin + dy * invCos;

    let bestPen = 0;
    let bestNx = 0;
    let bestNy = 0;
    let bestContactX = m.x;
    let bestContactY = m.y;

    for (const box of this._getBoxesFor(b)) {
      const clampedX = Math.max(box.cx - box.hw, Math.min(box.cx + box.hw, localMx));
      const clampedY = Math.max(box.cy - box.hh, Math.min(box.cy + box.hh, localMy));
      const diffX = localMx - clampedX;
      const diffY = localMy - clampedY;
      const distSq = diffX * diffX + diffY * diffY;

      if (distSq < m.radius * m.radius) {
        let lnx = 0, lny = 1, pen = 0;
        let contactLX = clampedX, contactLY = clampedY;

        if (distSq > 1e-6) {
          const dist = Math.sqrt(distSq);
          lnx = diffX / dist;
          lny = diffY / dist;
          pen = m.radius - dist;
        } else {
          const penLeft = localMx - (box.cx - box.hw);
          const penRight = (box.cx + box.hw) - localMx;
          const penBot = localMy - (box.cy - box.hh);
          const penTop = (box.cy + box.hh) - localMy;
          const minPen = Math.min(penLeft, penRight, penBot, penTop);
          if (minPen === penTop) { lnx = 0; lny = 1; contactLY = box.cy + box.hh; }
          else if (minPen === penBot) { lnx = 0; lny = -1; contactLY = box.cy - box.hh; }
          else if (minPen === penRight) { lnx = 1; lny = 0; contactLX = box.cx + box.hw; }
          else { lnx = -1; lny = 0; contactLX = box.cx - box.hw; }
          pen = minPen + m.radius;
        }

        if (pen > bestPen) {
          bestPen = pen;
          bestNx = lnx * cos - lny * sin;
          bestNy = lnx * sin + lny * cos;
          bestContactX = b.x + contactLX * cos - contactLY * sin;
          bestContactY = b.y + contactLX * sin + contactLY * cos;
        }
      }
    }

    const result = { nx: 0, ny: 0, pressure: 0 };
    if (bestPen <= 0) return result;

    let push = bestPen * 4.2;
    if (this.drag.active && this.drag.body === m) {
      const intoBody = -(this.drag.targetX - m.x) * bestNx - (this.drag.targetY - m.y) * bestNy;
      if (intoBody > 0) push += intoBody * 1.1;
    }
    if (bestNy < -0.4 && b.y > m.y) push += 0.65;

    result.nx = bestNx * push;
    result.ny = bestNy * push;
    result.pressure = push;

    const totalInvMass = m.invMass + b.invMass;
    const maxSink = b.kind === 'hammer' ? 0.16 : b.kind === 'blender' ? 0.24 : 0.40;
    const sink = Math.min(maxSink, push * (b.kind === 'hammer' ? 0.07 : 0.14));
    const sep = Math.max(0, bestPen - sink);
    m.x += bestNx * sep * (m.invMass / totalInvMass);
    m.y += bestNy * sep * (m.invMass / totalInvMass);
    b.x -= bestNx * sep * (b.invMass / totalInvMass);
    b.y -= bestNy * sep * (b.invMass / totalInvMass);

    const rBx = bestContactX - b.x;
    const rBy = bestContactY - b.y;
    const vBx = b.vx - b.angVel * rBy;
    const vBy = b.vy + b.angVel * rBx;

    const rvx = m.vx - vBx;
    const rvy = m.vy - vBy;
    const vn = rvx * bestNx + rvy * bestNy;

    if (vn < 0) {
      const impact = -vn;
      if (impact > 3.2) {
        this.sfx.playBounce(impact);
        if (impact > 6.5) {
          this._playRigidHit(b, impact * 0.65);
          this.sfx.playSquish(Math.min(1, impact / 12), true);
        }
        m.squishVel -= Math.min(10, impact * 0.55);
        m.squishAngle = Math.atan2(bestNx, bestNy) + m.angle;
      }

      const e = impact > 1.5 ? 0.28 : 0;
      const rBCrossN = rBx * bestNy - rBy * bestNx;
      const denom = m.invMass + b.invMass + rBCrossN * rBCrossN * b.invInertia;
      const j = (-(1 + e) * vn) / denom;

      m.vx += j * bestNx * m.invMass;
      m.vy += j * bestNy * m.invMass;
      b.vx -= j * bestNx * b.invMass;
      b.vy -= j * bestNy * b.invMass;
      b.angVel -= rBCrossN * j * b.invInertia;

      const tx = -bestNy;
      const ty = bestNx;
      const vt = rvx * tx + rvy * ty;
      const jt = -vt * 0.25;
      m.vx += jt * tx * 0.85;
      m.vy += jt * ty * 0.85;
      m.angVel -= vt * 0.14;
    }

    return result;
  }

  _collideBoxBodies(bodyA, bodyB) {
    this._resolveCornersAgainstBody(bodyA, bodyB);
    this._resolveCornersAgainstBody(bodyB, bodyA);
  }

  _resolveCornersAgainstBody(src, dst) {
    const cosS = Math.cos(src.angle);
    const sinS = Math.sin(src.angle);
    const cosD = Math.cos(dst.angle);
    const sinD = Math.sin(dst.angle);
    const invCosD = cosD;
    const invSinD = -sinD;
    const totalInvMass = src.invMass + dst.invMass;

    for (const boxS of this._getBoxesFor(src)) {
      const signs = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
      for (const [sx, sy] of signs) {
        const lxS = boxS.cx + sx * boxS.hw;
        const lyS = boxS.cy + sy * boxS.hh;
        const wx = src.x + lxS * cosS - lyS * sinS;
        const wy = src.y + lxS * sinS + lyS * cosS;

        const dx = wx - dst.x;
        const dy = wy - dst.y;
        const lxD = dx * invCosD - dy * invSinD;
        const lyD = dx * invSinD + dy * invCosD;

        let bestPen = 0, bestLNx = 0, bestLNy = 0;

        for (const boxD of this._getBoxesFor(dst)) {
          const px = boxD.hw - Math.abs(lxD - boxD.cx);
          const py = boxD.hh - Math.abs(lyD - boxD.cy);
          if (px > 0 && py > 0) {
            let pen, lnx = 0, lny = 0;
            if (px < py) { pen = px; lnx = lxD >= boxD.cx ? 1 : -1; }
            else { pen = py; lny = lyD >= boxD.cy ? 1 : -1; }
            if (pen > bestPen) { bestPen = pen; bestLNx = lnx; bestLNy = lny; }
          }
        }

        if (bestPen > 0) {
          const nx = bestLNx * cosD - bestLNy * sinD;
          const ny = bestLNx * sinD + bestLNy * cosD;

          src.x += nx * bestPen * (src.invMass / totalInvMass);
          src.y += ny * bestPen * (src.invMass / totalInvMass);
          dst.x -= nx * bestPen * (dst.invMass / totalInvMass);
          dst.y -= ny * bestPen * (dst.invMass / totalInvMass);

          const rSx = wx - src.x, rSy = wy - src.y;
          const rDx = wx - dst.x, rDy = wy - dst.y;
          const vSx = src.vx - src.angVel * rSy, vSy = src.vy + src.angVel * rSx;
          const vDx = dst.vx - dst.angVel * rDy, vDy = dst.vy + dst.angVel * rDx;
          const rvx = vSx - vDx, rvy = vSy - vDy;
          const vn = rvx * nx + rvy * ny;

          if (vn < 0) {
            const impact = -vn;
            if (impact > 2.6) {
              this._playRigidHit(src, impact * 0.75);
              this._playRigidHit(dst, impact * 0.75);
            }
            const e = impact > 1.2 ? Math.min(src.restitution, dst.restitution) : 0;
            const rSCrossN = rSx * ny - rSy * nx;
            const rDCrossN = rDx * ny - rDy * nx;
            const denom = src.invMass + dst.invMass +
              rSCrossN * rSCrossN * src.invInertia +
              rDCrossN * rDCrossN * dst.invInertia;
            const j = (-(1 + e) * vn) / denom;

            src.vx += j * nx * src.invMass;
            src.vy += j * ny * src.invMass;
            src.angVel += rSCrossN * j * src.invInertia;

            dst.vx -= j * nx * dst.invMass;
            dst.vy -= j * ny * dst.invMass;
            dst.angVel -= rDCrossN * j * dst.invInertia;

            const tx = -ny, ty = nx;
            const vt = rvx * tx + rvy * ty;
            const rSCrossT = rSx * ty - rSy * tx;
            const rDCrossT = rDx * ty - rDy * tx;
            const denomT = src.invMass + dst.invMass +
              rSCrossT * rSCrossT * src.invInertia +
              rDCrossT * rDCrossT * dst.invInertia;
            let jt = -vt / denomT;
            const maxJt = 0.5 * Math.abs(j);
            jt = Math.max(-maxJt, Math.min(maxJt, jt));

            src.vx += jt * tx * src.invMass;
            src.vy += jt * ty * src.invMass;
            src.angVel += rSCrossT * jt * src.invInertia;

            dst.vx -= jt * tx * dst.invMass;
            dst.vy -= jt * ty * dst.invMass;
            dst.angVel -= rDCrossT * jt * dst.invInertia;
          }
        }
      }
    }
  }

  _lerpAngle(a, b, t) {
    let diff = ((b - a + Math.PI) % (Math.PI * 2)) - Math.PI;
    if (diff < -Math.PI) diff += Math.PI * 2;
    return a + diff * t;
  }
}
