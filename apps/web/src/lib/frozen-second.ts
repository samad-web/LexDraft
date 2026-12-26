// =============================================================================
// frozen-second - the landing hero's 3D scene ("Drafting that defies the clock").
//
// A porcelain clock ticks, bursts apart, freezes in mid-air with a finished
// draft at its centre, then the moment runs backwards and the clock is whole
// again. One loop is LOOP seconds. Black and white only; light and dark theme
// have their own materials and studio lighting (setTheme).
//
// Visitors never run this: building it live froze phones for up to a second
// (2026-12-26). scripts/render-hero-clip.mjs records it into the clips and
// pictures in src/assets/hero, which LandingArt plays. Changed something here?
// Run that script again. Do not import this file from the app.
// World units: the scene fits a radius of about 2 around the origin.
// =============================================================================

import {
  ACESFilmicToneMapping, BoxGeometry, BufferGeometry, CanvasTexture, Color, DirectionalLight, DoubleSide, Euler,
  ExtrudeGeometry, Float32BufferAttribute, Group, InstancedMesh, Matrix4, Mesh, MeshBasicMaterial,
  MeshPhysicalMaterial, PCFShadowMap, PerspectiveCamera, PlaneGeometry, PMREMGenerator, Quaternion, Scene,
  ShaderMaterial, Shape, SRGBColorSpace, TetrahedronGeometry, Vector2, Vector3, WebGLRenderer,
  type Material, type Texture,
} from 'three';
import { ICON, IFAI, IFAI_DX } from '@/components/brand/Logo';
import { burstAt, clamp, LOOP, seg } from './frozen-second-timeline';

const { sin, cos, PI, max, min, hypot, pow } = Math;
const TAU = PI * 2;
const lerp = (a: number, b: number, k: number) => a + (b - a) * k;
const easeOut = (k: number) => 1 - pow(1 - k, 3);

/** The slow sway comes round once a loop, so the recorded clip repeats without a jump. */
const SWAY = TAU / LOOP;
const R = 1.78; // porcelain dial radius
const HIT: [number, number] = [0.42, 0.5]; // where the crack starts
const ROMAN = ['XII', 'I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI'];
const LINE_WIDTHS = [1, 0.95, 0.6];
/** Written on the draft, under the DifAi logo. */
const PROMISE = ['Drafting', 'that defies', 'the clock.'];

type Look = { color?: number; metalness: number; roughness: number; clearcoat?: number; emissive?: number };
type P2 = [number, number];

/** Where the canvas sits and where the clock goes inside it, in CSS pixels. */
export interface StageLayout {
  width: number; height: number; cx: number; cy: number; radius: number;
  /** Size of the draft against the clock; above 1 keeps its words readable on a phone. */
  draft?: number;
}

export interface FrozenSecond {
  setTheme(dark: boolean): void;
  layout(l: StageLayout, pixelRatio: number): void;
  /** Draw the scene at `t` seconds; `px`,`py` is the pointer, -1..1 around the clock. */
  render(t: number, px?: number, py?: number): void;
  dispose(): void;
}

/** Small seeded generator: every visitor sees the same break. */
function seeded(seed: number) {
  let s = seed;
  return () => (s = (s * 16807) % 2147483647) / 2147483647;
}

/** Turn a closed (radius, z) profile round the z axis: crisp edges, smooth round. */
function revolve(profile: P2[], segments: number): BufferGeometry {
  const p: number[] = [], n: number[] = [], ix: number[] = [];
  profile.forEach((a, i) => {
    const b = profile[(i + 1) % profile.length]!;
    const dr = b[0] - a[0], dz = b[1] - a[1], l = hypot(dr, dz);
    if (l < 1e-6 || (a[0] < 1e-6 && b[0] < 1e-6)) return;
    const start = p.length / 3;
    for (let j = 0; j <= segments; j++) {
      const c = cos((j / segments) * TAU), s = sin((j / segments) * TAU);
      for (const e of [a, b]) {
        p.push(e[0] * c, e[0] * s, e[1]);
        n.push((dz / l) * c, (dz / l) * s, -dr / l);
      }
      if (j < segments) { const k = start + j * 2; ix.push(k, k + 2, k + 1, k + 1, k + 2, k + 3); }
    }
  });
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(p, 3));
  g.setAttribute('normal', new Float32BufferAttribute(n, 3));
  g.setIndex(ix);
  return g;
}

