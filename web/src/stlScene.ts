// A small three.js viewer for one STL at a time. Units are millimetres.
// STLs are Z-up (as exported from CAD); three.js is Y-up, so each part is turned
// upright, centred, and set on the grid.
import {
  Box3, BufferGeometry, DirectionalLight, EdgesGeometry, GridHelper, HemisphereLight,
  LineBasicMaterial, LineSegments, Mesh, MeshStandardMaterial, PerspectiveCamera, Scene,
  SRGBColorSpace, Vector3, WebGLRenderer,
} from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { STLLoader } from "three/examples/jsm/loaders/STLLoader.js";

const ORANGE = 0xff7a26;
const BLUE = 0x4c61ff;

export type PartInfo = { size: [number, number, number]; triangles: number };

export class StlScene {
  private readonly renderer: WebGLRenderer;
  private readonly scene = new Scene();
  private readonly camera = new PerspectiveCamera(35, 1, 0.5, 2000);
  private readonly controls: OrbitControls;
  private readonly loader = new STLLoader();
  private readonly material = new MeshStandardMaterial({ color: 0x8a8c92, roughness: 0.55, metalness: 0.1 });
  private readonly edgeMat = new LineBasicMaterial({ color: ORANGE, transparent: true, opacity: 0.35 });
  private readonly cache = new Map<string, BufferGeometry>();
  private mesh: Mesh | null = null;
  private edges: LineSegments | null = null;
  private grid: GridHelper | null = null;
  private frame = 0;
  private request = 0;
  private resumeSpin = 0;
  private readonly resizeObs: ResizeObserver;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly reducedMotion: boolean) {
    this.renderer = new WebGLRenderer({ canvas, antialias: true, alpha: true });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
    this.renderer.outputColorSpace = SRGBColorSpace;

    this.scene.add(new HemisphereLight(0xf2f4ff, 0x141210, 1.2));
    const key = new DirectionalLight(0xffffff, 2.2);
    key.position.set(60, 120, 80);
    const rimBlue = new DirectionalLight(BLUE, 1.2);
    rimBlue.position.set(-90, 30, -70);
    const rimOrange = new DirectionalLight(ORANGE, 0.9);
    rimOrange.position.set(90, 15, -50);
    this.scene.add(key, rimBlue, rimOrange);

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;
    this.controls.dampingFactor = 0.08;
    this.controls.screenSpacePanning = true;
    this.controls.autoRotate = !reducedMotion;
    this.controls.autoRotateSpeed = 1.2;
    this.controls.addEventListener("start", () => { this.controls.autoRotate = false; this.resumeSpin = 0; });
    this.controls.addEventListener("end", () => { this.resumeSpin = reducedMotion ? 0 : performance.now() + 5000; });

    this.resizeObs = new ResizeObserver(() => this.resize());
    this.resizeObs.observe(canvas);
    this.resize();
    this.loop();
  }

  /** Loads (or reuses) a part and frames it. Resolves with its size in mm. */
  async show(url: string): Promise<PartInfo> {
    const req = ++this.request;
    let geo = this.cache.get(url);
    if (!geo) {
      geo = await this.loader.loadAsync(url);
      geo.rotateX(-Math.PI / 2);
      geo.computeBoundingBox();
      const b = geo.boundingBox!;
      const c = b.getCenter(new Vector3());
      geo.translate(-c.x, -b.min.y, -c.z);
      geo.computeBoundingBox();
      if (!geo.hasAttribute("normal")) geo.computeVertexNormals();
      this.cache.set(url, geo);
    }
    if (req !== this.request) throw new DOMException("Superseded", "AbortError");

    if (this.mesh) this.scene.remove(this.mesh);
    if (this.edges) { this.scene.remove(this.edges); this.edges.geometry.dispose(); }
    this.mesh = new Mesh(geo, this.material);
    this.edges = new LineSegments(new EdgesGeometry(geo, 30), this.edgeMat);
    this.scene.add(this.mesh, this.edges);

    const box = geo.boundingBox as Box3;
    const size = box.getSize(new Vector3());
    this.frameBox(size);
    // STL size in CAD axes: X, Y (was -Z here), Z height (was Y here)
    return {
      size: [size.x, size.z, size.y],
      triangles: geo.index ? geo.index.count / 3 : geo.getAttribute("position").count / 3,
    };
  }

  private frameBox(size: Vector3) {
    const span = Math.max(size.x, size.y, size.z);
    if (this.grid) { this.scene.remove(this.grid); this.grid.geometry.dispose(); (this.grid.material as LineBasicMaterial).dispose(); }
    const step = span > 40 ? 10 : 5;
    const extent = Math.ceil((span * 1.8) / step) * step;
    this.grid = new GridHelper(extent, extent / step, 0x3f3f46, 0x27272a);
    this.scene.add(this.grid);

    const dist = span * 2.1 + 10;
    this.controls.target.set(0, size.y / 2, 0);
    this.camera.position.set(dist * 0.6, size.y / 2 + dist * 0.55, dist * 0.75);
    this.controls.minDistance = span * 0.8;
    this.controls.maxDistance = span * 6 + 40;
    this.controls.autoRotate = !this.reducedMotion;
    this.controls.update();
  }

  private resize() {
    const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
    if (!w || !h) return;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
  }

  private loop = () => {
    this.frame = requestAnimationFrame(this.loop);
    if (this.resumeSpin && performance.now() > this.resumeSpin) { this.controls.autoRotate = true; this.resumeSpin = 0; }
    this.controls.update();
    this.renderer.render(this.scene, this.camera);
  };

  dispose() {
    cancelAnimationFrame(this.frame);
    this.resizeObs.disconnect();
    this.controls.dispose();
    this.cache.forEach((g) => g.dispose());
    this.edges?.geometry.dispose();
    if (this.grid) { this.grid.geometry.dispose(); (this.grid.material as LineBasicMaterial).dispose(); }
    this.material.dispose();
    this.edgeMat.dispose();
    this.renderer.dispose();
  }
}
