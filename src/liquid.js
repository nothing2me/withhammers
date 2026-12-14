// Interactive Momonga Liquid made from 1:1 UV-sliced pieces of assets/momonga.png
// Renders as a single WebGL BufferGeometry mesh using the actual Momonga texture.
import * as THREE from 'three';

export class MomongaLiquid {
  constructor(sfx) {
    this.sfx = sfx;
    this.active = false;
    this.timer = 0;
    this.particles = [];
    this.templates = [];
    this.gravity = -24;

    this.geometry = new THREE.BufferGeometry();
    this.material = new THREE.MeshBasicMaterial({
      transparent: true,
      alphaTest: 0.02,
      side: THREE.DoubleSide,
    });
    this.mesh = new THREE.Mesh(this.geometry, this.material);
    this.mesh.position.z = 0.035; // Behind blender glass (z=0.06)
    this.mesh.visible = false;
    this.mesh.frustumCulled = false;

    this.pointer = { active: false, x: 0, y: 0, prevX: 0, prevY: 0 };
    this.grid = new Map();
    this.posArray = null;
  }

  initFromTexture(texture, renderW, renderH) {
    this.material.map = texture;
    this.material.needsUpdate = true;

    const img = texture.image;
    const cols = 22;
    const rows = 21;
    const sampleW = cols * 4;
    const sampleH = rows * 4;

    const c = document.createElement('canvas');
    c.width = sampleW;
    c.height = sampleH;
    const ctx = c.getContext('2d');
    ctx.drawImage(img, 0, 0, sampleW, sampleH);
    const data = ctx.getImageData(0, 0, sampleW, sampleH).data;

    const cellW = renderW / cols;
    const cellH = renderH / rows;
    this.templates = [];

    for (let r = 0; r < rows; r++) {
      for (let col = 0; col < cols; col++) {
        // Check if this cell contains any visible pixels of Momonga
        let hasOpaque = false;
        for (let sy = 0; sy < 4 && !hasOpaque; sy++) {
          for (let sx = 0; sx < 4; sx++) {
            const px = col * 4 + sx;
            const py = r * 4 + sy;
            if (data[(py * sampleW + px) * 4 + 3] > 25) {
              hasOpaque = true;
              break;
            }
          }
        }
        if (!hasOpaque) continue;

        const u0 = col / cols;
        const u1 = (col + 1) / cols;
        // Three.js V=1 is top of image, V=0 is bottom
        const v1 = 1.0 - r / rows;
        const v0 = 1.0 - (r + 1) / rows;

        const lx = ((col + 0.5) / cols - 0.5) * renderW;
        const ly = (0.5 - (r + 0.5) / rows) * renderH;

        this.templates.push({
          lx,
          ly,
          hw: cellW * 0.58, // Slight overlap so pieces tile seamlessly 1:1
          hh: cellH * 0.58,
          u0,
          v0,
          u1,
          v1,
        });
      }
    }

    // Build static UV & index buffers for all templates
    const count = this.templates.length;
    this.posArray = new Float32Array(count * 4 * 3);
    const uvArray = new Float32Array(count * 4 * 2);
    const indices = new Uint16Array(count * 6);

    for (let i = 0; i < count; i++) {
      const t = this.templates[i];
      const uBase = i * 8;
      // 0: bottom-left, 1: bottom-right, 2: top-right, 3: top-left
      uvArray[uBase + 0] = t.u0; uvArray[uBase + 1] = t.v0;
      uvArray[uBase + 2] = t.u1; uvArray[uBase + 3] = t.v0;
      uvArray[uBase + 4] = t.u1; uvArray[uBase + 5] = t.v1;
      uvArray[uBase + 6] = t.u0; uvArray[uBase + 7] = t.v1;

      const vIdx = i * 4;
      const iBase = i * 6;
      indices[iBase + 0] = vIdx + 0;
      indices[iBase + 1] = vIdx + 1;
      indices[iBase + 2] = vIdx + 2;
      indices[iBase + 3] = vIdx + 0;
      indices[iBase + 4] = vIdx + 2;
      indices[iBase + 5] = vIdx + 3;
    }

    this.geometry.setAttribute('position', new THREE.BufferAttribute(this.posArray, 3));
    this.geometry.setAttribute('uv', new THREE.BufferAttribute(uvArray, 2));
    this.geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  }

