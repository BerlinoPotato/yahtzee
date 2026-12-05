import {
  BoxGeometry, CanvasTexture, DirectionalLight, Group, HemisphereLight, InstancedMesh,
  Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, OrthographicCamera, PlaneGeometry,
  Quaternion, RepeatWrapping, Scene, SphereGeometry, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Body, Box, Vec3, World } from 'cannon-es';
import { FACE_NORMALS, FACE_PIPS, faceUp, topFace } from './dice-model.js';

const edge = 1.02;
const level = edge / 2 + 0.025;
const upward = new Vector3(0, 1, 0);
const random = start => {
  let state = 2166136261;
  for (const char of String(start)) state = Math.imul(state ^ char.charCodeAt(0), 16777619);
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 4294967296;
  };
};
const homeX = [-3.55, -1.77, 0, 1.77, 3.55];
const homeZ = [0.95, 1.58, 0.78, 1.61, 0.96];

function texture(size, paint) {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = size;
  paint(canvas.getContext('2d'), size);
  const result = new CanvasTexture(canvas);
  result.colorSpace = SRGBColorSpace;
  return result;
}

function feltTexture() {
  return texture(128, (ctx, size) => {
    const pixels = ctx.createImageData(size, size);
    const next = random('felt');
    for (let index = 0; index < pixels.data.length; index += 4) {
      const color = next() * 17 - 8;
      pixels.data[index] = 25 + color * 0.42;
      pixels.data[index + 1] = 77 + color;
      pixels.data[index + 2] = 55 + color * 0.65;
      pixels.data[index + 3] = 255;
    }
    ctx.putImageData(pixels, 0, 0);
  });
}

function woodTexture() {
  return texture(128, (ctx, size) => {
    ctx.fillStyle = '#684127';
    ctx.fillRect(0, 0, size, size);
    const next = random('wood');
    for (let i = 0; i < 84; i++) {
      ctx.strokeStyle = i % 2 ? 'rgba(246,193,123,.13)' : 'rgba(29,17,11,.21)';
      const row = next() * size;
      const twist = next() * 7 - 3.5;
      ctx.beginPath();
      ctx.moveTo(0, row);
      ctx.bezierCurveTo(45, row + twist, 68, row - twist, size, row + twist * 0.5);
      ctx.stroke();
    }
  });
}

function shadowTexture() {
  return texture(64, (ctx, size) => {
    const middle = size / 2;
    const gradient = ctx.createRadialGradient(middle, middle, 0, middle, middle, middle);
    gradient.addColorStop(0, 'rgba(0,0,0,.7)');
    gradient.addColorStop(0.48, 'rgba(0,0,0,.47)');
    gradient.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, size, size);
  });
}

function tray(scene, resources) {
  const feltMap = feltTexture();
  feltMap.wrapS = feltMap.wrapT = RepeatWrapping;
  feltMap.repeat.set(9, 6);
  const woodMap = woodTexture();
  const wood = new MeshStandardMaterial({ map: woodMap, roughness: 0.77 });
  const green = new MeshStandardMaterial({ map: feltMap, roughness: 0.96 });
  const stripe = new MeshStandardMaterial({ color: 0xb28a55, roughness: 0.93 });
  resources.add(feltMap).add(woodMap).add(wood).add(green).add(stripe);

  const box = (w, h, d, x, y, z, material, radius = 0) => {
    const geometry = radius ? new RoundedBoxGeometry(w, h, d, 2, radius) : new BoxGeometry(w, h, d);
    const mesh = new Mesh(geometry, material);
    resources.add(geometry);
    mesh.position.set(x, y, z);
    scene.add(mesh);
    return mesh;
  };
  box(10.2, 0.33, 6.45, 0, -0.18, 0, wood, 0.13);
  box(9.66, 0.035, 6.0, 0, 0, 0, green);
  box(9.56, 0.022, 0.023, 0, 0.026, -1.28, stripe);
  for (const side of [-1, 1]) {
    box(10.12, 0.39, 0.33, 0, 0.16, side * 3.05, wood, 0.095);
    box(0.34, 0.39, 5.92, side * 4.92, 0.16, 0, wood, 0.095);
  }
}

