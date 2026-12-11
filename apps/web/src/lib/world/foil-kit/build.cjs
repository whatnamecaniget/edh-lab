// Rebuilds engine.js from a clone of https://github.com/dmitrykurash/holospot (MIT). Nothing in the clone is run.
//   node apps/web/src/lib/world/foil-kit/build.cjs <path to the clone>
const fs = require("node:fs");
const path = require("node:path");
const { execFileSync } = require("node:child_process");
const { createRequire } = require("node:module");

const kit = process.argv[2] && path.resolve(process.argv[2]);
if (!kit || !fs.existsSync(path.join(kit, "engine"))) {
  console.error("usage: node build.cjs <path to a clone of holospot>");
  process.exit(1);
}
// esbuild is the one vite brings with it, and three is the app's own
const web = path.resolve(__dirname, "../../../..");
const esbuild = createRequire(require.resolve("vite/package.json", { paths: [web] }))("esbuild");
const commit = execFileSync("git", ["-C", kit, "rev-parse", "--short", "HEAD"]).toString().trim();
const licence = fs.readFileSync(path.join(kit, "LICENSE"), "utf8");
fs.writeFileSync(path.join(__dirname, "LICENSE"), licence);

const imports = {
  name: "kit",
  setup(b) {
    b.onResolve({ filter: /^holospot\// }, (a) => ({
      path: path.join(kit, a.path.slice("holospot/".length)),
    }));
    // shaders are imported as text
    b.onResolve({ filter: /\?raw$/ }, (a) => ({
      path: path.resolve(a.resolveDir, a.path.slice(0, -4)),
      namespace: "raw",
    }));
    b.onLoad({ filter: /.*/, namespace: "raw" }, (a) => ({
      contents: fs.readFileSync(a.path, "utf8"),
      loader: "text",
    }));
  },
};
const banner = `/*! The Prism Rainbow foil of holospot (https://github.com/dmitrykurash/holospot, commit ${commit}), the only part
 * of the kit used here, bundled unchanged: build.cjs makes this file from what entry.ts names. Do not edit it.
 *
 * ${licence.trim().split(/\r?\n/).join("\n * ")}
 */`;

esbuild
  .build({
    absWorkingDir: kit,
    entryPoints: [path.join(__dirname, "entry.ts")],
    outfile: path.join(__dirname, "engine.js"),
    bundle: true,
    format: "esm",
    target: "es2022",
    charset: "utf8",
    legalComments: "none",
    external: ["three", "three/*"],
    tsconfigRaw: "{}",
    banner: { js: banner },
    plugins: [imports],
  })
  .then(() => console.log("built engine.js,", fs.statSync(path.join(__dirname, "engine.js")).size, "bytes"));
