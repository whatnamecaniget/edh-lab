/**
 * The foil of the card held up: holospot's Prism Rainbow (MIT, see foil-kit/LICENSE) on the front of our own card,
 * with the card's picture printed on the foil. Its colours are the kit's own, so it is drawn over the finished frame,
 * past the frame's tone mapping, grade, vignette and grain. Fetched, built and compiled a step at a time after the
 * gate is up, so nothing waits for it; until it is `ready` a foil card shows the finish of cards.ts. Desktop only:
 * phones and tablets keep that finish.
 */
import * as THREE from "three";
import { CARD_H, cardFaceGeometry } from "./cards";

/** The kit's holographic card look, with a brighter picture, softer spots and a rougher, wider rainbow. */
const VALUES = {
  "prism.pitch": 1765,
  "prism.grooveAngle": 120,
  "prism.pattern": "concentric",
  "prism.depth": 50,
  "prism.coverage": 1,
  "prism.fan": 12,
  "prism.sigTheta": 0.3,
  "prism.sigPitch": 1.5,
  "prism.nc": 1.56,
  "prism.roughness": 0.6,
  "prism.tint": "clear",
  "prism.waviness": 0,
  "prism.coatAlpha": 0.01,
  "prism.orangePeel": 0,
  "prism.seed": 291,
};
const spot = (x: number, y: number, radiance: number, distanceM: number, sizeDeg: number) => ({
  on: true,
  dir: { x, y },
  radiance,
  distanceM,
  spd: "equal",
  sizeDeg,
});
const STUDIO = {
  panel: {
    on: true,
    dir: { x: -0.64, y: 0.22 },
    radiance: 4,
    distanceM: 0.9,
    spd: "equal",
    widthDeg: 14,
    lengthDeg: 50,
  },
  spotA: spot(-0.6, 0.32, 600, 1, 1.5),
  spotB: spot(-0.26, -0.48, 300, 1.2, 2.5),
  spotC: spot(-0.65, 0.47, 1200, 1, 1),
  ambient: {
    rims: 1,
    fill: 0.8,
    scrim: 0.5,
    cameraSide: 0.019,
    cameraTexture: 0.85,
    backdrop: 0.84,
    rotationDeg: -61,
  },
  flash: { sizeMm: 11, distanceM: 0.33, radiance: 1500, spd: "equal" },
};
const EXPOSURE = 2;
/** A hair inside the card beneath, whose smoothed outline then shows as the foil's edge. */
const INSET = 0.994;
const WIDE_MM = 63,
  HIGH_MM = 88;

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

/**
 * Writes into an array by a loop's index that Direct3D cannot address (an array inside a struct, a vector's
 * component): ANGLE warned X3550 and unrolled the loop round it. The same values, written by constant indices.
 */
const ADDRESSABLE: [string, string][] = [
  [
    "for (int k = 0; k < 4; ++k) g.c[k] = vec3(0.0);",
    "g.c[0] = vec3(0.0); g.c[1] = vec3(0.0); g.c[2] = vec3(0.0); g.c[3] = vec3(0.0);",
  ],
  [
    "for (int k = 0; k < 5; ++k) g.P[k] = vec2(0.0);",
    "g.P[0] = vec2(0.0); g.P[1] = vec2(0.0); g.P[2] = vec2(0.0); g.P[3] = vec2(0.0); g.P[4] = vec2(0.0);",
  ],
  [
    `    for (int k = 0; k < 5; ++k) {
      if (k >= nQ) break;
      vec3 u = Q[k] * inversesqrt(max(dot(Q[k], Q[k]), 1e-30));
      g.P[k] = vec2(dot(u, T), dot(u, B));
    }
`,
    `    vec2 Pc[5];
    for (int k = 0; k < 5; ++k) {
      vec3 u = Q[k] * inversesqrt(max(dot(Q[k], Q[k]), 1e-30));
      Pc[k] = k < nQ ? vec2(dot(u, T), dot(u, B)) : vec2(0.0);
    }
    g.P[0] = Pc[0]; g.P[1] = Pc[1]; g.P[2] = Pc[2]; g.P[3] = Pc[3]; g.P[4] = Pc[4];
`,
  ],
  [
    `  vec4 f;
  for (int k = 0; k < 4; ++k) {
    float j0 = besselJ(0, min(PI * nc * hNm * (ciIn + coIn) / SPEC_NODES[k], 5.5));
    f[k] = etaM[k] * j0 * j0;
  }
  return f;
`,
    `  float a = PI * nc * hNm * (ciIn + coIn);
  vec4 j0 = vec4(besselJ(0, min(a / SPEC_NODES[0], 5.5)), besselJ(0, min(a / SPEC_NODES[1], 5.5)),
                 besselJ(0, min(a / SPEC_NODES[2], 5.5)), besselJ(0, min(a / SPEC_NODES[3], 5.5)));
  return etaM * j0 * j0;
`,
  ],
];