function buildDice(scene, resources) {
  const ivory = new MeshStandardMaterial({ color: 0xffedc8, roughness: 0.41 });
  const pips = new MeshStandardMaterial({ color: 0x19251e, roughness: 0.6 });
  const beveled = new RoundedBoxGeometry(edge, edge, edge, 3, 0.095);
  const pipsGeometry = new SphereGeometry(1, 12, 8);
  const shadowMap = shadowTexture();
  const shadowGeometry = new PlaneGeometry(1.7, 1.7);
  resources.add(ivory).add(pips).add(beveled).add(pipsGeometry).add(shadowMap).add(shadowGeometry);

  const transforms = [];
  for (let face = 1; face <= 6; face++) {
    const normal = new Vector3(...FACE_NORMALS[face]);
    const right = new Vector3(Math.abs(normal.y) ? 1 : normal.z, 0, -normal.x);
    const up = normal.clone().cross(right);
    for (const spot of FACE_PIPS[face]) {
      const pip = new Object3D();
      pip.position.copy(normal).multiplyScalar(edge / 2 - 0.002);
      pip.position.addScaledVector(right, (spot % 3 - 1) * 0.235);
      pip.position.addScaledVector(up, (1 - Math.floor(spot / 3)) * 0.235);
      pip.quaternion.setFromUnitVectors(upward, normal);
      pip.scale.set(0.085, 0.016, 0.085);
      pip.updateMatrix();
      transforms.push(pip.matrix);
    }
  }
  return Array.from({ length: 5 }, () => {
    const mesh = new Group();
    const dots = new InstancedMesh(pipsGeometry, pips, transforms.length);
    transforms.forEach((matrix, index) => dots.setMatrixAt(index, matrix));
    mesh.add(new Mesh(beveled, ivory), dots);
    const shadowMaterial = new MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false, opacity: 0.4 });
    resources.add(shadowMaterial);
    const shadow = new Mesh(shadowGeometry, shadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    scene.add(mesh, shadow);
    mesh.visible = shadow.visible = false;
    return { mesh, shadow };
  });
}

function setupWorld() {
  const world = new World({ gravity: new Vec3(0, -22, 0) });
  world.defaultContactMaterial.friction = 0.34;
  world.defaultContactMaterial.restitution = 0.39;
  world.solver.iterations = 7;
  const ground = (w, h, d, x, y, z) => world.addBody(new Body({
    mass: 0, shape: new Box(new Vec3(w / 2, h / 2, d / 2)), position: new Vec3(x, y, z),
  }));
  ground(10.2, 0.4, 6.5, 0, -0.2, 0);
  for (const side of [-1, 1]) {
    ground(0.32, 2, 6.45, side * 4.94, 0.6, 0);
    ground(10.2, 2, 0.33, 0, 0.6, side * 3.05);
  }
  return world;
}

