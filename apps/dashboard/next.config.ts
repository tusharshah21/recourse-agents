import { join } from "node:path";
import type { NextConfig } from "next";

const root = join(import.meta.dirname, "../..");

const config: NextConfig = {
  // Workspace packages export their TypeScript source (PE-D-019).
  transpilePackages: ["@recourse/shared", "@recourse/scorer", "@recourse/hedera", "@recourse/x402-escrow"],
  turbopack: { root },
  outputFileTracingRoot: root,
};

export default config;
