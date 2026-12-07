import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { fileURLToPath } from "node:url";

const script = fileURLToPath(new URL("./publish-audit.sh", import.meta.url));
const sh = (cmd, args, opts = {}) => execFileSync(cmd, args, { encoding: "utf8", ...opts });
const posix = (p) => p.replace(/\\/g, "/");

function setup() {
  const root = mkdtempSync(join(tmpdir(), "pubaudit-"));
  const bare = join(root, "remote.git");
  sh("git", ["init", "-q", "--bare", "-b", "ci-status", bare]);
  const out = join(root, "out");
  mkdirSync(out, { recursive: true });
  writeFileSync(join(out, "audit.json"), '{"audit":2}');
  return { root, bare, out };
}

const publish = (out, bare) =>
  sh("bash", [posix(script)], {
    env: {
      ...process.env,
      CI_OUT_DIR: posix(out),
      CI_STATUS_REMOTE: posix(bare),
      GITHUB_SHA: "abc",
    },
  });

function show(root, bare, file) {
  const c = join(root, `clone-${Math.random().toString(36).slice(2)}`);
  sh("git", ["clone", "-q", "--branch", "ci-status", posix(bare), c]);
  return existsSync(join(c, file)) ? readFileSync(join(c, file), "utf8") : null;
}

function seed(root, bare) {
  const s = join(root, "seed");
  sh("git", ["init", "-q", "-b", "ci-status", s]);
  mkdirSync(join(s, "screens"));
  writeFileSync(join(s, "latest.json"), '{"v":1}');
  writeFileSync(join(s, "audit.json"), '{"audit":1}');
  writeFileSync(join(s, "screens", "a.png"), "x");
  sh("git", ["-C", s, "add", "-A"]);
  sh("git", ["-C", s, "-c", "user.name=t", "-c", "user.email=t@t", "commit", "-q", "-m", "seed"]);
  sh("git", ["-C", s, "push", "-q", posix(bare), "ci-status"]);
}

test("publishes audit.json when ci-status does not exist yet", () => {
  const { root, bare, out } = setup();
  publish(out, bare);
  assert.equal(show(root, bare, "audit.json"), '{"audit":2}');
});

test("replaces audit.json and keeps latest.json and screens/", () => {
  const { root, bare, out } = setup();
  seed(root, bare);
  publish(out, bare);
  assert.equal(show(root, bare, "audit.json"), '{"audit":2}');
  assert.equal(show(root, bare, "latest.json"), '{"v":1}');
  assert.equal(show(root, bare, "screens/a.png"), "x");
});

test("does nothing when there is no audit.json", () => {
  const { root, bare, out } = setup();
  seed(root, bare);
  writeFileSync(join(out, "audit.json"), "");
  execFileSync("rm", ["-f", posix(join(out, "audit.json"))]);
  const log = publish(out, bare);
  assert.match(log, /nothing to publish/);
  assert.equal(show(root, bare, "audit.json"), '{"audit":1}');
});