  spawn(blender, duration = 30.0) {
    this.active = true;
    this.timer = duration;
    this.particles = [];
    this.mesh.visible = true;

    const cosB = Math.cos(blender.angle);
    const sinB = Math.sin(blender.angle);

    for (const tpl of this.templates) {
      // Map Momonga's 1:1 layout snugly inside the jar interior (lx in [-0.76, +0.48], ly in [0.42, 2.25])
      const jarLX = -0.14 + tpl.lx * 0.56;
      const jarLY = 1.32 + tpl.ly * 0.68;
      const wx = blender.x + jarLX * cosB - jarLY * sinB;
      const wy = blender.y + jarLX * sinB + jarLY * cosB;

      this.particles.push({
        x: wx,
        y: wy,
        lx: tpl.lx,
        ly: tpl.ly,
        hw: tpl.hw,
        hh: tpl.hh,
        vx: (Math.random() - 0.5) * 2.8,
        vy: (Math.random() - 0.5) * 2.2,
        angle: (Math.random() - 0.5) * 0.4,
        angVel: (Math.random() - 0.5) * 4.0,
        r: 0.065,
      });
    }
  }

  clear() {
    this.active = false;
    this.particles = [];
    this.mesh.visible = false;
    this.pointer.active = false;
  }

  getCenterOfMass() {
    if (this.particles.length === 0) return { x: 0, y: 0 };
    let sx = 0, sy = 0;
    for (const p of this.particles) {
      sx += p.x;
      sy += p.y;
    }
    return { x: sx / this.particles.length, y: sy / this.particles.length };
  }

  hitTest(wx, wy) {
    if (!this.active) return false;
    for (const p of this.particles) {
      const dx = wx - p.x;
      const dy = wy - p.y;
      if (dx * dx + dy * dy <= 0.45 * 0.45) return true;
    }
    return false;
  }

  startPointer(wx, wy) {
    this.pointer.active = true;
    this.pointer.x = wx;
    this.pointer.y = wy;
    this.pointer.prevX = wx;
    this.pointer.prevY = wy;
    this.sfx.playLiquidSplash(0.45);
  }

  movePointer(wx, wy) {
    this.pointer.x = wx;
    this.pointer.y = wy;
  }

  endPointer() {
    this.pointer.active = false;
  }

