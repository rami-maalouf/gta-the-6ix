import * as T from "./three.js";
import { randomStream } from "./surfaces.js";
import { projectSkid } from "./crash-projection.js";

// World-space particles stay where the fuselage scraped the runway, even
// when the camera swings around or the aircraft slides away from the impact.
function plume() {
  const material = new T.ShaderMaterial({
    transparent: true,
    depthWrite: false,
    vertexShader: `
      varying vec2 p;
      varying float life;
      varying float spark;
      void main() {
        // Translation holds the emission point, first column the velocity,
        // second column the age, lifetime and particle type.
        vec3 v = instanceMatrix[0].xyz;
        float t = instanceMatrix[1].x;
        life = t / instanceMatrix[1].y;
        spark = instanceMatrix[1].z;
        vec3 origin = instanceMatrix[3].xyz;
        vec3 pos = origin + v * (abs(spark) > .5 ? t : 1. - exp(-t));
        p = position.xy * 2.;
        vec2 offset;
        if (abs(spark) > .5) {
          pos.y -= 4.905 * t * t;
          v.y -= 9.81 * t;
          vec2 streak = (mat3(viewMatrix) * v).xy;
          vec2 side = normalize(vec2(streak.y, -streak.x) + .0001);
          offset = side * p.x * (spark < 0. ? .23 : .095) + streak * p.y * .028;
          if (pos.y < .12) life = 1.;
        } else {
          pos.y += t * (1. + life);
          offset = p * (.55 + sqrt(life) * 5.6);
        }
        vec4 eye = viewMatrix * vec4(pos, 1.);
        eye.xy += offset;
        gl_Position = projectionMatrix * eye;
      }`,
    fragmentShader: `
      varying vec2 p;
      varying float life;
      varying float spark;
      void main() {
        float edge = dot(p,p);
        if (spark < -.5) {
          gl_FragColor = vec4(.81,.92,.98,(1.-life) * (1.-smoothstep(.05,1.,edge)));
        } else if (spark < .5) {
          // Uneven edges keep overlapping dust puffs from forming circles.
          edge += .11*sin(p.x*8.+life*6.) * sin(p.y*9.-life*4.);
          float alpha = (1.-smoothstep(.02,1.,edge)) * (1.-life);
          gl_FragColor = vec4(mix(vec3(.19,.18,.17), vec3(.70,.68,.62), life + .16*p.y), .46*alpha);
        } else {
          vec3 heat = mix(vec3(1.,.86,.46), vec3(1.,.29,.02), life);
          gl_FragColor = vec4(heat, (1.-life*life) * (1.-smoothstep(.18,1.,edge)));
        }
      }`,
  });
  const mesh = new T.InstancedMesh(new T.PlaneGeometry(), material, 256);
  mesh.frustumCulled = false;
  mesh.count = 0;
  mesh.name = "aircraft scrape";
  return mesh;
}

