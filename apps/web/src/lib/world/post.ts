import * as THREE from "three";
import { FullScreenQuad, Pass } from "three/examples/jsm/postprocessing/Pass.js";

/**
 * The last work done on the picture, before tone mapping: depth of field on the far hall, the glow, the passage through
 * a gem between the hall and a section, the vignette and grain, and one quiet colour grade for every place.
 * Everything is one program, built with the first frame: nothing new is compiled when a gem is flown into.
 */

const VERT = "varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }";

/**
 * How far out of focus a pixel is, 0 to 1. Only what lies well beyond the subject softens; what is bright (the magic,
 * which writes no depth of its own) and what stands over the subject (an ellipse on the screen) stays sharp, and so
 * does a tablet whose gem is under the pointer (the rack focus: up to two soft-cornered frames, each with its share).
 */
const COC = /* glsl */ `
  uniform sampler2D tDepth;
  uniform float uNear, uFar, uFocus;
  uniform vec2 uRange;
  uniform vec4 uSubject;
  uniform vec4 uRackA, uRackB;
  uniform vec2 uRackK;
  // 1 inside a frame (centre, half sizes), falling away smoothly outside it: a rounded box, no corner or edge to see
  float rackIn(vec2 uv, vec4 r) {
    vec2 q = abs(uv - r.xy) / r.zw;
    q *= q;
    return 1.0 - smoothstep(1.0, 1.45, sqrt(sqrt(dot(q, q))));
  }
  float cocAt(vec2 uv, vec3 col) {
    float d = texture2D(tDepth, uv).x;
    float dist = uNear * uFar / (uFar - d * (uFar - uNear));
    float far = smoothstep(uFocus + uRange.x, uFocus + uRange.y, dist);
    float over = 1.0 - smoothstep(1.0, 1.5, length((uv - uSubject.xy) / uSubject.zw));
    float bright = smoothstep(0.12, 0.5, dot(col, vec3(0.2126, 0.7152, 0.0722)));
    float rack = max(uRackK.x * rackIn(uv, uRackA), uRackK.y * rackIn(uv, uRackB));
    return far * (1.0 - over) * (1.0 - bright) * (1.0 - rack);
  }
`;

const focusUniforms = () => ({
  tDepth: { value: null as THREE.Texture | null },
  uNear: { value: 0.05 },
  uFar: { value: 400 },
  uFocus: { value: 15 },
  /** Behind the focus distance: where softening begins, and where it is full. */
  uRange: { value: new THREE.Vector2(6, 13) },
  /** Centre and radii (in 0 to 1 of the picture) of what is kept sharp whatever its depth. */
  uSubject: { value: new THREE.Vector4(0.5, 0.5, 0.2, 0.3) },
  /** The rack focus: two frames (centre and half sizes, 0 to 1 of the picture, never zero) and how sharp each is. */
  uRackA: { value: new THREE.Vector4(0.5, 0.5, 0.1, 0.1) },
  uRackB: { value: new THREE.Vector4(0.5, 0.5, 0.1, 0.1) },
  uRackK: { value: new THREE.Vector2(0, 0) },
});

/**
 * Half-size soft copy of the far parts of the picture, each pixel weighted by how far out of focus it is, so nothing
 * sharp in front bleeds into it. Leaves the picture itself alone: FinishPass mixes the two.
 */
export class DepthBlurPass extends Pass {
  private readonly a = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private readonly b = new THREE.WebGLRenderTarget(1, 1, { type: THREE.HalfFloatType, depthBuffer: false });
  private readonly down: THREE.ShaderMaterial;
  private readonly blur: THREE.ShaderMaterial;
  private readonly quad = new FullScreenQuad();

