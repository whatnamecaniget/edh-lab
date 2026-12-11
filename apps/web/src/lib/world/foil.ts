/**
 * The foil of the card held up: holospot's Prism Rainbow (MIT, see foil-kit/LICENSE) as the front of our own card,
 * drawn by the usual composer, with the card's picture printed on the foil. Fetched, built and compiled a step at a
 * time after the gate is up, so nothing waits for it; until it is `ready` a foil card shows the finish of cards.ts.
 * Desktop only: phones and tablets keep that finish.
 */
import * as THREE from "three";
import { CARD_H, UNTONE, cardFaceGeometry, cardShared } from "./cards";

/** The kit's holographic card look, with a brighter picture, softer spots and a rougher, wider rainbow. */
const VALUES = {
  "prism.pitch": 1765, "prism.grooveAngle": 120, "prism.pattern": "concentric", "prism.depth": 50, "prism.coverage": 1,
  "prism.fan": 12, "prism.sigTheta": 0.3, "prism.sigPitch": 1.5, "prism.nc": 1.56, "prism.roughness": 0.6,
  "prism.tint": "clear", "prism.waviness": 0, "prism.coatAlpha": 0.01, "prism.orangePeel": 0, "prism.seed": 291,
};
const spot = (x: number, y: number, radiance: number, distanceM: number, sizeDeg: number) => ({ on: true, dir: { x, y }, radiance, distanceM, spd: "equal", sizeDeg });
const STUDIO = {
  panel: { on: true, dir: { x: -0.64, y: 0.22 }, radiance: 4, distanceM: 0.9, spd: "equal", widthDeg: 14, lengthDeg: 50 },
  spotA: spot(-0.6, 0.32, 600, 1, 1.5),
  spotB: spot(-0.26, -0.48, 300, 1.2, 2.5),
  spotC: spot(-0.65, 0.47, 1200, 1, 1),
  ambient: { rims: 1, fill: 0.8, scrim: 0.5, cameraSide: 0.019, cameraTexture: 0.85, backdrop: 0.84, rotationDeg: -61 },
  flash: { sizeMm: 11, distanceM: 0.33, radiance: 1500, spd: "equal" },
};
const EXPOSURE = 2;
/** How much of the card's own tilt the foil sees. */
const TILT = 0.45;
const WIDE_MM = 63, HIGH_MM = 88;

const VERTEX = /* glsl */ `
  uniform mat4 uHoloModel, uPrevModelMatrix; uniform float uToMetres;
  varying vec3 vWorldPos, vPrevWorldPos, vN, vT, vB; varying vec2 vUv; varying float vOcc;
  void main(){
    // the kit works in metres, with the card in the middle: the same card there, turned the same way
    vec4 at = vec4(position * uToMetres, 1.0);
    vWorldPos = (uHoloModel * at).xyz;
    vPrevWorldPos = (uPrevModelMatrix * at).xyz;
    mat3 m = mat3(uHoloModel);
    vN = normalize(m * normal); vT = normalize(m * vec3(1.0, 0.0, 0.0)); vB = cross(vN, vT);
    vUv = uv; vOcc = 0.0;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }`;

