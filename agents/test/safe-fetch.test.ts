import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { BlockedError, isBlockedIp, safeFetch } from "../src/safe-fetch";

let base: string;
let close: () => void;
beforeAll(async () => {
  const srv = createServer((req, res) => {
    if (req.url === "/redirect") return res.writeHead(302, { location: "http://169.254.169.254/" }).end();
    if (req.url === "/big") return res.end(Buffer.alloc(300 * 1024));
    res.end("ok");
  });
  await new Promise<void>((r) => srv.listen(0, "127.0.0.1", r));
  base = `http://127.0.0.1:${(srv.address() as AddressInfo).port}`;
  close = () => srv.close();
});
afterAll(() => close());

describe("safeFetch (PE-D-028)", () => {
  it("blocks private, loopback, link-local, CGNAT, mapped and reserved addresses; allows public ones", () => {
    for (const ip of ["10.1.2.3", "127.0.0.1", "169.254.169.254", "100.64.0.1", "172.16.5.5", "192.168.1.1", "0.0.0.0", "224.0.0.1", "::1", "::", "fe80::1", "fd00::1", "::ffff:127.0.0.1", "::ffff:8.8.8.8"]) {
      expect(isBlockedIp(ip), ip).toBe(true);
    }
    for (const ip of ["8.8.8.8", "1.1.1.1", "2606:4700:4700::1111"]) expect(isBlockedIp(ip), ip).toBe(false);
  });

  it("refuses http, IP literals and hostnames that resolve to blocked addresses outside local mode", async () => {
    await expect(safeFetch(base)).rejects.toBeInstanceOf(BlockedError);
    await expect(safeFetch("https://127.0.0.1/")).rejects.toBeInstanceOf(BlockedError);
    await expect(safeFetch("https://[::1]/")).rejects.toBeInstanceOf(BlockedError);
    await expect(safeFetch("https://localhost:1/")).rejects.toBeInstanceOf(BlockedError);
  });

  it("never follows redirects", async () => {
    const res = await safeFetch(`${base}/redirect`, { allowLocal: true });
    expect(res.status).toBe(302);
  });

  it("caps the response size", async () => {
    await expect(safeFetch(`${base}/big`, { allowLocal: true })).rejects.toThrow(/larger than/);
    expect((await safeFetch(base, { allowLocal: true })).body.toString()).toBe("ok");
  });
});
