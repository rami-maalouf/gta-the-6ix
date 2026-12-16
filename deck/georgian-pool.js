import * as T from "./three.js";

// Nine-foot table, metres in local X/Z. Angles start down the long rail.
const X = 1.27,
  Z = 0.635,
  bed = 0.76,
  R = 0.028575,
  step = 1 / 240;
const pockets = [-X, 0, X].flatMap((x) => [-Z, Z].map((z) => ({ x, z })));
export const poolDimensions = { X, Z, R, bed, pockets, pocketRadius: 0.074, maxSpeed: 4.4 };

// Unit direction in the horizontal plane. Inset by the radius when
// measuring ball travel, or use the full distance for the player's reach.
export function railDistance(p, dx, dz, inset = 0) {
  return Math.min(
    dx ? (X - inset - Math.sign(dx) * p.x) / Math.abs(dx) : Infinity,
    dz ? (Z - inset - Math.sign(dz) * p.z) / Math.abs(dz) : Infinity,
  );
}
const colors = [
  "#fffbe8",
  "#f3b90c",
  "#214ec4",
  "#df3125",
  "#793a93",
  "#f47517",
  "#00815a",
  "#98212e",
  "#171920",
];
const rack = [1, 11, 2, 4, 8, 13, 12, 5, 14, 6, 7, 15, 3, 10, 9];

function texture(draw) {
  // Hostless physics tests also build the scene graph.
  if (typeof document === "undefined") return null;
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  draw(canvas.getContext("2d"));
  const map = new T.CanvasTexture(canvas);
  map.colorSpace = T.SRGBColorSpace;
  return map;
}

function ballPaint(n) {
  const color = colors[n > 8 ? n - 8 : n];
  const map = n
    ? texture((c) => {
        c.fillStyle = colors[0];
        c.fillRect(0, 0, 256, 128);
        c.fillStyle = color;
        c.fillRect(0, n > 8 ? 39 : 0, 256, n > 8 ? 50 : 128);
        for (const x of [64, 192]) {
          c.fillStyle = colors[0];
          c.beginPath();
          c.arc(x, 64, 17, 0, Math.PI * 2);
          c.fill();
          c.fillStyle = "#181718";
          c.font = "bold 22px Arial";
          c.textAlign = "center";
          c.fillText(n, x, 72, 27);
        }
      })
    : null;
  return new T.MeshStandardMaterial({ map, color: map ? "white" : color, roughness: 0.18 });
}

function table(group) {
  const grain = texture((c) => {
    c.fillStyle = "#302d2c";
    c.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 220; i++) {
      c.strokeStyle = i % 3 ? "#120f0e20" : "#bcc1ba18";
      c.beginPath();
      c.moveTo(0, i * 0.6);
      c.bezierCurveTo(100, i * 0.6 + 8 * Math.sin(i / 13), 160, i * 0.6 - 4, 256, i * 0.6);
      c.stroke();
    }
  });
  const wood = new T.MeshStandardMaterial({ map: grain, color: grain ? "white" : 0x302d2c, roughness: 0.34 });
  const gold = new T.MeshStandardMaterial({ color: 0xc0b39c, metalness: 0.45, roughness: 0.28 });
  const leather = new T.MeshStandardMaterial({ color: 0x231918 });
  const hole = new T.MeshBasicMaterial({ color: 0x0b0907 });
  const cloth = texture((c) => {
    c.fillStyle = "#786c67";
    c.fillRect(0, 0, 256, 128);
    for (let i = 0; i < 256; i++) {
      c.fillStyle = i % 2 ? "#463e3914" : "#eddfc91a";
      c.fillRect(i, 0, 1, 128);
    }
    for (let i = 0; i < 10; i++) {
      c.strokeStyle = "#342b2818";
      c.strokeRect(i + 0.5, i + 0.5, 255 - 2 * i, 127 - 2 * i);
    }
    c.fillStyle = "#eaecdb";
    c.beginPath();
    c.arc(192, 64, 1, 0, Math.PI * 2);
    c.fill();
  });
  const felt = new T.MeshStandardMaterial({ map: cloth, color: cloth ? "white" : 0x786c67, roughness: 1 });
  const rail = new T.MeshStandardMaterial({ color: 0x544843, roughness: 0.93 });
  const parts = new Map();
  function part(mat, geo, x, y, z) {
    if (!parts.has(mat)) parts.set(mat, []);
    parts.get(mat).push(geo.translate(x, y, z));
  }
  function box(mat, x, y, z, w, h, d) {
    part(mat, new T.RoundedBoxGeometry(w, h, d, 1, 0.009), x, y, z);
  }
  box(wood, 0, 0.63, 0, 2.77, 0.19, 1.5);
  box(gold, 0, 0.57, 0, 2.78, 0.008, 1.51);
  box(rail, 0, bed - 0.026, 0, 2.68, 0.05, 1.41);
  part(felt, new T.PlaneGeometry(2 * X, 2 * Z).rotateX(-Math.PI / 2), 0, bed, 0);
  for (const a of [-1, 1]) {
    box(wood, 0, 0.765, a * (Z + 0.1), 2.84, 0.11, 0.1);
    box(wood, a * (X + 0.1), 0.765, 0, 0.1, 0.11, 1.38);
    box(rail, a * (X + 0.025), 0.784, 0, 0.05, 0.048, 1.12);
    for (const b of [-1, 1]) {
      box(rail, (a * X) / 2, 0.784, b * (Z + 0.025), 1.12, 0.048, 0.05);
      const x = a * 1.09,
        z = b * 0.46;
      part(wood, new T.CylinderGeometry(0.115, 0.072, 0.5, 24), x, 0.3, z);
      part(gold, new T.CylinderGeometry(0.078, 0.082, 0.06, 24), x, 0.03, z);
      box(leather, x, 0.5, z, 0.25, 0.08, 0.25);
      for (let i = 1; i <= 3; i++) {
        part(gold, new T.CylinderGeometry(0.011, 0.011, 0.004, 4), (a * X * i) / 4, 0.821, b * (Z + 0.1));
      }
    }
  }
  for (const { x, z } of pockets) {
    part(hole, new T.CylinderGeometry(0.072, 0.072, 0.002, 32), x, bed + 0.001, z);
    part(leather, new T.TorusGeometry(0.072, 0.005, 8, 32).rotateX(Math.PI / 2), x, bed + 0.002, z);
  }
  for (const [mat, pieces] of parts) {
    const mesh = new T.Mesh(T.mergeGeometries(pieces.map((p) => (p.index ? p.toNonIndexed() : p))), mat);
    mesh.receiveShadow = true;
    group.add(mesh);
  }
  const occlusion = texture((c) => {
    c.translate(128, 64);
    c.scale(2, 1);
    const gradient = c.createRadialGradient(0, 0, 0, 0, 0, 64);
    gradient.addColorStop(0, "#170d079e");
    gradient.addColorStop(0.6, "#170d0758");
    gradient.addColorStop(1, "#170d0700");
    c.fillStyle = gradient;
    c.fillRect(-64, -64, 128, 128);
  });
  if (occlusion) {
    const shadow = new T.Mesh(
      new T.PlaneGeometry(4, 2.45).rotateX(-Math.PI / 2),
      new T.MeshBasicMaterial({ map: occlusion, transparent: true, depthWrite: false }),
    );
    shadow.position.y = 0.004;
    group.add(shadow);
  }
  return occlusion;
}

