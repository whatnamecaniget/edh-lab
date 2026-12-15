const path = require("node:path");
const W = "D:/Claude/edh-lab-proto/apps/web";
let pw;
try {
  pw = require(require.resolve("playwright", { paths: [W] }));
} catch {
  pw = require(require.resolve("@playwright/test", { paths: [W] }));
}
const out = process.argv[2];
const jobs = JSON.parse(process.argv[3]); // [{name,w,h,q,wait,touch,actions}]
(async () => {
  const browser = await pw.chromium.launch({
    channel: "chrome",
    args: ["--use-angle=d3d11", "--enable-gpu", "--ignore-gpu-blocklist"],
  });
  const res = {};
  const run = async (j) => {
    const ctx = await browser.newContext({
      viewport: { width: j.w, height: j.h },
      deviceScaleFactor: j.dpr || 1,
      hasTouch: !!j.touch,
      isMobile: !!j.touch,
    });
    const page = await ctx.newPage();
    const errs = [];
    page.on("console", (m) => {
      if (m.type() === "error") errs.push(m.text());
    });
    page.on("pageerror", (e) => errs.push(String(e)));
    await page.goto(`http://localhost:5199/world/?${j.q}`);
    await page.waitForTimeout(j.wait || 11000);
    for (const a of j.actions || []) {
      if (a.tap) await page.touchscreen.tap(a.tap[0], a.tap[1]);
      if (a.click) await page.mouse.click(a.click[0], a.click[1]);
      if (a.clickSel) await page.click(a.clickSel);
      if (a.move) await page.mouse.move(a.move[0], a.move[1]);
      if (a.key) await page.keyboard.press(a.key);
      if (a.wait) await page.waitForTimeout(a.wait);
      if (a.shot) await page.screenshot({ path: path.join(out, `${a.shot}.png`) });
      if (a.eval) res[`${j.name}:${a.as || "eval"}`] = await page.evaluate(a.eval);
    }
    await page.screenshot({ path: path.join(out, `${j.name}.png`) });
    res[j.name] = {
      errs,
      hud: await page.evaluate(() => {
        const h = window.__hud?.();
        return h
          ? {
              phase: h.phase,
              station: h.station,
              callouts: h.callouts.map((c) => [
                c.i,
                Math.round(c.x),
                Math.round(c.y),
                Math.round(c.lx),
                Math.round(c.ly),
                c.side,
              ]),
            }
          : null;
      }),
      over: await page.evaluate(() =>
        [
          ...document.querySelectorAll(
            ".world button, .world p, .world aside, .world .filters, .world .row, .world .anchor, .world header",
          ),
        ]
          .map((e) => {
            const r = e.getBoundingClientRect();
            return r.width &&
              (r.left < -0.5 || r.right > innerWidth + 0.5 || r.top < -0.5 || r.bottom > innerHeight + 0.5)
              ? `${e.className}|${(e.textContent || "").trim().slice(0, 20)}|${[r.left, r.top, r.right, r.bottom].map(Math.round).join(",")}`
              : null;
          })
          .filter(Boolean),
      ),
    };
    await ctx.close();
  };
  // limited concurrency
  const q = jobs.slice();
  const workers = Array.from({ length: 4 }, async () => {
    while (q.length) await run(q.shift());
  });
  await Promise.all(workers);
  await browser.close();
  console.log(JSON.stringify(res, null, 1));
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
