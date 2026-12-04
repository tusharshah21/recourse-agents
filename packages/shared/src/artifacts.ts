import { existsSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import type { Abi, Hex } from "viem";

/** Repository root: the nearest ancestor of this file that holds pnpm-workspace.yaml. */
export function repoRoot(): string {
  let dir = dirname(fileURLToPath(import.meta.url));
  while (!existsSync(join(dir, "pnpm-workspace.yaml"))) {
    const parent = dirname(dir);
    if (parent === dir) throw new Error("repository root not found");
    dir = parent;
  }
  return dir;
}

/**
 * Bytecode and ABI of a compiled contract from `contracts/out` (run `forge build` in contracts/ first).
 * Every deployment path (local worlds, the Hedera bootstrap, Tachi) uses these same artifacts.
 */
export function loadArtifact(contract: string, file = `${contract}.sol`): { abi: Abi; bytecode: Hex } {
  const path = join(repoRoot(), "contracts", "out", file, `${contract}.json`);
  if (!existsSync(path)) throw new Error(`missing artifact ${path}: run \`forge build\` in contracts/`);
  const json = JSON.parse(readFileSync(path, "utf8")) as { abi: Abi; bytecode: { object: Hex } };
  return { abi: json.abi, bytecode: json.bytecode.object };
}