/** The kit's fragment shader, made to print our picture on its foil and to finish as the kit's own output does. */
function adapt(source: string): string {
  const swap = (from: string, to: string, text: string) => {
    if (!text.includes(from)) throw new Error(`foil: the kit's shader has no "${from}"`);
    return text.replace(from, to);
  };
  // declared first: the kit's helper functions read it too (the kit's files have Windows line ends)
  let s = `uniform vec3 uHoloCam;\n${source.replaceAll("\r\n", "\n").replaceAll("cameraPosition", "uHoloCam")}`;
  for (const [from, to] of ADDRESSABLE) s = swap(from, to, s);
  s = swap(
    "void main() {",
    `uniform sampler2D uArt; uniform vec4 uRect;
    // the kit's tone curve (three's neutral one)
    vec3 neutralTone(vec3 c){
      float x = min(c.r, min(c.g, c.b));
      c -= x < 0.08 ? x - 6.25 * x * x : 0.04;
      float peak = max(c.r, max(c.g, c.b));
      if (peak < 0.76) return c;
      float top = 1.0 - 0.0576 / (peak + 0.24 - 0.76);
      c *= top / peak;
      return mix(c, vec3(top), 1.0 - 1.0 / (0.15 * (peak - top) + 1.0));
    }
void main() {`,
    s,
  );
  // inks over foil: white under the print where it is dark, thinner where it is light, so the foil follows the picture
  s = swap(
    "Print pr = printLayer(p, dUv);",
    `Print pr = printLayer(p, dUv);
  { vec3 art = texture2D(uArt, uRect.xy + vUv * uRect.zw).rgb;
    pr.W = mix(0.72, 0.32, smoothstep(0.03, 0.6, dot(art, vec3(0.2126, 0.7152, 0.0722))));
    pr.T2 = art; pr.onWhite = art * 1.2; }`,
    s,
  );
  return swap(
    "gl_FragColor = encodeCard(L);",
    `gl_FragColor = vec4(neutralTone(gamutMapLuma(L * ${EXPOSURE.toFixed(1)}, LUMA_SRGB)), 1.0);
#include <colorspace_fragment>`,
    s,
  );
}

const nextFrame = () => new Promise<void>((res) => requestAnimationFrame(() => setTimeout(res, 0)));

export class FoilKit {
  ready = false;
  /** Past its work on the page's own thread (all that is left is the program, built off it), or given up. */
  settled = false;
  private gone = false;
  private readonly scene = new THREE.Scene();
  /** The card now wearing the foil, until it is taken out of the scene. */
  private card: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private fresh = true;
  /** The one unseen draw still to be made, in a frame that the usual picture then covers. */
  private first: (() => void) | null = null;
  private frame: (camera: THREE.Camera) => void = () => {};
  private release: () => void = () => {};

  /** Lay the foil on a card held up (a mesh of cardMesh). */
  wear(card: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>): void {
    if (!this.ready) return;
    this.card = card;
    this.fresh = true;
    // nothing of the other finish may show round the edge
    card.material.uniforms.uHolo.value = 0;
  }

  /** Call every frame before the picture is drawn. */
  prime(renderer: THREE.WebGLRenderer): void {
    if (!this.first) return;
    renderer.setRenderTarget(null);
    this.first();
    this.first = null;
  }

  /** Call every frame once the picture is on the screen. */
  draw(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
    if (this.card && !this.card.parent) this.card = null;
    if (!this.card) return;
    this.frame(camera);
    const auto = renderer.autoClear;
    renderer.autoClear = false;
    renderer.setRenderTarget(null);
    renderer.render(this.scene, camera);
    renderer.autoClear = auto;
  }

  async load(renderer: THREE.WebGLRenderer): Promise<void> {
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
    kit.applyWaves(
      shared,
      kit.buildWaves(
        kit.prism.relief(VALUES),
        { emboss: "none", pitchMm: 0.26, heightUm: 0.5, layer: "varnish" },
        tier.waves,
      ),
    );
    await nextFrame();
    const env = new kit.StudioEnv(renderer, tier.pmremSize);
    await nextFrame();
    // its surroundings' program is built off the main thread first: building it at the first capture stops the page
    const room = env as unknown as {
      scene: THREE.Scene;
      cubeCam: THREE.CubeCamera;
      cubeRT: THREE.WebGLCubeRenderTarget;
    };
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
    };
    // over everything on the screen, whatever depth the frame left there
    const material = new THREE.ShaderMaterial({
      name: built.name,
      vertexShader: VERTEX,
      fragmentShader: adapt(built.fragmentShader),
      uniforms,
      toneMapped: false,
      depthTest: false,
      depthWrite: false,
    });
    built.dispose();
    const mesh = new THREE.Mesh(cardFaceGeometry(), material);
    mesh.raycast = () => {};
    mesh.matrixAutoUpdate = false;
    mesh.frustumCulled = false;
    const full = new THREE.Matrix4(),
      inset = new THREE.Matrix4().makeScale(INSET, INSET, 1);

