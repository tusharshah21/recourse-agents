// Outbound requests the verifier makes on a dispute (PE-D-028). node:http(s) only, no new dependency.
// https only, every resolved address checked at connect time, IP literals checked, no redirects, 10 s, 256 KiB.
import { lookup as dnsLookup } from "node:dns";
import { request as httpRequest } from "node:http";
import { request as httpsRequest } from "node:https";
import { BlockList, isIP, type LookupFunction } from "node:net";

const blocked = new BlockList();
for (const [net, prefix] of [
  ["0.0.0.0", 8],
  ["10.0.0.0", 8],
  ["100.64.0.0", 10], // CGNAT
  ["127.0.0.0", 8],
  ["169.254.0.0", 16], // link-local, incl. cloud metadata 169.254.169.254
  ["172.16.0.0", 12],
  ["192.0.0.0", 24],
  ["192.0.2.0", 24],
  ["192.168.0.0", 16],
  ["198.18.0.0", 15],
  ["198.51.100.0", 24],
  ["203.0.113.0", 24],
  ["224.0.0.0", 4], // multicast
  ["240.0.0.0", 4], // reserved, broadcast
] as const)
  blocked.addSubnet(net, prefix, "ipv4");
for (const [net, prefix] of [
  ["::", 127], // unspecified and loopback
  ["64:ff9b::", 96], // NAT64
  ["100::", 64],
  ["2001:db8::", 32],
  ["fc00::", 7], // unique local
  ["fe80::", 10], // link-local
  ["ff00::", 8], // multicast
] as const)
  blocked.addSubnet(net, prefix, "ipv6");

export function isBlockedIp(ip: string): boolean {
  const family = isIP(ip);
  if (family === 0) return true;
  // IPv4-mapped IPv6 (any spelling): never a legitimate public endpoint. Not a BlockList rule, because BlockList
  // matches plain IPv4 addresses against mapped subnets too.
  if (family === 6 && /^(0*:)*:?ffff:/i.test(ip) && !/^ffff/i.test(ip)) return true;
  return blocked.check(ip, family === 4 ? "ipv4" : "ipv6");
}

export interface SafeFetchOptions {
  /** Local chains only: allow http and private addresses (the demo runs on 127.0.0.1). */
  allowLocal?: boolean;
  headers?: Record<string, string>;
  timeoutMs?: number;
  maxBytes?: number;
}

export interface SafeResponse {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  body: Buffer;
}

/** Thrown before any byte is sent when the destination is not allowed. Callers must not retry it. */
export class BlockedError extends Error {}

const safeLookup: LookupFunction = (hostname, options, callback) => {
  const cb = callback;
  dnsLookup(hostname, { ...options, all: true }, (err, addrs) => {
    if (err) return cb(err, "");
    const bad = addrs.find((a) => isBlockedIp(a.address));
    if (bad) return cb(new BlockedError(`${hostname} resolves to a blocked address (${bad.address})`), "");
    if (options.all) return cb(null, addrs);
    const first = addrs[0];
    if (!first) return cb(new Error(`${hostname} has no address`), "");
    cb(null, first.address, first.family);
  });
};

export function safeFetch(url: string, opts: SafeFetchOptions = {}): Promise<SafeResponse> {
  const { allowLocal = false, timeoutMs = 10_000, maxBytes = 256 * 1024 } = opts;
  let u: URL;
  try {
    u = new URL(url);
  } catch {
    return Promise.reject(new BlockedError(`not a URL: ${url}`));
  }
  if (u.protocol !== "https:" && !(allowLocal && u.protocol === "http:")) return Promise.reject(new BlockedError(`not https: ${u.protocol}`));
  const host = u.hostname.replace(/^\[|\]$/g, "");
  if (!allowLocal && isIP(host) && isBlockedIp(host)) return Promise.reject(new BlockedError(`blocked address ${host}`));

  const request = u.protocol === "https:" ? httpsRequest : httpRequest;
  return new Promise((resolve, reject) => {
    const req = request(u, { method: "GET", headers: opts.headers, lookup: allowLocal ? undefined : safeLookup }, (res) => {
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (c: Buffer) => {
        size += c.length;
        if (size > maxBytes) {
          req.destroy(new Error(`response larger than ${maxBytes} bytes`));
          return;
        }
        chunks.push(c);
      });
      res.on("end", () => resolve({ status: res.statusCode ?? 0, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on("error", reject);
    });
    req.setTimeout(timeoutMs, () => req.destroy(new Error(`timed out after ${timeoutMs} ms`)));
    req.on("error", reject);
    req.end();
  });
}
