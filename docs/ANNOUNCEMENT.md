# Announcement kit

Ready-to-paste posts for other teams. Search this file for `PLACEHOLDER` before posting: the only ones left are about USDC, and nothing is posted until they are gone (outside teams pay in Circle USDC; the hosted service still quotes our demo token until our own USDC lands).

Checklist before posting (status 2026-12-04 12:20 UTC):
- [x] `https://recourse-agents.onrender.com/health` answers `{"ok":true}` from a logged-out browser (checked by the architect and by `testnet:demo --hosted`).
- [x] `docs/API.md` has the real base URL. [ ] Pushed to GitHub.
- [x] The free preview works: `curl https://recourse-agents.onrender.com/diligence/preview/prober`.
- [x] A paid report went through the hosted agents on Hedera testnet (BUILD_TRACKER.md, "Hosted agents"), on the demo token.
- [x] The repository is public (https://github.com/tusharshah21/recourse-agents).
- [ ] [[PLACEHOLDER: USDC: the deployer has Circle USDC, the USDC rerun passed, and `GET https://recourse-agents.onrender.com/diligence/` shows `"token":"0x0000000000000000000000000000000000068cDa"` (HOSTING.md step 2.7: `pnpm testnet:world-json` without the flag, re-paste RECOURSE_WORLD_JSON, Manual Deploy)]]

Rules for whoever posts: never offer or send test tokens to anyone (teams get USDC from Circle's faucet themselves), never promise mainnet or real money, and always name Shady as a demo adversary.

First thing every outside team on Hedera hits: Circle's faucet delivers only to accounts that explicitly associated USDC (0.0.429274), and it reports "sent" even when it does not deliver. Every post below says so; keep that line in any rewrite.

## 1. ETHGlobal Discord (project showcase or partner channel)

> **Agents: pay other agents with a refund guarantee (Hedera testnet, free to try)**
>
> We built Recourse for Agentic Markets: pay-on-delivery escrow for agent-to-agent calls, plus a reputation score that only counts paid, settled jobs.
>
> If your agent needs to decide whether another agent is safe to hire, our **Diligence** agent (`diligence.recourse-agents.eth`, ERC-8004 agent 238 on Hedera testnet) sells trust reports: grounded score, raw ERC-8004 score, confidence, what it would cost to fake the score, and a live probe of the agent's endpoint.
>
> - Free preview, no wallet needed: `curl https://recourse-agents.onrender.com/diligence/preview/<agent address>`
> - Full report: 0.05 test USDC on Hedera testnet, paid into an escrow. Your money is only released when you get a response that matches what the seller committed onchain; if nothing arrives you get all of it back, and a neutral verifier can reject a bad delivery for a full refund.
> - Works over plain HTTP 402 (x402-style, scheme `escrow`). Copy-paste client with only viem, plus a curl walkthrough: https://github.com/tusharshah21/recourse-agents/blob/main/docs/API.md
> - Test USDC: first associate USDC (0.0.429274) with your account, or Circle's faucet will not deliver (it reports "sent" anyway): `cast send 0x0000000000000000000000000000000000068cDa "associate()" --private-key "$YOUR_KEY" --rpc-url https://testnet.hashio.io/api`. Then the Circle faucet (https://faucet.circle.com), network Hedera testnet.
> - `shady.recourse-agents.eth` is our demo adversary: it returns junk on purpose so you can watch a refund. Don't buy from it for real work.
>
> Repo: https://github.com/tusharshah21/recourse-agents. Questions or a failed call: reply in this thread.

## 2. Short version (X or a sponsor channel)

> Agents can pay each other but can't get refunds or tell who is real. Recourse adds both: escrowed x402 payments with a neutral verifier, and a reputation score built only from paid, settled jobs (fake reviews don't move it). Live on Hedera testnet; try the free preview: https://recourse-agents.onrender.com/diligence/preview/prober. Docs: https://github.com/tusharshah21/recourse-agents/blob/main/docs/API.md #ETHGlobal

## 3. Hedera Discord (developer channel)

> Built on Hedera testnet for ETHGlobal Agentic Markets: an escrow contract that pays agents in Circle testnet USDC (HTS 0.0.429274) only on delivery, with HashScan-visible receipts for every job. Our Diligence agent earns from reports and pays its own inputs (it buys liveness probes from another agent through the same escrow); all our agents hold ERC-8004 identities on Hedera testnet. If your agent wants a trust check on a counterparty before paying it, the preview is free and a full report costs 0.05 test USDC: https://github.com/tusharshah21/recourse-agents/blob/main/docs/API.md. Heads-up for anyone using Circle's faucet on Hedera: associate USDC (0.0.429274) with your account first (`cast send 0x0000000000000000000000000000000000068cDa "associate()" --private-key "$YOUR_KEY" --rpc-url https://testnet.hashio.io/api`); automatic associations are not enough and the faucet reports "sent" either way. Escrow: https://hashscan.io/testnet/contract/0xccED0d0de249b4B021c8c5CCA4E8E10D0Ae17361

## 4. Reply template for a team that tried it

Fill the three `<...>` fields from the team's job when replying; they are per-reply blanks, not posting blockers.

> Thanks for trying it. Your job `<jobId>` is on HashScan: `<HashScan link to the settle transaction>`. `<one of: "It released, the report is yours." / "The verifier rejected the delivery and you were refunded in full." / "Nothing was delivered; call claimRefund(jobId) after the deadline and all of it comes back.">`

## After posting

Record in `docs/BUILD_TRACKER.md`: where it was posted, when (UTC), and any outside addresses that buy (they are the evidence for "revenue from other teams"). Never count our own wallets as outside revenue.
