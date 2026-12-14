import * as THREE from "three";
import { RoomEnvironment } from "three/examples/jsm/environments/RoomEnvironment.js";
import { EffectComposer } from "three/examples/jsm/postprocessing/EffectComposer.js";
import { OutputPass } from "three/examples/jsm/postprocessing/OutputPass.js";
import { RenderPass } from "three/examples/jsm/postprocessing/RenderPass.js";
import { UnrealBloomPass } from "three/examples/jsm/postprocessing/UnrealBloomPass.js";
import { cardShared, loadBack, type ProtoData, warmCard } from "./cards";
import { Chaos } from "./chaos";
import { decksStation } from "./decks";
import { FoilKit } from "./foil";
import { ease, MANA, releaseLines, setLineResolution, Tweens } from "./fx";
import {
  circleLayers,
  floorWithCircle,
  GEM_INTRO,
  GEM_REST,
  loadTextures,
  Mark,
  ORB_KEYS,
  PIT,
  polishFloor,
  type Textures,
  turnCircles,
} from "./hall";
import { DepthBlurPass, FinishPass } from "./post";
import { type DoorTextures, loadDoorTextures, Room } from "./room";
import { Shell } from "./shell";
import { Sound } from "./sound";
import {
  type CollectionFilter,
  collectionStation,
  commandersStation,
  labStation,
  type Panel,
  podStation,
  type Station,
  type StationCtx,
} from "./stations";

/** Material names in gyroscope.glb; its gem sockets do give off light. */
const GYRO_METALS = new Set(["gold", "steel", "enamel"]);

export interface Callout {
  i: number;
  x: number;
  y: number;
  lx: number;
  ly: number;
  side: 1 | -1;
  /** Length of the level end of the leader line. */
  tail: number;
  /** Narrow screens: the label sits centred under the orb, with no leader line. */
  below: boolean;
  hover: boolean;
}
export interface Hud {
  phase: "loading" | "gate" | "intro" | "hall" | "station";
  station: number;
  callouts: Callout[];
  panel: Panel | null;
  /** A gem is between the eye and the view: the interface steps aside. */
  passing: boolean;
  progress: number;
  anchors: {
    x: number;
    y: number;
    text: string;
    sub?: string;
    side?: "start";
    tone?: string;
    on?: boolean;
    tip?: boolean;
    cost?: string;
    drop?: number;
  }[];
}

/** Render cost steps, best first. The loop steps down when the frame rate stays low, and never back up. */
const QUALITY = [
  { maxRatio: 1.75, samples: 4 },
  { maxRatio: 1.25, samples: 4 },
  { maxRatio: 1, samples: 2 },
];
const ZERO = new THREE.Vector2(0, 0);

export class World {
  readonly renderer: THREE.WebGLRenderer;
  readonly scene = new THREE.Scene();
  readonly camera = new THREE.PerspectiveCamera(42, 1, 0.05, 400);
  private composer!: EffectComposer;
  private bloomComposer!: EffectComposer;
  private bloom!: UnrealBloomPass;
  private finish!: FinishPass;
  /** Where in the world the gem being passed through stands; null for the middle of the picture. */
  private passAt: THREE.Vector3 | null = null;
  /** Metal that reflects light but gives none off: drawn black while the glow is gathered. */
  private readonly unlitForBloom: { mesh: THREE.Mesh; material: THREE.Material | THREE.Material[] }[] = [];
  private readonly black = new THREE.MeshBasicMaterial({ color: 0x000000 });
  private readonly tw = new Tweens();
  private readonly sound = new Sound();
  private readonly pointer = new THREE.Vector2(0, 0);
  private readonly smoothPointer = new THREE.Vector2(0, 0);
  private readonly raycaster = new THREE.Raycaster();
  /**
   * The gate: in the vestibule (room.ts, ENTRANCE), looking through the portal at the sealed core; the entry walks
   * from here through the portal to the hall's view in the same 4.2 s.
   */
  private camPos = new THREE.Vector3(0, 3.4, 32.5);
  private camTarget = new THREE.Vector3(0, 3.1, 0);
  private parallax = 0.35;
  private readonly foil: FoilKit | null;
  private mark!: Mark;
  private room!: Room;
  private shell!: Shell;
  private lastTick = { orb: -1, at: 0 };
  private chaos!: Chaos;
  private circles: THREE.Mesh[] = [];
  private stations: Station[] = [];
  private hud: Hud = {
    phase: "loading",
    station: -1,
    callouts: [],
    panel: null,
    passing: false,
    progress: 0,
    anchors: [],
  };
  private busy = false;
  /** True while a flight between views runs (home() and go() do nothing then). */
  get flying(): boolean {
    return this.busy;
  }
  /** A section is being left (its exit has run, the next view is not up yet): its keys do nothing. */
  private leaving = false;
  private disposed = false;
  private raf = 0;
  private last = performance.now();
  private time = 0;
  private readonly hallView = { pos: new THREE.Vector3(0, 4.1, 14.6), target: new THREE.Vector3(0, 4.0, 0) };
  /** Touch has no resting pointer: no hover, no parallax, and a tap is aimed where it lands. */
  private touch = false;
  /** Share of the screen height the picture is raised by, to clear a bottom panel on a phone. */
  private lift = 0;
  /** How far (px) the picture is drawn to the left, for a section that stands beside its panel. */
  private side = 0;
  private quality = 0;
  private fpsFrames = 0;
  private fpsTime = 0;
  private slowWindows = 0;
  private fps = 0;

