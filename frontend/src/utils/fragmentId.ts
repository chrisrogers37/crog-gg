/** Decode a fragment for an ID lookup, including fragments with literal percent signs. */
export function fragmentId(hash: string) {
  const raw = hash.slice(1);
  try {
    return decodeURIComponent(raw);
  } catch {
    return raw;
  }
}
