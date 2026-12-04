// Reads what the score needs from chain: receipts (with each job's evaluator), ERC-8004 feedback, first funders.
import { mockIdentityRegistryAbi, mockReputationRegistryAbi, recourseEscrowAbi } from "@recourse/shared";
import { erc20Abi, getAddress, type Address, type Chain, type Hex, type PublicClient, type Transport } from "viem";
import type { FeedbackRow, ReceiptRow } from "./score";

export type Reader = PublicClient<Transport, Chain>;

export interface ChainSource {
  reader: Reader;
  escrow: Address;
  token: Address;
  identityRegistry: Address;
  reputationRegistry: Address;
  fromBlock: bigint;
  /** Hedera's JSON-RPC relay caps eth_getLogs ranges; anvil does not. */
  logChunk?: bigint;
}

/** First sender of the payment token to each address (escrow payouts and unknowns excluded). */
export type FunderLookup = (addresses: Address[]) => Promise<Map<Address, Address | null>>;

export interface ChainData {
  receipts: ReceiptRow[];
  feedback: FeedbackRow[];
  head: bigint;
}

async function chunked<T>(from: bigint, to: bigint, chunk: bigint | undefined, get: (a: bigint, b: bigint) => Promise<T[]>): Promise<T[]> {
  if (!chunk) return get(from, to);
  const out: T[] = [];
  for (let a = from; a <= to; a += chunk) out.push(...(await get(a, a + chunk - 1n > to ? to : a + chunk - 1n)));
  return out;
}

export async function readChain(src: ChainSource): Promise<ChainData> {
  const { reader } = src;
  const head = await reader.getBlockNumber({ cacheTime: 0 }); // viem caches the head for 4 s by default
  const range = <T>(get: (a: bigint, b: bigint) => Promise<T[]>) => chunked(src.fromBlock, head, src.logChunk, get);

  const [created, allReceipts, feedback] = await Promise.all([
    range((fromBlock, toBlock) => reader.getContractEvents({ address: src.escrow, abi: recourseEscrowAbi, eventName: "JobCreated", fromBlock, toBlock })),
    range((fromBlock, toBlock) => reader.getContractEvents({ address: src.escrow, abi: recourseEscrowAbi, eventName: "Receipt", fromBlock, toBlock })),
    range((fromBlock, toBlock) =>
      reader.getContractEvents({ address: src.reputationRegistry, abi: mockReputationRegistryAbi, eventName: "NewFeedback", fromBlock, toBlock }),
    ),
  ]);

  // Only receipts paid in the scorer's token count (D-012): the escrow takes any ERC-20, and a token someone mints
  // for free would make faked receipts cost nothing.
  const receipts = allReceipts.filter((l) => getAddress(l.args.token!) === getAddress(src.token));
  const evaluator = new Map<Hex, Address>(created.map((l) => [l.args.jobId!, l.args.evaluator!]));
  const times = new Map<bigint, number>();
  await Promise.all(
    [...new Set(receipts.map((l) => l.blockNumber))].map(async (b) => times.set(b, Number((await reader.getBlock({ blockNumber: b })).timestamp))),
  );

  const wallets = new Map<bigint, Address | null>();
  for (const id of new Set(feedback.map((l) => l.args.agentId!))) {
    // ERC-8004 v2.0.0: the agentWallet metadata is the raw 20-byte address (D-011). An unknown id reverts: no wallet.
    const w = await reader
      .readContract({ address: src.identityRegistry, abi: mockIdentityRegistryAbi, functionName: "getMetadata", args: [id, "agentWallet"] })
      .catch(() => null);
    wallets.set(id, w && w.length === 42 && w !== "0x0000000000000000000000000000000000000000" ? getAddress(w) : null);
  }

  return {
    head,
    receipts: receipts.map((l) => ({
      jobId: l.args.jobId!,
      buyer: getAddress(l.args.buyer!),
      seller: getAddress(l.args.seller!),
      evaluator: getAddress(evaluator.get(l.args.jobId!) ?? "0x0000000000000000000000000000000000000000"),
      amount: l.args.amount!,
      fee: l.args.fee!,
      outcome: l.args.outcome!,
      at: times.get(l.blockNumber)!,
    })),
    feedback: feedback.flatMap((l, i) => {
      const agent = wallets.get(l.args.agentId!);
      if (!agent) return [];
      const value = Number(l.args.value!) / 10 ** l.args.valueDecimals!;
      return [{ agent, client: getAddress(l.args.clientAddress!), value, tag1: l.args.tag1!, tag2: l.args.tag2!, order: Number(l.blockNumber) * 1e6 + (l.logIndex ?? i) }];
    }),
  };
}

