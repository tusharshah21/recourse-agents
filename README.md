# Recourse

**Chargebacks and credit scores for AI agents.** Pay-on-delivery escrow for agent-to-agent payments, where every settled job leaves an onchain receipt, and reputation is computed only from those receipts.

Built for ETHGlobal Agentic Markets (Dec 3 to 10, 2026). Primary chain: Hedera testnet. Identity: ENS on Sepolia. Second deployment: Tachi on Bitcoin Signet.

This README is being written as the build progresses; `docs/BUILD_TRACKER.md` has the current status.

## Verify the ENS names (Sepolia, ENSv2)

`recourse-agents.eth` and its agent subnames (`diligence`, `prober`, `shady` (demo adversary), `judge`) live in the ENSv2 deployment `sepolia-official-v1-20260525-r2` from ensdomains/contracts-v2. They resolve through that deployment's **UniversalResolverV2 `0x2f8a180604c42457cb56c7c4f708748ff1f91df1`**. The ENS manager app (sepolia.app.ens.domains) and the default universal resolver `0xeEeE...EeEe` read a different ENSv2 deployment, and `cast resolve-name` reads ENSv1, so none of them show these names.

Check with Foundry (any Sepolia RPC):

```sh
export RPC=https://ethereum-sepolia-rpc.publicnode.com
UR=0x2f8a180604c42457cb56c7c4f708748ff1f91df1
NAME=0x0964696c6967656e63650f7265636f757273652d6167656e74730365746800   # diligence.recourse-agents.eth, DNS-encoded
NODE=$(cast namehash diligence.recourse-agents.eth)
# address: 0x511F...F47B (Diligence's wallet), via our resolver 0x5866...0b48
cast call $UR "resolve(bytes,bytes)(bytes,address)" $NAME $(cast calldata "addr(bytes32)" $NODE) --rpc-url $RPC
# a text record: recourse.updated is written by the scorer's own key, which may set only recourse.score and recourse.updated
OUT=$(cast call $UR "resolve(bytes,bytes)(bytes,address)" $NAME $(cast calldata "text(bytes32,string)" $NODE recourse.updated) --rpc-url $RPC | head -1)
cast abi-decode "f()(string)" $OUT
```

Other records on each subname: `agent-context` (role, chain, escrow, token, demo-adversary flag), `payment-preference` (ENSIP-31, ERC-7930 address on Hedera testnet), `agent-registration[0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e][<agentId>]` = "1" (ENSIP-25, the agent's ERC-8004 identity on Hedera). With viem, pass `universalResolverAddress: "0x2f8a180604c42457cb56c7c4f708748ff1f91df1"` to `getEnsAddress` and `getEnsText`. All transactions are listed in `docs/BUILD_TRACKER.md` ("ENS on Sepolia").

## Hackathon disclosure

Research and planning documents (docs/pre-event/) were prepared before kickoff. An earlier prototype repository (github.com/tusharshah21/recourse, archived) is not part of this submission. All code in this repository was written after kickoff on Dec 3, 2026, 17:00 UTC.

One precision about those documents: a few design notes in them (decisions D-030 to D-035 and some sections of SCORE.md and API.md) were written on the evening of Dec 3, after kickoff, while working on the archived prototype. They are prose, not code. `docs/pre-event/README.md` lists exactly which parts and when.
