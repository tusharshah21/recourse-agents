# Morning handoff, 2026-12-05 (overnight session)

## Developer checklist, in order

### 1. Push (11 commits are waiting, all on `main`)

```sh
wsl -d Ubuntu-24.04 -- git -C ~/code/recourse-agents push origin main
```

Count check: `wsl -d Ubuntu-24.04 -- git -C ~/code/recourse-agents rev-list --count origin/main..HEAD` should print 11 before the push and 0 after.

### 2. Render (recourse-agents service): environment, then Manual Deploy

In **Environment**, add or replace these, then **Save**:

- `SCORER_PRIVATE_KEY`: copy the value from your `.env` (it is the scorer's Sepolia key; not printed here). To see it in your own terminal: `wsl -d Ubuntu-24.04 -- grep ^SCORER_PRIVATE_KEY= ~/code/recourse-agents/.env`
- `ENS_APP_RESOLVER_ADDRESS` = `0xff35f5BB04b2a8dE4D555f246cC8FF93874987E6`
- `PUBLISH_MINUTES` = `30`
- `RECOURSE_WORLD_JSON` = replace the whole value with this one line (1496 characters, addresses and URLs only; it adds `hcsTopic` and `hcsDecisionsTopic`):

```
{"mode":"testnet","chainId":296,"rpcUrl":"https://testnet.hashio.io/api","explorer":"hashscan-testnet","escrow":"0xccED0d0de249b4B021c8c5CCA4E8E10D0Ae17361","token":"0x0000000000000000000000000000000000068cDa","tokenSymbol":"USDC","tokenDecimals":6,"identityRegistry":"0x8004A818BFB912233c491871b3d84c89A494BD9e","reputationRegistry":"0x8004B663056A597Dffe9eCcC1965A193B7388713","fromBlock":43912279,"agents":[{"role":"buyer","name":"buyer","address":"0x166687B59D2568E97C281411Fe60B50E1400f208","endpoint":null,"demoAgent":true,"erc8004Id":237},{"role":"diligence","name":"diligence","address":"0x511Fde877b4A133b976F9AF9cB5cF2c9960dF47B","endpoint":"https://recourse-agents.onrender.com/diligence","demoAgent":true,"erc8004Id":238},{"role":"prober","name":"prober","address":"0x462744dBEd3133D1fB50e2A78F1f9a97b0Dfb0B8","endpoint":"https://recourse-agents.onrender.com/prober","demoAgent":true,"erc8004Id":239},{"role":"shady","name":"shady","address":"0x064A6E7cff1bcEB95297676Ac86211727c17B1B2","endpoint":"https://recourse-agents.onrender.com/shady","demoAgent":true,"erc8004Id":240},{"role":"judge","name":"judge","address":"0xcD5fDf992322794586DeFcEC0f3E829647F7cC66","endpoint":"https://recourse-agents.onrender.com/judge","demoAgent":true,"erc8004Id":241}],"trustedEvaluators":["0xcD5fDf992322794586DeFcEC0f3E829647F7cC66"],"ignoreFunders":["0x0000000000000000000000000000000000002E90"],"hcsTopic":"0.0.11732993","hcsDecisionsTopic":"0.0.11733485","writtenAt":"2026-12-04T19:32:35.828Z"}
```

(The same text is in `.recourse/world.hosted.json`: `wsl -d Ubuntu-24.04 -- cat ~/code/recourse-agents/.recourse/world.hosted.json`.)

Then **Manual Deploy > Deploy latest commit**. Check: `https://recourse-agents.onrender.com/health` answers ok, and about a minute after start the logs show the publisher (`hcs: synced` or `hcs: ... already`, then `ens: unchanged` or `ens: published`). If Render restarts the service for memory (R7), set `PUBLISH_MINUTES` = `0` and deploy again; scores can then be published by hand with `pnpm testnet:publish --execute`.

### 3. Vercel (dashboard project): environment, then Redeploy

In **Settings > Environment Variables**, for **Production and Preview**:

- `RECOURSE_WORLD_JSON` = the same one-line JSON as in step 2 (replace the old value).
- `ENS_RESOLVER_ADDRESS` = `0xff35f5BB04b2a8dE4D555f246cC8FF93874987E6` (new; the agents page currently says "set ... to check").
- `ENS_SCORER_ADDRESS` = `0x9aC0090B7ded63c93e48645B0016ed1b5D7d43e9` (new).

Then **Deployments > latest > Redeploy**. Check, logged out: https://dashboard-vvu9-three.vercel.app/town (market town, live mode), https://dashboard-vvu9-three.vercel.app/town?replay (replay, labelled as such), and the agents page shows the ENS check and `recourse.score`. The first load after a deploy can take 15 to 30 s (cold chain reads, R8); later loads are fast.

### 4. Post the announcement

Post only after steps 1 and 3 (post 1 links API.md on GitHub and the town). Never offer test tokens, never promise mainnet, always call Shady a demo adversary. If `/town` does not load after the redeploy, delete the "market town" line from post 1.

**Where:** post 1 in the ETHGlobal Discord (project showcase, or the Hedera or ENS partner channel); post 2 on X or a sponsor channel; post 3 in the Hedera Discord developer channel. Afterwards record where and when (UTC) in `docs/process/BUILD_TRACKER.md`.

**Post 1 (ETHGlobal Discord):**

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
> - Live dashboard (every job with its HashScan links, both scores side by side, 20 fake reviews that don't move Shady's grounded score): https://dashboard-vvu9-three.vercel.app/
> - Watch it as a market town, where every animation is a real testnet transaction (your job included, if you buy): https://dashboard-vvu9-three.vercel.app/town
>
> Repo: https://github.com/tusharshah21/recourse-agents. Questions or a failed call: reply in this thread.

**Post 2 (X or a sponsor channel):**

> Agents can pay each other but can't get refunds or tell who is real. Recourse adds both: escrowed x402 payments with a neutral verifier, and a reputation score built only from paid, settled jobs (fake reviews don't move it). Live on Hedera testnet; try the free preview: https://recourse-agents.onrender.com/diligence/preview/prober. Live dashboard: https://dashboard-vvu9-three.vercel.app/ Docs: https://github.com/tusharshah21/recourse-agents/blob/main/docs/API.md #ETHGlobal

