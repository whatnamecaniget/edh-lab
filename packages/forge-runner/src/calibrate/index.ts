/**
 * Goldfish vs Forge calibration (T-075): per-game metrics from Forge logs, collection over calibration pods and
 * the markdown report. The comparison maths is core's `compareMetrics`. These modules import only types from
 * core, so plain node can load them from scripts/gate/calibrate.mjs.
 */
export {
  type CalibrationDeckRef,
  type CalibrationLog,
  type CollectedCalibration,
  collectCalibration,
} from "./collect.ts";
export { type CalibrationSection, calibrationMarkdown, sectionMarkdown } from "./markdown.ts";
export { type ExtractOptions, extractMetrics } from "./metrics.ts";
