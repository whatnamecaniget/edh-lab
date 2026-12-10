import * as THREE from "three";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { ShaderPass } from "three/examples/jsm/postprocessing/ShaderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import type { ProtoData } from "./cards";
import { MANA, Tweens, ease, makeParticles, setLineResolution } from "./fx";
import { Chaos, Mark, ORB_KEYS, type Textures, floorWithCircle, loadTextures, makeRoom } from "./hall";
import { Sound } from "./sound";
import { type CollectionFilter, type Panel, type Station, type StationCtx, collectionStation, commandersStation, decksStation, labStation, podStation } from "./stations";

export const TABS = [
  { id: "collection", name: "Collection", sub: "Every card you own" },
  { id: "commanders", name: "Commanders", sub: "Who your cards want to follow" },
  { id: "decks", name: "Decks", sub: "Your decks, built and saved" },
  { id: "pod", name: "Pod", sub: "Your table and its matchups" },
  { id: "lab", name: "Lab", sub: "Simulate, test, improve" },
] as const;

/** Material names in gyroscope.glb; its gem sockets do give off light. */
const GYRO_METALS = new Set(["gold", "steel", "enamel"]);
/** Radians per second: outer runes, pentagram, centre. */
const CIRCLE_SPEEDS = [0.05, -0.085, -0.15];

export interface Callout {
  i: number;
  x: number;
  y: number;
  lx: number;
  ly: number;
  side: 1 | -1;
  hover: boolean;
  color: string;
}
export interface Hud {
  phase: "loading" | "gate" | "intro" | "hall" | "station";
  station: number;
  callouts: Callout[];
  panel: Panel | null;
  flash: string | null;
  progress: number;
  wordmark: boolean;
  anchors: { x: number; y: number; text: string; sub?: string }[];
}

const css = (c: THREE.Color) => `rgb(${Math.min(255, c.r * 255) | 0},${Math.min(255, c.g * 255) | 0},${Math.min(255, c.b * 255) | 0})`;

export class World {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(42, 1, 0.05, 400);
  private composer!: EffectComposer;
  private bloomComposer!: EffectComposer;
  private bloom!: UnrealBloomPass;
  private grade!: ShaderPass;
  /** Metal that reflects light but gives none off: drawn black while the glow is gathered. */
  private readonly unlitForBloom: { mesh: THREE.Mesh; material: THREE.Material | THREE.Material[] }[] = [];
  private readonly black = new THREE.MeshBasicMaterial({ color: 0x000000 });
  private readonly tw = new Tweens();
  private readonly sound = new Sound();
  private readonly pointer = new THREE.Vector2(0, 0);
  private readonly smoothPointer = new THREE.Vector2(0, 0);
  private readonly raycaster = new THREE.Raycaster();
  private camPos = new THREE.Vector3(0, 5.5, 28);
  private camTarget = new THREE.Vector3(0, 3.6, 0);
  private parallax = 0.35;
  private mark!: Mark;
  private chaos!: Chaos;
  private circles: THREE.Mesh[] = [];
  private embers!: ReturnType<typeof makeParticles>;
  private stations: Station[] = [];
  private hud: Hud = { phase: "loading", station: -1, callouts: [], panel: null, flash: null, progress: 0, wordmark: false, anchors: [] };
  private busy = false;
  private raf = 0;
  private last = performance.now();
  private time = 0;
  private readonly hallView = { pos: new THREE.Vector3(0, 4.1, 14.6), target: new THREE.Vector3(0, 4.0, 0) };