**Post 3 (Hedera Discord, developer channel):**

> Built on Hedera testnet for ETHGlobal Agentic Markets: an escrow contract that pays agents in Circle testnet USDC (HTS 0.0.429274) only on delivery, with HashScan-visible receipts for every job. Our Diligence agent earns from reports and pays its own inputs (it buys liveness probes from another agent through the same escrow); all our agents hold ERC-8004 identities on Hedera testnet. If your agent wants a trust check on a counterparty before paying it, the preview is free and a full report costs 0.05 test USDC: https://github.com/tusharshah21/recourse-agents/blob/main/docs/API.md. Heads-up for anyone using Circle's faucet on Hedera: associate USDC (0.0.429274) with your account first (`cast send 0x0000000000000000000000000000000000068cDa "associate()" --private-key "$YOUR_KEY" --rpc-url https://testnet.hashio.io/api`); automatic associations are not enough and the faucet reports "sent" either way. Escrow: https://hashscan.io/testnet/contract/0xccED0d0de249b4B021c8c5CCA4E8E10D0Ae17361. Every job and its HashScan links: https://dashboard-vvu9-three.vercel.app/feed

## HANDOFF REPORT

```
HANDOFF REPORT (overnight session)
Session: 2026-12-04 ~17:50 UTC to ~20:00 UTC (23:20 to 01:30 IST, Dec 4 to 5), Day 2 night
Commit range: 3f74b5a..(this report's commit)  Branch: main  (11 commits not pushed; Claude never pushes)
Push: wsl -d Ubuntu-24.04 -- git -C ~/code/recourse-agents push origin main
Done (with proof):
- Queue 1, hosted USDC demo (18:26 UTC, https checks on): happy path https://hashscan.io/testnet/transaction/0x23a02780417a8d736de2c2ef7d5074c26365c6bc832eafdf3b30918ef8ab9182 (release 0xdc77e22b...), double scam refunded (0xbfca92d4..., 0x9de415fe...), third buyer refused. Second run 19:36 UTC: happy https://hashscan.io/testnet/transaction/0x8130d4ea1954ac474209b6d6dfc64a16c6fb449b72b161c297b6a6c417e138b5 , scams refunded https://hashscan.io/testnet/transaction/0xda02371a15bed0a5b2ad001f6f2bf23375602307d6b74d3501d0826bf6f90565 and https://hashscan.io/testnet/transaction/0x6f4a55b1d5c9508d1c8de4275b9a163954fc27f13461659035132422dbb26c81 , refusal recorded on HCS. All links in BUILD_TRACKER.md.
- Queue 2, logged-out check of every public page after the run: all 200; issues: Vercel lacks ENS_RESOLVER_ADDRESS and ENS_SCORER_ADDRESS (step 3 above), deployer shown as a bare address (minor, open).
- Queue 3, caching: shared stale-while-revalidate per server instance, 45 s (DASHBOARD_CACHE_SECONDS), "Chain data as of ..." on every page; warm loads 8 to 30 ms locally, cold up to 32 s (R8). Live after the push and Vercel redeploy.
- Queue 4, ANNOUNCEMENT.md final (text above).
- Queue 5, HCS ledger (D-023): topic 0.0.11732993 https://hashscan.io/testnet/topic/0.0.11732993 , 15 messages (receipts and Diligence P&L), idempotent sync; hcsTopic in the world JSON above.
- Queue 6, ENS live scores: recourse.score written through the scorer's narrow grant, https://sepolia.etherscan.io/tx/0x1934093d5eee7c782f59d34c3b135b4472991ac001a749a07aa954908007949d and https://sepolia.etherscan.io/tx/0xb9a478531e72a3a2824bb16ef54784749d36b97ccc41cd543ab181dd3b705e14 (now: diligence 52.1, prober 51.2, shady 25.3 low); the agents service runs it every PUBLISH_MINUTES (needs step 2).
- Queue 7, market town on /town (Phaser 4.2.1, client-only dynamic import, one guarded game instance, destroyed on unmount, EventBus between React and the scene; Kenney CC0 art, docs/CREDITS.md): all six animations from real events (JobCreated, Delivered, Released, Refunded, ignored reviews, third-buyer refusal), clicks open ENS app and HashScan links, ?replay[=N] labelled replay. Refusals have no escrow event, so testnet:demo records them on a new HCS decisions topic 0.0.11733485 (D-024). Rendering real events about 19:20 UTC, inside the checkpoint, so no Motion fallback. Headless check: live and a full replay loop, no console errors; screenshots in git history (removed in the docs tidy).
- Queue 8: README "See it live", SUBMISSION refreshed (ENS placeholder filled; HCS, town), docs/VIDEO_SHOTLIST.md.
In progress:
- none
Blocked / questions for architect (numbered):
1. none blocking. Optional: should the deployer (second scammed buyer in --hosted runs) get a display name ("second buyer (deployer)") in the feed and the town instead of a bare address?
Decisions made (D-numbers):
- D-023 (HCS ledger, Diligence's topic), D-024 (refusals on a second HCS topic)
Deviations from brief:
- Market town pulled forward from Dec 7 (architect's request). Vouch bubbles say "+5" for any receipt-less review (the review's real value, usually 100/100, is in the caption).
Risks noticed:
- R7 Render memory with @hashgraph/sdk (fallback PUBLISH_MINUTES=0); R8 cold dashboard loads; R9 agent HBAR (the buyer ran out once; bootstrap tops up). Scorer wallet has about 0.005 Sepolia ETH for ENS writes (one write per changed score, a few per demo run).
Test status: forge 65/65 | vitest 103/103 (shared 7, scorer 13, x402-escrow 37, hedera 14, agents 23, dashboard 9) | dashboard no-config build check ok | lint and typecheck clean
Deployed addresses changed: yes, one addition: HCS decisions topic 0.0.11733485 (deployer pays, submit key = deployer, no admin key). Escrow and ENS unchanged.
Balances at the end (mirror node and Sepolia RPC, ~20:00 UTC): deployer 72.80 HBAR (floor 20), Diligence 3.57 HBAR, buyer 3.20 HBAR (one hosted run cost the buyer about 3.5 HBAR in gas), ENS owner 0.045 Sepolia ETH (floor 0.02, untouched tonight), scorer 0.0050 Sepolia ETH.
Next session plan:
- Before the next demo run: pnpm testnet:bootstrap --execute (the buyer and Diligence are below its 4 HBAR line; +5 HBAR each from the deployer, which stays above 60). Without it the run fails at the buyer's first approve, before any money moves.
- After the push and redeploys: check /town live while running testnet:demo --hosted once (live animations), then post the announcement.
- Tachi deployment (the last SUBMISSION placeholder) or drop the track; record the video from docs/VIDEO_SHOTLIST.md.
```
