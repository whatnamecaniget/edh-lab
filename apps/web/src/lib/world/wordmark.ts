import * as THREE from "three";

/**
 * The "EDH Playground" wordmark, exported from Blender (edh-lab-art/blender/wordmark/export_web.py).
 * Colour is baked as the approved render shows it, so it is drawn in its own pass over the finished
 * frame: the hall's tone mapping, bloom and vignette would otherwise change it.
 */
export interface WordmarkAssets {
  model: THREE.Object3D;
  meta: WordmarkMeta;
  maps: Record<
    | "letters"
    | "lettersNormal"
    | "stone"
    | "stoneNormal"
    | "gyro"
    | "coreGlow"
    | "coreHalo"
    | "halo"
    | "carve"
    | "carveSoft",
    THREE.Texture
  >;
}

interface Placed {
  pos: [number, number, number];
}
export interface WordmarkMeta {
  /** Width in metres of the picture frame the art was composed in. */
  frameWidth: number;
  core: Placed & { radius: number };
  glows: Record<
    "wm2_coreglow" | "wm2_corehalo" | "d2_halo_slab",
    Placed & { size: [number, number]; gain: number }
  >;
}

/** World width of that frame: the same space the earlier flat picture took. */
const FRAME_WIDTH = 6.2;
/**
 * Each orbit ring turns, slows and comes back the other way: across the view (swing) and along its own band
 * (spin, which moves its runes). Kept to a swing so the baked light stays believable.
 */
const ORBITS = [
  { rate: 0.52, swing: 0.6, spin: 1.7, phase: 0 },
  { rate: 0.38, swing: -0.5, spin: -1.5, phase: 2.1 },
  { rate: 0.63, swing: 0.45, spin: 1.9, phase: 4.2 },
];
/** The paint camera of the Blender scene (scene_wm2.py): distance and drop, in metres. */
const PAINT_CAMERA = { dist: 6.9, drop: 0.55 };

const Z_AXIS = new THREE.Vector3(0, 0, 1);