  constructor(private readonly finish: FinishPass) {
    super();
    this.needsSwap = false;
    this.down = new THREE.ShaderMaterial({
      // the same uniform objects as the finishing pass, so both read one focus
      uniforms: { tDiffuse: { value: null }, uTexel: { value: new THREE.Vector2() }, ...finish.focus },
      vertexShader: VERT,
      fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uTexel; varying vec2 vUv; ${COC}
        void main(){
          vec4 sum = vec4(0.0);
          for (int i = 0; i < 4; i++) {
            vec2 uv = vUv + uTexel * (vec2(float(i - (i / 2) * 2), float(i / 2)) - 0.5);
            vec3 c = texture2D(tDiffuse, uv).rgb;
            float k = cocAt(uv, c);
            sum += vec4(c * k, k);
          }
          gl_FragColor = sum * 0.25;
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.blur = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: { value: null }, uStep: { value: new THREE.Vector2() } },
      vertexShader: VERT,
      // nine texels in five reads
      fragmentShader: `uniform sampler2D tDiffuse; uniform vec2 uStep; varying vec2 vUv;
        void main(){
          vec4 s = texture2D(tDiffuse, vUv) * 0.227027;
          s += (texture2D(tDiffuse, vUv + uStep * 1.3846) + texture2D(tDiffuse, vUv - uStep * 1.3846)) * 0.316216;
          s += (texture2D(tDiffuse, vUv + uStep * 3.2308) + texture2D(tDiffuse, vUv - uStep * 3.2308)) * 0.070270;
          gl_FragColor = s;
        }`,
      depthTest: false,
      depthWrite: false,
    });
    finish.uniforms.tBlur.value = this.a.texture;
  }

  override setSize(width: number, height: number): void {
    const w = Math.max(1, Math.round(width / 2));
    const h = Math.max(1, Math.round(height / 2));
    this.a.setSize(w, h);
    this.b.setSize(w, h);
    this.down.uniforms.uTexel.value.set(1 / width, 1 / height);
  }

  override render(
    renderer: THREE.WebGLRenderer,
    _write: THREE.WebGLRenderTarget,
    read: THREE.WebGLRenderTarget,
  ): void {
    // the depth of the frame just drawn (the composer's two targets take turns)
    this.finish.focus.tDepth.value = read.depthTexture;
    this.down.uniforms.tDiffuse.value = read.texture;
    this.draw(renderer, this.down, this.a);
    // the same softness on every screen: about 2.4 half-size pixels on a 900 pixel high picture
    const k = Math.max(1, (this.a.height * 2 * 1.4) / 900);
    this.blur.uniforms.tDiffuse.value = this.a.texture;
    this.blur.uniforms.uStep.value.set(k / this.a.width, 0);
    this.draw(renderer, this.blur, this.b);
    this.blur.uniforms.tDiffuse.value = this.b.texture;
    this.blur.uniforms.uStep.value.set(0, k / this.a.height);
    this.draw(renderer, this.blur, this.a);
  }

  private draw(
    renderer: THREE.WebGLRenderer,
    material: THREE.ShaderMaterial,
    target: THREE.WebGLRenderTarget,
  ) {
    this.quad.material = material;
    renderer.setRenderTarget(target);
    this.quad.render(renderer);
  }

  override dispose(): void {
    this.a.dispose();
    this.b.dispose();
    this.down.dispose();
    this.blur.dispose();
    this.quad.dispose();
  }
}

/**
 * How each element's stone is cut and coloured, in the order of the gems: sides to a ring, how fast the rings widen,
 * how far the corners stray, which way it turns, its two colours, and how much light its body holds (the ivory stone is pearl, not glass).
 */
const STONES = [
  {
    sides: 10,
    growth: 0.52,
    stray: 0.3,
    spin: 0.22,
    tint: [1.0, 0.74, 0.42],
    second: [1.0, 0.7, 0.58],
    body: 0.2,
  },
  {
    sides: 8,
    growth: 0.62,
    stray: 0.34,
    spin: -0.2,
    tint: [0.16, 0.42, 1.0],
    second: [0.2, 0.66, 1.0],
    body: 0.015,
  },
  {
    sides: 6,
    growth: 0.7,
    stray: 0.44,
    spin: 0.3,
    tint: [0.52, 0.2, 0.9],
    second: [0.74, 0.28, 0.85],
    body: 0.015,
  },
  {
    sides: 7,
    growth: 0.56,
    stray: 0.48,
    spin: -0.34,
    tint: [1.0, 0.16, 0.06],
    second: [1.0, 0.4, 0.07],
    body: 0.015,
  },
  {
    sides: 9,
    growth: 0.66,
    stray: 0.2,
    spin: 0.14,
    tint: [0.12, 0.85, 0.28],
    second: [0.45, 0.9, 0.28],
    body: 0.015,
  },
] as const;