    // compiled off the main thread, for the screen it will be drawn to
    const scene = this.scene;
    const eye = new THREE.PerspectiveCamera(42, 1, 0.1, 10);
    eye.position.set(0, 0, 3.6);
    eye.updateMatrixWorld();
    scene.add(mesh);
    const was = renderer.getRenderTarget();
    renderer.setRenderTarget(null);
    const compiled = renderer.compileAsync(scene, eye);
    renderer.setRenderTarget(was);
    this.settled = true;
    await compiled;
    await nextFrame();

    const lights = kit.emptyLightSet();
    const model = uniforms.uHoloModel.value,
      prev = new THREE.Matrix4();
    const prevLights = new Float32Array(12);
    const at = new THREE.Vector3(),
      eyeAt = new THREE.Vector3(),
      turn = new THREE.Quaternion(),
      scale = new THREE.Vector3(),
      camTurn = new THREE.Quaternion(),
      unused = new THREE.Vector3();
    const rows = (m: THREE.Matrix4) => {
      const e = m.elements;
      return [e[0], e[4], e[8], e[1], e[5], e[9], e[2], e[6], e[10]];
    };
    let last = performance.now() / 1000;
    this.frame = (camera) => {
      const now = performance.now() / 1000;
      const card = this.card;
      if (card) {
        uniforms.uArt.value = card.material.uniforms.uMap.value as THREE.Texture;
        uniforms.uRect.value.copy(card.material.uniforms.uRect.value as THREE.Vector4);
        full.copy(card.matrixWorld);
      } else full.identity();
      mesh.matrixWorld.multiplyMatrices(full, inset);
      full.decompose(at, turn, scale);
      camera.matrixWorld.decompose(eyeAt, camTurn, unused);
      // how many of the world's units make one metre of the kit's card
      const unit = (CARD_H * scale.x) / (HIGH_MM / 1000);
      const cam = eyeAt.sub(at).divideScalar(unit).toArray();
      uniforms.uHoloCam.value.fromArray(cam);
      model.makeRotationFromQuaternion(turn);
      // the rig of lights travels with the eye
      kit.computeLights(STUDIO, { mode: "tilt", pad: { x: 0, y: 0 } }, "black", camTurn, cam, lights);
      for (let i = 0; i < 4; i++)
        if (lights.type[i] !== 0) tables.ensureLayer(kit.SPD_IDS[lights.spd[i]] ?? "equal");
      if (this.fresh) {
        prev.copy(model);
        prevLights.set(lights.pos);
        this.fresh = false;
      }
      env.apply(shared);
      kit.setEnvRotation(shared, STUDIO.ambient.rotationDeg, camTurn);
      kit.updateFrameUniforms(
        shared,
        {
          timeS: now,
          dtS: Math.min(0.1, now - last),
          cardRot: rows(model),
          prevCardRot: rows(prev),
          modelMatrix: model.elements,
          prevModelMatrix: prev.elements,
          lights,
          prevLightPos: prevLights,
          eta: kit.etaFrame(summary, lights, rows(model), cam, [0, 0, 0]),
          viewScale: { x: 1, y: 1 },
        },
        tier,
      );
      last = now;
      prev.copy(model);
      prevLights.set(lights.pos);
      material.uniformsNeedUpdate = true;
    };

    this.release = () => {
      material.dispose();
      mesh.geometry.dispose();
      tables.dispose();
      env.dispose();
    };
    if (this.gone) return this.release();
    // Windows builds the last of the program at the first draw: that draw is made before the next frame's picture
    scene.matrixWorldAutoUpdate = false;
    await new Promise<void>((res) => {
      this.first = () => {
        this.frame(eye);
        renderer.render(scene, eye);
        res();
      };
    });
    const program = (
      renderer.properties.get(material) as { currentProgram?: { diagnostics?: { runnable: boolean } } }
    ).currentProgram;
    if (program?.diagnostics?.runnable === false) throw new Error("foil: the shader does not build here");
    this.fresh = true;
    this.ready = true;
  }

  dispose(): void {
    this.gone = true;
    this.ready = false;
    this.settled = true;
    this.release();
  }
}
