// Copy-paste client for any Recourse seller (PE-D-029). Needs nothing but viem. `pnpm demo:local` runs it as an
// outside buyer on every run, so it cannot drift from the server. See docs/API.md for the same flow with curl.
import { erc20Abi, getAddress, keccak256, parseAbi, stringToBytes, toHex, type Account, type Chain, type Hex, type PublicClient, type Transport, type WalletClient } from "viem";

const escrowAbi = parseAbi([
  "function createJob(address seller, address token, uint128 amount, bytes32 specHash, uint64 deadline, uint32 reviewWindow, address evaluator, bytes32 clientNonce) returns (bytes32)",
  "function jobIdFor(address buyer, bytes32 clientNonce) pure returns (bytes32)",
  "function getJob(bytes32 jobId) view returns ((address buyer, uint64 deadline, uint32 reviewWindow, address seller, uint64 deliveredAt, uint16 feeBps, uint8 status, address token, address evaluator, uint128 amount, bytes32 specHash, bytes32 responseHash))",
  "function release(bytes32 jobId)",
]);

interface Terms {
  scheme: string;
  chainId: number;
  escrow: Hex;
  token: Hex;
  amount: string;
  seller: Hex;
  evaluator: Hex;
  deadlineSeconds: number;
  reviewWindowSeconds: number;
  resource: string;
  spec: Record<string, unknown>;
  specHash: Hex;
}

/** JSON with keys sorted at every level: the spec hash is keccak256 of this. */
const canonical = (v: unknown): string =>
  v === null || typeof v !== "object"
    ? JSON.stringify(v)
    : Array.isArray(v)
      ? `[${v.map(canonical).join(",")}]`
      : `{${Object.keys(v).sort().map((k) => `${JSON.stringify(k)}:${canonical((v as Record<string, unknown>)[k])}`).join(",")}}`;

export async function buyReport(
  url: string,
  wallet: WalletClient<Transport, Chain, Account>,
  reader: PublicClient<Transport, Chain>,
  opts: { maxAmount: bigint; escrow?: Hex; evaluator?: Hex },
) {
  // 1. Ask, get 402 with the escrow terms, and check them before paying anything.
  const quote = await fetch(url);
  if (quote.status !== 402) throw new Error(`expected 402, got ${quote.status}`);
  const t = ((await quote.json()) as { accepts: Terms[] }).accepts.find((a) => a.scheme === "escrow");
  if (!t) throw new Error("no escrow terms offered");
  const amount = BigInt(t.amount);
  if (amount > opts.maxAmount) throw new Error(`price ${amount} is over your cap ${opts.maxAmount}`);
  if (t.chainId !== reader.chain.id) throw new Error(`terms are for chain ${t.chainId}`);
  if (opts.escrow && getAddress(opts.escrow) !== getAddress(t.escrow)) throw new Error("unexpected escrow contract");
  if (opts.evaluator && getAddress(opts.evaluator) !== getAddress(t.evaluator)) throw new Error("unexpected evaluator");
  const s = t.spec;
  if (s.resource !== url || s.amount !== t.amount || getAddress(s.seller as Hex) !== getAddress(t.seller) || getAddress(s.token as Hex) !== getAddress(t.token)) {
    throw new Error("the spec does not match the terms");
  }
  if (keccak256(stringToBytes(canonical(s))) !== t.specHash.toLowerCase()) throw new Error("specHash does not hash the spec");

  // 2. Fund the job. Keep the nonce: retrying with the same nonce can never create a second payment.
  const confirm = async (hash: Hex, what: string) => {
    const r = await reader.waitForTransactionReceipt({ hash });
    if (r.status !== "success") throw new Error(`${what} reverted: ${hash}`);
  };
  const clientNonce = toHex(crypto.getRandomValues(new Uint8Array(32)));
  const jobId = await reader.readContract({ address: t.escrow, abi: escrowAbi, functionName: "jobIdFor", args: [wallet.account.address, clientNonce] });
  await confirm(await wallet.writeContract({ address: t.token, abi: erc20Abi, functionName: "approve", args: [t.escrow, amount] }), "approve");
  const deadline = (await reader.getBlock()).timestamp + BigInt(t.deadlineSeconds);
  const createTx = await wallet.writeContract({
    address: t.escrow,
    abi: escrowAbi,
    functionName: "createJob",
    args: [t.seller, t.token, amount, t.specHash, deadline, t.reviewWindowSeconds, t.evaluator, clientNonce],
  });
  await confirm(createTx, "createJob");

  // 3. Prove you are the buyer and collect the response.
  const auth = await wallet.signMessage({ message: `recourse:v1:claim:${jobId.toLowerCase()}` });
  const header = btoa(JSON.stringify({ x402Version: 1, scheme: "escrow", chainId: t.chainId, jobId, txHash: createTx, auth }));
  const res = await fetch(url, { headers: { "X-PAYMENT": header } });
  if (res.status !== 200) throw new Error(`delivery failed with ${res.status}; after the deadline call claimRefund(${jobId})`);
  const body = new Uint8Array(await res.arrayBuffer());

  // 4. The seller committed keccak256(body) onchain before answering. Release only if it matches.
  const job = await reader.readContract({ address: t.escrow, abi: escrowAbi, functionName: "getJob", args: [jobId] });
  const hashMatches = job.responseHash === keccak256(body);
  let releaseTx: Hex | null = null;
  if (hashMatches) {
    JSON.parse(new TextDecoder().decode(body)); // a real buyer also checks the response schema here
    releaseTx = await wallet.writeContract({ address: t.escrow, abi: escrowAbi, functionName: "release", args: [jobId] });
    await confirm(releaseTx, "release");
  }
  return { jobId, createTx, releaseTx, body, hashMatches };
}
