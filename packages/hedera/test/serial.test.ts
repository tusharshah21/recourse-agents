import { describe, expect, it } from "vitest";
import { createWalletClient, custom, keccak256, nonceManager, parseAbi } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { hederaTestnet } from "viem/chains";
import { serialSends } from "../src/serial";

// Hedera has no mempool: a transaction whose nonce is ahead of the account's fails at consensus (WRONG_NONCE, seen on
// testnet 2026-12-04). So one account must never have two transactions in flight (D-013).
describe("serialSends", () => {
  it("sends one account's transactions one at a time, each after the previous receipt", async () => {
    const events: string[] = [];
    let nonce = 0;
    const transport = custom({
      request: ({ method, params }: { method: string; params: unknown[] }) => {
        switch (method) {
          case "eth_chainId":
            return Promise.resolve("0x128");
          case "eth_getTransactionCount":
            return Promise.resolve(`0x${nonce.toString(16)}`);
          case "eth_blockNumber":
            return Promise.resolve("0x10");
          case "eth_sendRawTransaction": {
            const hash = keccak256(params[0] as `0x${string}`);
            events.push(`send ${hash.slice(0, 8)}`);
            nonce++;
            return Promise.resolve(hash);
          }
          case "eth_getTransactionReceipt": {
            // Pipelined sends would both happen before any receipt is asked for; serialized ones interleave.
            const hash = params[0] as string;
            events.push(`receipt ${hash.slice(0, 8)}`);
            return Promise.resolve({
              transactionHash: hash, blockHash: `0x${"11".repeat(32)}`, blockNumber: "0x10", status: "0x1", logs: [], transactionIndex: "0x0",
              from: `0x${"00".repeat(20)}`, to: null, cumulativeGasUsed: "0x1", gasUsed: "0x1", effectiveGasPrice: "0x1", type: "0x2", logsBloom: `0x${"00".repeat(256)}`, contractAddress: null,
            });
          }
          default:
            return Promise.reject(new Error(`unexpected ${method}`));
        }
      },
    });
    const account = privateKeyToAccount(`0x${"42".repeat(32)}`, { nonceManager });
    const wallet = serialSends(createWalletClient({ chain: hederaTestnet, transport, account, pollingInterval: 5 }));
    const abi = parseAbi(["function ping(uint256 n)"]);
    const fees = { gas: 50_000n, maxFeePerGas: 1n, maxPriorityFeePerGas: 0n } as const;
    const to = `0x${"22".repeat(20)}` as const;
    const [a, b] = await Promise.all([
      wallet.writeContract({ address: to, abi, functionName: "ping", args: [1n], ...fees }),
      wallet.writeContract({ address: to, abi, functionName: "ping", args: [2n], ...fees }),
    ]);
    expect(events).toEqual([`send ${a.slice(0, 8)}`, `receipt ${a.slice(0, 8)}`, `send ${b.slice(0, 8)}`, `receipt ${b.slice(0, 8)}`]);
  });
});
