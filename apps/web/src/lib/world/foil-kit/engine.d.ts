/** The parts of holospot's engine that foil.ts uses (see engine.js). */
import type * as THREE from "three";

type Uniforms = Record<string, THREE.IUniform>;
type Quat = { x: number; y: number; z: number; w: number };
type Vec3 = readonly [number, number, number];

export interface TierConfig {
  pmremSize: 256 | 512;
  waves: object;
}
export const TIERS: Record<"low" | "medium" | "high", TierConfig>;
export const SPD_IDS: readonly string[];
export interface GratingSummary {
  tint: object;
}
export interface MaterialDef {
  createUniforms(): Uniforms;
  apply(values: object, u: Uniforms): void;
  gratingSummary(values: object): GratingSummary;
  relief(values: object): object;
}
export const prism: MaterialDef;
export class SpectralTextures {
  constructor(s: GratingSummary);
  ensureLayer(id: string): void;
  dispose(): void;
}
export class StudioEnv {
  constructor(renderer: THREE.WebGLRenderer, size: 256 | 512);
  update(levels: object): void;
  apply(u: Uniforms): void;
  dispose(): void;
}
export interface LightSet {
  type: Int32Array;
  pos: Float32Array;
  spd: Int32Array;
}
export function createSharedUniforms(tex: SpectralTextures): Uniforms;
export function updateFrameUniforms(u: Uniforms, frame: object, tier: TierConfig): void;
export function applyWaves(u: Uniforms, waves: object): void;
export function buildWaves(relief: object, emboss: object, budget: object): object;
export function buildHoloMaterial(
  def: MaterialDef,
  tier: TierConfig,
  shared: Uniforms,
  mat: Uniforms,
  debugView: number,
): THREE.ShaderMaterial;
export function computeLights(
  studio: object,
  flash: object,
  background: string,
  rotation: Quat,
  camera: Vec3,
  out: LightSet,
): LightSet;
export function emptyLightSet(): LightSet;
export function etaFrame(
  s: GratingSummary,
  lights: LightSet,
  cardRot: readonly number[],
  camera: Vec3,
  card: Vec3,
): object;
export function envLevels(ambient: object, background: number): object;
export function setEnvRotation(u: Uniforms, degrees: number, rotation: Quat): void;