export interface JobStep {
  tx: Hex;
  block: bigint;
}
export interface JobView {
  jobId: Hex;
  buyer: Address;
  seller: Address;
  token: Address;
  amount: bigint;
  evaluator: Address;
  created: JobStep;
  delivered: JobStep | null;
  rejected: JobStep | null;
  settled: (JobStep & { outcome: number; fee: bigint }) | null;
}

/** Every job in any token, with the transactions that moved it (the dashboard's live feed), newest first. */
export async function readJobs(src: ChainSource): Promise<JobView[]> {
  const { reader } = src;
  const head = await reader.getBlockNumber({ cacheTime: 0 });
  const events = <N extends "JobCreated" | "Delivered" | "Rejected" | "Receipt">(eventName: N) =>
    chunked(src.fromBlock, head, src.logChunk, (fromBlock, toBlock) => reader.getContractEvents({ address: src.escrow, abi: recourseEscrowAbi, eventName, fromBlock, toBlock }));
  const [created, delivered, rejected, receipts] = await Promise.all([events("JobCreated"), events("Delivered"), events("Rejected"), events("Receipt")]);
  const step = (l: { transactionHash: Hex; blockNumber: bigint }): JobStep => ({ tx: l.transactionHash, block: l.blockNumber });
  const byJob = <T extends { args: { jobId?: Hex } }>(logs: T[]) => new Map(logs.map((l) => [l.args.jobId!, l]));
  const [d, x, s] = [byJob(delivered), byJob(rejected), byJob(receipts)];
  return created
    .map((c): JobView => {
      const id = c.args.jobId!;
      const r = s.get(id);
      return {
        jobId: id,
        buyer: getAddress(c.args.buyer!),
        seller: getAddress(c.args.seller!),
        token: getAddress(c.args.token!),
        amount: c.args.amount!,
        evaluator: getAddress(c.args.evaluator!),
        created: step(c),
        delivered: d.has(id) ? step(d.get(id)!) : null,
        rejected: x.has(id) ? step(x.get(id)!) : null,
        settled: r ? { ...step(r), outcome: r.args.outcome!, fee: r.args.fee! } : null,
      };
    })
    .reverse();
}

/** First funders from Transfer logs (local chains; on Hedera the faucet's CRYPTOTRANSFERs are not EVM logs). */
export function logFunders(src: ChainSource, fromBlock = 0n): FunderLookup {
  return async (addresses) => {
    const head = await src.reader.getBlockNumber({ cacheTime: 0 }); // viem caches the head for 4 s by default
    const logs = await chunked(fromBlock, head, src.logChunk, (a, b) =>
      src.reader.getContractEvents({ address: src.token, abi: erc20Abi, eventName: "Transfer", fromBlock: a, toBlock: b }),
    );
    const want = new Set(addresses.map((a) => getAddress(a)));
    const out = new Map<Address, Address | null>([...want].map((a) => [a, null]));
    for (const l of logs) {
      const to = getAddress(l.args.to!);
      const from = getAddress(l.args.from!);
      if (want.has(to) && out.get(to) === null && from !== getAddress(src.escrow)) out.set(to, from);
    }
    return out;
  };
}
