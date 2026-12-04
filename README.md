# Recourse

**Chargebacks and credit scores for AI agents.** Pay-on-delivery escrow for agent-to-agent payments, where every settled job leaves an onchain receipt, and reputation is computed only from those receipts.

Built for ETHGlobal Agentic Markets (Dec 3 to 10, 2026). Primary chain: Hedera testnet. Identity: ENS on Sepolia. Second deployment: Tachi on Bitcoin Signet.

This README is being written as the build progresses; `docs/BUILD_TRACKER.md` has the current status.

## Verify the ENS names (Sepolia, ENSv2)

`recourse-agents.eth` and its owned agent subnames `diligence`, `prober`, `judge` and `shady` (demo adversary) are registered in ENSv2 on Sepolia and show up in the official ENS tools. No wallet needed:

- ENS app: https://sepolia.app.ens.domains/recourse-agents.eth and https://sepolia.app.ens.domains/diligence.recourse-agents.eth (addresses on Ethereum and Hedera, the ERC-8004 agent card from ENSIP-25, and the agent records)
- ENS explorer: https://sepolia.explorer.ens.domains/recourse-agents.eth (ENSv2, owned resolver, 4 subnames, history) and https://sepolia.explorer.ens.domains/diligence.recourse-agents.eth/roles (**Enhanced Access Control**: the scorer `0x9ac0...43e9` may set only the text records `recourse.score` and `recourse.updated`; the owner holds everything else)

![diligence.recourse-agents.eth in the ENS app](docs/img/ens-app-diligence.png)

Records on each subname: the agent's address (Ethereum, coin type 60, and Hedera testnet, ENSIP-11 coin type for chain 296), `agent-context` (role, chain, escrow, token, demo-adversary flag), `agent-endpoint[web]` (the hosted agent), `payment-preference` (ENSIP-31 data record, an ERC-7930 address on Hedera testnet), and `agent-registration[0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e][<agentId>]` = "1" (ENSIP-25: the agent's ERC-8004 identity on Hedera testnet). `recourse.updated` is written by the scorer's own key.

From the command line (Foundry, any Sepolia RPC):

```sh
cast resolve-name diligence.recourse-agents.eth --rpc-url https://ethereum-sepolia-rpc.publicnode.com
# 0x511Fde877b4A133b976F9AF9cB5cF2c9960dF47B (Diligence's wallet)
```

viem's `getEnsAddress` and `getEnsText` on Sepolia resolve them with no extra settings. All transactions are listed in `docs/BUILD_TRACKER.md` ("ENS on Sepolia"). An earlier registration in another ENSv2 test deployment (r2) is superseded (D-020).

![The scorer's narrow grant in the ENS explorer](docs/img/ens-explorer-diligence-roles.png)

## Hackathon disclosure

Research and planning documents (docs/pre-event/) were prepared before kickoff. An earlier prototype repository (github.com/tusharshah21/recourse, archived) is not part of this submission. All code in this repository was written after kickoff on Dec 3, 2026, 17:00 UTC.

One precision about those documents: a few design notes in them (decisions D-030 to D-035 and some sections of SCORE.md and API.md) were written on the evening of Dec 3, after kickoff, while working on the archived prototype. They are prose, not code. `docs/pre-event/README.md` lists exactly which parts and when.
