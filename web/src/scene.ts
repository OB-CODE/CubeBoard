// The CubeBoard drawn in three.js. Units are millimetres, matching hardware/*.stl:
// case 65 x 65 x 17, DSA caps 18 x 18 x 7.6 on a 19.05 mm pitch.
// Kept procedural and low-poly so it stays light on phones.
import {
  AdditiveBlending, BoxGeometry, BufferAttribute, BufferGeometry, CanvasTexture, Color,
  CylinderGeometry, DirectionalLight, EdgesGeometry, ExtrudeGeometry, Fog, GridHelper, Group,
  HemisphereLight, LineBasicMaterial, LineSegments, Material, Mesh, MeshBasicMaterial,
  MeshStandardMaterial, Object3D, PerspectiveCamera, PlaneGeometry, Points, PointsMaterial,
  Raycaster, Scene, Shape, SRGBColorSpace, Texture, Vector2, WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import type { CapColour } from "./keymap";

const CAP_HEX: Record<CapColour, number> = { gray: 0x8a8c92, black: 0x1b1b1d, orange: 0xff7a26 };
const ORANGE = 0xff7a26;
const BLUE = 0x4c61ff;
const BG = 0x09090b;

const PITCH = 19.05;
const CASE = 65;
const CASE_H = 17;
const PLATE_Y = CASE_H - 2; // plate is recessed 2 mm below the rim
const SWITCH_H = 5.5;
const CAP_H = 7.6;
const CAP_BOTTOM = PLATE_Y + SWITCH_H;
const LIFT = 1.6; // selected cap rises this much

export type Telemetry = { azimuth: number; elevation: number; distance: number };

export interface BoardSceneOptions {
  colours: CapColour[];
  onSelect: (index: number) => void;
  onTelemetry?: (t: Telemetry) => void;
  reducedMotion?: boolean;
}

function roundedRect(w: number, h: number, r: number): Shape {
  const s = new Shape();
  const x = -w / 2, y = -h / 2;
  s.moveTo(x + r, y);
  s.lineTo(x + w - r, y); s.quadraticCurveTo(x + w, y, x + w, y + r);
  s.lineTo(x + w, y + h - r); s.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  s.lineTo(x + r, y + h); s.quadraticCurveTo(x, y + h, x, y + h - r);
  s.lineTo(x, y + r); s.quadraticCurveTo(x, y, x + r, y);
  return s;
}

// A rounded-rect ring extruded upwards from y=0
function ring(outer: number, inner: number, rOut: number, rIn: number, height: number, bevel = 0): BufferGeometry {
  const s = roundedRect(outer - bevel * 2, outer - bevel * 2, rOut);
  s.holes.push(roundedRect(inner + bevel * 2, inner + bevel * 2, rIn));
  const g = new ExtrudeGeometry(s, {
    depth: height - bevel * 2, curveSegments: 6,
    bevelEnabled: bevel > 0, bevelSize: bevel, bevelThickness: bevel, bevelSegments: 1,
  });
  g.rotateX(-Math.PI / 2);
  g.translate(0, bevel, 0);
  return g;
}

function radialTexture(inner: string, outer: string): Texture {
  const c = document.createElement("canvas");
  c.width = c.height = 128;
  const g = c.getContext("2d")!;
  const grad = g.createRadialGradient(64, 64, 0, 64, 64, 64);
  grad.addColorStop(0, inner);
  grad.addColorStop(1, outer);
  g.fillStyle = grad;
  g.fillRect(0, 0, 128, 128);
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  return t;
}

function wrap(ctx: CanvasRenderingContext2D, text: string, maxW: number): string[] {
  const words = text.split(/\s+/).filter(Boolean);
  const lines: string[] = [];
  let line = "";
  for (const w of words) {
    const next = line ? `${line} ${w}` : w;
    if (ctx.measureText(next).width <= maxW || !line) line = next;
    else { lines.push(line); line = w; }
  }
  if (line) lines.push(line);
  return lines;
}

class Cap {
  readonly group = new Group();
  readonly body: Mesh;
  readonly edges: LineSegments;
  private readonly canvas = document.createElement("canvas");
  private readonly texture: CanvasTexture;
  private readonly bodyMat: MeshStandardMaterial;
  private readonly edgeMat: LineBasicMaterial;
  private lift = 0;
  private press = 0;
  private hover = 0;
  text = "";
  selected = false;
  hovered = false;

  constructor(readonly index: number, private readonly colour: CapColour, geo: BufferGeometry, edgeGeo: BufferGeometry, labelGeo: PlaneGeometry) {
    this.bodyMat = new MeshStandardMaterial({
      color: CAP_HEX[colour], roughness: colour === "black" ? 0.42 : 0.6, metalness: 0.05,
      flatShading: true, emissive: new Color(ORANGE), emissiveIntensity: 0,
    });
    this.body = new Mesh(geo, this.bodyMat);
    this.body.position.y = CAP_H / 2;
    this.body.userData.capIndex = index;

    this.edgeMat = new LineBasicMaterial({ color: colour === "orange" ? 0xffffff : ORANGE, transparent: true, opacity: 0 });
    this.edges = new LineSegments(edgeGeo, this.edgeMat);
    this.edges.position.y = CAP_H / 2;
    this.edges.scale.setScalar(1.02);

    this.canvas.width = this.canvas.height = 256;
    this.texture = new CanvasTexture(this.canvas);
    this.texture.colorSpace = SRGBColorSpace;
    this.texture.anisotropy = 4;
    const label = new Mesh(labelGeo, new MeshBasicMaterial({ map: this.texture, transparent: true, depthWrite: false }));
    label.rotation.x = -Math.PI / 2;
    label.position.y = CAP_H + 0.04;
    label.userData.capIndex = index;

    this.group.add(this.body, this.edges, label);
    const row = Math.floor(index / 3), col = index % 3;
    this.group.position.set((col - 1) * PITCH, CAP_BOTTOM, (row - 1) * PITCH);
  }

  setLabel(text: string, force = false) {
    if (text === this.text && !force) return;
    this.text = text;
    const ctx = this.canvas.getContext("2d")!;
    const S = 256;
    ctx.clearRect(0, 0, S, S);
    const ink = this.colour === "orange" ? "rgba(20,10,4,0.92)" : "rgba(255,255,255,0.94)";
    const dim = this.colour === "orange" ? "rgba(20,10,4,0.5)" : "rgba(255,255,255,0.45)";

    ctx.fillStyle = dim;
    ctx.font = '500 26px "Geist Mono", ui-monospace, monospace';
    ctx.textBaseline = "top";
    ctx.fillText(String(this.index).padStart(2, "0"), 14, 12);

    const upper = text.toUpperCase();
    let size = 46;
    let lines: string[] = [];
    for (; size >= 22; size -= 2) {
      ctx.font = `600 ${size}px "Geist Mono", ui-monospace, monospace`;
      lines = wrap(ctx, upper, S - 36);
      const widest = Math.max(...lines.map((l) => ctx.measureText(l).width));
      if (lines.length * size * 1.1 <= S - 80 && widest <= S - 36) break;
    }
    ctx.fillStyle = ink;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const lh = size * 1.1;
    const y0 = S / 2 + 10 - ((lines.length - 1) * lh) / 2;
    lines.slice(0, 4).forEach((l, i) => ctx.fillText(l, S / 2, y0 + i * lh, S - 30));
    ctx.textAlign = "start";
    this.texture.needsUpdate = true;
  }

  tap() { this.press = 1; }

  update(dt: number, t: number) {
    const k = 1 - Math.exp(-dt * 12);
    this.lift += ((this.selected ? LIFT : 0) - this.lift) * k;
    this.hover += ((this.hovered ? 1 : 0) - this.hover) * k;
    this.press = Math.max(0, this.press - dt * 4);
    const pressDip = Math.sin(this.press * Math.PI) * 2.4;
    this.group.position.y = CAP_BOTTOM + this.lift - pressDip;

    const pulse = this.selected ? 0.18 + 0.1 * Math.sin(t * 4) : 0;
    this.bodyMat.emissiveIntensity = pulse + this.hover * 0.12;
    this.edgeMat.opacity = this.selected ? 0.75 + 0.25 * Math.sin(t * 4) : this.hover * 0.5;
  }

  dispose() {
    this.bodyMat.dispose();
    this.edgeMat.dispose();
    this.texture.dispose();
  }
}

export class BoardScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(32, 1, 1, 1200);
  private readonly controls: OrbitControls;
  private readonly board = new Group();
  private readonly caps: Cap[] = [];
  private readonly raycaster = new Raycaster();
  private readonly pointer = new Vector2();
  private lastTime = 0;
  private elapsed = 0;
  private readonly disposables: { dispose(): void }[] = [];
  private scan!: Mesh;
  private dust!: Points;
  private glow!: Mesh;
  private frame = 0;
  private running = false;
  private visible = true;
  private down: { x: number; y: number } | null = null;
  private resumeSpin = 0;
  private lastTelemetry = 0;
  private readonly resizeObs: ResizeObserver;
  private readonly visObs: IntersectionObserver;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly opts: BoardSceneOptions) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = SRGBColorSpace;

    this.scene.fog = new Fog(BG, 220, 520);
    this.camera.position.set(95, 105, 150);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.target.set(0, 14, 0);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.minDistance = 80;
    this.controls.maxDistance = 360;
    this.controls.screenSpacePanning = true;
    this.controls.autoRotate = !opts.reducedMotion;
    this.controls.autoRotateSpeed = 0.9;
    this.controls.addEventListener("start", () => { this.controls.autoRotate = false; this.resumeSpin = 0; });
    this.controls.addEventListener("end", () => { this.resumeSpin = opts.reducedMotion ? 0 : performance.now() + 6000; });

    this.buildLights();
    this.buildBoard();
    this.buildEnvironment();
    this.scene.add(this.board);

    canvas.addEventListener("pointerdown", this.onDown);
    canvas.addEventListener("pointerup", this.onUp);
    canvas.addEventListener("pointermove", this.onMove);
    canvas.addEventListener("pointerleave", this.onLeave);

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(canvas);
    this.visObs = new IntersectionObserver(([e]) => { this.visible = e.isIntersecting; this.syncLoop(); });
    this.visObs.observe(canvas);
    document.addEventListener("visibilitychange", this.syncLoop);

    this.resize();
    this.syncLoop();
  }

  private buildLights() {
    this.scene.add(new HemisphereLight(0xf2f4ff, 0x141210, 1.1));
    const key = new DirectionalLight(0xffffff, 2.3);
    key.position.set(50, 120, 70);
    const rimBlue = new DirectionalLight(BLUE, 1.3);
    rimBlue.position.set(-90, 30, -70);
    const rimOrange = new DirectionalLight(ORANGE, 1.0);
    rimOrange.position.set(90, 15, -50);
    this.scene.add(key, rimBlue, rimOrange);
  }

  private buildBoard() {
    const caseMat = new MeshStandardMaterial({ color: 0x232327, roughness: 0.55, metalness: 0.15 });
    const plateMat = new MeshStandardMaterial({ color: 0x141416, roughness: 0.8 });
    const switchMat = new MeshStandardMaterial({ color: 0x0b0b0c, roughness: 0.5 });
    const ledMat = new MeshBasicMaterial({ color: ORANGE });
    const usbMat = new MeshStandardMaterial({ color: 0x050505, roughness: 0.3, metalness: 0.6 });
    const strapMat = new MeshStandardMaterial({ color: ORANGE, roughness: 0.5 });
    this.disposables.push(caseMat, plateMat, switchMat, ledMat, usbMat, strapMat);

    const shell = new Mesh(ring(CASE, CASE - 6, 4, 2, CASE_H, 0.9), caseMat);
    const plate = new Mesh(new BoxGeometry(CASE - 5, 1.5, CASE - 5), plateMat);
    plate.position.y = PLATE_Y - 0.75;
    const base = new Mesh(new BoxGeometry(CASE - 3, 2, CASE - 3), caseMat);
    base.position.y = 1;

    // glowing strip around the foot of the case
    const led = new Mesh(ring(CASE + 1.2, CASE - 0.4, 4.4, 4, 0.7), ledMat);
    led.position.y = 0.6;

    // USB-C port in the back wall, framed by the orange strap bezel
    const bezel = new Mesh(new BoxGeometry(12, 5.4, 1), strapMat);
    bezel.position.set(0, 6, -CASE / 2 - 0.1);
    const port = new Mesh(new BoxGeometry(9, 3.2, 1.2), usbMat);
    port.position.set(0, 6, -CASE / 2 - 0.3);

    this.board.add(shell, plate, base, led, bezel, port);

    const switchGeo = new BoxGeometry(14, SWITCH_H, 14);
    const r2 = Math.SQRT2;
    const capGeo = new CylinderGeometry(6.6 * r2, 9 * r2, CAP_H, 4, 1);
    capGeo.rotateY(Math.PI / 4);
    const edgeGeo = new EdgesGeometry(capGeo);
    const labelGeo = new PlaneGeometry(12.6, 12.6);
    this.disposables.push(switchGeo, capGeo, edgeGeo, labelGeo);

    for (let i = 0; i < 9; i++) {
      const row = Math.floor(i / 3), col = i % 3;
      const sw = new Mesh(switchGeo, switchMat);
      sw.position.set((col - 1) * PITCH, PLATE_Y + SWITCH_H / 2, (row - 1) * PITCH);
      this.board.add(sw);
      const cap = new Cap(i, this.opts.colours[i], capGeo, edgeGeo, labelGeo);
      this.caps.push(cap);
      this.board.add(cap.group);
    }
  }

  private buildEnvironment() {
    const grid = new GridHelper(600, 60, ORANGE, 0x2a2a30);
    const gm = grid.material as Material;
    gm.transparent = true;
    gm.opacity = 0.35;
    grid.position.y = -14;
    this.scene.add(grid);
    this.disposables.push(grid.geometry, gm);

    const glowTex = radialTexture("rgba(255,122,38,0.55)", "rgba(255,122,38,0)");
    const glowMat = new MeshBasicMaterial({ map: glowTex, transparent: true, blending: AdditiveBlending, depthWrite: false });
    this.glow = new Mesh(new PlaneGeometry(190, 190), glowMat);
    this.glow.rotation.x = -Math.PI / 2;
    this.glow.position.y = -13.5;
    this.scene.add(this.glow);

    const shadowTex = radialTexture("rgba(0,0,0,0.8)", "rgba(0,0,0,0)");
    const shadow = new Mesh(new PlaneGeometry(110, 110), new MeshBasicMaterial({ map: shadowTex, transparent: true, depthWrite: false }));
    shadow.rotation.x = -Math.PI / 2;
    shadow.position.y = -13.4;
    this.scene.add(shadow);

    // holographic scan sheet sweeping up through the board
    const scanTex = radialTexture("rgba(76,97,255,0.35)", "rgba(76,97,255,0)");
    this.scan = new Mesh(new PlaneGeometry(120, 120), new MeshBasicMaterial({ map: scanTex, transparent: true, blending: AdditiveBlending, depthWrite: false }));
    this.scan.rotation.x = -Math.PI / 2;
    this.scene.add(this.scan);

    // drifting dust
    const N = 260;
    const pos = new Float32Array(N * 3);
    for (let i = 0; i < N; i++) {
      pos[i * 3] = (Math.random() - 0.5) * 320;
      pos[i * 3 + 1] = Math.random() * 160 - 14;
      pos[i * 3 + 2] = (Math.random() - 0.5) * 320;
    }
    const dustGeo = new BufferGeometry();
    dustGeo.setAttribute("position", new BufferAttribute(pos, 3));
    this.dust = new Points(dustGeo, new PointsMaterial({ color: 0xffb27a, size: 1.4, transparent: true, opacity: 0.55, depthWrite: false, blending: AdditiveBlending }));
    this.scene.add(this.dust);

    this.disposables.push(glowTex, shadowTex, scanTex);
  }

  setLabels(labels: string[]) {
    labels.forEach((l, i) => this.caps[i]?.setLabel(l));
    this.kick();
  }

  redrawLabels() {
    this.caps.forEach((c) => c.setLabel(c.text, true));
    this.kick();
  }

  setSelected(index: number) {
    this.caps.forEach((c) => { c.selected = c.index === index; });
    this.kick();
  }

  resetView() {
    this.camera.position.set(95, 105, 150);
    this.controls.target.set(0, 14, 0);
    this.controls.update();
    if (!this.opts.reducedMotion) this.controls.autoRotate = true;
    this.kick();
  }

  private pick(e: PointerEvent): Cap | null {
    const r = this.canvas.getBoundingClientRect();
    this.pointer.set(((e.clientX - r.left) / r.width) * 2 - 1, -((e.clientY - r.top) / r.height) * 2 + 1);
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const targets: Object3D[] = this.caps.flatMap((c) => c.group.children.filter((o) => o.userData.capIndex !== undefined));
    const hit = this.raycaster.intersectObjects(targets, false)[0];
    return hit ? this.caps[hit.object.userData.capIndex as number] : null;
  }

  private onDown = (e: PointerEvent) => { this.down = { x: e.clientX, y: e.clientY }; };

  private onUp = (e: PointerEvent) => {
    if (!this.down) return;
    const moved = Math.hypot(e.clientX - this.down.x, e.clientY - this.down.y);
    this.down = null;
    if (moved > 6) return;
    const cap = this.pick(e);
    if (cap) { cap.tap(); this.opts.onSelect(cap.index); this.kick(); }
  };

  private onMove = (e: PointerEvent) => {
    if (e.pointerType !== "mouse" || e.buttons) return;
    const cap = this.pick(e);
    this.caps.forEach((c) => { c.hovered = c === cap; });
    this.canvas.style.cursor = cap ? "pointer" : "grab";
    this.kick();
  };

  private onLeave = () => { this.caps.forEach((c) => { c.hovered = false; }); };

  private resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    // pull back on tall, narrow (phone) viewports so the whole board fits
    this.camera.fov = w / h < 0.9 ? 42 : 32;
    this.camera.updateProjectionMatrix();
    this.kick();
  }

  private syncLoop = () => {
    const shouldRun = this.visible && !document.hidden;
    if (shouldRun && !this.running) { this.running = true; this.lastTime = performance.now(); this.frame = requestAnimationFrame(this.tick); }
    if (!shouldRun && this.running) { this.running = false; cancelAnimationFrame(this.frame); }
  };

  private kick() { if (!this.running) this.renderer.render(this.scene, this.camera); }

  private tick = () => {
    if (!this.running) return;
    this.frame = requestAnimationFrame(this.tick);
    const now = performance.now();
    const dt = Math.min((now - this.lastTime) / 1000, 0.05);
    this.lastTime = now;
    this.elapsed += dt;
    const t = this.elapsed;
    const calm = this.opts.reducedMotion;

    if (this.resumeSpin && performance.now() > this.resumeSpin) { this.controls.autoRotate = true; this.resumeSpin = 0; }
    this.controls.update();

    if (!calm) {
      this.board.position.y = Math.sin(t * 1.2) * 1.2;
      this.board.rotation.z = Math.sin(t * 0.7) * 0.012;
      const p = (t * 0.25) % 1;
      this.scan.position.y = -12 + p * 50;
      (this.scan.material as MeshBasicMaterial).opacity = Math.sin(p * Math.PI);
      this.dust.rotation.y = t * 0.02;
      this.dust.position.y = (t * 2) % 20;
      (this.glow.material as MeshBasicMaterial).opacity = 0.75 + 0.25 * Math.sin(t * 2);
    } else {
      this.scan.visible = false;
    }
    this.caps.forEach((c) => c.update(dt, t));
    this.renderer.render(this.scene, this.camera);

    if (this.opts.onTelemetry && now - this.lastTelemetry > 100) {
      this.lastTelemetry = now;
      const off = this.camera.position.clone().sub(this.controls.target);
      this.opts.onTelemetry({
        azimuth: ((Math.atan2(off.x, off.z) * 180) / Math.PI + 360) % 360,
        elevation: 90 - (Math.acos(off.y / off.length()) * 180) / Math.PI,
        distance: off.length(),
      });
    }
  };

  dispose() {
    this.running = false;
    cancelAnimationFrame(this.frame);
    this.resizeObs.disconnect();
    this.visObs.disconnect();
    document.removeEventListener("visibilitychange", this.syncLoop);
    this.canvas.removeEventListener("pointerdown", this.onDown);
    this.canvas.removeEventListener("pointerup", this.onUp);
    this.canvas.removeEventListener("pointermove", this.onMove);
    this.canvas.removeEventListener("pointerleave", this.onLeave);
    this.controls.dispose();
    this.caps.forEach((c) => c.dispose());
    this.scene.traverse((o) => {
      const m = o as Mesh;
      if (m.geometry) m.geometry.dispose();
      const mat = m.material as Material | Material[] | undefined;
      if (Array.isArray(mat)) mat.forEach((x) => x.dispose()); else mat?.dispose();
    });
    this.disposables.forEach((d) => d.dispose());
    this.renderer.dispose();
  }
}