export function createDiceScene(host, { onFrame, onImpact, onLanding, onUnavailable }) {
  const renderer = new WebGLRenderer({ alpha: true, antialias: true, powerPreference: 'low-power' });
  renderer.outputColorSpace = SRGBColorSpace;
  renderer.setClearColor(0x000000, 0);
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  canvas.className = 'dice-canvas';
  host.prepend(canvas);

  const scene = new Scene();
  const camera = new OrthographicCamera(-6, 6, 4, -4, 0.1, 60);
  camera.position.set(0, 12, 10.4);
  camera.lookAt(0, 0, 0);
  scene.add(new HemisphereLight(0xfdf8ea, 0x4c593e, 2.15));
  const sun = new DirectionalLight(0xffdeb4, 2.2);
  sun.position.set(-4, 8, 2);
  scene.add(sun);
  const resources = new Set();
  tray(scene, resources);
  const pieces = buildDice(scene, resources);
  const world = setupWorld();
  const unit = new Box(new Vec3(edge / 2, edge / 2, edge / 2));
  const project = new Vector3();
  let width = 0;
  let height = 0;
  let widthDpr = 1;
  let dprCap = Infinity;
  let slowFrames = 0;
  let frame = 0;
  let motion;
  let stopped = false;
  const onContextLost = event => { event.preventDefault(); onUnavailable('context'); };

  function draw() {
    if (stopped || !width || !height || document.hidden) return;
    renderer.render(scene, camera);
    onFrame(pieces.map(({ mesh }) => {
      if (!mesh.visible) return null;
      project.copy(mesh.position).project(camera);
      return { x: (project.x + 1) * width / 2, y: (1 - project.y) * height / 2,
        face: topFace(mesh.quaternion.toArray()) };
    }));
  }

  function resize() {
    const nextWidth = host.clientWidth;
    const nextHeight = host.clientHeight;
    if (!nextWidth || !nextHeight) return;
    width = nextWidth;
    height = nextHeight;
    const halfHeight = Math.max(3.4, 5.3 * height / width);
    const halfWidth = halfHeight * width / height;
    camera.left = -halfWidth;
    camera.right = halfWidth;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
    widthDpr = Math.min(dprCap, globalThis.devicePixelRatio || 1, width < 650 ? 1.3 : 1.65);
    renderer.setPixelRatio(widthDpr);
    renderer.setSize(width, height, false);
    draw();
  }

  function clearMotion() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    for (const move of motion?.moves || []) {
      if (move.body) world.removeBody(move.body);
    }
    motion = null;
  }

  function pose(piece, position, rotation) {
    piece.mesh.position.copy(position);
    piece.mesh.quaternion.copy(rotation);
    piece.shadow.position.set(position.x, 0.034, position.z);
    piece.shadow.material.opacity = Math.max(0.11, 0.43 - (position.y - level) * 0.135);
    piece.shadow.scale.setScalar(1 + Math.max(0, position.y - level) * 0.2);
  }

  function launch(index, next) {
    const body = new Body({
      mass: 1, shape: unit, linearDamping: 0.27, angularDamping: 0.33,
      position: new Vec3(homeX[index] + (next() - 0.5) * 0.42, 2.15 + index * 0.13, -0.69 + index * 0.08),
      velocity: new Vec3((next() - 0.5) * 6.2, 1 + next() * 1.5, 4.6 + next() * 2.3),
      angularVelocity: new Vec3(7 + next() * 8, (next() - 0.5) * 15, (next() - 0.5) * 22),
    });
    body.quaternion.setFromEuler(next() * 4, next() * 5, next() * 4);
    body.addEventListener('collide', ({ contact }) => {
      const impact = Math.abs(contact.getImpactVelocityAlongNormal());
      if (impact > 1.1) onImpact(Math.min(1, impact / 10));
    });
    world.addBody(body);
    return body;
  }

  function show(dice, held, { roll = [], slide = false, seed = '', onDone } = {}) {
    clearMotion();
    const rolled = new Set(roll);
    const next = random(seed);
    const moves = [];
    for (const [index, piece] of pieces.entries()) {
      const shown = piece.mesh.visible;
      piece.mesh.visible = piece.shadow.visible = Boolean(dice[index]);
      if (!dice[index]) continue;
      const position = new Vector3(homeX[index], level, held[index] ? -2.03 : homeZ[index]);
      const rotation = new Quaternion(...faceUp(dice[index], (index - 2) * 0.13));
      if (rolled.has(index)) {
        const body = launch(index, next);
        moves.push({ piece, position, rotation, body, settleAt: 575 + index * 36, endsAt: 872 + index * 38 });
        pose(piece, body.position, body.quaternion);
      } else if (slide && shown && piece.mesh.position.distanceToSquared(position) > 0.01) {
        moves.push({ piece, position, rotation, from: piece.mesh.position.clone(),
          orientation: piece.mesh.quaternion.clone(), endsAt: 260 });
      } else pose(piece, position, rotation);
    }
    draw();
    if (moves.length) {
      motion = { start: performance.now(), last: 0, frames: 0, moves, onDone };
      frame = requestAnimationFrame(animate);
    } else onDone?.();
  }

  function animate(now) {
    if (!motion || stopped) return;
    const elapsed = now - motion.start;
    const delta = motion.last ? now - motion.last : 0;
    motion.last = now;
    motion.frames++;
    if (motion.frames > 6) {
      slowFrames = delta > 48 ? slowFrames + 1 : Math.max(0, slowFrames - 2);
      if (widthDpr > 1 && slowFrames >= 8) {
        dprCap = widthDpr = 1;
        renderer.setPixelRatio(1);
        renderer.setSize(width, height, false);
        slowFrames = 0;
      }
      // A busy frame or one unusually slow roll is common during GPU startup.
      if (widthDpr === 1 && slowFrames >= 19) { onUnavailable('performance'); return; }
    }
    if (motion.moves.some(move => move.body)) world.step(1 / 60, Math.min(delta / 1000, 0.05), 3);
    let live = false;
    for (const move of motion.moves) {
      const { piece, position, rotation, endsAt } = move;
      if (move.body && elapsed < move.settleAt) {
        pose(piece, move.body.position, move.body.quaternion);
        live = true;
        continue;
      }
      if (move.body) {
        world.removeBody(move.body);
        move.body = null;
        move.from = piece.mesh.position.clone();
        move.orientation = piece.mesh.quaternion.clone();
      }
      const t = Math.min(1, Math.max(0, (elapsed - (move.settleAt || 0)) / (endsAt - (move.settleAt || 0))));
      const eased = 1 - (1 - t) ** 3;
      const mid = move.from.clone().lerp(position, eased);
      if (!move.settleAt) mid.y += Math.sin(Math.PI * t) * 0.48;
      pose(piece, mid, move.orientation.clone().slerp(rotation, eased));
      if (t !== 1) live = true;
      else if (move.settleAt && !move.landed) { move.landed = true; onLanding?.(); }
    }
    draw();
    if (live) frame = requestAnimationFrame(animate);
    else {
      const { onDone } = motion;
      clearMotion();
      onDone?.();
    }
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(host);
  canvas.addEventListener('webglcontextlost', onContextLost, { passive: false });
  resize();
  return {
    show,
    destroy() {
      stopped = true;
      clearMotion();
      resizeObserver.disconnect();
      canvas.removeEventListener('webglcontextlost', onContextLost);
      scene.traverse(item => { if (item.isInstancedMesh) item.dispose(); });
      for (const resource of resources) resource.dispose();
      renderer.dispose();
      canvas.remove();
    },
  };
}
