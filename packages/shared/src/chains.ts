import { defineChain, type Chain } from "viem";
import { hederaTestnet, sepolia } from "viem/chains";

/** Hedera testnet (chain 296) with the RPC URL from config. */
export function hederaChain(rpcUrl: string): Chain {
  return { ...hederaTestnet, rpcUrls: { default: { http: [rpcUrl] } } };
}

export function sepoliaChain(rpcUrl: string): Chain {
  return { ...sepolia, rpcUrls: { default: { http: [rpcUrl] } } };
}

/** Tachi on Bitcoin Signet. Contracts cannot hold native BTC; we only ever move ERC-20s there. */
export function tachiChain(rpcUrl: string, chainId: number): Chain {
  return defineChain({
    id: chainId,
    name: "Tachi Signet",
    nativeCurrency: { name: "Bitcoin", symbol: "BTC", decimals: 18 },
    rpcUrls: { default: { http: [rpcUrl] } },
    blockExplorers: { default: { name: "TachiScan", url: "https://signet.tachibtcscan.com" } },
  });
}

/** CAIP-2 network id used in x402 payment requirements. */
export function caip2(chainId: number): `eip155:${number}` {
  return `eip155:${chainId}`;
}
