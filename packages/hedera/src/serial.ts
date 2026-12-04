import type { Abi, Account, Chain, DeployContractParameters, Hex, SendTransactionParameters, Transport, WalletClient, WriteContractParameters } from "viem";
import { deployContract, sendTransaction, waitForTransactionReceipt, writeContract } from "viem/actions";

const lanes = new Map<string, Promise<unknown>>();

/**
 * Hedera has no mempool: a transaction whose nonce is ahead of the account's fails at consensus with WRONG_NONCE
 * (and is charged), so viem's nonce pipelining breaks as soon as one account sends two transactions at once (seen on
 * testnet 2026-12-04, D-013). This wallet sends one transaction per account at a time and waits for its receipt
 * before the next. All three entry points are wrapped: walletActions binds writeContract and deployContract to the
 * client they were created on, so overriding sendTransaction alone does not reach them.
 * ponytail: one lane per account per process; two processes sharing a key would still collide (we never do that).
 */
export function serialSends<T extends WalletClient<Transport, Chain, Account>>(wallet: T): T {
  return wallet.extend((base) => {
    const inLane = (send: () => Promise<Hex>): Promise<Hex> => {
      const key = base.account.address.toLowerCase();
      const run = (lanes.get(key) ?? Promise.resolve())
        .catch(() => undefined) // a failed send never blocks the next one
        .then(async () => {
          const hash = await send();
          await waitForTransactionReceipt(base, { hash });
          return hash;
        });
      lanes.set(key, run);
      return run;
    };
    // Same parameters as viem's own actions; viem types them as generics, which an override cannot restate, so the
    // object is cast and callers keep the wallet's full types through T.
    return {
      sendTransaction: (args: SendTransactionParameters<Chain, Account>) => inLane(() => sendTransaction(base, args)),
      writeContract: (args: WriteContractParameters<Abi, string, readonly unknown[], Chain, Account>) => inLane(() => writeContract(base, args)),
      deployContract: (args: DeployContractParameters<Abi, Chain, Account>) => inLane(() => deployContract(base, args)),
    } as never;
  }) as T;
}
