/** Lower median (for even counts the lower middle value, never optimistic). Nulls are ignored. */
export function median(values) {
  const v = values.filter((n) => n !== null && n !== undefined).sort((a, b) => a - b);
  return v.length ? v[Math.ceil(v.length / 2) - 1] : null;
}
