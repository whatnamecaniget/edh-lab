import * as THREE from "three";

/**
 * The "EDH Playground" wordmark, exported from Blender (edh-lab-art/blender/wordmark/export_web.py).
 * Colour is baked as the approved render shows it, so it is drawn in its own pass over the finished
 * frame: the hall's tone mapping, bloom and vignette would otherwise change it.
 */
export interface WordmarkAssets {
  model: THREE.Object3D;
  meta: WordmarkMeta;
  maps: Record<"letters" | "lettersNormal" | "stone" | "stoneNormal" | "gyro" | "coreGlow" | "coreHalo" | "halo", THREE.Texture>;
}

interface Placed {
  pos: [number, number, number];
}
export interface WordmarkMeta {
  /** Width in metres of the picture frame the art was composed in. */
  frameWidth: number;
  core: Placed & { radius: number };
  glows: Record<"wm2_coreglow" | "wm2_corehalo" | "d2_halo_slab", Placed & { size: [number, number]; gain: number }>;
}

/** World width of that frame: the same space the earlier flat picture took. */
const FRAME_WIDTH = 6.2;
/** The orbit rings rock about their own axis: runes move, the baked light stays about where it was painted. */
const ORBIT_SPEEDS = [0.42, -0.33, 0.51];
const ORBIT_SWING = 0.4;

export class Wordmark {
  /** Fade, 0 to 1. */
  alpha = 0;
  /** 1 while the word flares on entry; rests low afterwards. */
  flare = 0;
  /** Colour of the orb under the pointer; it spills onto the gold. */
  tint: THREE.Color | null = null;
  private readonly scene = new THREE.Scene();
  private readonly root = new THREE.Group();
  private readonly surfaces: THREE.MeshStandardMaterial[] = [];
  private readonly orbits: THREE.Object3D[] = [];
  private readonly swung = [0, 0, 0];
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
    for (let i = 0; i < 3; i++) this.orbits.push(mesh(`orbit_${i}`, gyro));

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
        vertexShader: "varying float vFace; void main(){ vec4 p = modelViewMatrix * vec4(position, 1.0); vFace = abs(dot(normalize(normalMatrix * normal), normalize(-p.xyz))); gl_Position = projectionMatrix * p; }",
        fragmentShader: "varying float vFace; void main(){ gl_FragColor = vec4(mix(vec3(1.5, 0.55, 0.08), vec3(3.2, 2.9, 2.2), smoothstep(0.2, 0.9, vFace)), 1.0); }",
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

  update(dt: number, t: number, pointer: THREE.Vector2): void {
    // local Y is each ring's axis; these are the nodes' only turn about it
    this.orbits.forEach((o, i) => {
      const angle = Math.sin(t * ORBIT_SPEEDS[i]) * ORBIT_SWING;
      o.rotateY(angle - this.swung[i]);
      this.swung[i] = angle;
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

  render(renderer: THREE.WebGLRenderer, camera: THREE.Camera): void {
    if (this.alpha <= 0.001) return;
    renderer.getDrawingBufferSize(this.size);
    if (this.target.width !== this.size.x || this.target.height !== this.size.y) this.target.setSize(this.size.x, this.size.y);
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
