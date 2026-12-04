import { defineConfig } from "vitest/config";

// The anvil suite deploys contracts and runs real HTTP servers.
export default defineConfig({ test: { testTimeout: 30_000, hookTimeout: 60_000 } });
