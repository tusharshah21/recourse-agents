import { recourseEscrowAbi } from "@recourse/shared";
import {
  encodeAbiParameters,
  keccak256,
  type Address,
  type Chain,
  type Hex,
  type LocalAccount,
  type PublicClient,
  type TransactionReceipt,
  type Transport,
  type WalletClient,
} from "viem";

export type Wallet = WalletClient<Transport, Chain, LocalAccount>;
export type Reader = PublicClient<Transport, Chain>;

export const Status = { None: 0, Funded: 1, Delivered: 2, Released: 3, Refunded: 4 } as const;
export const Outcome = { Released: 0, RefundedNoDelivery: 1, RefundedRejected: 2 } as const;
export const STATUS_NAME = ["none", "funded", "delivered", "released", "refunded"] as const;

export interface Job {
  buyer: Address;
  deadline: bigint;
  reviewWindow: number;
  seller: Address;
  deliveredAt: bigint;
  feeBps: number;
  status: number;
  token: Address;
  evaluator: Address;
  amount: bigint;
  specHash: Hex;
  responseHash: Hex;
}

/** Same derivation as `RecourseEscrow.jobIdFor`. */
export function jobIdFor(buyer: Address, clientNonce: Hex): Hex {
  return keccak256(encodeAbiParameters([{ type: "address" }, { type: "bytes32" }], [buyer, clientNonce]));
}

export async function readJob(reader: Reader, escrow: Address, jobId: Hex): Promise<Job> {
  return reader.readContract({ address: escrow, abi: recourseEscrowAbi, functionName: "getJob", args: [jobId] });
}

/** Wait for a transaction and fail loudly unless it succeeded (brief 8: every chain call checks its receipt). */
export async function confirm(reader: Reader, hash: Hex, what: string): Promise<TransactionReceipt> {
  const receipt = await reader.waitForTransactionReceipt({ hash });
  if (receipt.status !== "success") throw new Error(`${what} reverted (tx ${hash})`);
  return receipt;
}

/** Call one escrow function as `wallet` and wait for a successful receipt. */
export async function escrowWrite(
  wallet: Wallet,
  reader: Reader,
  escrow: Address,
  call:
    | { functionName: "submitDelivery"; args: readonly [Hex, Hex] }
    | { functionName: "release" | "claimRefund" | "claimPayment"; args: readonly [Hex] }
    | { functionName: "reject"; args: readonly [Hex, Hex] },
): Promise<TransactionReceipt> {
  const hash = await wallet.writeContract({
    address: escrow,
    abi: recourseEscrowAbi,
    functionName: call.functionName,
    args: call.args,
  });
  return confirm(reader, hash, call.functionName);
}
