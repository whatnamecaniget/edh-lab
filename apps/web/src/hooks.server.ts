import type { Handle } from "@sveltejs/kit";

// Preload only the fonts the first paint needs (latin subsets of the two text faces).
export const handle: Handle = ({ event, resolve }) =>
	resolve(event, {
		preload: ({ type, path }) =>
			type === "font"
				? /(inter|fraunces)-latin-wght-normal/.test(path)
				: type === "js" || type === "css",
	});
