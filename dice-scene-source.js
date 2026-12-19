import {
  BoxGeometry, CanvasTexture, Color, DirectionalLight, Euler, Group, HemisphereLight, InstancedMesh,
  Matrix4, Mesh, MeshBasicMaterial, MeshStandardMaterial, Object3D, OrthographicCamera, PlaneGeometry,
  Quaternion, RepeatWrapping, Scene, SphereGeometry, SRGBColorSpace, Vector3, WebGLRenderer,
} from 'three';
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js';
import { Body, Box, Vec3, World } from 'cannon-es';
import { FACE_NORMALS, FACE_PIPS, faceUp, rollFaceOffset, topFace } from './dice-model.js';
import { createRelief } from './dice-relief.js';
import { diceSetFor, offlineFinish } from './js/dice-sets.mjs';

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
const laneWidth = 1.89;
const homeX = [-2, -1, 0, 1, 2].map(index => index * laneWidth);
const homeZ = [0.95, 1.58, 0.78, 1.61, 0.96];
const stepSeconds = 1 / 60;
const railZ = -1.28;
const cubicOut = t => 1 - (1 - t) ** 3;
const clamp01 = value => Math.min(1, Math.max(0, value));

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
  box(9.56, 0.09, 0.05, 0, 0.045, railZ, stripe);
  for (const side of [-1, 1]) {
    box(10.12, 0.39, 0.33, 0, 0.16, side * 3.05, wood, 0.095);
    box(0.34, 0.39, 5.92, side * 4.92, 0.16, 0, wood, 0.095);
  }
}

function buildDice(scene, resources) {
  const ivory = new MeshStandardMaterial({ color: 0xfff0d5, roughness: 0.49 });
  const pips = new MeshStandardMaterial({ color: 0xffffff, roughness: 0.64 });
  const beveled = new RoundedBoxGeometry(edge, edge, edge, 3, 0.095);
  const artGeometry = new PlaneGeometry(edge * .92, edge * .92);
  resources.add(artGeometry);
  const pipsGeometry = new SphereGeometry(1, 12, 8);
  const shadowMap = shadowTexture();
  const shadowGeometry = new PlaneGeometry(1.7, 1.7);
  resources.add(ivory).add(pips).add(beveled).add(pipsGeometry).add(shadowMap).add(shadowGeometry);

  const transforms = [];
  const upperTransforms = [];
  const dotFaces = [];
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
      pip.scale.set(0.094, 0.016, 0.094);
      pip.updateMatrix();
      transforms.push(pip.matrix.clone());
      pip.scale.set(0.114, 0.016, 0.114);
      pip.updateMatrix();
      upperTransforms.push(pip.matrix);
      dotFaces.push(face);
    }
  }
  return Array.from({ length: 5 }, (_, index) => {
    const mesh = new Group();
    const dots = new InstancedMesh(pipsGeometry, pips, transforms.length);
    transforms.forEach((matrix, index) => dots.setMatrixAt(index, matrix));
    const portrait = new Mesh(artGeometry,new MeshBasicMaterial({transparent:true,depthWrite:false}));
    resources.add(portrait.material);
    portrait.visible = false;
    mesh.add(new Mesh(beveled, ivory), dots, portrait);
    const shadowMaterial = new MeshBasicMaterial({ map: shadowMap, transparent: true, depthWrite: false, opacity: 0.4 });
    resources.add(shadowMaterial);
    const shadow = new Mesh(shadowGeometry, shadowMaterial);
    shadow.rotation.x = -Math.PI / 2;
    scene.add(mesh, shadow);
    mesh.visible = shadow.visible = false;
    return { mesh, portrait, shadow, dots, dotFaces, transforms, upperTransforms, centerX: homeX[index] };
  });
}