/**
 * Passing through a gem. Its cut faces (rings of triangles round a middle, with a second, deeper set seen through
 * them) grow out over the picture, each a small window that bends, turns or mirrors what is behind it, and rush past
 * the eye. The view changes behind them at full cover: the faces go on showing the frame held from before and give
 * way one by one to the new one. Then they open from the middle and fly off the edges.
 */
const PASSAGE = /* glsl */ `
  uniform float uCover, uThrough, uExit, uAspect, uSwap, uSeed, uBody;
  uniform vec2 uCentre;
  uniform vec3 uTint, uSecond;
  uniform vec4 uCut;
  uniform sampler2D tHeld;
  float hash(vec2 p){ return fract(sin(dot(p, vec2(127.1, 311.7))) * 43758.5453); }
  vec2 hash2(vec2 p){ return vec2(hash(p), hash(p.yx + 11.3)); }
  vec3 picture(vec2 uv){ return texture2D(tDiffuse, uv).rgb + texture2D(tGlow, uv).rgb; }

  /** One set of faces: sides to a ring, widening, straying corners, turn, and which stone. */
  struct Cut { float sides; float growth; float stray; float turn; float seed; float zoom; };
  struct Face { vec2 key; vec3 sides; vec2 mid; };

  // corner j of ring k: every other ring turned by half a step, none quite where a ruler would put it
  vec2 corner(Cut g, float k, float j){
    vec2 h = hash2(vec2(mod(j, g.sides) + g.seed, k)) - 0.5;
    float a = (j + 0.5 * mod(k, 2.0) + h.x * g.stray) * 6.2831853 / g.sides + g.turn;
    return vec2(cos(a), sin(a)) * 0.085 * exp((k - g.zoom + h.y * g.stray) * g.growth);
  }
  /** Distances from p to the three sides of a triangle, all positive when p is inside it. */
  vec3 inside(vec2 p, vec2 a, vec2 b, vec2 c){
    vec2 ab = b - a, bc = c - b, ca = a - c;
    float way = sign(ab.x * bc.y - ab.y * bc.x);
    return way * vec3(
      (ab.x * (p.y - a.y) - ab.y * (p.x - a.x)) / length(ab),
      (bc.x * (p.y - b.y) - bc.y * (p.x - b.x)) / length(bc),
      (ca.x * (p.y - c.y) - ca.y * (p.x - c.x)) / length(ca));
  }
  /** Which face of a set p is on. */
  Face face(vec2 p, Cut g){
    float r = length(p), t = (atan(p.y, p.x) - g.turn) / 6.2831853 * g.sides;
    float k0 = floor(log(max(r, 0.001) / 0.085) / g.growth + g.zoom);
    Face found = Face(vec2(g.seed), vec3(1.0), p);
    for (int n = 0; n < RINGS; n++) {
      float k = k0 - 1.0 + float(n);
      float j = floor(t - 0.5 * mod(k, 2.0));
      float o = mod(k, 2.0) < 0.5 ? 0.0 : 1.0;
      for (int m = 0; m < 3; m++) {
        float jj = j + float(m) - 1.0;
        // one face that points outward, one that points in (the outer ring stands half a step on)
        vec2 a = corner(g, k, jj), b = corner(g, k, jj + 1.0), c = corner(g, k + 1.0, jj + o);
        vec3 d = inside(p, a, b, c);
        if (min(d.x, min(d.y, d.z)) >= 0.0) return Face(vec2(k + g.seed, mod(jj, g.sides)), d, (a + b + c) / 3.0);
        vec2 e = corner(g, k + 1.0, jj + o - 1.0);
        d = inside(p, a, c, e);
        if (min(d.x, min(d.y, d.z)) >= 0.0) return Face(vec2(k + g.seed, mod(jj, g.sides) + 29.0), d, (a + c + e) / 3.0);
      }
    }
    return found;
  }

  vec3 passage(vec3 base){
    vec2 p = (vUv - uCentre) * vec2(uAspect, 1.0);
    float r = length(p);
    // what is still seen outside the gem streaks toward it
    float pull = uCover * 0.12 * smoothstep(0.0, 0.6, r);
    vec3 streak = base;
    for (int i = 1; i < TAPS; i++) streak += picture(uCentre + (vUv - uCentre) * (1.0 - pull * float(i) / float(TAPS)));
    streak /= float(TAPS);
    // where the gem has got to: it grows from the middle on the way in, and opens from the middle on the way out
    float reach = length(vec2(max(uCentre.x, 1.0 - uCentre.x) * uAspect, max(uCentre.y, 1.0 - uCentre.y))) + 0.35;
    float front = uExit < 0.5 ? uCover * reach * 1.1 : (1.0 - uCover) * reach * 1.1 - 0.3;
    if (uExit < 0.5 ? r > front * 2.0 + 0.3 : r < front * 0.5 - 0.3) return streak;
    Face f = face(p, Cut(uCut.x, uCut.y, uCut.z, uThrough * uCut.w, uSeed, uThrough * 2.6));
    float a = hash(f.key), b = hash(f.key + 7.3), c = hash(f.key + 19.1);
    // whole faces come and go, never a circle cut across them
    float at_ = length(f.mid) + (a - 0.5) * 0.2;
    float here = uExit < 0.5 ? 1.0 - smoothstep(front - 0.08, front + 0.08, at_) : smoothstep(front - 0.08, front + 0.08, at_);
    here *= smoothstep(0.0, 0.16, uCover);
    if (here <= 0.001) return streak;

    // the second, deeper set: smaller, turning the other way and coming on more slowly, so it reads as behind
    float a2 = 0.5, b2 = 0.5, near = 1.0;
    vec2 deeper = vec2(0.0);
    #if LAYERS > 1
    Face in_ = face(p * 1.9 + (vec2(a, b) - 0.5) * 0.12, Cut(uCut.x - 1.0, uCut.y * 0.85, uCut.z, -uThrough * uCut.w * 1.6 + 0.4, uSeed + 41.0, uThrough * 1.5));
    a2 = hash(in_.key), b2 = hash(in_.key + 7.3);
    deeper = vec2(a2, b2) - 0.5;
    near = min(in_.sides.x, min(in_.sides.y, in_.sides.z));
    #endif

    float small = smoothstep(0.03, 0.2, r);
    // how the light lies across this face
    vec2 lie = vec2(cos(b * 6.2831853), sin(b * 6.2831853));
    float across = clamp(0.5 + dot(p - f.mid, lie) / (0.1 + length(f.mid) * 0.6), 0.0, 1.0);
    // each face is a window of its own: it magnifies, turns, some mirror, and the deeper set bends it again
    float roll = (c - 0.5) * 0.9 * small;
    vec2 q = (vUv - uCentre) * vec2(uAspect, 1.0);
    if (a > 0.7) q = reflect(q, lie);
    q = mat2(cos(roll), sin(roll), -sin(roll), cos(roll)) * q * (0.5 + 0.45 * b);
    vec2 uv = uCentre + q / vec2(uAspect, 1.0) + (vec2(a - 0.5, c - 0.5) * 0.22 + deeper * 0.09) * small;
    vec2 split = (vec2(a, b) - 0.5) * 0.0012 + p * 0.0006;
    // folded back at the picture's edges: clamped there it would drag into stripes
    uv = 1.0 - abs(1.0 - mod(uv, 2.0));
    vec3 live = vec3(picture(uv + split).r, picture(uv).g, picture(uv - split).b);
    vec3 held = vec3(texture2D(tHeld, uv + split).r, texture2D(tHeld, uv).g, texture2D(tHeld, uv - split).b);
    vec3 behind = mix(held, live, smoothstep(c * 0.65, c * 0.65 + 0.35, uSwap));
    // however bright the gem's own light behind it, a face never goes to white
    behind /= 1.0 + dot(behind, vec3(0.2126, 0.7152, 0.0722)) * 2.4;

    // some faces take the stone's second colour, as a cut stone does
    vec3 hue = mix(uTint, uSecond, smoothstep(0.45, 0.95, fract(c * 7.0 + a2 * 0.6)));
    float depth = mix(1.0, 0.45, smoothstep(0.25, 1.2, r));
    // a slow light turning from one face to the next
    float turn = 0.5 + 0.5 * sin(6.2831853 * c + uThrough * (3.0 + b * 4.0));
    float flash = turn * turn * turn * turn * step(0.62, a);
    // the scene through the stone, stained by it: bright windows and dim ones
    // the stone's own colour wins over what is behind it: mostly its light and shade come through
    const vec3 LUM = vec3(0.2126, 0.7152, 0.0722);
    vec3 dye = hue / mix(1.0, dot(hue, LUM), 0.5);
    vec3 col = mix(behind, vec3(dot(behind, LUM)), 0.85) * dye * 1.6 * (0.12 + 1.35 * b * b + 0.55 * across * across);
    // and the stone's own light, richer toward one side of each face
    col += hue * (uBody * (0.35 + 1.5 * a) + 0.075 * a * a + 0.3 * flash) * (0.25 + 1.5 * across * across) * depth;
    // the deeper faces shade and light what is seen
    col *= 0.62 + 0.9 * b2 * b2;
    col += uSecond * 0.1 * smoothstep(0.72, 1.0, a2) * (0.3 + turn) * depth;
    // no outlines: one side of some faces catches the light, wide or narrow, fading along its length
    float side = c < 0.33 ? f.sides.x : c < 0.66 ? f.sides.y : f.sides.z;
    vec3 pale = mix(hue, vec3(1.0, 0.94, 0.82), 0.5);
    col += pale * exp(-side / (0.002 + 0.03 * b * b)) * smoothstep(0.3, 0.9, a) * across * across * (0.15 + 0.4 * turn) * small * depth;
    // where faces meet the stone is a shade darker, and the deeper cuts show faintly through
    col *= 0.78 + 0.22 * smoothstep(0.0, 0.014, min(f.sides.x, min(f.sides.y, f.sides.z)));
    col += pale * exp(-near / 0.012) * smoothstep(0.55, 1.0, b2) * 0.07 * small;
    // light from the far side of the stone, broken up by its faces
    col += pale * exp(-r * r * 6.0) * (0.02 + 0.2 * a2 * b) * smoothstep(0.35, 1.0, uCover);
    col /= 1.0 + max(col.r, max(col.g, col.b)) * 0.35;
    return mix(streak, col, here);
  }
`;

