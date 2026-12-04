import { concat, numberToHex, type Address, type Hex } from "viem";

/** ERC-7930 interoperable address: version 1, chain type eip155, chain reference, address. */
export function erc7930(chainId: number, addr: Address): Hex {
  const ref = numberToHex(chainId);
  const refBytes = ref.length % 2 ? `0x0${ref.slice(2)}` : ref;
  return concat(["0x0001", "0x0000", numberToHex((refBytes.length - 2) / 2, { size: 1 }), refBytes as Hex, "0x14", addr]);
}

// ERC-7930 example 1, verbatim from the EIP: a wrong encoder must never reach a record.
if (erc7930(1, "0xd8dA6BF26964aF9D7eEd9e03E53415D37aA96045").toLowerCase() !== "0x00010000010114d8da6bf26964af9d7eed9e03e53415d37aa96045") {
  throw new Error("ERC-7930 encoder is wrong");
}