function setupWorld(focus) {
  const world = new World({ gravity: new Vec3(0, -22, 0) });
  world.defaultContactMaterial.friction = 0.34;
  world.defaultContactMaterial.restitution = 0.39;
  world.solver.iterations = 7;
  const ground = (w, h, d, x, y, z) => {
    const body = new Body({
      mass: 0, shape: new Box(new Vec3(w / 2, h / 2, d / 2)), position: new Vec3(x, y, z),
    });
    world.addBody(body);
    return body;
  };
  const floor = ground(10.2, 0.4, 6.5, 0, -0.2, 0);
  for (const side of [-1, 1]) {
    ground(0.32, 2, 6.45, side * 4.94, 0.6, 0);
    ground(10.2, 2, 0.33, 0, 0.6, side * 3.05);
  }
  if (!focus) ground(9.65, 2.12, 0.055, 0, 0.66, railZ);
  return { world, floor };
}

export function createDiceScene(host, { scale = 1, focus = false, onFrame, onImpact, onLanding, onUnavailable }) {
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
  const screenUp = new Vector3(0,1,0).applyQuaternion(camera.quaternion);
  const sky = new HemisphereLight(0xfdf8ea, 0x4c593e, 2.15);
  scene.add(sky);
  const sun = new DirectionalLight(0xffdeb4, 2.2);
  sun.position.set(-4, 8, 2);
  scene.add(sun);
  const resources = new Set();
  const compact = !focus && Boolean(host.closest('[data-player-rail]'));
  if (!compact && !focus) tray(scene, resources);
  const pieces = buildDice(scene, resources);
  const upperPip = new Color(0x101713), sidePip = new Color(0x937a60);
  const finishes = new Map();
  const portraits = new Map();
  const viewDirection = new Vector3(), normal = new Vector3(), origin = new Vector3();
  const artRotation = new Matrix4(), artQuaternion = new Quaternion();
  const hiddenPip = new Matrix4().makeScale(0,0,0);
  let activeTheme, activeStyle='classic', activeLight=-7, relief, fill;
  function setLighting(style,light) {
    const lit=style!=='classic';
    if (!fill) {
      fill=new DirectionalLight(0xddeaff,0);
      fill.position.set(4,3,-4);
      scene.add(fill);
      relief=createRelief(pieces[0],sun,resources);
    }
    sky.intensity=lit ? 1.15 : 2.15;
    sun.intensity=lit ? 3.15 : 2.2;
    fill.intensity=lit ? .62 : 0;
    sun.position.set(lit ? light : -4,8,lit ? -.8 : 2);
    canvas.style.filter=lit ? 'drop-shadow('+(-light*.27)+'px 2px 1.6px #14283760)' : '';
    relief(pieces,style);
    activeStyle=style;
    activeLight=light;
    resize();
  }
  if (focus) {
    const shell = pieces[0].mesh.children[0].material;
    shell.transparent = true;
    shell.opacity = 0.78;
    shell.color.set(0xd3efdf);
  }
  const { world, floor } = setupWorld(focus);
  const unit = new Box(new Vec3(edge / 2, edge / 2, edge / 2));
  const project = new Vector3();
  const mid = new Vector3();
  const orientation = new Quaternion();
  const rotationMatrix = new Matrix4();
  let width = 0;
  let height = 0;
  let widthDpr = 1;
  let dprCap = Infinity;
  let slowFrames = 0;
  let frame = 0;
  let motion, lastThrow, variant = 0, throwCount = 0;
  let stopped = false;
  const onContextLost = event => { event.preventDefault(); onUnavailable('context'); };

  // Contain projected bounds within three upper cells and two centered lower cells.
  // Within each cell, retain the direction and rotation of the physical landing.
  function arrangeFocusDice() {
    const lane = (camera.right - camera.left) / 3;
    for (const [index, piece] of pieces.entries()) {
      const mesh = piece.mesh;
      if (!mesh.visible) continue;
      mesh.position.copy(piece.focusPose);
      const rotation = rotationMatrix.makeRotationFromQuaternion(mesh.quaternion).elements;
      const radius = edge * mesh.scale.x / 2;
      const halfWidth = piece.span / 2 + 0.025;
      const projectedAxis = offset => Math.abs(screenUp.y * rotation[offset + 1] + screenUp.z * rotation[offset + 2]);
      const halfHeight = radius * (projectedAxis(0) + projectedAxis(4) + projectedAxis(8)) + 0.025;
      const upper = index < 3;
      const column = upper ? index : index - 2.5;
      const left = camera.left + column * lane;
      const x = left + lane / 2 + (mesh.position.x - piece.centerX) * 0.55;
      mesh.position.x = Math.max(left + halfWidth, Math.min(left + lane - halfWidth, x));
      const y = mesh.position.dot(screenUp);
      const bottom = upper ? 0 : camera.bottom;
      const top = upper ? camera.top : 0;
      const rowY = (upper ? camera.top : camera.bottom) * 0.49 + y * 0.68;
      let restingY = Math.max(bottom + halfHeight, Math.min(top - halfHeight, rowY));
      if (piece.flight != null) {
        // The die travels from the near edge into the cell, arcs up, then
        // rejoins its simulated bounce. The hold position is never displaced.
        const t = piece.flight;
        const releaseX = index % 2 ? left + halfWidth : left + lane - halfWidth;
        mesh.position.x += (releaseX - mesh.position.x) * (1 - cubicOut(Math.min(1, t / 0.7)));
        const near = bottom + halfHeight, far = top - halfHeight;
        const travel = t < 0.45 ? near + (far - near) * cubicOut(t / 0.45) : far;
        const blend = cubicOut(clamp01((t - 0.45) / 0.55));
        restingY = travel + (restingY - travel) * blend;
      }
      mesh.position.addScaledVector(screenUp, restingY - y);
      piece.focusBounds = { halfWidth, halfHeight };
      piece.shadow.position.x = mesh.position.x;
      piece.shadow.position.z = mesh.position.z;
    }
  }

  function draw() {
    if (stopped || !width || !height || document.hidden) return;
    camera.getWorldDirection(viewDirection).negate();
    if (focus) arrangeFocusDice();
    const positions = pieces.map(piece => {
      const { mesh, dots, dotFaces } = piece;
      if (!mesh.visible) return null;
      project.copy(mesh.position).project(camera);
      const face = topFace(mesh.quaternion.toArray());
      let side = 0;
      if (piece.portrait.visible) {
        let best = -Infinity;
        for (let candidate=1; candidate<=6; candidate++) {
          if (candidate === face) continue;
          normal.fromArray(FACE_NORMALS[candidate]).applyQuaternion(mesh.quaternion);
          const visibility = normal.dot(viewDirection);
          if (visibility > best) { best = visibility; side = candidate; }
        }
        normal.fromArray(FACE_NORMALS[side]);
        piece.portrait.position.copy(normal).multiplyScalar(edge/2 + .003);
        artRotation.lookAt(normal.applyQuaternion(mesh.quaternion),origin,upward);
        piece.portrait.quaternion.copy(mesh.quaternion).invert().multiply(artQuaternion.setFromRotationMatrix(artRotation));
      }
      if (piece.top !== face || piece.side !== side) {
        piece.side = side;
        piece.top = face;
        dotFaces.forEach((dotFace, index) => {
          const upper = dotFace === face;
          dots.setColorAt(index, upper ? upperPip : sidePip);
          dots.setMatrixAt(index, dotFace === side ? hiddenPip : (upper ? piece.upperTransforms : piece.transforms)[index]);
        });
        dots.instanceMatrix.needsUpdate = true;
        dots.instanceColor.needsUpdate = true;
      }
      return { x: (project.x + 1) * width / 2, y: (1 - project.y) * height / 2,
        bounds: focus ? [piece.focusBounds.halfWidth, piece.focusBounds.halfHeight].map(v => v * 2 * width / (camera.right - camera.left)) : undefined,
        face, scale:mesh.scale.x, hitSize:piece.span * width / (camera.right - camera.left), phase:piece.phase };
    });
    renderer.render(scene, camera);
    onFrame(positions);
  }

  function resize() {
    const nextWidth = host.clientWidth;
    const nextHeight = host.clientHeight;
    if (!nextWidth || !nextHeight) return;
    width = nextWidth;
    height = nextHeight;
    const halfHeight = focus ? Math.max(4.0, 5.3 * height / width) : compact ? Math.max(1.35, laneWidth * 2.5 * height / width) : Math.max(3.4, 5.3 * height / width);
    const halfWidth = halfHeight * width / height;
    camera.left = -halfWidth;
    camera.right = halfWidth;
    camera.top = halfHeight;
    camera.bottom = -halfHeight;
    camera.updateProjectionMatrix();
    const dpr=globalThis.devicePixelRatio || 1;
    widthDpr = activeStyle==='classic' ? Math.min(dprCap,dpr,width<650 ? 1.3 : 1.65)
      : Math.min(dprCap, Math.max(2,dpr), compact ? 3 : 2);
    renderer.setPixelRatio(widthDpr);
    renderer.setSize(width, height, false);
    if (compact || focus) for (const piece of pieces) {
      if (piece.rawPosition) pose(piece, piece.rawPosition, piece.mesh.quaternion);
    }
    draw();
  }

  function clearMotion() {
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
    motion = null;
  }

  function pose(piece, position, rotation) {
    piece.rawPosition ??= new Vector3();
    piece.rawPosition.copy(position);
    piece.mesh.position.copy(position);
    piece.mesh.quaternion.copy(rotation);
    // Camera-right is world X. Reserve space for the whole tilted cube at every frame.
    const m = rotationMatrix.makeRotationFromQuaternion(rotation).elements;
    const span = edge * (Math.abs(m[0]) + Math.abs(m[4]) + Math.abs(m[8]));
    // Leave a visible gap even when a tumbling cube faces the camera diagonally.
    let visualScale = Math.min(scale, (laneWidth - 0.12) / span);
    const projectedY = offset => Math.abs(screenUp.y * m[offset + 1] + screenUp.z * m[offset + 2]);
    const verticalSpan = edge * (projectedY(0) + projectedY(4) + projectedY(8));
    if (compact && activeTheme?.offline) {
      visualScale = Math.min(visualScale, (2 * camera.top - .16) / verticalSpan);
    }
    if (focus) {
      visualScale = Math.min(2.55, ((camera.right - camera.left) / 3 - 0.12) / span,
        (camera.top - 0.12) / verticalSpan);
      if (piece.flight != null) visualScale *= 0.58 + 0.42 * cubicOut(clamp01((piece.flight - 0.34) / 0.66));
    }
    if (variant && compact && piece.phase==='rolling'){
      const lift=Math.min(1,Math.max(0,position.y-level)/2.4);
      visualScale*=1-.23*lift;
    }
    piece.span = visualScale * span;
    piece.mesh.scale.setScalar(visualScale);
    piece.mesh.position.y += (visualScale - 1) * edge / 2;
    if (!focus && (piece.phase === 'rolling' || piece.phase === 'landing')) {
      const halfWidth = span * visualScale / 2;
      const travel = Math.max(0.001, laneWidth / 2 - halfWidth - 0.05);
      piece.mesh.position.x = piece.centerX + travel * Math.tanh((position.x - piece.centerX) / travel);
    }
    if (compact) {
      // Keep the physics rotation, with a short travel path inside each touch lane.
      const lane = (camera.right - camera.left) / 5;
      piece.mesh.position.x += piece.centerX * (lane / laneWidth - 1);
      piece.mesh.position.z = position.z * (variant && piece.phase==="rolling" ? .18 : .11) + visualScale * level * (10.4 / 12);
      piece.mesh.position.y = visualScale * level + (position.y - level) * (variant && piece.phase==="rolling" ? .23 : .18);
      if (activeTheme?.offline) {
        // Leave room for the tilted corners and raised pips even in a short landscape tray.
        const limit = Math.max(0, camera.top - .08 - visualScale * verticalSpan / 2);
        const y = piece.mesh.position.dot(screenUp);
        piece.mesh.position.addScaledVector(screenUp, Math.max(-limit, Math.min(limit, y)) - y);
      }
    }
    if (focus) (piece.focusPose ??= new Vector3()).copy(piece.mesh.position);
    piece.shadow.position.set(piece.mesh.position.x, 0.034, piece.mesh.position.z);
    piece.shadow.material.opacity = Math.max(0.11, 0.43 - (position.y - level) * 0.135);
    piece.shadow.scale.setScalar(1 + Math.max(0, position.y - level) * 0.2);
  }

  function launch(index, next, contactAt) {
    const body = new Body({
      mass: 1, shape: unit, linearDamping: 0.19, angularDamping: 0.24,
      position: new Vec3(homeX[index] + (next() - 0.5) * 0.42, 1.32 + index * 0.045, 0.05 + index * 0.05),
      velocity: new Vec3((next() - 0.5) * 6.2, 0.42 + next() * 0.7, 4.6 + next() * 2.3),
      angularVelocity: new Vec3(7 + next() * 8, (next() - 0.5) * 15, (next() - 0.5) * 22),
    });
    if (focus) {
      body.position.set(homeX[index], 1.4 + next() * 0.5, (next() - 0.5) * 3.8);
      body.velocity.set((next() - 0.5) * 8, 1 + next() * 2, (next() - 0.5) * 7);
    }
    if (variant) {
      const sign = (index%2 ? -1 : 1)*(variant===2?-1:1);
      const height = variant===1 ? 2.8 : variant===2 ? 1.3 : 2.0;
      body.position.set(homeX[index],height+next()*.45,(next()-.5)*.65);
      body.velocity.set(sign*(1+next()*2),variant===1 ? 4.3+next() : 2.8+next(),(index%2?-1:1)*(3+next()*2));
      body.angularVelocity.set((variant===2 ? 7:18)+next()*6,sign*(6+next()*9),sign*((variant===2?22:10)+next()*6));
      body.angularVelocity.scale(.6,body.angularVelocity);
    }
    body.quaternion.setFromEuler(next() * 4, next() * 5, next() * 4);
    body.addEventListener('collide', ({ contact, body: other }) => {
      const impact = Math.abs(contact.getImpactVelocityAlongNormal());
      if (impact > 1.1) {
        const surface = other === floor ? 'felt' : other.mass ? 'die' : 'wood';
        contactAt(Math.min(1, impact / 10), surface);
      }
    });
    world.addBody(body);
    return body;
  }

  function physicsFrame(body) {
    return {
      position: new Vector3().copy(body.position), rotation: new Quaternion().copy(body.quaternion),
    };
  }

  function captureRoll(roll, dice, seed, duration) {
    const paths = new Map();
    if (!roll.length) return paths;
    const next = random(seed);
    let step = 0;
    for (const index of roll) {
      const contacts = [];
      const body = launch(index, next, (strength, surface) => contacts.push({ step, strength, surface }));
      paths.set(index, { body, contacts, lastMotion: 0, samples: [physicsFrame(body)] });
    }
    // Play one physical throw at the selected speed instead of adding more spins.
    const seconds = variant ? .78 : focus ? 3 : Math.max(0.66, Math.min(2.2, duration * 0.00072));
    const steps = Math.ceil(seconds / stepSeconds);
    for (step = 1; step <= steps; step++) {
      world.step(stepSeconds);
      for (const path of paths.values()) {
        const { body } = path;
        path.samples.push(physicsFrame(body));
        if (body.velocity.lengthSquared() > 0.04 || body.angularVelocity.lengthSquared() > 0.12 ||
            body.position.y > level + 0.05) path.lastMotion = step;
      }
    }
    for (const [index, path] of paths) {
      world.removeBody(path.body);
      // Trim quiet solver frames before stretching the physical motion to a long roll.
      const last = Math.max(Math.min(steps, 35), path.lastMotion);
      path.samples.length = last + 1;
      const endpoint = path.samples[last];
      const offset = new Quaternion(...rollFaceOffset(endpoint.rotation.toArray(), dice[index]));
      // Every frame displays the same numbered cube. Label its landing face before playback.
      for (const sample of path.samples) sample.rotation.multiply(offset);
      const normal = new Vector3(...FACE_NORMALS[dice[index]]).applyQuaternion(endpoint.rotation);
      path.upright = new Quaternion().setFromUnitVectors(normal, upward).multiply(endpoint.rotation);
      // Align the whole throw with its final heading so the cube never turns after landing.
      const heading = new Quaternion(...faceUp(dice[index], 0.12)).multiply(path.upright.clone().invert());
      for (const sample of path.samples) sample.rotation.premultiply(heading);
      path.upright.premultiply(heading);
      path.contacts = path.contacts.filter(contact => contact.step <= last);
    }
    return paths;
  }

  function sampleIndex(move, elapsed) {
    const progress = clamp01(elapsed / move.settleAt);
    return (move.path.samples.length - 1) * (variant ? progress : Math.pow(progress, focus ? 1.3 : 0.66));
  }

  function poseRoll(move, elapsed, audible) {
    const { path, piece, position, rotation, settleAt, endsAt } = move;
    const index = sampleIndex(move, elapsed);
    const lower = Math.floor(index);
    if (audible) {
      while (move.contactIndex < path.contacts.length && path.contacts[move.contactIndex].step <= lower) {
        const contact = path.contacts[move.contactIndex++];
        onImpact?.(contact.strength, contact.surface);
      }
    }
    if (elapsed < settleAt) {
      piece.phase = 'rolling';
      if (focus) piece.flight = clamp01(elapsed / settleAt);
      const from = path.samples[lower];
      const to = path.samples[Math.min(path.samples.length - 1, lower + 1)];
      const mix = index - lower;
      mid.lerpVectors(from.position, to.position, mix);
      orientation.copy(from.rotation).slerp(to.rotation, mix);
      pose(piece, mid, orientation);
      return true;
    }
    const progress = clamp01((elapsed - settleAt) / (endsAt - settleAt));
    piece.flight = null;
    piece.phase = progress === 1 ? 'settled' : 'landing';
    const from = path.samples[path.samples.length - 1];
    mid.lerpVectors(from.position, position, cubicOut(progress));
    if (focus) orientation.copy(rotation);
    // Level the nearest numbered face first, then turn only around the upward axis.
    else if (progress < 0.4) orientation.copy(from.rotation).slerp(path.upright, cubicOut(progress / 0.4));
    else if (compact && activeTheme?.offline) orientation.copy(path.upright);
    else orientation.copy(path.upright).slerp(rotation, cubicOut((progress - 0.4) / 0.6));
    pose(piece, mid, orientation);
    if (progress === 1 && !move.landed) {
      move.landed = true;
      if (audible) onLanding?.();
    }
    return progress !== 1;
  }

  function show(dice, held, { roll = [], slide = false, seed = '', timing, onDone, scoring } = {}) {
    clearMotion();
    const moves = [];
    const duration = timing?.duration ?? 900;
    const elapsed = timing?.elapsed || 0;
    // Cycle visual throws only. The saved dice already determine every landing.
    variant = 0;
    if (compact && activeTheme?.offline && roll.length && duration >= 900) {
      if (seed !== lastThrow) {
        lastThrow = seed;
        throwCount++;
      }
      variant = 1 + (throwCount - 1) % 3;
    }
    if (variant) host.dataset.throwVariant = String(variant);
    world.defaultContactMaterial.restitution=variant ? [0,.57,.46,.52][variant] : .39;
    world.defaultContactMaterial.friction=variant ? .27 : .34;
    const tail = variant ? Math.min(250,duration*.25) : focus ? 1 : Math.min(950, duration * 0.34);
    const stagger = variant ? Math.min(68,duration*.034) : Math.min(95, duration * 0.042);
    const paths = captureRoll(roll, dice, seed, duration);
    for (const [index, piece] of pieces.entries()) {
      piece.flight = null;
      const shown = piece.mesh.visible;
      const body = piece.mesh.children[0];
      if (!piece.normalBody) {
        piece.normalBody = body.material;
        piece.dimBody = body.material.clone();
        resources.add(piece.dimBody);
      }
      piece.dimBody.color.copy(piece.normalBody.color).multiplyScalar(0.23);
      piece.portrait.material.color.setScalar(scoring?.[index] === false ? .23 : 1);
      body.material = scoring?.[index] === false ? piece.dimBody : piece.normalBody;
      piece.mesh.visible = piece.shadow.visible = Boolean(dice[index]);
      if (!dice[index]) continue;
      if (focus) {
        piece.rest ??= new Vector3(homeX[index], level, [-0.8, 1.3, -1.4, 0.75, -0.4][index]);
        const path = paths.get(index);
        if (path) piece.rest.copy(path.samples[path.samples.length - 1].position);
      }
      const position = focus
        ? piece.rest.clone()
        : new Vector3(homeX[index], level, held[index] ? -2.03 : homeZ[index]);
      const rotation = new Quaternion(...faceUp(dice[index], 0.12));
      piece.phase = held[index] ? 'held' : 'settled';
      const order = roll.indexOf(index);
      if (order >= 0) {
        const path = paths.get(index);
        const endsAt = duration - (roll.length - 1 - (variant===2 ? roll.length-1-order : variant===3 ? (order+2)%roll.length : order)) * stagger;
        const move = { piece, position, rotation, path, settleAt: Math.max(1, endsAt - tail), endsAt, contactIndex: 0 };
        const alreadyPlayed = sampleIndex(move, elapsed);
        while (move.contactIndex < path.contacts.length && path.contacts[move.contactIndex].step <= alreadyPlayed) {
          move.contactIndex++;
        }
        poseRoll(move, elapsed, false);
        moves.push(move);
      } else if (slide && shown && piece.rawPosition.distanceToSquared(position) > 0.01) {
        moves.push({ piece, position, rotation, from: piece.rawPosition.clone(),
          orientation: piece.mesh.quaternion.clone(), endsAt: 260, phase: piece.phase });
        piece.phase = 'moving';
      } else pose(piece, position, rotation);
    }
    draw();
    if (moves.length) {
      const progressed = timing ? Math.max(elapsed, duration - Math.max(0, timing.endsAt - Date.now())) : elapsed;
      motion = { start: performance.now() - progressed, last: elapsed, frames: 0, moves, onDone };
      frame = requestAnimationFrame(animate);
    } else onDone?.();
  }

  function animate(now) {
    if (!motion || stopped) return;
    const elapsed = now - motion.start;
    const delta = elapsed - motion.last;
    motion.last = elapsed;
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
    let live = false;
    for (const move of motion.moves) {
      if (move.path) {
        if (poseRoll(move, elapsed, true)) live = true;
        continue;
      }
      const { piece, position, rotation, endsAt } = move;
      const t = clamp01(elapsed / endsAt);
      if (t === 1) piece.phase = move.phase;
      mid.lerpVectors(move.from, position, cubicOut(t));
      mid.y += Math.sin(Math.PI * t) * 0.48;
      pose(piece, mid, orientation.copy(move.orientation).slerp(rotation, cubicOut(t)));
      if (t !== 1) live = true;
    }
    draw();
    if (live) frame = requestAnimationFrame(animate);
    else {
      const { onDone } = motion;
      clearMotion();
      onDone?.();
    }
  }

  // Decorative movement before the first throw. It shares mesh geometry and
  // theme with rolled dice, but has no physics, game callbacks or sound cues.
  function showIdle(faces, animated) {
    clearMotion();
    const start = performance.now();
    let lastFrame = -Infinity;
    const tilt = new Euler();
    const orientations = faces.map(face => new Quaternion(...faceUp(face)));
    function idleFrame(now) {
      if (stopped) return;
      if (now - lastFrame >= 1000 / 30) {
        lastFrame = now;
        for (const [index, piece] of pieces.entries()) {
          const t = (now - start) * 0.0028 + index * 1.23;
          piece.mesh.visible = piece.shadow.visible = true;
          piece.phase = 'idle';
          piece.flight = null;
          mid.set(piece.centerX + 0.32*Math.sin(t),level + 0.5 + 0.45*Math.cos(t),
            1.25*Math.sin(t));
          orientation.setFromEuler(tilt.set(0.24*Math.sin(t),t*0.55,0.2*Math.cos(t))).multiply(orientations[index]);
          pose(piece,mid,orientation);
        }
        draw();
      }
      if (animated && !stopped) frame = requestAnimationFrame(idleFrame);
    }
    idleFrame(start);
  }

  const resizeObserver = new ResizeObserver(resize);
  resizeObserver.observe(host);
  canvas.addEventListener('webglcontextlost', onContextLost, { passive: false });
  resize();
  return {
    show,
    showIdle,
    setDiceSet(id,finish) {
      const theme = diceSetFor(id);
      const {dotStyle,light}=offlineFinish(theme.offline ? finish : undefined);
      if (activeStyle!==dotStyle || (dotStyle!=='classic' && activeLight!==light)) {
        setLighting(dotStyle,light);
      }
      if (activeTheme === theme) return;
      activeTheme = theme;
      sky.color.set(theme.offline ? 0xffffff : 0xfdf8ea);
      sky.groundColor.set(theme.offline ? 0x646971 : 0x4c593e);
      sun.color.set(theme.offline ? 0xffffff : 0xffdeb4);
      upperPip.set(theme.pip);
      sidePip.set(theme.side);
      if (theme.offline) sidePip.lerp(new Color(theme.body), 0.62);
      if (theme.portrait && !portraits.has(theme)) {
        const map = texture(128,ctx => {
          ctx.scale(2,2);
          for (const [fill,path] of theme.portrait) {
            ctx.fillStyle = fill;
            ctx.fill(new Path2D(path));
          }
        });
        portraits.set(theme,map);
        resources.add(map);
      }
      if ((theme.motif || theme.printLayers?.length) && !finishes.has(theme)) {
        const map = texture(64,(ctx,size)=>{
          ctx.fillStyle = theme.body;
          ctx.fillRect(0,0,size,size);
          for (const [fill,path] of theme.printLayers || [[theme.accent,theme.motif]]) {
            ctx.fillStyle = fill;
            ctx.fill(new Path2D(path));
          }
          if (theme.offline) {
            // Fade the completed illustration as one layer, as in the six-face preview.
            ctx.globalAlpha = .72;
            ctx.fillStyle = theme.body;
            ctx.fillRect(0,0,size,size);
          }
        });
        finishes.set(theme,map);
        resources.add(map);
      }
      for (const piece of pieces) {
        piece.portrait.visible = Boolean(theme.portrait);
        piece.portrait.material.map = portraits.get(theme) || null;
        piece.portrait.material.needsUpdate = true;
        const normal = piece.normalBody || piece.mesh.children[0].material;
        normal.transparent = focus && !theme.offline;
        normal.opacity = normal.transparent ? .78 : 1;
        normal.map = finishes.get(theme) || null;
        normal.color.set(normal.map ? '#ffffff' : theme.body);
        normal.needsUpdate = true;
        if (piece.dimBody) {
          piece.dimBody.transparent = normal.transparent;
          piece.dimBody.opacity = normal.opacity;
          piece.dimBody.map = normal.map;
          piece.dimBody.color.copy(normal.color).multiplyScalar(0.23);
          piece.dimBody.needsUpdate = true;
        }
        piece.top = undefined;
      }
      draw();
    },
    setScale(value) {
      scale = value;
      for (const piece of pieces) {
        if (piece.mesh.visible && piece.rawPosition) pose(piece, piece.rawPosition, piece.mesh.quaternion);
      }
      draw();
    },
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
