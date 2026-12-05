import { cpus } from "node:os";
import { expect, test } from "@playwright/test";

const BASE = process.env.BASE_PATH ?? "/edh-lab";

test("goldfish bench: 100,000 games of the bench deck", async ({ page }) => {
  test.setTimeout(120_000);
  await page.goto(`${BASE}/lab/bench/`);
  await page.getByRole("button", { name: "Run benchmark" }).click();
  const gpm = page.getByTestId("gpm");
  await expect(gpm).toBeVisible({ timeout: 100_000 });
  await expect(page.getByTestId("games")).toHaveText("100,000");
  const perMin = Number((await gpm.textContent()) ?? "0");
  const seconds = await page.getByTestId("seconds").textContent();
  const cores = cpus().length;
  console.log(`goldfish bench: ${perMin} games/min in ${seconds} s (${cores} cores)`);
  // CI runners are the reference; locally only assert on machines with enough cores.
  if (process.env.CI || cores >= 4) expect(perMin).toBeGreaterThanOrEqual(100_000);
});