function collide(a, b) {
  const dx = b.x - a.x,
    dz = b.z - a.z;
  const d2 = dx * dx + dz * dz;
  if (d2 >= 4 * R * R || !d2) return;
  const d = Math.sqrt(d2),
    nx = dx / d,
    nz = dz / d;
  const push = (2 * R - d) / 2;
  a.x -= nx * push;
  a.z -= nz * push;
  b.x += nx * push;
  b.z += nz * push;
  const closing = (a.vx - b.vx) * nx + (a.vz - b.vz) * nz;
  if (closing <= 0) return;
  const impulse = closing * 0.98;
  a.vx -= nx * impulse;
  a.vz -= nz * impulse;
  b.vx += nx * impulse;
  b.vz += nz * impulse;
}

function advance(b) {
  const speed = Math.hypot(b.vx, b.vz);
  if (speed) {
    b.x += b.vx * step;
    b.z += b.vz * step;
    const drag = Math.max(0, 1 - step * (0.43 / speed + 0.16));
    b.vx *= drag;
    b.vz *= drag;
  }
  if (pockets.some((p) => (p.x - b.x) ** 2 + (p.z - b.z) ** 2 < poolDimensions.pocketRadius ** 2)) {
    b.sunk = true;
    b.vx = b.vz = 0;
    return;
  }
  if (Math.abs(b.x) > X - R) {
    b.x = Math.sign(b.x) * (X - R);
    b.vx = -Math.sign(b.x) * Math.abs(b.vx) * 0.81;
  }
  if (Math.abs(b.z) > Z - R) {
    b.z = Math.sign(b.z) * (Z - R);
    b.vz = -Math.sign(b.z) * Math.abs(b.vz) * 0.81;
  }
}