function bevelledRing(inner: number, outer: number, h: number, b: number, segments: number) {
  const z = h / 2;
  return revolve(inner > 0
    ? [[inner + b, -z], [outer - b, -z], [outer, -z + b], [outer, z - b], [outer - b, z], [inner + b, z], [inner, z - b], [inner, -z + b]]
    : [[0, -z], [outer - b, -z], [outer, -z + b], [outer, z - b], [outer - b, z], [0, z]], segments);
}

function clockHand(length: number, width: number, tail: number, depth: number, bevel: number) {
  const s = new Shape();
  s.moveTo(0, length);
  s.lineTo(width, length * 0.12);
  s.lineTo(width * 0.55, -tail);
  s.lineTo(-width * 0.55, -tail);
  s.lineTo(-width, length * 0.12);
  s.closePath();
  const g = new ExtrudeGeometry(s, { depth: depth - 2 * bevel, bevelEnabled: true, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 2 });
  g.translate(0, 0, -(depth - 2 * bevel) / 2);
  return g;
}

/** Voronoi cells of the dial, small near the hit point and large at the rim. */
function shatter(rnd: () => number): P2[][] {
  const seeds: P2[] = [];
  for (let i = 0; i < 92; i++) {
    const near = i < 40, g = rnd() * TAU, r = pow(rnd(), near ? 1.1 : 0.55) * (near ? 0.75 : 2.2);
    const x = (near ? HIT[0] : 0) + cos(g) * r, y = (near ? HIT[1] : 0) + sin(g) * r;
    if (hypot(x, y) < R * 0.97) seeds.push([x, y]);
  }
  return seeds.map((s) => {
    let cell: P2[] = Array.from({ length: 72 }, (_, i) => [cos((i / 72) * TAU) * R, sin((i / 72) * TAU) * R]);
    for (const o of seeds) {
      if (o === s) continue;
      const nx = o[0] - s[0], ny = o[1] - s[1], d = (o[0] ** 2 + o[1] ** 2 - s[0] ** 2 - s[1] ** 2) / 2;
      const cut: P2[] = [];
      cell.forEach((a, i) => {
        const b = cell[(i + 1) % cell.length]!;
        const fa = a[0] * nx + a[1] * ny - d, fb = b[0] * nx + b[1] * ny - d;
        if (fa <= 0) cut.push(a);
        if (fa * fb < 0) { const k = fa / (fa - fb); cut.push([lerp(a[0], b[0], k), lerp(a[1], b[1], k)]); }
      });
      cell = cut;
    }
    return cell;
  }).filter((cell) => cell.length > 2);
}

function drawDial(c: CanvasRenderingContext2D, dark: boolean, size: number) {
  const r = size / 2;
  c.fillStyle = dark ? '#0e0e10' : '#fbfbfb';
  c.fillRect(0, 0, size, size);
  c.translate(r, r);
  c.fillStyle = c.strokeStyle = dark ? '#fafafa' : '#0a0a0a';
  for (let i = 0; i < 60; i++) {
    const hour = i % 5 === 0;
    c.save();
    c.rotate((i / 60) * TAU);
    c.globalAlpha = hour ? 1 : 0.6;
    c.fillRect(-r * (hour ? 0.009 : 0.0035), -r * 0.955, r * (hour ? 0.018 : 0.007), r * (hour ? 0.085 : 0.05));
    c.restore();
  }
  c.textAlign = 'center';
  c.textBaseline = 'middle';
  c.font = `600 ${r * 0.17}px "Source Serif 4", Georgia, serif`;
  ROMAN.forEach((n, i) => c.fillText(n, sin((i / 12) * TAU) * r * 0.74, -cos((i / 12) * TAU) * r * 0.74));
  c.globalAlpha = 0.35;
  c.lineWidth = r * 0.004;
  c.beginPath();
  c.arc(0, 0, r * 0.6, 0, TAU);
  c.stroke();
  c.globalAlpha = 1;
  const k = r * 0.0017;
  c.translate(-50 * k, -r * 0.37 - 50 * k);
  c.scale(k, k);
  c.fill(new Path2D(ICON.frame), 'evenodd');
  for (const d of [...ICON.lines, ICON.cursor]) c.fill(new Path2D(d));
}

