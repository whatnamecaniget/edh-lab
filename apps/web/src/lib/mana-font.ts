import manaUrl from "mana-font/fonts/mana.woff2?url";

/**
 * Register the 183 KB mana symbol font once the page has loaded. The CSS (circles, sizes) is
 * inline; only the glyphs arrive late, so the font stays off the first-paint critical path.
 */
export function loadManaFont(): void {
  if (typeof document === "undefined" || !("fonts" in document)) return;
  const face = new FontFace("Mana", `url("${manaUrl}") format("woff2")`, {
    display: "swap",
    weight: "normal",
    style: "normal",
  });
  const add = () =>
    face.load().then(
      (f) => document.fonts.add(f),
      () => {},
    );
  if (document.readyState === "complete") void add();
  else window.addEventListener("load", () => void add(), { once: true });
}