export class FinishPass extends Pass {
  readonly focus = focusUniforms();
  readonly uniforms = {
    tDiffuse: { value: null as THREE.Texture | null },
    tGlow: { value: null as THREE.Texture | null },
    tBlur: { value: null as THREE.Texture | null },
    uTime: { value: 0 },
    /** 0 to 1: how much of the picture the gem covers. */
    uCover: { value: 0 },
    /** Runs on as the eye travels through. */
    uThrough: { value: 0 },
    /** 0 on the way in, 1 on the way out. */
    uExit: { value: 0 },
    uAspect: { value: 1 },
    uCentre: { value: new THREE.Vector2(0.5, 0.5) },
    uTint: { value: new THREE.Color(1, 0.8, 0.5) },
    uSecond: { value: new THREE.Color(1, 0.8, 0.5) },
    /** Sides to a ring, widening, straying corners, turn. */
    uCut: { value: new THREE.Vector4(8, 0.62, 0.3, 0.2) },
    uSeed: { value: 0 },
    uBody: { value: 0 },
    /** 0: the faces show the held frame, 1: the live one; each face changes over in its own turn. */
    uSwap: { value: 1 },
    tHeld: { value: null as THREE.Texture | null },
  };
  private readonly material: THREE.ShaderMaterial;
  private readonly copy: THREE.ShaderMaterial;
  /** Half-size copy of the last frame seen on the way into a gem: what its faces still show once the view has cut. */
  private readonly held = new THREE.WebGLRenderTarget(1, 1, {
    type: THREE.HalfFloatType,
    depthBuffer: false,
  });
  private readonly quad: FullScreenQuad;
  private warmed = false;
  private readonly lite: boolean;