  step(dt, world) {
    if (!this.active) return false;
    const clampedDt = Math.min(dt, 0.033);
    this.timer -= clampedDt;

    if (this.timer <= 0) {
      return true;
    }

    const reforming = this.timer < 0.6;
    const com = reforming ? this.getCenterOfMass() : null;

    let ptrVX = 0, ptrVY = 0;
    if (this.pointer.active) {
      ptrVX = (this.pointer.x - this.pointer.prevX) / Math.max(0.008, clampedDt);
      ptrVY = (this.pointer.y - this.pointer.prevY) / Math.max(0.008, clampedDt);
      const spd = Math.hypot(ptrVX, ptrVY);
      if (spd > 28) {
        ptrVX = (ptrVX / spd) * 28;
        ptrVY = (ptrVY / spd) * 28;
      }
      if (spd > 6) {
        this.sfx.playLiquidSplash(Math.min(1, spd / 20));
      }
      this.pointer.prevX = this.pointer.x;
      this.pointer.prevY = this.pointer.y;
    }

    const substeps = 4;
    const subDt = clampedDt / substeps;
    const rigidBodies = [...world.rigidBoxBodies, world.blender];
    if (!world.lid.attached) rigidBodies.push(world.lid);

    const cellSize = 0.15;

    for (let s = 0; s < substeps; s++) {
      for (const p of this.particles) {
        if (reforming) {
          const tx = com.x + p.lx;
          const ty = com.y + p.ly;
          p.vx += (tx - p.x) * 60 * subDt;
          p.vy += (ty - p.y) * 60 * subDt;
          p.vx *= 0.86;
          p.vy *= 0.86;
          p.angle += (0 - p.angle) * Math.min(1, subDt * 12);
          p.angVel = 0;
        } else {
          p.vy += this.gravity * subDt;
          p.vx *= Math.pow(0.992, subDt * 60);
          p.vy *= Math.pow(0.995, subDt * 60);
          p.angle += p.angVel * subDt;
          p.angVel *= Math.pow(0.95, subDt * 60);

          if (this.pointer.active) {
            const dx = p.x - this.pointer.x;
            const dy = p.y - this.pointer.y;
            const distSq = dx * dx + dy * dy;
            if (distSq < 1.1 * 1.1) {
              const w = 1.0 - Math.sqrt(distSq) / 1.1;
              p.vx += (ptrVX - p.vx) * w * 14 * subDt;
              p.vy += (ptrVY - p.vy) * w * 14 * subDt + 4.0 * w * subDt;
              p.angVel += (ptrVX * 0.15 - p.angVel) * w * subDt;
            }
          }
        }

        p.x += p.vx * subDt;
        p.y += p.vy * subDt;
      }

      if (!reforming) {
        this.grid.clear();
        for (let i = 0; i < this.particles.length; i++) {
          const p = this.particles[i];
          const gx = Math.floor(p.x / cellSize);
          const gy = Math.floor(p.y / cellSize);
          const key = (gx + 512) * 1024 + (gy + 512);
          let bucket = this.grid.get(key);
          if (!bucket) {
            bucket = [];
            this.grid.set(key, bucket);
          }
          bucket.push(i);
        }

        const minDist = 0.115;
        const minDistSq = minDist * minDist;
        for (let i = 0; i < this.particles.length; i++) {
          const a = this.particles[i];
          const gx = Math.floor(a.x / cellSize);
          const gy = Math.floor(a.y / cellSize);

          for (let oy = -1; oy <= 1; oy++) {
            for (let ox = -1; ox <= 1; ox++) {
              const key = (gx + ox + 512) * 1024 + (gy + oy + 512);
              const bucket = this.grid.get(key);
              if (!bucket) continue;
              for (let k = 0; k < bucket.length; k++) {
                const j = bucket[k];
                if (j <= i) continue;
                const b = this.particles[j];
                const dx = b.x - a.x;
                const dy = b.y - a.y;
                const distSq = dx * dx + dy * dy;
                if (distSq > 1e-6 && distSq < minDistSq) {
                  const dist = Math.sqrt(distSq);
                  const pen = (minDist - dist) * 0.45;
                  const nx = dx / dist;
                  const ny = dy / dist;
                  a.x -= nx * pen;
                  a.y -= ny * pen;
                  b.x += nx * pen;
                  b.y += ny * pen;

                  const rvx = b.vx - a.vx;
                  const rvy = b.vy - a.vy;
                  const vn = rvx * nx + rvy * ny;
                  if (vn < 0) {
                    const imp = -vn * 0.3;
                    a.vx -= nx * imp;
                    a.vy -= ny * imp;
                    b.vx += nx * imp;
                    b.vy += ny * imp;
                  }
                }
              }
            }
          }
        }
      }

      for (const p of this.particles) {
        if (p.y - p.r < world.bounds.bottom) {
          p.y = world.bounds.bottom + p.r;
          if (p.vy < -3.5) this.sfx.playLiquidSplash(Math.min(0.65, -p.vy / 14));
          if (p.vy < 0) p.vy *= -0.14;
          p.vx *= 0.90;
        } else if (p.y + p.r > world.bounds.top) {
          p.y = world.bounds.top - p.r;
          if (p.vy > 0) p.vy *= -0.2;
        }
        if (p.x - p.r < world.bounds.left) {
          p.x = world.bounds.left + p.r;
          if (p.vx < 0) p.vx *= -0.25;
        } else if (p.x + p.r > world.bounds.right) {
          p.x = world.bounds.right - p.r;
          if (p.vx > 0) p.vx *= -0.25;
        }

        for (const rb of rigidBodies) {
          const cos = Math.cos(rb.angle);
          const sin = Math.sin(rb.angle);
          const dx = p.x - rb.x;
          const dy = p.y - rb.y;
          const lx = dx * cos + dy * sin;
          const ly = -dx * sin + dy * cos;

          const boxes = rb.kind === 'blender' ? rb.getActiveBoxes(world.lid.attached) : rb.boxes;
          for (const box of boxes) {
            const cx = Math.max(box.cx - box.hw, Math.min(box.cx + box.hw, lx));
            const cy = Math.max(box.cy - box.hh, Math.min(box.cy + box.hh, ly));
            const diffX = lx - cx;
            const diffY = ly - cy;
            const dSq = diffX * diffX + diffY * diffY;
            if (dSq < p.r * p.r) {
              let lnx = 0, lny = 1, pen = 0;
              if (dSq > 1e-6) {
                const d = Math.sqrt(dSq);
                lnx = diffX / d;
                lny = diffY / d;
                pen = p.r - d;
              } else {
                const pL = lx - (box.cx - box.hw);
                const pR = (box.cx + box.hw) - lx;
                const pB = ly - (box.cy - box.hh);
                const pT = (box.cy + box.hh) - ly;
                const m = Math.min(pL, pR, pB, pT);
                if (m === pT) { lnx = 0; lny = 1; }
                else if (m === pB) { lnx = 0; lny = -1; }
                else if (m === pR) { lnx = 1; lny = 0; }
                else { lnx = -1; lny = 0; }
                pen = m + p.r;
              }

              const nx = lnx * cos - lny * sin;
              const ny = lnx * sin + lny * cos;
              p.x += nx * pen;
              p.y += ny * pen;

              const vn = p.vx * nx + p.vy * ny;
              if (vn < 0) {
                p.vx -= 1.15 * vn * nx;
                p.vy -= 1.15 * vn * ny;
                p.vx += rb.vx * 0.08;
                p.vy += rb.vy * 0.08;
                p.angVel += (p.vx * ny - p.vy * nx) * 0.12;
              }
            }
          }
        }
      }
    }

    return false;
  }

  render() {
    if (!this.active || !this.posArray) return;
    const pos = this.posArray;
    const count = this.particles.length;

    for (let i = 0; i < count; i++) {
      const p = this.particles[i];
      const c = Math.cos(p.angle);
      const s = Math.sin(p.angle);
      const hw = p.hw;
      const hh = p.hh;
      const b = i * 12;

      // 0: (-hw, -hh)
      pos[b + 0] = p.x + (-hw * c - -hh * s);
      pos[b + 1] = p.y + (-hw * s + -hh * c);
      pos[b + 2] = 0;
      // 1: (+hw, -hh)
      pos[b + 3] = p.x + (hw * c - -hh * s);
      pos[b + 4] = p.y + (hw * s + -hh * c);
      pos[b + 5] = 0;
      // 2: (+hw, +hh)
      pos[b + 6] = p.x + (hw * c - hh * s);
      pos[b + 7] = p.y + (hw * s + hh * c);
      pos[b + 8] = 0;
      // 3: (-hw, +hh)
      pos[b + 9] = p.x + (-hw * c - hh * s);
      pos[b + 10] = p.y + (-hw * s + hh * c);
      pos[b + 11] = 0;
    }

    this.geometry.attributes.position.needsUpdate = true;
  }
}