export class Wordmark {
  /** Fade, 0 to 1. */
  alpha = 0;
  /** 1 while the word flares on entry; rests low afterwards. */
  flare = 0;
  /** Light filling the carved EDH and the side runes, 0 to 1. */
  charge = 0;
  /** The small runes in the EDH path, 0 until the first charge. */
  awake = 0;
  /** Colour of the orb under the pointer; it spills onto the gold. */
  tint: THREE.Color | null = null;
  private readonly scene = new THREE.Scene();
  private readonly root = new THREE.Group();
  private readonly surfaces: THREE.MeshStandardMaterial[] = [];
  private readonly orbits: THREE.Object3D[] = [];
  private readonly resting: THREE.Quaternion[] = [];
  private readonly swing = new THREE.Quaternion();
  private readonly carve = { uCharge: { value: 0 }, uAwake: { value: 0 }, uTime: { value: 0 } };
  private readonly coreGlow: THREE.Mesh;
  private readonly halo: THREE.MeshBasicMaterial;
  private readonly glint = new THREE.DirectionalLight(0xffe6c0, 0.5);
  private readonly spill = new THREE.PointLight(0xffffff, 0, 6, 1.5);
  private readonly target = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, samples: 4 });
  private readonly quad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly flat = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly size = new THREE.Vector2();

  constructor(assets: WordmarkAssets, position: THREE.Vector3) {
    const { meta, maps } = assets;
    this.root.position.copy(position);
    this.root.scale.setScalar(FRAME_WIDTH / meta.frameWidth);
    this.scene.add(this.root);

    const surface = (map: THREE.Texture, normalMap: THREE.Texture | null) => {
      // The baked picture is the emission; a dim metallic layer on top lets passing light move over the relief.
      const m = new THREE.MeshStandardMaterial({
        color: 0x2b2b2b,
        map,
        emissive: 0xffffff,
        emissiveMap: map,
        normalMap,
        metalness: 0.6,
        roughness: 0.34,
      });
      if (normalMap) m.normalScale.set(1, -1);
      this.surfaces.push(m);
      return m;
    };
    const letters = surface(maps.letters, maps.lettersNormal);
    const stone = surface(maps.stone, maps.stoneNormal);
    this.addCarveLight(stone, maps.carve, maps.carveSoft, meta.frameWidth);
    const gyro = surface(maps.gyro, null);

    const model = assets.model.clone(true);
    this.root.add(model);
    const mesh = (name: string, material: THREE.Material) => {
      const o = model.getObjectByName(name) as THREE.Mesh | undefined;
      if (!o) throw new Error(`wordmark.glb has no ${name}`);
      o.material = material;
      return o;
    };
    mesh("wm_letters", letters);
    mesh("wm_stone", stone);
    mesh("hoop", gyro);
    for (let i = 0; i < 3; i++) {
      const orbit = mesh(`orbit_${i}`, gyro);
      this.orbits.push(orbit);
      this.resting.push(orbit.quaternion.clone());
    }

    const glow = (g: WordmarkMeta["glows"]["d2_halo_slab"], map: THREE.Texture) => {
      const m = new THREE.MeshBasicMaterial({
        map,
        color: new THREE.Color().setScalar(g.gain),
        transparent: true,
        depthWrite: false,
        // additive in colour, leaves the pass's coverage alone
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneFactor,
        blendSrcAlpha: THREE.ZeroFactor,
        blendDstAlpha: THREE.OneFactor,
      });
      const p = new THREE.Mesh(new THREE.PlaneGeometry(g.size[0], g.size[1]), m);
      p.position.set(...g.pos);
      this.root.add(p);
      return p;
    };
    this.halo = glow(meta.glows.d2_halo_slab, maps.halo).material;
    glow(meta.glows.wm2_corehalo, maps.coreHalo);
    this.coreGlow = glow(meta.glows.wm2_coreglow, maps.coreGlow);
    // white-hot where it faces the viewer, orange at the rim, as in the Blender material
    const core = new THREE.Mesh(
      new THREE.SphereGeometry(meta.core.radius, 32, 16),
      new THREE.ShaderMaterial({
        vertexShader:
          "varying float vFace; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); vFace = abs(dot(normalize(normalMatrix * normal), normalize(-p.xyz))); gl_Position = projectionMatrix * p; }",
        fragmentShader:
          "varying float vFace; void main(){ gl_FragColor = vec4(mix(vec3(1.5, 0.55, 0.08), vec3(3.2, 2.9, 2.2), smoothstep(0.2, 0.9, vFace)), 1.0); }",
      }),
    );
    core.position.set(...meta.core.pos);
    this.root.add(core);

    this.glint.position.set(0, 2, 3);
    this.glint.target = this.root;
    this.scene.add(this.glint, this.spill);
    this.spill.position.copy(position).add(new THREE.Vector3(0, -1.2, 1));

    this.quad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.ShaderMaterial({
        uniforms: { tMap: { value: this.target.texture }, uA: { value: 0 } },
        vertexShader: "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }",
        fragmentShader: /* glsl */ `
          uniform sampler2D tMap; uniform float uA; varying vec2 vUv;
          void main(){
            gl_FragColor = texture2D(tMap, vUv);
            #include <colorspace_fragment>
            gl_FragColor *= uA;
          }`,
        transparent: true,
        depthTest: false,
        depthWrite: false,
        blending: THREE.CustomBlending,
        blendSrc: THREE.OneFactor,
        blendDst: THREE.OneMinusSrcAlphaFactor,
      }),
    );
    this.quad.frustumCulled = false;
  }

  /**
   * Lights the carvings of the plate. The masks are cut from the painting, so each point of the stone is looked
   * up where the paint camera saw it.
   */
  private addCarveLight(
    material: THREE.MeshStandardMaterial,
    carve: THREE.Texture,
    soft: THREE.Texture,
    frameWidth: number,
  ): void {
    material.onBeforeCompile = (shader) => {
      Object.assign(shader.uniforms, this.carve, { tCarve: { value: carve }, tSoft: { value: soft } });
      shader.vertexShader = shader.vertexShader
        .replace("#include <common>", "#include <common>\nvarying vec3 vModel;")
        .replace("#include <begin_vertex>", "#include <begin_vertex>\nvModel = position;");
      shader.fragmentShader = shader.fragmentShader
        .replace(
          "#include <common>",
          "#include <common>\nvarying vec3 vModel;\nuniform sampler2D tCarve, tSoft;\nuniform float uCharge, uAwake, uTime;",
        )
        .replace(
          "#include <emissivemap_fragment>",
          /* glsl */ `#include <emissivemap_fragment>
          {
            const float DIST = ${PAINT_CAMERA.dist.toFixed(3)}, DROP = ${PAINT_CAMERA.drop.toFixed(3)};
            vec2 ref = vec2(vModel.x, vModel.y + DROP) * (DIST / (DIST - vModel.z)) - vec2(0.0, DROP);
            // position in the 2752 x 1536 painting, then in the masked region of it (carve_masks.py)
            vec2 px = vec2(1376.0, 768.0) + vec2(ref.x, -ref.y) * (2752.0 / ${frameWidth.toFixed(5)});
            vec2 cuv = vec2((px.x - 990.0) / 770.0, 1.0 - (px.y - 320.0) / 300.0);
            if (cuv.x > 0.0 && cuv.x < 1.0 && cuv.y > 0.0 && cuv.y < 1.0) {
              vec3 mask = texture2D(tCarve, cuv).rgb;
              vec3 glow = texture2D(tSoft, cuv).rgb;
              float flick = 0.62 + 0.24 * sin(uTime * 1.9 + glow.b * 41.0) + 0.14 * sin(uTime * 6.7 + glow.b * 97.0);
              vec3 fire = vec3(1.12, 0.34, 0.012); // amber
              totalEmissiveRadiance = mix(totalEmissiveRadiance, fire * (0.72 + 0.34 * max(glow.r, glow.g)), max(mask.r, mask.g) * uCharge);
              totalEmissiveRadiance += fire * (glow.r + glow.g) * uCharge * 0.24;
              vec3 rune = mix(vec3(0.95, 0.31, 0.01) * flick, vec3(1.6, 0.74, 0.14), uCharge);
              totalEmissiveRadiance = mix(totalEmissiveRadiance, rune, mask.b * uAwake);
              totalEmissiveRadiance += vec3(1.0, 0.31, 0.01) * texture2D(tCarve, cuv, 2.5).b * flick * uAwake * 0.4;
            }
          }`,
        );
    };
  }

  update(dt: number, t: number, pointer: THREE.Vector2): void {
    this.carve.uCharge.value = this.charge;
    this.carve.uAwake.value = this.awake;
    this.carve.uTime.value = t;
    this.orbits.forEach((o, i) => {
      const r = ORBITS[i];
      const turn = Math.sin(t * r.rate + r.phase);
      this.swing.setFromAxisAngle(Z_AXIS, turn * r.swing);
      o.quaternion.copy(this.resting[i]).premultiply(this.swing);
      o.rotateY(turn * r.spin); // local Y is the ring's own axis
    });
    // a slight turn is enough to read as solid; larger angles show the plain sides
    this.root.rotation.y = pointer.x * 0.045 + Math.sin(t * 0.31) * 0.012;
    this.root.rotation.x = -pointer.y * 0.025;
    // 1.07 brings the gold's mid-tones level with the Blender render (measured against wordmark2-full-v12.png)
    const boost = 1.07 + Math.max(0, this.flare - 0.12) * 0.5;
    for (const m of this.surfaces) m.emissiveIntensity = boost;
    this.halo.color.setScalar(1 + Math.max(0, this.flare - 0.12) * 1.2 + Math.sin(t * 1.4) * 0.05);
    this.coreGlow.scale.setScalar(1 + Math.sin(t * 2.3) * 0.06 + Math.sin(t * 7.1) * 0.02);
    this.glint.position.set(Math.sin(t * 0.45) * 6, this.root.position.y + 1.5, this.root.position.z + 3);
    if (this.tint) this.spill.color.copy(this.tint);
    this.spill.intensity += ((this.tint ? 2.2 : 0) - this.spill.intensity) * Math.min(1, dt * 6);
  }

  /** Draw it once, unseen, so its shaders and pictures are ready before it first appears. */
  prewarm(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
    const alpha = this.alpha;
    this.alpha = 0.002;
    this.render(renderer, camera);
    this.alpha = alpha;
  }

  /** Frees the picture it is drawn into and what it is built from. */
  dispose(): void {
    this.target.dispose();
    this.quad.geometry.dispose();
    this.quad.material.dispose();
    this.scene.traverse((o) => {
      const mesh = o as THREE.Mesh;
      mesh.geometry?.dispose();
      for (const m of Array.isArray(mesh.material) ? mesh.material : mesh.material ? [mesh.material] : [])
        m.dispose();
    });
  }

  render(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
    if (this.alpha <= 0.001) return;
    renderer.getDrawingBufferSize(this.size);
    if (this.target.width !== this.size.x || this.target.height !== this.size.y)
      this.target.setSize(this.size.x, this.size.y);
    const clear = renderer.getClearColor(new THREE.Color());
    const clearAlpha = renderer.getClearAlpha();
    const auto = renderer.autoClear;
    renderer.setRenderTarget(this.target);
    renderer.setClearColor(0x000000, 0);
    renderer.clear();
    renderer.render(this.scene, camera);
    renderer.setRenderTarget(null);
    renderer.setClearColor(clear, clearAlpha);
    renderer.autoClear = false;
    this.quad.material.uniforms.uA.value = this.alpha;
    renderer.render(this.quad, this.flat);
    renderer.autoClear = auto;
  }
}