  constructor(glow: THREE.Texture, opts: { dof: boolean; lite: boolean }) {
    super();
    this.lite = opts.lite;
    this.uniforms.tGlow.value = glow;
    this.uniforms.tHeld.value = this.held.texture;
    this.copy = new THREE.ShaderMaterial({
      uniforms: { tDiffuse: this.uniforms.tDiffuse, tGlow: this.uniforms.tGlow },
      vertexShader: VERT,
      fragmentShader:
        "uniform sampler2D tDiffuse, tGlow; varying vec2 vUv; void main(){ gl_FragColor = vec4(texture2D(tDiffuse, vUv).rgb + texture2D(tGlow, vUv).rgb, 1.0); }",
      depthTest: false,
      depthWrite: false,
    });
    this.material = new THREE.ShaderMaterial({
      // phones and tablets: fewer streaks, three rings searched instead of four, and no deeper set of faces
      defines: {
        TAPS: opts.lite ? 4 : 8,
        RINGS: opts.lite ? 3 : 4,
        LAYERS: opts.lite ? 1 : 2,
        ...(opts.dof ? { DOF: 1 } : {}),
      },
      uniforms: { ...this.uniforms, ...this.focus },
      vertexShader: VERT,
      fragmentShader: `uniform sampler2D tDiffuse, tGlow, tBlur; uniform float uTime; varying vec2 vUv;
        #ifdef DOF
        ${COC}
        #endif
        ${PASSAGE}
        void main(){
          vec4 c = texture2D(tDiffuse, vUv);
          #ifdef DOF
          float coc = cocAt(vUv, c.rgb);
          if (coc > 0.004) {
            vec4 soft = texture2D(tBlur, vUv);
            if (soft.a > 0.001) c.rgb = mix(c.rgb, soft.rgb / soft.a, coc * smoothstep(0.0, 0.15, soft.a));
          }
          #endif
          c.rgb += texture2D(tGlow, vUv).rgb;
          if (uCover > 0.001) c.rgb = passage(c.rgb);
          float v = smoothstep(0.95, 0.25, length(vUv - 0.5));
          float n = fract(sin(dot(vUv * 1000.0 + uTime, vec2(12.9898, 78.233))) * 43758.5453);
          c.rgb *= mix(0.35, 1.0, v);
          // one grade for the hall and the sections: the shadows share the hall's night blue, the middle tones a little
          // of its candle gold. Brightness is kept, and the lights (card faces, gold, gems) are left as they are.
          float l = dot(c.rgb, vec3(0.2126, 0.7152, 0.0722));
          c.rgb *= mix(vec3(0.94, 0.99, 1.13), vec3(1.0), smoothstep(0.003, 0.07, l));
          c.rgb *= mix(vec3(1.0), vec3(1.025, 1.0, 0.955), smoothstep(0.02, 0.09, l) * (1.0 - smoothstep(0.2, 0.45, l)));
          c.rgb += (n - 0.5) * 0.025;
          gl_FragColor = c;
        }`,
      depthTest: false,
      depthWrite: false,
    });
    this.quad = new FullScreenQuad(this.material);
  }