export function crashEffects(scene) {
  const cloud = plume();
  const shards = new T.InstancedMesh(
    new T.BoxGeometry(.29, .08, .52),
    new T.MeshStandardMaterial({ color: 0x626671, metalness: .52, roughness: .51 }),
    16,
  );
  shards.name = "aircraft fragments";
  shards.frustumCulled = false;
  scene.add(cloud, shards);
  const matrix = new T.Matrix4(), bit = new T.Object3D();
  let random, grounded, interval, elapsed, started;
  const particles = [], pieces = [];
  function reset() {
    random = randomStream(812);
    grounded = started = false;
    elapsed = interval = 0;
    particles.length = pieces.length = 0;
    cloud.visible = shards.visible = false;
    cloud.count = shards.count = 0;
  }
  reset();

  function emit(pose, burst) {
    const { x, y, z, heading, speed, impactSpeed, water } = pose;
    const skid = projectSkid(pose);
    const dx = skid.distance ? skid.dx / skid.distance : Math.sin(heading);
    const dz = skid.distance ? skid.dz / skid.distance : -Math.cos(heading);
    // Use the normal component of impact energy for the initial spray.
    // After that, feed the trail from slip speed and distance travelled.
    const launch = burst ? Math.hypot(impactSpeed, speed * .15) : speed * .25;
    const intensity = Math.min(1, launch / 12);
    const count = burst ? Math.ceil(60 * intensity ** 2) : 5;
    for (let i = 0; i < count; i++) {
      const spark = water || i % 3 !== 0;
      const side = (random() - .5) * (burst ? 8 : 4);
      const across = (random() - .5) * (spark ? 33 : 14) * intensity;
      const along = spark ? speed * .34 - random() * 19 * intensity : random() * 4;
      particles.push({
        x: x - dz * side, y: Math.max(0, y) + .35, z: z + dx * side,
        vx: dx * along - dz * across, vy: Math.min(launch, 18) * random() * (spark ? .7 : .3),
        vz: dz * along + dx * across,
        age: 0, life: water ? 1.6 : spark ? .25 + random() * .53 : 2.1 + random() * 1.6,
        spark: water ? -1 : +spark,
      });
    }
    if (!burst || pieces.length || water) return;
    const fragments = Math.floor(shards.instanceMatrix.count * intensity ** 2);
    for (let i = 0; i < fragments; i++) {
      pieces.push({
        x, y: Math.max(0, y) + 1, z,
        vx: speed * dx * .64 + (random() - .5) * 21 * intensity,
        vy: random() * 8 * intensity, vz: speed * dz * .64 + (random() - .5) * 21 * intensity,
        spin: random() * 12 - 6, angle: random() * 6, size: .45 + random() * 1.3,
      });
    }
  }

  function update(pose, dt) {
    const ground = pose.y <= .15;
    if (!started || (ground && !grounded)) {
      emit(pose, true);
      started = true;
    } else if (ground && pose.speed > 2) {
      interval += dt * pose.speed;
      if (interval >= 1.5) {
        emit(pose, false);
        interval %= 1.5;
      }
    }
    elapsed += dt;
    grounded ||= ground;
    cloud.count = 0;
    for (let i = particles.length - 1; i >= 0; i--) {
      const p = particles[i];
      p.age += dt;
      if (p.age >= p.life) {
        particles.splice(i, 1);
        continue;
      }
      matrix.makeTranslation(p.x, p.y, p.z);
      matrix.elements[0] = p.vx;
      matrix.elements[1] = p.vy;
      matrix.elements[2] = p.vz;
      matrix.elements[4] = p.age;
      matrix.elements[5] = p.life;
      matrix.elements[6] = +p.spark;
      if (cloud.count < cloud.instanceMatrix.count) cloud.setMatrixAt(cloud.count++, matrix);
    }
    cloud.visible = cloud.count > 0;
    cloud.instanceMatrix.needsUpdate = true;
    shards.count = 0;
    let moving = false;
    for (const p of pieces) {
      p.vy -= 9.81 * dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.z += p.vz * dt;
      p.angle += p.spin * dt;
      if (p.y < .18) {
        p.y = .18;
        p.vy = p.vy < -1 ? -p.vy * .32 : 0;
        const drag = Math.exp(-6 * dt);
        p.vx *= drag;
        p.vz *= drag;
        p.spin *= drag;
      }
      moving ||= Math.abs(p.vx) + Math.abs(p.vz) + Math.abs(p.vy) > .12;
      bit.position.set(p.x, p.y, p.z);
      bit.rotation.set(Math.min(1, p.y - .18) * p.angle, p.angle, 0);
      bit.scale.setScalar(p.size);
      bit.updateMatrix();
      if (shards.count < shards.instanceMatrix.count) shards.setMatrixAt(shards.count++, bit.matrix);
    }
    shards.visible = shards.count > 0;
    shards.instanceMatrix.needsUpdate = true;
    return moving || cloud.visible || elapsed < 3;
  }
  return { update, reset, get elapsed() { return elapsed; } };
}
