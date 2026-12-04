// Stale-while-revalidate for the dashboard's chain reads: the first request waits for the chain, later ones get the
// cached value at once, and a value older than `ttlMs` is refreshed behind the response (one refresh at a time; a
// failed refresh keeps the old value).
// ponytail: per server instance (Vercel reuses warm instances); Next's shared Data Cache if cold instances dominate.
export function swr<T>(fetch: () => Promise<T>, ttlMs: number, now: () => number = Date.now) {
  let cached: { value: T; at: number } | undefined;
  let inflight: Promise<{ value: T; at: number }> | undefined;
  const refresh = () => {
    const at = now();
    inflight ??= fetch()
      .then((value) => (cached = { value, at }))
      .finally(() => (inflight = undefined));
    return inflight;
  };
  return async (): Promise<{ value: T; at: number }> => {
    if (!cached) return refresh();
    if (now() - cached.at > ttlMs) refresh().catch(() => {}); // serve stale; the next request sees the new value
    return cached;
  };
}