  override render(
    renderer: THREE.WebGLRenderer,
    write: THREE.WebGLRenderTarget,
    read: THREE.WebGLRenderTarget,
  ): void {
    this.uniforms.tDiffuse.value = read.texture;
    // kept from early in the approach, while the view is still all there; close to the gem it is only glow (also drawn
    // once at the start, so nothing is built mid-flight)
    const u = this.uniforms;
    if (!this.warmed || (u.uExit.value < 0.5 && u.uCover.value > 0.15 && u.uCover.value < 0.55)) {
      this.warmed = true;
      this.quad.material = this.copy;
      renderer.setRenderTarget(this.held);
      this.quad.render(renderer);
      this.quad.material = this.material;
    }
    renderer.setRenderTarget(this.renderToScreen ? null : write);
    this.quad.render(renderer);
  }

  /** Take the cut and colours of gem i. */
  setStone(i: number): void {
    const s = STONES[i];
    const u = this.uniforms;
    u.uTint.value.setRGB(s.tint[0], s.tint[1], s.tint[2]);
    u.uSecond.value.setRGB(s.second[0], s.second[1], s.second[2]);
    // the lighter build searches fewer rings, which only holds while the corners stray less
    u.uCut.value.set(s.sides, s.growth, this.lite ? Math.min(s.stray, 0.28) : s.stray, s.spin);
    u.uSeed.value = i * 97;
    u.uBody.value = s.body;
  }

  override setSize(width: number, height: number): void {
    this.held.setSize(Math.max(1, Math.round(width / 2)), Math.max(1, Math.round(height / 2)));
  }

  override dispose(): void {
    this.material.dispose();
    this.copy.dispose();
    this.held.dispose();
    this.quad.dispose();
  }
}
