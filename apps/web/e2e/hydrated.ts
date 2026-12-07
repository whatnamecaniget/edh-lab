import type { Page } from "@playwright/test";

/**
 * Wait until SvelteKit has hydrated the prerendered page. Buttons are visible and enabled in the static HTML
 * before their handlers exist, so a click made earlier is silently lost. SvelteKit's root component renders
 * its route announcer from onMount, so the element appears only once the app is live.
 */
export const hydrated = (page: Page): Promise<void> =>
  page.locator("#svelte-announcer").waitFor({ state: "attached" });