/** The kit's fragment shader, made to print our picture on its foil and to finish like the rest of the frame. */
function adapt(source: string): string {
  const swap = (from: string, to: string, text: string) => {
    if (!text.includes(from)) throw new Error(`foil: the kit's shader has no "${from}"`);
    return text.replace(from, to);
  };
  // declared first: the kit's helper functions read it too
  let s = `uniform vec3 uHoloCam;\n${source.replaceAll("cameraPosition", "uHoloCam")}`;
  s = swap(
    "void main() {",
    `uniform sampler2D uArt; uniform vec4 uRect; vec3 gArt;
    uniform float uExposure, uGlowPass; uniform mat3 uAcesIn, uAcesOut;
    ${UNTONE}
    vec3 neutralTone(vec3 c){
      float x = min(c.r, min(c.g, c.b));
      c -= x < 0.08 ? x - 6.25 * x * x : 0.04;
      float peak = max(c.r, max(c.g, c.b));
      if (peak < 0.76) return c;
      float top = 1.0 - 0.0576 / (peak + 0.24 - 0.76);
      c *= top / peak;
      return mix(c, vec3(top), 1.0 - 1.0 / (0.15 * (peak - top) + 1.0));
    }
void main() {
  // like every card, it gives off no glow of its own
  if (uGlowPass > 0.5) { gl_FragColor = vec4(0.0, 0.0, 0.0, 1.0); return; }`,
    s,
  );
  // inks over foil: white under the print where it is dark, thinner where it is light, so the foil follows the picture
  s = swap(
    "Print pr = printLayer(p, dUv);",
    `Print pr = printLayer(p, dUv);
  { vec3 art = texture2D(uArt, uRect.xy + vUv * uRect.zw, -0.6).rgb;
    pr.W = mix(0.3, 0.5, smoothstep(0.03, 0.6, dot(art, vec3(0.2126, 0.7152, 0.0722))));
    pr.T2 = art; pr.onWhite = art * 1.2; gArt = art; }
  // where the print is small type: the rules box and the name and type bars
  float ink = smoothstep(0.42, 0.37, vUv.y) * smoothstep(0.05, 0.1, vUv.y) + smoothstep(0.37, 0.385, vUv.y) * smoothstep(0.455, 0.44, vUv.y) + smoothstep(0.875, 0.89, vUv.y) * smoothstep(0.962, 0.948, vUv.y);`,
    s,
  );
  // the grooves are rings round a point below the card, so the bands are wide arcs across it, picture included
  s = swap("vec2 r = p - 0.5 * uCardSizeMm;", "vec2 r = p - uCardSizeMm * vec2(0.5, -0.25);", s);
  // dark ink still lets the rainbow through (the black border does not), and the plain mirror is held back
  s = swap("mix(Lc + Lpap + tint * (Lz + Lo)", "mix(Lc + Lpap + tint * Lz * 0.55 + max(tint, vec3(0.32 * smoothstep(0.007, 0.03, dot(gArt, vec3(0.2126, 0.7152, 0.0722))))) * Lo", s);
  return swap("gl_FragColor = encodeCard(L);", `// never much darker than the print itself, however the light falls
  vec3 shown = max(neutralTone(L * ${EXPOSURE.toFixed(1)}), gArt * 0.75);
  // never so bright that the print is lost: tighter where it is type
  shown = min(shown, mix(gArt * 1.3 + 0.35, gArt * 1.15 + 0.12, ink));
  gl_FragColor = vec4(untone(shown), 1.0);`, s);
}

const nextFrame = () => new Promise<void>((res) => requestAnimationFrame(() => setTimeout(res, 0)));

export class FoilKit {
  ready = false;
  private gone = false;
  private mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  /** The card now wearing the foil; its picture is followed as sharper ones arrive. */
  private card: THREE.ShaderMaterial | null = null;
  private fresh = true;
  private frame: (camera: THREE.Camera) => void = () => {};
  private release: () => void = () => {};

  /** Lay the foil on a card held up (a mesh of cardMesh). */
  wear(card: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>): void {
    if (!this.ready || !this.mesh) return;
    this.card = card.material;
    this.fresh = true;
    card.add(this.mesh);
  }