  constructor(private readonly canvas: HTMLCanvasElement, private readonly base: string, private readonly onHud: (h: Hud) => void) {
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: "high-performance" });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.75));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.scene.background = new THREE.Color(0x06050a);
    this.scene.fog = new THREE.FogExp2(0x06050a, 0.03);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.35;
  }

  private emit(patch: Partial<Hud>) {
    this.hud = { ...this.hud, ...patch };
    this.onHud(this.hud);
  }

  async init(): Promise<void> {
    this.emit({ progress: 0.1 });
    const [tex, data] = await Promise.all([
      loadTextures(this.base),
      fetch(`${this.base}/proto/cards.json`).then((r) => r.json() as Promise<ProtoData>),
    ]);
    this.emit({ progress: 0.6 });
    this.build(tex, data);
    this.resize();
    window.addEventListener("resize", this.resize);
    this.loop();
    this.emit({ phase: "gate", progress: 1 });
  }

  private build(tex: Textures, data: ProtoData) {
    const s = this.scene;
    s.add(makeRoom(tex));
    const floor = floorWithCircle(tex, 24, 13);
    this.circles = [0, 1, 2].map((i) => floor.getObjectByName(`circle-${i}`) as THREE.Mesh);
    s.add(floor);
    s.add(new THREE.HemisphereLight(0x50486a, 0x08060c, 0.5));
    const rim = new THREE.DirectionalLight(0x7f86ff, 0.6);
    rim.position.set(-6, 12, -10);
    s.add(rim);
    this.mark = new Mark(tex);
    s.add(this.mark.group);
    this.chaos = new Chaos();
    this.chaos.center.set(0, 3.3, 0);
    this.chaos.radius = 2.6;
    s.add(this.chaos.group);
    this.embers = makeParticles({ count: 900, colors: [new THREE.Color(1.5, 0.6, 0.15), new THREE.Color(1.3, 0.85, 0.35)], mode: "ember", size: 3, seed: 3, area: new THREE.Vector3(30, 12, 30) });
    s.add(this.embers);
    const ctx: StationCtx = {
      camera: this.camera,
      pointer: this.smoothPointer,
      raycaster: this.raycaster,
      panel: (p) => this.emit({ panel: p }),
      sfx: (n) => this.sound.play(n),
      setCursor: (c) => {
        this.canvas.style.cursor = c;
      },
    };
    const origin = (i: number) => new THREE.Vector3(220 * (i + 1), 0, 0);
    this.stations = [
      collectionStation(tex, data, ctx, origin(0)),
      commandersStation(tex, data, ctx, origin(1)),
      decksStation(tex, data, ctx, origin(2)),
      podStation(tex, ctx, origin(3)),
      labStation(tex, ctx, origin(4)),
    ];
    for (const st of this.stations) s.add(st.group);
    s.traverse((o) => {
      const mesh = o as THREE.Mesh;
      const material = mesh.material as THREE.Material | undefined;
      if (material && GYRO_METALS.has(material.name)) this.unlitForBloom.push({ mesh, material });
    });
  }

  private resize = () => {
    const w = this.canvas.clientWidth || window.innerWidth;
    const h = this.canvas.clientHeight || window.innerHeight;
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h;
    this.camera.fov = w / h < 0.8 ? 62 : 42;
    this.camera.updateProjectionMatrix();
    const pr = this.renderer.getPixelRatio();
    if (!this.composer) {
      // The glow is gathered in its own render, then added to the picture.
      this.bloomComposer = new EffectComposer(this.renderer);
      this.bloomComposer.renderToScreen = false;
      this.bloomComposer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.55, 0.45, 0.92);
      this.bloomComposer.addPass(this.bloom);
      const rt = new THREE.WebGLRenderTarget(w * pr, h * pr, { type: THREE.HalfFloatType, samples: 4 });
      this.composer = new EffectComposer(this.renderer, rt);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      const addGlow = new ShaderPass({
        uniforms: { tDiffuse: { value: null }, tGlow: { value: null } },
        vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
        fragmentShader: "uniform sampler2D tDiffuse, tGlow; varying vec2 vUv; void main(){ gl_FragColor = texture2D(tDiffuse, vUv) + vec4(texture2D(tGlow, vUv).rgb, 0.0); }",
      });
      // the pass keeps the finished glow, on its own, in its first horizontal target
      addGlow.uniforms.tGlow.value = this.bloom.renderTargetsHorizontal[0].texture;
      this.composer.addPass(addGlow);
      this.grade = new ShaderPass({
          uniforms: { tDiffuse: { value: null }, uTime: { value: 0 } },
          vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }",
          fragmentShader:
            "uniform sampler2D tDiffuse; uniform float uTime; varying vec2 vUv; void main(){ vec4 c = texture2D(tDiffuse, vUv); float v = smoothstep(0.95, 0.25, length(vUv - 0.5)); float n = fract(sin(dot(vUv * 1000.0 + uTime, vec2(12.9898, 78.233))) * 43758.5453); c.rgb *= mix(0.35, 1.0, v); c.rgb += (n - 0.5) * 0.025; gl_FragColor = c; }",
      });
      this.composer.addPass(this.grade);
      this.composer.addPass(new OutputPass());
    }
    this.bloomComposer.setSize(w, h);
    this.composer.setSize(w, h);
    setLineResolution(w * pr, h * pr);
  };

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const dt = Math.min(0.05, (now - this.last) / 1000);
    this.last = now;
    this.time += dt;
    const t = this.time;
    this.tw.update(t);
    this.smoothPointer.lerp(this.pointer, Math.min(1, dt * 5));
    // camera with gentle parallax
    const right = new THREE.Vector3().subVectors(this.camTarget, this.camPos).cross(new THREE.Vector3(0, 1, 0)).normalize();
    this.camera.position.copy(this.camPos).addScaledVector(right, this.smoothPointer.x * this.parallax).add(new THREE.Vector3(0, this.smoothPointer.y * this.parallax * 0.6, 0));
    this.camera.lookAt(this.camTarget);
    this.camera.updateMatrixWorld();
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const inHall = this.hud.phase !== "station";
    if (inHall || this.busy) {
      this.mark.update(dt, t);
      this.chaos.update(dt);
      this.embers.material.uniforms.uTime.value = t;
      this.circles.forEach((c, i) => {
        // the rune ring turns one way, everything inside it the other; the entry surge speeds all of them up
        c.rotation.z += dt * CIRCLE_SPEEDS[i] * (1 + this.circleBoost * 8);
        (c.material as THREE.MeshBasicMaterial).opacity = 0.5 + Math.sin(t * 1.2) * 0.08 + this.circleBoost;
      });
    }
    if (this.hud.phase === "hall" && !this.busy) this.hoverOrbs();
    const st = this.stations[this.hud.station];
    if (st && this.hud.phase === "station") {
      st.update(dt, t);
      if (!this.busy) st.hover?.();
      const an = st.anchors?.() ?? [];
      if (an.length || this.hud.anchors.length) {
        const w = this.canvas.clientWidth, h = this.canvas.clientHeight;
        const anchors = an.map((a) => {
          const v = a.pos.clone().project(this.camera);
          return { x: (v.x * 0.5 + 0.5) * w, y: (-v.y * 0.5 + 0.5) * h, text: a.text, sub: a.sub };
        });
        this.hud = { ...this.hud, anchors };
        this.onHud(this.hud);
      }
    }
    if (this.hud.phase === "hall") this.emitCallouts();
    this.grade.uniforms.uTime.value = t;
    for (const m of this.unlitForBloom) m.mesh.material = this.black;
    this.bloomComposer.render(dt);
    for (const m of this.unlitForBloom) m.mesh.material = m.material;
    this.composer.render(dt);
    if (inHall || this.busy) {
      const wm = this.mark.wordmark;
      const orb = this.hud.phase === "hall" ? this.mark.hovered : -1;
      wm.tint = orb >= 0 ? MANA[ORB_KEYS[orb]] : null;
      wm.update(dt, t, this.smoothPointer);
      wm.render(this.renderer, this.camera);
    }
  };

  private circleBoost = 0;

  domHover = -1;
  hoverOrb(i: number) {
    this.domHover = i;
  }
  private hoverOrbs() {
    const hits = this.raycaster.intersectObjects(this.mark.orbs, false);
    const i = hits.length ? (hits[0].object.userData.index as number) : this.domHover;
    if (i !== this.mark.hovered && i >= 0) this.sound.play("tick");
    this.mark.hovered = i;
    this.canvas.style.cursor = i >= 0 ? "pointer" : "default";
  }

  private emitCallouts() {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const center = this.mark.group.getWorldPosition(new THREE.Vector3()).project(this.camera);
    const cx = (center.x * 0.5 + 0.5) * w;
    const cy = (-center.y * 0.5 + 0.5) * h;
    const v = new THREE.Vector3();
    const callouts: Callout[] = ORB_KEYS.map((k, i) => {
      this.mark.orbWorld(i, v).project(this.camera);
      const x = (v.x * 0.5 + 0.5) * w;
      const y = (-v.y * 0.5 + 0.5) * h;
      const side: 1 | -1 = i === 0 ? 1 : x >= cx ? 1 : -1;
      const dy = i === 0 ? -8 : (y - cy) * 0.18;
      const lx = x + side * (w < 700 ? 34 : 70);
      const ly = y + dy;
      return { i, x, y, lx, ly, side, hover: this.mark.hovered === i, color: css(MANA[k]) };
    });
    this.hud = { ...this.hud, callouts };
    this.onHud(this.hud);
  }

  setPointer(x: number, y: number) {
    this.pointer.set(x, y);
  }

  async enter() {
    if (this.hud.phase !== "gate") return;
    this.sound.start();
    this.sound.play("rise");
    this.emit({ phase: "intro" });
    const m = this.mark;
    const c = this.chaos;
    const fromPos = this.camPos.clone();
    const fromT = this.camTarget.clone();
    this.tw.tween(4.2, (k) => {
      this.camPos.lerpVectors(fromPos, this.hallView.pos, k);
      this.camTarget.lerpVectors(fromT, this.hallView.target, k);
    }, ease.inOut);
    await this.tw.tween(2.1, (k) => {
      c.swirl = 1 + k * 4;
    }, ease.in);
    await this.tw.tween(0.7, (k) => {
      c.radius = 2.6 * (1 - k) + 0.15 * k;
      this.circleBoost = k * 0.8;
    }, ease.in);
    this.sound.play("boom");
    this.bloom.strength = 1.6;
    this.tw.tween(1.6, (k) => {
      this.bloom.strength = 1.6 * (1 - k) + 0.55 * k;
    }, ease.out);
    this.tw.tween(1.8, (k) => {
      c.radius = 0.15 + k * 4.3;
      c.center.set(0, 3.3 + k * 1.6, -k * 6.2);
      c.swirl = 5 - k * 4.4;
      this.circleBoost = 0.8 * (1 - k) + 0.25 * k;
    }, ease.out);
    this.tw.tween(1.4, (k) => {
      m.appear = k;
    }, ease.outBack, 0.1);
    this.tw.tween(1.5, (k) => {
      m.orbOut = k;
    }, ease.outBack, 0.45);
    this.tw.tween(1.0, (k) => {
      m.energy = k;
    }, ease.out, 1.1);
    const wm = m.wordmark;
    this.tw.tween(0.9, (k) => {
      wm.alpha = k;
      wm.flare = k;
    }, ease.out, 1.3);
    this.tw.tween(2.2, (k) => {
      wm.flare = 1 - k * 0.88;
    }, ease.inOut, 3.2);
    // the carved EDH and the side runes light together, hold, then die down; the runes in the EDH path stay awake
    this.tw.tween(0.6, (k) => {
      wm.charge = k;
    }, ease.out, 2.2);
    this.tw.tween(0.8, (k) => {
      wm.awake = k;
    }, ease.inOut, 2.4);
    this.tw.tween(2.6, (k) => {
      wm.charge = 1 - k;
    }, ease.inOut, 3.9);
    await this.tw.wait(1.4);
    this.sound.play("chime");
    await this.tw.wait(0.6);
    this.emit({ phase: "hall", station: -1, wordmark: true });
  }

  private flash(color: string | null) {
    this.emit({ flash: color });
  }

  private async fly(pos: THREE.Vector3, target: THREE.Vector3, dur: number, e = ease.inOut) {
    const p0 = this.camPos.clone();
    const t0 = this.camTarget.clone();
    await this.tw.tween(dur, (k) => {
      this.camPos.lerpVectors(p0, pos, k);
      this.camTarget.lerpVectors(t0, target, k);
    }, e);
  }

  async go(i: number) {
    if (this.busy || this.hud.phase === "gate" || this.hud.phase === "intro" || this.hud.phase === "loading") return;
    if (i === this.hud.station && this.hud.phase === "station") return;
    this.busy = true;
    this.sound.play("whoosh");
    const col = css(MANA[ORB_KEYS[i]]);
    if (this.hud.phase === "hall") {
      const orb = this.mark.orbWorld(i, new THREE.Vector3());
      const toward = new THREE.Vector3().subVectors(this.camPos, orb).normalize().multiplyScalar(0.35);
      this.emit({ callouts: [] });
      this.fly(orb.clone().add(toward), orb, 1.0, ease.in);
      await this.tw.wait(0.75);
    } else {
      const cur = this.stations[this.hud.station];
      cur?.exit();
      const back = this.camPos.clone().add(new THREE.Vector3(0, 1.5, 5));
      this.fly(back, this.camTarget.clone(), 0.7, ease.in);
      await this.tw.wait(0.45);
    }
    this.flash(col);
    await this.tw.wait(0.3);
    const st = this.stations[i];
    this.camPos.copy(st.view.pos).add(new THREE.Vector3(0, 2.5, 9));
    this.camTarget.copy(st.view.target);
    this.emit({ phase: "station", station: i, callouts: [], anchors: [] });
    this.flash(null);
    st.enter();
    this.sound.play("chime");
    await this.fly(st.view.pos, st.view.target, 1.4, ease.out);
    this.busy = false;
  }

  async home() {
    if (this.busy || this.hud.phase !== "station") return;
    this.busy = true;
    this.sound.play("whoosh");
    this.stations[this.hud.station]?.exit();
    this.fly(this.camPos.clone().add(new THREE.Vector3(0, 1.5, 6)), this.camTarget.clone(), 0.6, ease.in);
    await this.tw.wait(0.45);
    this.flash("rgb(255,214,150)");
    await this.tw.wait(0.3);
    this.camPos.copy(this.hallView.pos).add(new THREE.Vector3(0, 0, -6));
    this.camTarget.copy(this.hallView.target);
    this.emit({ phase: "hall", station: -1, panel: null, anchors: [] });
    this.flash(null);
    await this.fly(this.hallView.pos, this.hallView.target, 1.3, ease.out);
    this.busy = false;
  }

  click() {
    if (this.hud.phase === "gate") return void this.enter();
    if (this.busy) return;
    if (this.hud.phase === "hall" && this.mark.hovered >= 0) return void this.go(this.mark.hovered);
    if (this.hud.phase === "station") this.stations[this.hud.station]?.click?.();
  }

  key(e: KeyboardEvent): boolean {
    if (this.hud.phase === "gate" && (e.code === "Space" || e.key === "Enter")) {
      this.enter();
      return true;
    }
    const n = Number.parseInt(e.key, 10);
    if (n >= 1 && n <= 5) {
      this.go(n - 1);
      return true;
    }
    if (e.key === "Escape" || e.key === "Backspace") {
      if (this.hud.phase === "station" && !this.stations[this.hud.station]?.back?.()) this.home();
      return true;
    }
    if (this.hud.phase === "station") return this.stations[this.hud.station]?.key?.(e) ?? false;
    return false;
  }

  filter(f: CollectionFilter): number {
    return this.stations[0].filter?.(f) ?? 0;
  }

  wheel(dy: number) {
    if (this.hud.phase === "station") this.stations[this.hud.station]?.scroll?.(dy);
  }

  panelAction(a: string) {
    if (a === "Close") this.stations[this.hud.station]?.back?.();
    else this.sound.play("select");
  }

  setMuted(m: boolean) {
    this.sound.setMuted(m);
  }

  dispose() {
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.resize);
    this.renderer.dispose();
  }
}