/** The finished draft: white paper in both themes, so it glows in the dark one. */
function drawDraft(c: CanvasRenderingContext2D, w: number, h: number) {
  c.fillStyle = '#ffffff';
  c.fillRect(0, 0, w, h);
  c.fillStyle = '#0a0a0a';
  c.save();
  const k = (w * 0.44) / 272.32; // the wordmark is 272.32 units wide
  c.translate(w * 0.1, h * 0.08);
  c.scale(k, k);
  c.fill(new Path2D(ICON.frame), 'evenodd');
  for (const d of [...ICON.lines, ICON.cursor]) c.fill(new Path2D(d));
  c.translate(IFAI_DX, 0);
  for (const d of IFAI) c.fill(new Path2D(d));
  c.restore();
  // The widest line fills the text column, whichever font the browser has.
  const font = (px: number) => `700 ${px}px "Source Serif 4", Georgia, serif`;
  c.font = font(100);
  const size = (w * 0.8 * 100) / max(...PROMISE.map((l) => c.measureText(l).width));
  c.font = font(size);
  c.textAlign = 'left';
  c.textBaseline = 'alphabetic';
  PROMISE.forEach((l, i) => c.fillText(l, w * 0.1, h * 0.375 + i * size * 1.04));
  c.globalAlpha = 0.6;
  LINE_WIDTHS.forEach((l, i) => c.fillRect(w * 0.1, h * (0.73 + i * 0.042), w * 0.8 * l, h * 0.011));
  c.globalAlpha = 1;
  c.beginPath();
  c.arc(w * 0.76, h * 0.87, w * 0.075, 0, TAU);
  c.fill();
  c.strokeStyle = '#ffffff';
  c.lineWidth = w * 0.017;
  c.lineCap = 'round';
  c.beginPath();
  c.moveTo(w * 0.725, h * 0.872);
  c.lineTo(w * 0.752, h * 0.889);
  c.lineTo(w * 0.797, h * 0.85);
  c.stroke();
}

/** Softboxes and flags the metal and glaze reflect. */
function studio(dark: boolean): Scene {
  const s = new Scene(), g = dark ? 0.016 : 0.3;
  s.background = new Color(g, g, g);
  // [brightness, width, height, x, y, z]
  const panels = dark
    ? [[9, 6, 3, 0, 9, 3], [12, 1.1, 10, -9, 1, 3], [7, 0.7, 10, 9, 0, 1], [3.2, 5, 1.2, 3, -8, 4], [1.6, 3, 5, 3, 3, 10], [10, 10, 0.5, 0, 3, -9]]
    : [[7.5, 9, 5, 0, 10, 2], [4.6, 2.4, 9, -10, 2, 3], [3.4, 1.6, 8, 10, 1, 4], [0.004, 2.4, 14, -5.4, 0, 9], [0.004, 2, 14, 5, 0, 9], [0.01, 16, 3, 0, -8, 5], [3, 3.2, 4, 0, 3.5, 11], [4.5, 12, 1, 0, 5, -10], [1.2, 12, 1.4, 0, -3, 11]];
  for (const [v, w, h, x, y, z] of panels as [number, number, number, number, number, number][]) {
    const m = new Mesh(new PlaneGeometry(w, h), new MeshBasicMaterial({ color: new Color(v, v, v), side: DoubleSide }));
    m.position.set(x, y, z);
    m.lookAt(0, 0, 0);
    s.add(m);
  }
  return s;
}

function disposeTree(root: Scene | Group) {
  root.traverse((o) => {
    const m = o as Mesh;
    m.geometry?.dispose();
    for (const x of ([] as Material[]).concat(m.material ?? [])) x.dispose();
    if (o instanceof InstancedMesh) o.dispose();
  });
}

