import { getAddress, type Address } from "viem";

/** Hedera entity id ("0.0.429274") of a long-zero EVM address (HTS token facades, system contracts). */
export function entityIdOf(evm: Address): string | null {
  const hex = getAddress(evm).slice(2);
  if (!/^0{24}/i.test(hex)) return null; // not a long-zero address (an ECDSA alias, for example)
  return `0.0.${BigInt(`0x${hex.slice(24)}`).toString()}`;
}

/** Long-zero EVM address of a Hedera entity id. */
export function evmOfEntityId(id: string): Address {
  const m = /^0\.0\.(\d+)$/.exec(id);
  if (!m) throw new Error(`not a Hedera entity id: ${id}`);
  return getAddress(`0x${BigInt(m[1]!).toString(16).padStart(40, "0")}`);
}