export function createPool() {
  const group = new T.Group();
  const shadowMap = table(group);
  const sphere = new T.SphereGeometry(R, 24, 16);
  const shade = new T.CylinderGeometry(R * 1.04, R * 1.04, 0.001, 20);
  const tint = new T.MeshBasicMaterial({ color: 0x00140b, transparent: true, opacity: 0.47 });
  const balls = [0, ...rack].map((n) => {
    const mesh = new T.Mesh(sphere, ballPaint(n));
    const shadow = new T.Mesh(shade, tint);
    group.add(mesh, shadow);
    return { n, mesh, shadow };
  });
  const cue = balls[0];
  const guide = new T.Group();
  const chalk = new T.MeshBasicMaterial({ color: 0xfff4cf, transparent: true, opacity: 0.76 });
  const line = new T.Mesh(new T.BoxGeometry(1, 0.002, 0.005), chalk);
  const ring = new T.Mesh(new T.TorusGeometry(R, 0.002, 6, 28).rotateX(Math.PI / 2), chalk);
  const stick = new T.Mesh(
    new T.CylinderGeometry(0.006, 0.016, 1.4, 16).rotateZ(-Math.PI / 2),
    new T.MeshStandardMaterial({ color: 0xdfb77d }),
  );
  stick.rotation.z = -0.115;
  guide.add(line, ring, stick);
  group.add(guide);
  let moving,
    scratch,
    shots,
    elapsed,
    angle = null,
    strength = 1;
  const remaining = () => balls.filter((b) => b !== cue && !b.sunk).length;
  const ready = () => !moving && remaining() > 0;

  function aim(a, power = 1) {
    angle = a;
    strength = Math.max(0, Math.min(power, 1));
    guide.visible = Number.isFinite(a) && ready();
    if (!guide.visible) return;
    const dx = Math.cos(a),
      dz = Math.sin(a);
    let distance = railDistance(cue, dx, dz, R);
    // Intersection with each expanded ball gives the cue centre at impact.
    for (const b of balls) {
      if (b.sunk || b === cue) continue;
      const x = b.x - cue.x,
        z = b.z - cue.z;
      const along = x * dx + z * dz,
        across = x * dz - z * dx;
      if (along > 0 && Math.abs(across) <= 2 * R)
        distance = Math.min(distance, along - Math.sqrt(4 * R * R - across * across));
    }
    guide.position.set(cue.x, bed + R, cue.z);
    guide.rotation.y = -a;
    ring.position.x = Math.max(0, distance);
    line.scale.x = Math.max(0, distance - 2 * R);
    line.position.x = distance / 2;
    stick.position.set(-0.745 - strength * 0.17, 0.085 + strength * 0.02, 0);
  }

  function sync() {
    for (const b of balls) {
      b.mesh.visible = b.shadow.visible = !b.sunk;
      b.mesh.position.set(b.x, bed + R, b.z);
      b.shadow.position.set(b.x, bed + 0.001, b.z);
    }
  }

  function reset() {
    moving = scratch = false;
    shots = elapsed = 0;
    let row = 0,
      column = 0;
    for (const b of balls) {
      b.sunk = false;
      b.vx = b.vz = 0;
      b.mesh.rotation.set(Math.PI / 2, 0, 0);
      b.x = b === cue ? -X / 2 : X / 2 + row * R * Math.sqrt(3);
      b.z = (2 * column - row) * R;
      if (b !== cue && ++column > row) {
        row++;
        column = 0;
      }
    }
    sync();
    aim(angle, strength);
  }

  function shoot(a, power = 1) {
    if (!ready() || !Number.isFinite(a) || !Number.isFinite(power) || power <= 0) return false;
    const speed = poolDimensions.maxSpeed * Math.min(1, power);
    scratch = false;
    cue.vx = Math.cos(a) * speed;
    cue.vz = Math.sin(a) * speed;
    moving = true;
    guide.visible = false;
    shots++;
    return true;
  }

  const axis = new T.Vector3();
  function update(dt) {
    if (!moving || !Number.isFinite(dt) || dt <= 0) return;
    elapsed += Math.min(0.25, dt);
    while (elapsed >= step && moving) {
      elapsed -= step;
      for (const a of balls) {
        if (a.sunk) continue;
        const speed = Math.hypot(a.vx, a.vz);
        if (speed) a.mesh.rotateOnWorldAxis(axis.set(a.vz / speed, 0, -a.vx / speed), (speed * step) / R);
        advance(a);
      }
      for (let i = 0; i < balls.length; i++) {
        if (balls[i].sunk) continue;
        for (let j = i + 1; j < balls.length; j++) if (!balls[j].sunk) collide(balls[i], balls[j]);
      }
      moving = balls.some((b) => b.vx || b.vz);
      if (!moving) {
        elapsed = 0;
        if (cue.sunk) {
          scratch = true;
          // Sixteen disjoint candidates guarantee at least one free spot.
          for (let i = 0; i < 16; i++) {
            cue.x = -X / 2 - Math.floor(i / 4) * 0.13;
            cue.z = [0, -0.13, 0.13, 0.26][i % 4];
            if (!balls.some((b) => !b.sunk && Math.hypot(cue.x - b.x, cue.z - b.z) < 2 * R)) break;
          }
          cue.sunk = false;
        }
        aim(angle, strength);
      }
    }
    sync();
  }

  reset();
  return {
    group,
    shadowMap,
    balls,
    cue,
    update,
    aim,
    shoot,
    reset,
    get moving() {
      return moving;
    },
    get scratch() {
      return scratch;
    },
    get ready() {
      return ready();
    },
    get remaining() {
      return remaining();
    },
    get shots() {
      return shots;
    },
  };
}