  /** `target` is the composer's: the shader is compiled for, and first drawn into, a small one like it. */
  async load(renderer: THREE.WebGLRenderer, target: THREE.WebGLRenderTarget): Promise<void> {
    const kit = await import("./foil-kit/engine.js");
    if (this.gone) return;
    await nextFrame();
    const tier = kit.TIERS.medium;
    const summary = kit.prism.gratingSummary(VALUES);
    const tables = new kit.SpectralTextures(summary);
    await nextFrame();
    const shared = kit.createSharedUniforms(tables);
    const own = kit.prism.createUniforms();
    kit.prism.apply(VALUES, own);
    (shared.uCardSizeMm.value as THREE.Vector2).set(WIDE_MM, HIGH_MM);
    shared.uCornerMm.value = 3.2;
    shared.uBowMm.value = 0;
    shared.uPrintMode.value = 0;
    shared.uBorderMode.value = 1;
    shared.uEdgeSilver.value = 0;
    shared.uWear.value = 0;
    kit.applyWaves(shared, kit.buildWaves(kit.prism.relief(VALUES), { emboss: "none", pitchMm: 0.26, heightUm: 0.5, layer: "varnish" }, tier.waves));
    await nextFrame();
    const env = new kit.StudioEnv(renderer, tier.pmremSize);
    await nextFrame();
    // its surroundings' program is built off the main thread first: building it at the first capture stops the page
    const room = env as unknown as { scene: THREE.Scene; cubeCam: THREE.CubeCamera; cubeRT: THREE.WebGLCubeRenderTarget };
    const before = renderer.getRenderTarget();
    renderer.setRenderTarget(room.cubeRT);
    const roomBuilt = renderer.compileAsync(room.scene, room.cubeCam.children[0] as THREE.Camera);
    renderer.setRenderTarget(before);
    await roomBuilt;
    await nextFrame();
    env.update(kit.envLevels(STUDIO.ambient, 0));
    env.apply(shared);
    await nextFrame();
    const built = kit.buildHoloMaterial(kit.prism, tier, shared, own, 0);
    const uniforms = {
      ...built.uniforms,
      uHoloModel: { value: new THREE.Matrix4() },
      uHoloCam: { value: new THREE.Vector3(0, 0, 0.4) },
      uToMetres: { value: HIGH_MM / 1000 / CARD_H },
      uArt: { value: null as THREE.Texture | null },
      uRect: { value: new THREE.Vector4(0, 0, 1, 1) },
      ...cardShared,
    };
    const material = new THREE.ShaderMaterial({ name: built.name, vertexShader: VERTEX, fragmentShader: adapt(built.fragmentShader), uniforms, toneMapped: false });
    built.dispose();
    const mesh = new THREE.Mesh(cardFaceGeometry(), material);
    mesh.raycast = () => {};

    // compiled off the main thread, for a target like the one it will be drawn into
    const small = new THREE.WebGLRenderTarget(32, 32, { type: target.texture.type, samples: target.samples });
    const scene = new THREE.Scene();
    const eye = new THREE.PerspectiveCamera(42, 1, 0.1, 10);
    eye.position.set(0, 0, 3.6);
    eye.updateMatrixWorld();
    scene.add(mesh);
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(small);
    const compiled = renderer.compileAsync(scene, eye);
    renderer.setRenderTarget(was);
    await compiled;
    await nextFrame();

    const lights = kit.emptyLightSet();
    const model = uniforms.uHoloModel.value, prev = new THREE.Matrix4();
    const prevLights = new Float32Array(12);
    const at = new THREE.Vector3(), eyeAt = new THREE.Vector3(), turn = new THREE.Quaternion(), scale = new THREE.Vector3(), camTurn = new THREE.Quaternion(), unused = new THREE.Vector3();
    const rows = (m: THREE.Matrix4) => {
      const e = m.elements;
      return [e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]];
    };
    let last = performance.now() / 1000;
    const rel = new THREE.Quaternion(), soft = new THREE.Quaternion();
    const lean = new THREE.Quaternion().setFromEuler(new THREE.Euler(-0.045, -0.08, 0));
    this.frame = (camera) => {
      const now = performance.now() / 1000;
      const card = this.card;
      if (card) {
        uniforms.uArt.value = card.uniforms.uMap.value as THREE.Texture;
        uniforms.uRect.value.copy(card.uniforms.uRect.value as THREE.Vector4);
      }
      mesh.matrixWorld.decompose(at, turn, scale);
      camera.matrixWorld.decompose(eyeAt, camTurn, unused);
      // how many of the world's units make one metre of the kit's card
      const unit = (CARD_H * scale.x) / (HIGH_MM / 1000);
      const cam = eyeAt.sub(at).divideScalar(unit).toArray();
      uniforms.uHoloCam.value.fromArray(cam);
      // the foil answers the card's tilt at under half strength, so a band of it stays on the card at every tilt
      soft.identity().slerp(rel.copy(camTurn).invert().multiply(turn), TILT).premultiply(lean);
      model.makeRotationFromQuaternion(soft.premultiply(camTurn));
      // the rig of lights travels with the eye
      kit.computeLights(STUDIO, { mode: "tilt", pad: { x: 0, y: 0 } }, "black", camTurn, cam, lights);
      for (let i = 0; i < 4; i++) if (lights.type[i] !== 0) tables.ensureLayer(kit.SPD_IDS[lights.spd[i]] ?? "equal");
      if (this.fresh) {
        prev.copy(model);
        prevLights.set(lights.pos);
        this.fresh = false;
      }
      env.apply(shared);
      kit.setEnvRotation(shared, STUDIO.ambient.rotationDeg, camTurn);
      kit.updateFrameUniforms(shared, {
        timeS: now, dtS: Math.min(0.1, now - last), cardRot: rows(model), prevCardRot: rows(prev),
        modelMatrix: model.elements, prevModelMatrix: prev.elements,
        lights, prevLightPos: prevLights, eta: kit.etaFrame(summary, lights, rows(model), cam, [0, 0, 0]), viewScale: { x: 1, y: 1 },
      }, tier);
      last = now;
      prev.copy(model);
      prevLights.set(lights.pos);
      material.uniformsNeedUpdate = true;
    };

    // Windows builds the last of the program at the first draw: that draw is made here, unseen, on the small target
    this.frame(eye);
    renderer.setRenderTarget(small);
    renderer.render(scene, eye);
    renderer.setRenderTarget(was);
    const program = (renderer.properties.get(material) as { currentProgram?: { diagnostics?: { runnable: boolean } } }).currentProgram;
    if (program?.diagnostics?.runnable === false) throw new Error("foil: the shader does not build here");
    await nextFrame();

    scene.remove(mesh);
    small.dispose();
    this.fresh = true;
    this.card = null;
    mesh.onBeforeRender = (_r, _s, camera) => {
      if (cardShared.uGlowPass.value < 0.5) this.frame(camera);
    };
    this.release = () => {
      material.dispose();
      mesh.geometry.dispose();
      tables.dispose();
      env.dispose();
    };
    if (this.gone) return this.release();
    this.mesh = mesh;
    this.ready = true;
  }

  dispose(): void {
    this.gone = true;
    this.ready = false;
    this.release();
  }
}
