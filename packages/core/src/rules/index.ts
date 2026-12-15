// Rules modules for the enforced pod table, each under its own namespace so exported names never clash.
export * as combat from "./combat/index.ts";
export * as effects from "./effects/index.ts";
export * as mana from "./mana/index.ts";
export * as sba from "./sba/index.ts";
export * as setup from "./setup/index.ts";
export * as targeting from "./targeting/index.ts";
export * as turn from "./turn/index.ts";