/** Throws when the browser has no WebGL 2. `light` paints smaller textures, for phones. */
export function createFrozenSecond(canvas: HTMLCanvasElement, light = false): FrozenSecond {
  const dialPx = light ? 768 : 1536, shadowPx = light ? 1024 : 2048;
  const renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
  renderer.toneMapping = ACESFilmicToneMapping;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = PCFShadowMap;

  const pmrem = new PMREMGenerator(renderer);
  const env = [false, true].map((d) => { const s = studio(d); const t = pmrem.fromScene(s, 0.02); disposeTree(s); return t; });
  pmrem.dispose();

  const scene = new Scene(), pivot = new Group(), root = new Group();
  pivot.scale.setScalar(0.84);
  pivot.add(root);
  scene.add(pivot);
  const camera = new PerspectiveCamera(26, 1, 0.1, 60);
  const key = new DirectionalLight(0xffffff, 1), rim = new DirectionalLight(0xffffff, 0);
  key.position.set(-3.2, 5, 6.5);
  key.castShadow = true;
  key.shadow.mapSize.set(shadowPx, shadowPx);
  Object.assign(key.shadow.camera, { left: -3, right: 3, top: 3, bottom: -3, near: 1, far: 18 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.018;
  key.shadow.radius = 5;
  rim.position.set(4, 3, -5);
  scene.add(key, rim);

  // ---- materials: [light, dark] ----
  const looks: [MeshPhysicalMaterial, Look, Look][] = [];
  const material = (light: Look, dark: Look, map: Texture | null = null) => {
    const m = new MeshPhysicalMaterial({ map, clearcoatRoughness: 0.07 });
    looks.push([m, light, dark]);
    return m;
  };
  const paint = (w: number, h: number) => {
    const el = document.createElement('canvas');
    el.width = w;
    el.height = h;
    const tex = new CanvasTexture(el);
    tex.colorSpace = SRGBColorSpace;
    tex.anisotropy = 8;
    return { tex, ctx: el.getContext('2d')! };
  };
  // Both dials are painted and uploaded now, so a theme switch only swaps them.
  const face = (dark: boolean) => {
    const d = paint(dialPx, dialPx);
    drawDial(d.ctx, dark, dialPx);
    renderer.initTexture(d.tex);
    return d.tex;
  };
  const dialLight = face(false), dialDark = face(true);
  const draft = paint(768, 1024);
  drawDraft(draft.ctx, 768, 1024);
  const chrome = material({ color: 0x4a4a4d, metalness: 1, roughness: 0.14 }, { color: 0xffffff, metalness: 1, roughness: 0.1 });
  const steel = material({ color: 0xd2d2d4, metalness: 1, roughness: 0.24 }, { color: 0x8d8d92, metalness: 1, roughness: 0.26 });
  const ink = material({ color: 0x070707, metalness: 0.1, roughness: 0.28, clearcoat: 1 }, { color: 0xffffff, metalness: 0, roughness: 0.35, clearcoat: 0.6, emissive: 0x3a3a3a });
  const glaze = material({ metalness: 0, roughness: 0.3, clearcoat: 1 }, { metalness: 0.1, roughness: 0.3, clearcoat: 1 }, dialLight);
  const broken = material({ color: 0x8e8e92, metalness: 0.9, roughness: 0.22 }, { color: 0xffffff, metalness: 0.9, roughness: 0.2 });
  const paper = material({ metalness: 0, roughness: 0.55, clearcoat: 0.2 }, { metalness: 0, roughness: 0.5, clearcoat: 0.3 }, draft.tex);

  const add = (g: BufferGeometry, m: Material | Material[], parent: Group = root) => {
    const o = new Mesh(g, m);
    o.castShadow = o.receiveShadow = true;
    parent.add(o);
    return o;
  };

  // ---- the clock ----
  const rnd = seeded(4242);
  const shards = shatter(rnd).map((cell) => {
    const cx = cell.reduce((a, q) => a + q[0], 0) / cell.length, cy = cell.reduce((a, q) => a + q[1], 0) / cell.length;
    const shape = new Shape(cell.map((q) => new Vector2(cx + (q[0] - cx) * 0.994, cy + (q[1] - cy) * 0.994)));
    const g = new ExtrudeGeometry(shape, { depth: 0.13, bevelEnabled: false });
    const uv = g.getAttribute('uv'), pos = g.getAttribute('position');
    for (let i = 0; i < uv.count; i++) uv.setXY(i, pos.getX(i) / R / 2 + 0.5, pos.getY(i) / R / 2 + 0.5);
    g.translate(-cx, -cy, -0.065);
    const from = hypot(cx, cy) || 0.01;
    return {
      mesh: add(g, [glaze, broken]), cx, cy, from,
      to: max(from, 1.2 + from * 0.5 + rnd() * 0.3),
      z: (rnd() - 0.35) * 1.5 - 0.25,
      axis: new Vector3(rnd() - 0.5, rnd() - 0.5, (rnd() - 0.5) * 0.6).normalize(),
      spin: (rnd() - 0.5) * 3.7,
      phase: (cx * 5 + cy * 9) % TAU,
    };
  });
  const bezel = add(bevelledRing(1.8, 1.98, 0.26, 0.05, 160), chrome);
  const hands = new Group();
  root.add(hands);
  const hour = add(clockHand(0.88, 0.087, 0.2, 0.05, 0.016), chrome, hands);
  const minute = add(clockHand(1.33, 0.061, 0.27, 0.045, 0.014), chrome, hands);
  const second = add(clockHand(1.45, 0.014, 0.41, 0.02, 0.004), ink, hands);
  const hub = add(bevelledRing(0, 0.1, 0.26, 0.02, 48), chrome, hands);
  hour.position.z = 0.12;
  minute.position.z = 0.195;
  second.position.z = 0.26;
  hub.position.z = 0.19;
  hour.rotation.z = 1.05;
  minute.rotation.z = -0.5;

  const page = add(new BoxGeometry(1.44, 1.92, 0.035), [steel, steel, steel, steel, paper, paper]);

  const DUST = 420;
  const dust = new InstancedMesh(new TetrahedronGeometry(0.03), broken, DUST);
  dust.frustumCulled = false;
  root.add(dust);
  const specks = Array.from({ length: DUST }, () => {
    const g = rnd() * TAU, r = 1 + pow(rnd(), 0.8) * 1.25;
    const x = HIT[0] * 0.4 + cos(g) * r, y = HIT[1] * 0.4 + sin(g) * r, z = (rnd() - 0.4) * 2.4;
    // Nothing floats in front of the draft, also when the scene is turned.
    return { x, y, z: Math.abs(x) < 1.9 && Math.abs(y) < 1.7 ? -Math.abs(z) : z, size: 0.3 + rnd() * 1.1, turn: rnd() * 6 };
  });

  // Soft floor shadow (light theme) or back light (dark theme), with a little
  // noise so the falloff never bands.
  const aura = new Mesh(new PlaneGeometry(12, 12), new ShaderMaterial({
    transparent: true,
    depthWrite: false,
    uniforms: { dark: { value: 0 } },
    vertexShader: 'varying vec2 v; void main(){ v = position.xy; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }',
    fragmentShader: `varying vec2 v; uniform float dark;
      float noise(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
      void main(){
        vec2 f = v * vec2(.76, 5.2) + vec2(0., 11.6);
        float a = mix(exp(-dot(f, f) * .95) * .24, exp(-dot(v, v) * .3) * .17 * smoothstep(2.7, .9, abs(v.y)), dark);
        gl_FragColor = vec4(vec3(dark), max(0., a + (noise(gl_FragCoord.xy) - .5) / 255.));
      }`,
  }));
  aura.position.z = -2.2;
  aura.renderOrder = -1;
  scene.add(aura);

  const m4 = new Matrix4(), quat = new Quaternion(), euler = new Euler(), scale = new Vector3(), at = new Vector3();
  let tiltX = 0, tiltY = 0, draftSize = 1;

  return {
    setTheme(dark) {
      for (const [m, l, d] of looks) {
        const k = dark ? d : l;
        m.color.set(k.color ?? 0xffffff);
        m.emissive.set(k.emissive ?? 0);
        m.metalness = k.metalness;
        m.roughness = k.roughness;
        m.clearcoat = k.clearcoat ?? 0;
      }
      glaze.map = dark ? dialDark : dialLight;
      scene.environment = env[dark ? 1 : 0]!.texture;
      scene.environmentIntensity = dark ? 1.35 : 1;
      key.intensity = dark ? 1.8 : 2.1;
      rim.intensity = dark ? 3.2 : 0.4;
      renderer.toneMappingExposure = dark ? 1.05 : 1.3;
      aura.material.uniforms.dark!.value = dark ? 1 : 0;
    },

    layout({ width, height, cx, cy, radius, draft: size = 1 }, pixelRatio) {
      draftSize = size;
      renderer.setPixelRatio(pixelRatio);
      renderer.setSize(width, height, false);
      camera.aspect = width / height;
      camera.position.z = height / radius / Math.tan((13 * PI) / 180); // 2 world units = radius px
      camera.near = max(0.1, camera.position.z - 6);
      camera.far = camera.position.z + 8;
      camera.setViewOffset(width, height, width / 2 - cx, height / 2 - cy, width, height);
    },

    render(t, px = 0, py = 0) {
      const { k, ticks, shake } = burstAt(t);
      for (const s of shards) {
        const r = lerp(s.from, s.to, min(1, k)) / s.from;
        // Each piece floats on its own small path while the clock is open.
        const bob = sin(t * SWAY * 3 + s.phase) * k;
        s.mesh.position.set(s.cx * r, s.cy * lerp(1, r * 1.04, min(1, k)) + bob * 0.06, s.z * k);
        s.mesh.quaternion.setFromAxisAngle(s.axis, s.spin * k + bob * 0.45);
      }
      bezel.position.z = -k * 0.5;
      bezel.scale.setScalar(1 + k * 0.1);
      bezel.rotation.set(k * 0.25, -k * 0.2, 0);
      hands.position.set(k * 1.25, k * -1.2, k * 0.5);
      hands.rotation.set(k * 0.7, k * 0.5, k * 2.2 + sin(t * SWAY * 2) * k * 0.25);
      second.rotation.z = 0.7 - ticks * (TAU / 60);

      const shown = easeOut(seg(k, 0.25, 0.95));
      page.visible = shown > 0.01;
      page.scale.setScalar(max(0.001, shown * draftSize));
      page.rotation.set(0.04 + sin(t * SWAY * 2) * 0.05, sin(t * SWAY * 2) * 0.2, -0.05);
      page.position.set(-0.12 * shown, (0.04 + sin(t * SWAY * 2 + 1) * 0.035) * shown, 0.6 * shown);

      dust.visible = k > 0.003;
      if (dust.visible) {
        specks.forEach((d, i) => {
          quat.setFromEuler(euler.set(d.turn + t * 0.3, d.turn * 2 + t * 0.2, 0));
          at.set(lerp(HIT[0], d.x, k), lerp(HIT[1], d.y, k), d.z * k);
          scale.setScalar(max(0.0001, d.size * min(1, k * 3)));
          dust.setMatrixAt(i, m4.compose(at, quat, scale));
        });
        dust.instanceMatrix.needsUpdate = true;
      }

      root.rotation.set(-0.16 + sin(t * 40) * shake, 0.3 + (1 - cos(t * SWAY)) * 0.1 + k * 0.12, 0);
      root.position.x = sin(t * 57) * shake;
      tiltX += (clamp(px, -1.5, 1.5) - tiltX) * 0.06;
      tiltY += (clamp(py, -1.5, 1.5) - tiltY) * 0.06;
      pivot.rotation.set(-tiltY * 0.16, tiltX * 0.24, 0);
      renderer.render(scene, camera);
    },

    dispose() {
      disposeTree(scene);
      env.forEach((e) => e.dispose());
      dialLight.dispose();
      dialDark.dispose();
      draft.tex.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
    },
  };
}
