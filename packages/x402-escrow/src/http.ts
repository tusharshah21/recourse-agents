import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import type { AddressInfo } from "node:net";

/** Handles one request under its mount prefix. Returns false when the path is not its own. */
export type Handler = (req: IncomingMessage, res: ServerResponse, path: string, query: URLSearchParams) => Promise<boolean>;

export interface Mount {
  prefix: string; // "/diligence"; "" mounts at the root
  handler: Handler;
}

export function sendJson(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}): void {
  const bytes = Buffer.from(JSON.stringify(body));
  res.writeHead(status, { "content-type": "application/json", "content-length": String(bytes.length), ...headers });
  res.end(bytes);
}

export function sendBytes(res: ServerResponse, status: number, bytes: Uint8Array, headers: Record<string, string> = {}): void {
  res.writeHead(status, { "content-type": "application/json", "content-length": String(bytes.length), ...headers });
  res.end(bytes);
}

export async function readBody(req: IncomingMessage, limit = 512 * 1024): Promise<Buffer> {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of req) {
    const b = chunk as Buffer;
    size += b.length;
    if (size > limit) throw new Error("request body too large");
    chunks.push(b);
  }
  return Buffer.concat(chunks);
}

/** Match "/report/:agent" against a path; returns decoded params or null. */
export function matchPath(pattern: string, path: string): Record<string, string> | null {
  const p = pattern.split("/").filter(Boolean);
  const s = path.split("/").filter(Boolean);
  if (p.length !== s.length) return null;
  const params: Record<string, string> = {};
  for (let i = 0; i < p.length; i++) {
    const seg = p[i]!;
    const val = s[i]!;
    if (seg.startsWith(":")) {
      try {
        params[seg.slice(1)] = decodeURIComponent(val);
      } catch {
        return null;
      }
    } else if (seg !== val) return null;
  }
  return params;
}

/**
 * One HTTP server for several agents under path prefixes (Q19: one combined agents service). `/health` answers
 * at the root for keep-alive pings. Binds LISTEN_HOST (0.0.0.0 in containers) or 127.0.0.1.
 */
export async function serve(
  port: number,
  mounts: Mount[],
  onError: (err: unknown) => void = () => {},
  /** Extra non-secret fields for /health (e.g. which store backend is in use). */
  health: Record<string, string> = {},
): Promise<{ server: Server; url: string; close(): Promise<void> }> {
  const host = process.env.LISTEN_HOST ?? "127.0.0.1";
  const server = createServer((req, res) => {
    void (async () => {
      const url = new URL(req.url ?? "/", "http://localhost");
      if (url.pathname === "/health") return sendJson(res, 200, { ok: true, ...health });
      for (const m of mounts) {
        if (m.prefix && url.pathname !== m.prefix && !url.pathname.startsWith(m.prefix + "/")) continue;
        const sub = url.pathname.slice(m.prefix.length) || "/";
        if (await m.handler(req, res, sub, url.searchParams)) return;
      }
      sendJson(res, 404, { error: "not found" });
    })().catch((err: unknown) => {
      onError(err);
      if (!res.headersSent) sendJson(res, 500, { error: "internal error" });
      else res.destroy();
    });
  });
  await new Promise<void>((resolve) => server.listen(port, host, resolve));
  const { port: actual } = server.address() as AddressInfo;
  return {
    server,
    url: `http://${host === "0.0.0.0" ? "127.0.0.1" : host}:${actual}`,
    close: () =>
      new Promise<void>((resolve) => {
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}
