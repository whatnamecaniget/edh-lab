/**
 * Goldfish vs Forge calibration (T-075, T-084): per-game metrics from Forge logs, collection over calibration
 * pods, how far the games got and the markdown report. The comparison maths is core's `compareMetrics` and
 * `poolCalibration`. These modules import only types from core, so plain node can load them from
 * scripts/gate/calibrate.mjs.
 */
export {
  type CalibrationDeckRef,
  type CalibrationLog,
  type CalibrationRun,
  type CollectedCalibration,
  type CollectOptions,
  collectCalibration,
  DO_NOTHING_PREFIX,
} from "./collect.ts";
export { HARNESS_EXCLUSIONS, type HarnessExclusion, harnessExclusion } from "./exclude.ts";
export {
  type CalibrationMarkdownOptions,
  type CalibrationSection,
  calibrationMarkdown,
  LANDS_CI_NOTE,
  pooledMarkdown,
  runStatsMarkdown,
  sectionMarkdown,
} from "./markdown.ts";
export { type ExtractOptions, extractMetrics } from "./metrics.ts";
export { type CalibrationRunStats, calibrationRunStats, quantile, REACH_TURN } from "./run.ts";