  constructor(
    private readonly canvas: HTMLCanvasElement,
    private readonly base: string,
    private readonly onHud: (h: Hud) => void,
    private readonly opts: { quality?: number; lite?: boolean; storm?: boolean } = {},
  ) {
    const quality = Number.isFinite(opts.quality) ? (opts.quality as number) : -1;
    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: false,
      powerPreference: "high-performance",
    });
    // only the phone and tablet build steps down by itself; a desktop keeps the full picture
    this.adaptive = quality < 0 && !!opts.lite;
    this.quality = Math.max(0, Math.min(QUALITY.length - 1, quality));
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio, QUALITY[this.quality].maxRatio));
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    this.scene.background = new THREE.Color(0x06050a);
    this.scene.fog = new THREE.FogExp2(0x07060c, 0.02);
    const pmrem = new THREE.PMREMGenerator(this.renderer);
    this.scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
    this.scene.environmentIntensity = 0.35;
    // `?foil=ours` leaves the kit out, to compare
    this.foil =
      opts.lite || new URLSearchParams(location.search).get("foil") === "ours" ? null : new FoilKit();
  }

  private readonly adaptive: boolean;

  /** For the on-screen readout (`?fps=1`): measure on the real device. */
  get stats() {
    const size = this.renderer.getDrawingBufferSize(new THREE.Vector2());
    return { fps: Math.round(this.fps), quality: this.quality, width: size.x, height: size.y };
  }

  private setQuality(q: number) {
    this.quality = q;
    // the lowest step goes back to the still streams
    this.chaos.stills = q >= QUALITY.length - 1;
    const { maxRatio, samples } = QUALITY[q];
    const pr = Math.min(window.devicePixelRatio, maxRatio);
    this.renderer.setPixelRatio(pr);
    this.composer.setPixelRatio(pr);
    this.bloomComposer.setPixelRatio(pr);
    for (const rt of [this.composer.renderTarget1, this.composer.renderTarget2]) {
      if (rt.samples !== samples) {
        rt.samples = samples;
        rt.dispose();
      }
    }
    this.resize();
  }

  /** Frame rate over 1.5 s windows; two slow windows in a row cost one quality step. */
  private watchFrameRate(rawDt: number) {
    if (rawDt > 0.25 || this.busy) {
      // tab was hidden, or a flight between areas: start the count again
      this.fpsFrames = 0;
      this.fpsTime = 0;
      this.slowWindows = 0;
      return;
    }
    this.fpsFrames++;
    this.fpsTime += rawDt;
    if (this.fpsTime < 1.5) return;
    this.fps = this.fpsFrames / this.fpsTime;
    this.fpsFrames = 0;
    this.fpsTime = 0;
    if (!this.adaptive || this.hud.phase === "loading" || this.quality >= QUALITY.length - 1) return;
    // below 26, so a phone held to 30 frames a second by power saving is not counted as slow
    this.slowWindows = this.fps < 26 ? this.slowWindows + 1 : 0;
    if (this.slowWindows >= 2) {
      this.slowWindows = 0;
      this.setQuality(this.quality + 1);
    }
  }

  private emit(patch: Partial<Hud>) {
    this.hud = { ...this.hud, ...patch };
    this.onHud(this.hud);
  }

  async init(): Promise<void> {
    this.emit({ progress: 0.1 });
    this.sound.preload(this.base);
    const [tex, data, , doors] = await Promise.all([
      loadTextures(this.base, this.opts.lite),
      fetch(`${this.base}/proto/cards.json`).then((r) => r.json() as Promise<ProtoData>),
      loadBack(),
      // the enchanted doors in the portal (null if their pictures fail: the portal then stands open)
      loadDoorTextures(this.base, !!this.opts.lite),
    ]);
    // left while still loading: build nothing, start nothing
    if (this.disposed) return;
    this.emit({ progress: 0.6 });
    this.build(tex, data, doors);
    this.resize();
    window.addEventListener("resize", this.resize);
    // everything that first shows during the entry is drawn once now, so nothing stalls a frame later
    this.camera.position.copy(this.camPos);
    this.camera.lookAt(this.camTarget);
    this.camera.updateMatrixWorld();
    // the card held up in a section goes along in this draw (it needs the scene's own lights to build the right programs)
    const card = warmCard();
    card.position.copy(this.camTarget);
    this.scene.add(card);
    // and what a section first shows only later (an opened deck); kept in its section afterwards, unseen
    const spares = this.stations.flatMap((st) => {
      const spare = st.warm?.();
      if (!spare) return [];
      spare.position.copy(this.camTarget);
      this.scene.add(spare);
      return [{ st, spare }];
    });
    this.room.prewarm(this.renderer);
    this.chaos.warm(this.renderer, this.scene, this.camera, tex.chaos);
    // the moving streams load behind the gate; their first frames go to the card as they arrive
    this.chaos.playClips(this.renderer, this.base, !!this.opts.lite);
    // `?q=` can start on the lowest step, which never passes through setQuality
    this.chaos.stills = this.quality >= QUALITY.length - 1;
    this.scene.remove(card);
    for (const { st, spare } of spares) {
      spare.visible = false;
      spare.position.set(0, 0, 0);
      st.group.add(spare);
    }
    this.mark.wordmark.prewarm(this.renderer, this.camera);
    this.loop();
    this.gateAt = performance.now();
    this.emit({ phase: "gate", progress: 1 });
    // fetched and built behind the gate: nothing waits for it
    this.foil?.load(this.renderer).catch((e) => {
      // given up: the gate does not wait for it
      if (this.foil) this.foil.settled = true;
      console.warn("foil kit left out", e);
    });
  }

  private build(tex: Textures, data: ProtoData, doors: DoorTextures | null) {
    const s = this.scene;
    this.room = new Room(tex, this.opts.lite ? 0.6 : 1, doors);
    if (s.fog instanceof THREE.FogExp2) this.room.matchFog(s.fog);
    s.add(this.room.group);
    const floor = floorWithCircle(tex, 21, PIT.circle, true);
    polishFloor(floor);
    this.circles = circleLayers(floor);
    // the pit's own pictures go to the card now, with the room's
    for (const t of floor.userData.pictures as THREE.Texture[]) this.renderer.initTexture(t);
    s.add(floor);
    s.add(new THREE.HemisphereLight(0x50486a, 0x08060c, 0.42));
    const rim = new THREE.DirectionalLight(0x7f86ff, 0.6);
    rim.position.set(-6, 12, -10);
    s.add(rim);
    this.mark = new Mark(tex);
    s.add(this.mark.group);
    this.chaos = new Chaos(tex.chaos, this.opts.lite ? 0.6 : 1, this.camera);
    this.shell = new Shell();
    this.shell.group.position.set(0, 3.3, 0);
    s.add(this.shell.group);
    s.add(this.chaos.group);
    const ctx: StationCtx = {
      camera: this.camera,
      pointer: this.smoothPointer,
      raycaster: this.raycaster,
      upright: this.upright,
      size: () => [this.canvas.clientWidth, this.canvas.clientHeight],
      lite: !!this.opts.lite,
      storm: !!this.opts.storm,
      touch: () => this.touch,
      foil: this.foil,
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
    // turned or resized while inside a section: look at it from where that shape of screen does
    const inside = this.hud.phase === "station" && !this.busy ? this.stations[this.hud.station] : null;
    if (inside) {
      this.camPos.copy(inside.view.pos);
      this.camTarget.copy(inside.view.target);
    }
    if (this.mark) {
      // how far a gem thrown at the viewer may go and still be on the screen (it is thrown to z = 6.2)
      const halfH = Math.tan((this.camera.fov * Math.PI) / 360) * (this.hallView.pos.z - 6.2);
      this.mark.reach.set(halfH * this.camera.aspect * 0.86, halfH * 0.8);
    }
    const pr = this.renderer.getPixelRatio();
    if (!this.composer) {
      // The glow is gathered in its own render, then added to the picture.
      this.bloomComposer = new EffectComposer(this.renderer);
      this.bloomComposer.renderToScreen = false;
      this.bloomComposer.addPass(new RenderPass(this.scene, this.camera));
      this.bloom = new UnrealBloomPass(new THREE.Vector2(w, h), 0.55, 0.45, 0.92);
      this.bloomComposer.addPass(this.bloom);
      const rt = new THREE.WebGLRenderTarget(w * pr, h * pr, {
        type: THREE.HalfFloatType,
        samples: QUALITY[this.quality].samples,
      });
      // depth of field needs the frame's depth; phones and tablets go without both
      const dof = !this.opts.lite;
      if (dof) rt.depthTexture = new THREE.DepthTexture(w * pr, h * pr);
      this.composer = new EffectComposer(this.renderer, rt);
      this.composer.addPass(new RenderPass(this.scene, this.camera));
      // the bloom pass keeps the finished glow, on its own, in its first horizontal target
      this.finish = new FinishPass(this.bloom.renderTargetsHorizontal[0].texture, {
        dof,
        lite: !!this.opts.lite,
      });
      this.finish.focus.uNear.value = this.camera.near;
      this.finish.focus.uFar.value = this.camera.far;
      if (dof) this.composer.addPass(new DepthBlurPass(this.finish));
      this.composer.addPass(this.finish);
      this.composer.addPass(new OutputPass());
    }
    this.bloomComposer.setSize(w, h);
    this.composer.setSize(w, h);
    setLineResolution(w * pr, h * pr);
  };

  private loop = () => {
    this.raf = requestAnimationFrame(this.loop);
    const now = performance.now();
    const rawDt = (now - this.last) / 1000;
    const dt = Math.min(0.05, rawDt);
    this.last = now;
    this.watchFrameRate(rawDt);
    this.time += dt;
    const t = this.time;
    this.tw.update(t);
    this.smoothPointer.lerp(this.touch ? ZERO : this.pointer, Math.min(1, dt * 5));
    // camera with gentle parallax
    const right = new THREE.Vector3()
      .subVectors(this.camTarget, this.camPos)
      .cross(new THREE.Vector3(0, 1, 0))
      .normalize();
    this.camera.position
      .copy(this.camPos)
      .addScaledVector(right, this.smoothPointer.x * this.parallax)
      .add(new THREE.Vector3(0, this.smoothPointer.y * this.parallax * 0.6, 0));
    this.camera.lookAt(this.camTarget);
    if (this.shake > 0.001) {
      this.camera.position.x += (Math.random() - 0.5) * this.shake;
      this.camera.position.y += (Math.random() - 0.5) * this.shake;
      this.camera.rotateZ((Math.random() - 0.5) * this.shake * 0.04);
      this.shake *= Math.exp(-dt * 5);
    }
    this.camera.updateMatrixWorld();
    this.applyLift(dt);
    // a finger leaves nothing to hover: a ray of no length hits nothing, so any highlight clears; tap() aims for itself
    this.raycaster.far = this.touch ? 0 : Number.POSITIVE_INFINITY;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    const inHall = this.hud.phase !== "station";
    if (inHall || this.busy) {
      this.mark.update(dt, t);
      this.room.energy = this.mark.energy;
      this.room.tint =
        this.hud.phase === "hall" && this.mark.hovered >= 0 ? MANA[ORB_KEYS[this.mark.hovered]] : null;
      this.shell.update(dt, t);
      this.room.hover = this.hud.phase === "hall" ? this.mark.hovered : -1;
      this.room.update(dt, t);
      this.chaos.hover = this.hud.phase === "hall" ? this.mark.hovered : -1;
      this.chaos.parallax.set(
        this.smoothPointer.x * this.parallax,
        this.smoothPointer.y * this.parallax * 0.6,
      );
      this.mark.group.updateMatrixWorld();
      for (let i = 0; i < 5; i++) this.mark.orbWorld(i, this.chaos.orbs[i]);
      this.chaos.update(dt);
      turnCircles(this.circles, dt, t, this.circleBoost);
    }
    if (this.hud.phase === "hall" && !this.busy) this.hoverOrbs();
    else if (this.hud.phase === "gate") this.hoverDoors();
    const st = this.stations[this.hud.station];
    if (st && this.hud.phase === "station") {
      st.update(dt, t);
      if (!this.busy && st.eye) {
        // a section may ask to be looked at from somewhere else for a while (an open deck, from closer)
        const eye = st.eye() ?? st.view;
        const k = 1 - Math.exp(-dt * 3.5);
        this.camPos.lerp(eye.pos, k);
        this.camTarget.lerp(eye.target, k);
      }
      if (!this.busy) st.hover?.();
      const an = st.anchors?.() ?? [];
      if (an.length || this.hud.anchors.length) {
        const w = this.canvas.clientWidth,
          h = this.canvas.clientHeight;
        const anchors = an.map((a) => {
          const v = a.pos.clone().project(this.camera);
          return {
            x: (v.x * 0.5 + 0.5) * w,
            y: (-v.y * 0.5 + 0.5) * h,
            text: a.text,
            sub: a.sub,
            side: a.side,
            tone: a.tone,
            on: a.on,
            tip: a.tip,
            cost: a.cost,
            drop: a.drop,
          };
        });
        // told to the page only when a label has moved
        const was = this.hud.anchors;
        if (
          anchors.length !== was.length ||
          anchors.some(
            (a, k) =>
              Math.abs(a.x - was[k].x) > 0.25 ||
              Math.abs(a.y - was[k].y) > 0.25 ||
              a.text !== was[k].text ||
              a.sub !== was[k].sub ||
              a.on !== was[k].on ||
              a.cost !== was[k].cost ||
              Math.abs((a.drop ?? 0) - (was[k].drop ?? 0)) > 0.5,
          )
        ) {
          this.hud = { ...this.hud, anchors };
          this.onHud(this.hud);
        }
      }
    }
    // the labels exist, unseen, from the gate on (see the page), so they are kept in step all along
    if (this.hud.phase === "hall" || this.hud.phase === "gate" || this.hud.phase === "intro")
      this.emitCallouts();
    if (this.release && this.gateOpen()) {
      const done = this.release;
      this.release = null;
      void this.enter().then(done);
    }
    this.aimFinish(t);
    this.foil?.prime(this.renderer);
    for (const m of this.unlitForBloom) m.mesh.material = this.black;
    // cards give off no glow of their own while it is gathered
    cardShared.uGlowPass.value = 1;
    this.bloomComposer.render(dt);
    cardShared.uGlowPass.value = 0;
    cardShared.uExposure.value = this.renderer.toneMappingExposure;
    for (const m of this.unlitForBloom) m.mesh.material = m.material;
    this.composer.render(dt);
    this.foil?.draw(this.renderer, this.camera);
    if (inHall || this.busy) {
      const wm = this.mark.wordmark;
      const orb = this.hud.phase === "hall" ? this.mark.hovered : -1;
      wm.tint = orb >= 0 ? MANA[ORB_KEYS[orb]] : null;
      wm.update(dt, t, this.smoothPointer);
      // it is drawn over the finished frame, so it has to give way to a gem itself
      const alpha = wm.alpha;
      wm.alpha = alpha * (1 - THREE.MathUtils.smoothstep(this.finish.uniforms.uCover.value, 0, 0.45));
      wm.render(this.renderer, this.camera);
      wm.alpha = alpha;
    }
  };

  /** What the last pass needs for this frame: where the subject is, how far off, and where the gem stands. */
  private aimFinish(t: number) {
    const u = this.finish.uniforms;
    const f = this.finish.focus;
    u.uTime.value = t;
    u.uAspect.value = this.camera.aspect;
    f.uFocus.value = this.camera.position.distanceTo(this.camTarget);
    const st = this.hud.phase === "station" ? this.stations[this.hud.station] : null;
    const v = this.projected;
    v.copy(st ? st.view.target : this.mark.group.position);
    if (!st) v.y = 3.3;
    const away = v.distanceTo(this.camera.position);
    const radius = st ? 4.2 : 5;
    const ry = radius / (2 * Math.max(1, away) * Math.tan((this.camera.fov * Math.PI) / 360));
    v.project(this.camera);
    // in a section the softness starts further back: cards stand well behind the middle and must stay sharp; in the
    // hall it is full only past the tablets, so the farthest of them are mildly soft and the hall keeps its depth
    f.uRange.value.set(st ? 8 : 6, st ? 16 : 13);
    f.uSubject.value.set(v.x * 0.5 + 0.5, v.y * 0.5 + 0.5, ry / this.camera.aspect, ry);
    this.rackFocus(!st);
    if (this.passAt) {
      v.copy(this.passAt).project(this.camera);
      u.uCentre.value.set(
        THREE.MathUtils.clamp(v.x * 0.5 + 0.5, 0.2, 0.8),
        THREE.MathUtils.clamp(v.y * 0.5 + 0.5, 0.2, 0.8),
      );
    } else u.uCentre.value.set(0.5, 0.5);
    const passing = u.uCover.value > 0.3;
    if (passing !== this.hud.passing) this.emit({ passing });
  }
  private readonly projected = new THREE.Vector3();

  /**
   * The rack focus: the tablet of the gem under the pointer comes sharp as it lights (Room.tabletFocus, eased in about
   * 0.3 s and out in 0.45 s). The two tablets most in focus each get a frame on the screen round their slab, soft at
   * its edge, where the depth of field gives way by that tablet's share; the mark and gems are near and sharp anyway.
   */
  private rackFocus(hall: boolean) {
    const f = this.finish.focus;
    const share = this.room.tabletFocus;
    // the two largest shares, found without sorting
    let a = -1;
    let b = -1;
    for (let i = 0; i < share.length; i++) {
      if (!this.room.slabs[i] || share[i] <= 0.001) continue;
      if (a < 0 || share[i] > share[a]) {
        b = a;
        a = i;
      } else if (b < 0 || share[i] > share[b]) b = i;
    }
    f.uRackK.value.set(hall && a >= 0 ? share[a] : 0, hall && b >= 0 ? share[b] : 0);
    if (hall && a >= 0) this.frameSlab(a, f.uRackA.value);
    if (hall && b >= 0) this.frameSlab(b, f.uRackB.value);
  }

  /** The screen box (centre and half sizes, 0 to 1 of the picture) round tablet i's slab, from its four corners. */
  private frameSlab(i: number, out: THREE.Vector4) {
    const slab = this.room.slabs[i];
    const box = slab.geometry.boundingBox;
    if (!box) return;
    const v = this.projected;
    // open bounds: a slab wholly off one side of the screen must not have its box stretched to that edge
    let x0 = Number.POSITIVE_INFINITY;
    let x1 = Number.NEGATIVE_INFINITY;
    let y0 = Number.POSITIVE_INFINITY;
    let y1 = Number.NEGATIVE_INFINITY;
    for (let c = 0; c < 4; c++) {
      v.set(c & 1 ? box.max.x : box.min.x, c & 2 ? box.max.y : box.min.y, 0)
        .applyMatrix4(slab.matrixWorld)
        .project(this.camera);
      const x = v.x * 0.5 + 0.5;
      const y = v.y * 0.5 + 0.5;
      x0 = Math.min(x0, x);
      x1 = Math.max(x1, x);
      y0 = Math.min(y0, y);
      y1 = Math.max(y1, y);
    }
    // never a zero size: the shader divides by it
    out.set((x0 + x1) / 2, (y0 + y1) / 2, Math.max(0.01, (x1 - x0) / 2), Math.max(0.01, (y1 - y0) / 2));
  }

  /** When the gate went up (performance.now()), and an early press waiting for it to open. */
  private gateAt = 0;
  private queued: Promise<void> | null = null;
  private release: (() => void) | null = null;

  /**
   * The gate takes a press once it has been up half a second and the last of the warm-up has arrived (the clips'
   * first frames on the card, the foil kit past its work on this thread), and after a second and a half whatever is
   * still on its way: pressed sooner, the entry's first frames ran 90 to 250 ms.
   */
  private gateOpen(): boolean {
    const up = performance.now() - this.gateAt;
    if (up >= 1500) return true;
    return up >= 500 && this.clipsArrived() && (this.foil?.settled ?? true);
  }

  /** The stream clips' first frames are on the card, or they are left out (Chaos keeps its clips to itself). */
  private clipsArrived(): boolean {
    type Clips = { clips: { ready: boolean; failed: boolean; priming: boolean }[] } | null;
    const clips = (this.chaos as unknown as { clips: Clips }).clips;
    return !clips || clips.clips.every((c) => c.failed || (c.ready && !c.priming));
  }

  private circleBoost = 0;
  /** Camera jolt, in metres; dies away by itself. */
  private shake = 0;

  /** Upright and not wide: the panel is a sheet along the bottom (same test as the page's media query). */
  private upright = (): boolean => {
    const w = this.canvas.clientWidth;
    return w < 900 && this.canvas.clientHeight > w;
  };

  /** On a narrow screen the panel covers the lower part, so the scene is drawn higher while a panel is open. */
  private applyLift(dt: number) {
    const w = this.canvas.clientWidth;
    const h = this.canvas.clientHeight;
    const want =
      this.hud.phase === "station" && this.hud.panel && this.upright() ? (w < 700 ? 0.17 : 0.12) : 0;
    this.lift += (want - this.lift) * Math.min(1, dt * 5);
    const aside =
      this.hud.phase === "station" && this.hud.panel ? (this.stations[this.hud.station]?.aside?.() ?? 0) : 0;
    this.side += (aside - this.side) * Math.min(1, dt * 5);
    if (this.lift > 0.001 || this.side > 0.5) this.camera.setViewOffset(w, h, this.side, this.lift * h, w, h);
    else if (this.camera.view?.enabled) this.camera.clearViewOffset();
  }

  domHover = -1;
  hoverOrb(i: number) {
    this.domHover = i;
  }
  private hoverOrbs() {
    const hits = this.raycaster.intersectObjects(this.mark.orbs, false);
    const i = hits.length ? (hits[0].object.userData.index as number) : this.domHover;
    if (i !== this.mark.hovered && i >= 0) {
      // one tone per visit: sliding between a gem and its label, or a jitter at its edge, must not sound twice
      const now = performance.now();
      if (i !== this.lastTick.orb || now - this.lastTick.at > 1500) this.sound.play("tick");
      this.lastTick = { orb: i, at: now };
    } else if (i >= 0) this.lastTick.at = performance.now();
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
    const callouts: Callout[] = ORB_KEYS.map((_, i) => {
      this.mark.orbWorld(i, v).project(this.camera);
      const x = (v.x * 0.5 + 0.5) * w;
      const y = (-v.y * 0.5 + 0.5) * h;
      const side: 1 | -1 = i === 0 ? 1 : x >= cx ? 1 : -1;
      // no room beside the mark on a narrow screen: names go under their orbs, the top one stays beside its orb
      const narrow = w < 900 && h > w * 0.75;
      const below = narrow && i !== 0;
      const dy = i === 0 ? -8 : (y - cy) * 0.18;
      // the two side orbs push their names outward, clear of the rings
      const out = i === 1 || i === 4 ? side * w * 0.06 : 0;
      const lx = below ? x + out : x + side * (narrow ? 30 : 70);
      const ly = below ? y + (w < 700 ? 24 : 32) : y + dy;
      return { i, x, y, lx, ly, side, tail: narrow ? 10 : 46, below, hover: this.mark.hovered === i };
    });
    this.hud = { ...this.hud, callouts };
    this.onHud(this.hud);
  }

  setPointer(x: number, y: number, touch = false) {
    this.pointer.set(x, y);
    this.touch = touch;
  }

  /** A touch tap: aim at the spot, then act as a click there. */
  tap(x: number, y: number) {
    this.setPointer(x, y, true);
    if (this.busy) return;
    this.raycaster.far = Number.POSITIVE_INFINITY;
    this.raycaster.setFromCamera(this.pointer, this.camera);
    if (this.hud.phase === "hall") {
      this.domHover = -1;
      this.hoverOrbs();
    } else if (this.hud.phase === "station") this.stations[this.hud.station]?.hover?.();
    this.click();
  }

  /** A sideways swipe: next or previous item where the area has a row of them. */
  step(d: 1 | -1) {
    if (this.hud.phase === "station" && !this.busy) this.stations[this.hud.station]?.step?.(d);
  }

  async enter(): Promise<void> {
    if (this.hud.phase !== "gate") return;
    if (!this.gateOpen()) {
      // pressed while the last of the warm-up still arrives: the sound starts now (it needs the press), the entry as
      // soon as the gate opens (see the loop); every press before then is the same one
      this.sound.start();
      this.queued ??= new Promise<void>((done) => {
        this.release = done;
      });
      return this.queued;
    }
    this.sound.start();
    // the doors open first (Room.openDoors: the disc goes in at once, the leaves part from 1.0 s), on the same clock
    this.room.openDoors();
    this.canvas.style.cursor = "default";
    this.doorCue("click");
    this.tw
      .tween(
        0.01,
        () => {},
        (x) => x,
        1.0,
      )
      .then(() => this.doorCue("grind"));
    // sound cues are placed by where each recording is loudest (measured), so its peak lands on the picture:
    // the strain swells into the explosion with no gap
    this.tw
      .tween(
        0.01,
        () => {},
        (x) => x,
        0.5,
      )
      .then(() => this.sound.play("rise"));
    this.emit({ phase: "intro" });
    const m = this.mark;
    const c = this.chaos;
    const fromPos = this.camPos.clone();
    const fromT = this.camTarget.clone();
    this.tw.tween(
      4.2,
      (k) => {
        this.camPos.lerpVectors(fromPos, this.hallView.pos, k);
        this.camTarget.lerpVectors(fromT, this.hallView.target, k);
      },
      ease.inOut,
    );
    // the one big core winds up, is crushed inward, and breaks
    await this.tw.tween(
      2.1,
      (k) => {
        c.swirl = 1 + k * 2.2;
        this.shell.strain = k * 0.6;
      },
      ease.in,
    );
    await this.tw.tween(
      0.7,
      (k) => {
        this.shell.strain = 0.6 + k * 0.4;
        c.squeeze = 1 - k * 0.55;
        c.swirl = 3.2 + k * 1.8;
        this.circleBoost = k * 0.8;
      },
      ease.in,
    );
    this.sound.play("boom");
    this.shake = 0.55;
    c.shockwave();
    this.shell.burst();
    this.room.flash = 1;
    // the rings stop 0.8 s after the break; the brake recording is half a second long
    this.tw
      .tween(
        0.01,
        () => {},
        (x) => x,
        0.4,
      )
      .then(() => {
        this.sound.play("brake");
        this.shake = Math.max(this.shake, 0.18);
      });
    // the gems give in at 0.95 s and have all but stopped turning by 3.1 s; the recording carries 2 s of sound
    this.tw
      .tween(
        0.01,
        () => {},
        (x) => x,
        0.95,
      )
      .then(() => this.sound.playFaded("spiral", 1.9, 2.6));
    // enough to flare, not so much that the ring of the break whitens the whole picture
    this.bloom.strength = 1.0;
    this.tw.tween(
      1.6,
      (k) => {
        this.bloom.strength = 1.0 * (1 - k) + 0.55 * k;
      },
      ease.out,
    );
    c.squeeze = 1;
    this.tw.tween(
      0.9,
      (k) => {
        c.burst = k;
      },
      ease.out,
    );
    // gems: thrown out, caught, pulled back wheeling round the mark, then into their places (Mark.pose)
    m.introT = 0;
    this.tw.tween(
      GEM_REST,
      (k) => {
        m.introT = k >= 1 ? Number.POSITIVE_INFINITY : k * GEM_REST;
      },
      (x) => x,
    );
    this.tw.tween(
      0.25,
      (k) => {
        m.orbOut = k;
      },
      ease.out,
    );
    // while they wheel, their elements are let loose and trail off wide; then the current gathers them in again
    this.tw.tween(
      0.4,
      (k) => {
        c.fling = k;
      },
      ease.out,
      0.95,
    );
    this.tw.tween(
      1.8,
      (k) => {
        c.fling = 1 - k;
      },
      ease.inOut,
      2.2,
    );
    this.tw.tween(
      GEM_INTRO,
      (k) => {
        c.swirl = 5 - k * 4;
        this.circleBoost = 0.8 * (1 - k) + 0.25 * k;
      },
      ease.out,
    );
    // once the gems are nearly home the long streams are laid out round the wheel
    this.tw.tween(
      2.4,
      (k) => {
        c.calm = k;
      },
      ease.inOut,
      2.9,
    );
    this.tw.tween(
      0.5,
      (k) => {
        m.appear = k;
      },
      ease.outBack,
      0.05,
    );
    this.tw.tween(
      1.0,
      (k) => {
        m.energy = k;
      },
      ease.out,
      GEM_INTRO - 0.9,
    );
    const wm = m.wordmark;
    this.tw.tween(
      0.9,
      (k) => {
        wm.alpha = k;
        wm.flare = k;
      },
      ease.out,
      1.3,
    );
    this.tw.tween(
      2.2,
      (k) => {
        wm.flare = 1 - k * 0.88;
      },
      ease.inOut,
      3.2,
    );
    // the carved EDH and the side runes light together, hold, then die down; the runes in the EDH path stay awake
    this.tw.tween(
      0.6,
      (k) => {
        wm.charge = k;
      },
      ease.out,
      2.2,
    );
    this.tw
      .tween(
        0.01,
        () => {},
        (x) => x,
        2.2,
      )
      .then(() => this.sound.play("runes"));
    this.tw.tween(
      0.8,
      (k) => {
        wm.awake = k;
      },
      ease.inOut,
      2.4,
    );
    this.tw.tween(
      2.6,
      (k) => {
        wm.charge = 1 - k;
      },
      ease.inOut,
      3.9,
    );
    // the floor lines and their runes light at GEM_INTRO - 0.9: the rune flicker goes with them
    await this.tw.wait(GEM_INTRO - 0.9);
    this.sound.play("chime");
    this.sound.hall();
    await this.tw.wait(1.0);
    this.emit({ phase: "hall", station: -1 });
  }

  /**
   * Hook points for the doors' own sounds, none recorded yet (no paid service for them in this draft): "click" when the
   * disc is pressed in (at the press), "grind" as the leaves start to slide (1.0 s after it). The entry's own cues
   * ("rise" from 0.5 s, "boom" at the break) play as before. Give sound.ts a cue of each name and play it here.
   */
  private doorCue(_name: "click" | "grind"): void {
    // a stub until the recordings exist: then this.sound.play(_name), with each name added to sound.ts
  }

  /** At the gate: the doors' disc under the pointer breathes brighter and takes a click like the Enter button. */
  private hoverDoors() {
    if (this.touch) {
      this.room.doorHover = false;
      return;
    }
    const over = this.room.discUnder(this.raycaster.ray);
    if (over !== this.room.doorHover) this.canvas.style.cursor = over ? "pointer" : "default";
    this.room.doorHover = over;
  }

  private async fly(pos: THREE.Vector3, target: THREE.Vector3, dur: number, e = ease.inOut) {
    const p0 = this.camPos.clone();
    const t0 = this.camTarget.clone();
    await this.tw.tween(
      dur,
      (k) => {
        this.camPos.lerpVectors(p0, pos, k);
        this.camTarget.lerpVectors(t0, target, k);
      },
      e,
    );
  }

  /** The gem of section i fills the picture: `at` is where it stands, or null for the middle. */
  private async enterGem(i: number, at: THREE.Vector3 | null, delay: number) {
    const u = this.finish.uniforms;
    await this.tw.wait(delay);
    this.passAt = at;
    this.finish.setStone(i);
    u.uSwap.value = 1;
    u.uExit.value = 0;
    // short: it is passed through many times a day
    await this.tw.tween(
      0.28,
      (k) => {
        u.uCover.value = k * k * (2 - k);
        u.uThrough.value = k * k * 0.8;
        // close to the gem the live view is a flat glow: the faces turn to the frame held from further out
        u.uSwap.value = 1 - THREE.MathUtils.smoothstep(k, 0.62, 0.98);
      },
      (x) => x,
    );
  }

  /** Out the far side: the faces open from the middle and fly past. */
  private leaveGem(dur = 0.33) {
    const u = this.finish.uniforms;
    this.passAt = null;
    u.uExit.value = 1;
    u.uSwap.value = 0;
    // the faces keep rushing past while the view behind them opens
    return this.tw.tween(
      dur,
      (k) => {
        u.uCover.value = 1 - k * k * (3 - 2 * k);
        u.uThrough.value = 0.8 + k * 0.8;
        u.uSwap.value = Math.min(1, k / 0.45);
      },
      (x) => x,
    );
  }

  async go(i: number) {
    if (this.busy || this.hud.phase === "gate" || this.hud.phase === "intro" || this.hud.phase === "loading")
      return;
    if (i === this.hud.station && this.hud.phase === "station") return;
    this.busy = true;
    // the label that was clicked is gone without a pointerleave: let the gem go
    this.domHover = -1;
    this.sound.play("whoosh");
    if (this.hud.phase === "hall") {
      const orb = this.mark.orbWorld(i, new THREE.Vector3());
      const toward = new THREE.Vector3().subVectors(this.camPos, orb).normalize().multiplyScalar(0.35);
      this.emit({ callouts: [] });
      this.fly(orb.clone().add(toward), orb, 1.0, ease.in);
      await this.enterGem(i, orb, 0.74);
    } else {
      const cur = this.stations[this.hud.station];
      this.leaving = true;
      cur?.exit();
      // forward, never back: behind a section's usual view stand the pillars the eye came in between
      this.fly(this.camPos.clone().lerp(this.camTarget, 0.22), this.camTarget.clone(), 0.75, ease.in);
      await this.enterGem(i, this.camTarget.clone(), 0.45);
    }
    const st = this.stations[i];
    // arrive a little inside the usual view and settle back into it: from further out two near pillars fill the frame
    this.camPos.copy(st.view.pos).lerp(st.view.target, 0.12);
    this.camPos.y += 0.35;
    this.camTarget.copy(st.view.target);
    this.stations.forEach((s, j) => {
      s.show(j === i);
    });
    this.leaving = false;
    this.emit({ phase: "station", station: i, callouts: [], anchors: [] });
    st.enter();
    this.sound.play("chime");
    await Promise.all([this.leaveGem(), this.fly(st.view.pos, st.view.target, 1.4, ease.out)]);
    // the screen may have been turned during the flight (resize does not move the camera while it flies): frame it for the shape it has now
    this.camPos.copy(st.view.pos);
    this.camTarget.copy(st.view.target);
    this.busy = false;
  }

  async home() {
    if (this.busy || this.hud.phase !== "station") return;
    this.busy = true;
    this.domHover = -1;
    this.sound.play("whoosh");
    const from = this.hud.station;
    this.leaving = true;
    this.stations[from]?.exit();
    this.fly(this.camPos.clone().lerp(this.camTarget, 0.22), this.camTarget.clone(), 0.75, ease.in);
    await this.enterGem(from, this.camTarget.clone(), 0.45);
    this.camPos.copy(this.hallView.pos).add(new THREE.Vector3(0, 0, -6));
    this.camTarget.copy(this.hallView.target);
    for (const s of this.stations) s.show(false);
    this.leaving = false;
    this.emit({ phase: "hall", station: -1, panel: null, anchors: [] });
    await Promise.all([this.leaveGem(), this.fly(this.hallView.pos, this.hallView.target, 1.3, ease.out)]);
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
      if (this.hud.phase === "station" && !this.leaving && !this.stations[this.hud.station]?.back?.())
        this.home();
      return true;
    }
    if (this.hud.phase === "station" && !this.leaving)
      return this.stations[this.hud.station]?.key?.(e) ?? false;
    return false;
  }

  filter(f: CollectionFilter): number {
    return this.stations[0].filter?.(f) ?? 0;
  }

  wheel(dy: number) {
    if (this.hud.phase === "station") this.stations[this.hud.station]?.scroll?.(dy);
  }

  panelAction(a: string) {
    const st = this.hud.phase === "station" && !this.leaving ? this.stations[this.hud.station] : null;
    if (a === "Close") st?.back?.();
    else if (a === "Open deck" && st?.command) st.command("open");
    else if (a === "Simulate" && st?.id === "decks") {
      // the Lab is where decks are simulated
      this.sound.play("press");
      this.go(4);
    } else this.sound.play("press");
  }

  /** Something the panel asks of the section the viewer is in (see Station.command). */
  command(name: string, arg?: string) {
    if (this.hud.phase === "station" && !this.leaving && !this.busy)
      this.stations[this.hud.station]?.command?.(name, arg);
  }

  setMuted(m: boolean) {
    this.sound.setMuted(m);
  }

  dispose() {
    this.disposed = true;
    cancelAnimationFrame(this.raf);
    window.removeEventListener("resize", this.resize);
    this.sound.dispose();
    // the composer does not dispose its passes: the blur and finishing passes hold targets of their own
    this.foil?.dispose();
    for (const pass of this.composer?.passes ?? []) pass.dispose();
    for (const pass of this.bloomComposer?.passes ?? []) pass.dispose();
    this.composer?.dispose();
    this.bloomComposer?.dispose();
    this.mark?.wordmark.dispose();
    this.chaos?.dispose();
    // the bolts' line materials are also listed in fx.ts, which would otherwise keep every visit's
    releaseLines(this.scene);
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose();
      for (const m of Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [])
        m.dispose();
    });
    this.black.dispose();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
