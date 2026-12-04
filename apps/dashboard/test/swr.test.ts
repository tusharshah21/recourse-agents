import { describe, expect, it } from "vitest";
import { swr } from "../lib/swr";

describe("swr", () => {
  it("fetches once, serves the cached value while fresh, then serves stale while one refresh runs", async () => {
    let t = 0;
    let n = 0;
    let release: () => void = () => {};
    const get = swr(
      () => {
        n++;
        return n === 1 ? Promise.resolve(n) : new Promise<number>((r) => (release = () => r(n)));
      },
      1000,
      () => t,
    );
    expect(await get()).toEqual({ value: 1, at: 0 });
    t = 500;
    expect(await get()).toEqual({ value: 1, at: 0 }); // fresh
    t = 1500;
    expect(await get()).toEqual({ value: 1, at: 0 }); // stale, refresh started
    expect(await get()).toEqual({ value: 1, at: 0 }); // stale, no second refresh
    expect(n).toBe(2);
    release();
    await new Promise((r) => setTimeout(r, 0));
    expect(await get()).toEqual({ value: 2, at: 1500 });
  });

  it("keeps the stale value when a refresh fails, and does not cache a first failure", async () => {
    let t = 0;
    let fail = true;
    const get = swr(() => (fail ? Promise.reject(new Error("rpc down")) : Promise.resolve("ok")), 1000, () => t);
    await expect(get()).rejects.toThrow("rpc down");
    fail = false;
    expect(await get()).toEqual({ value: "ok", at: 0 });
    fail = true;
    t = 2000;
    expect(await get()).toEqual({ value: "ok", at: 0 });
    await new Promise((r) => setTimeout(r, 0));
    expect(await get()).toEqual({ value: "ok", at: 0 }); // failed refresh kept the old value; next call retries
  });
});
