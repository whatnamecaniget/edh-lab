import assert from "node:assert/strict";
import test from "node:test";
import { median } from "./stats.mjs";

test("median: odd count picks the middle value", () => {
  assert.equal(median([98, 87, 100, 87, 98]), 98);
});
test("median: even count picks the lower middle (not optimistic)", () => {
  assert.equal(median([87, 87, 98, 98, 98, 87, 87, 98, 98, 98]), 98);
  assert.equal(median([80, 100]), 80);
  assert.equal(median([87, 87, 87, 98, 98, 98]), 87);
});
test("median: ignores nulls, empty gives null", () => {
  assert.equal(median([null, 90, 80]), 80);
  assert.equal(median([]), null);
});
