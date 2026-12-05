# Operations during judging (Dec 6 to 10)

Goal: a judge who opens any link in `docs/LINKS.md` finds it working, and an outside agent that buys a report gets one. Commands run in WSL from the repo root; none of them prints a key.

## Daily check (about 5 minutes, once a day, ideally before 09:00 IST)

1. `curl -s https://recourse-agents.onrender.com/health` answers 200 and shows `"stores":"upstash"`. If it takes about 30 s, the service was asleep: check UptimeRobot (below).
2. `curl -s https://recourse-agents.onrender.com/diligence/preview/shady` returns a JSON score.
3. Open https://dashboard-vvu9-three.vercel.app/agents twice: the second load should take under about 2 s, and the "Chain data as of" time should be within a minute of now.
4. `pnpm testnet:check` lists balances (thresholds below).
5. `pnpm testnet:outside` lists jobs from outside buyers and failed escrow calls from outside addresses. If it finds anything, add it to the "Real revenue log" in `docs/process/BUILD_TRACKER.md` with the HashScan links; for a failed call, read its `error_message` and the transaction on HashScan before changing anything.
6. The HCS ledger topic (https://hashscan.io/testnet/topic/0.0.11732993) has a message from the last hour or so if any job settled; the publisher writes new receipts every 30 minutes.

## Balances and top-ups

| Account | Keep at or above | Why | How to top up |
|---|---|---|---|
| Deployer (0.0.11725088) | 20 HBAR | It funds every top-up and pays for HCS decision messages | Only by hand from an outside wallet; there is no script for this |
| Each agent: buyer, buyer2, Diligence, Prober, Shady, judge | 4 HBAR | A hosted demo run costs an agent up to about 1 HBAR of gas | `pnpm testnet:bootstrap` (dry run lists who is below 4), then `pnpm testnet:bootstrap --execute` sends 5 HBAR to each one below the line |
| Buyer USDC | 0.2 USDC | One demo run spends 0.13 (0.05 report, 0.03 to Shady, refunded, plus margin) | Same bootstrap; it grants USDC from the deployer |
| Buyer2 USDC | 0.05 USDC | The second scammed buyer pays 0.03, refunded | Same bootstrap |
| Diligence USDC | 0.2 USDC | Below this it refuses work (its balance floor) | Same bootstrap; Diligence's own sales also keep it up |
| Scorer on Sepolia (0x9aC0...7d43e9) | 0.005 ETH | It writes `recourse.score`; one write costs about 0.0000001 ETH | `cast send 0x9aC0090B7ded63c93e48645B0016ed1b5D7d43e9 --value 0.005ether --rpc-url $SEPOLIA_RPC_URL --private-key $ENS_OWNER_PRIVATE_KEY` (with `.env` loaded), or from any Sepolia wallet |
| ENS owner on Sepolia (0x5baE...481e) | 0.02 ETH | It owns the names; it only pays to fund the scorer | By hand |

Balances on Dec 5, 07:30 UTC: deployer 54.5 HBAR; agents 3.6 to 6.9 HBAR (buyer 4.4 and buyer2 3.6, so run the bootstrap before the next demo); scorer 0.0200 ETH; ENS owner 0.0300 ETH.

## UptimeRobot

One HTTP monitor on https://recourse-agents.onrender.com/health every 5 minutes (docs/HOSTING.md, step 3). Free Render services sleep after 15 minutes without traffic, so this monitor is what keeps the service awake for judges and for the publisher's 30-minute passes. If UptimeRobot reports it down for more than 10 minutes, open the Render dashboard (next section).

## Pushing redeploys Render (and Vercel)

Since Dec 5, every push to `main` redeploys the hosted agents on Render once CI passes (`autoDeployTrigger: checksPass`, `docs/HOSTING.md` section 2), and Vercel redeploys the dashboard on every push. During judging (after the Dec 6 submission), do not push unless it is a fix for something broken: each push restarts the agents a judge may be buying from, and a red CI run blocks the deploy silently. Push docs-only changes after judging. If a fix is urgent, run the local CI first (all steps), push, watch the GitHub Actions run go green and the Render deploy finish, then follow the steps below.

## If Render restarts or redeploys

Nothing is lost: deliveries and purchase intents are in Upstash, and scores, receipts and jobs are rebuilt from the chain on every start.

1. In the Render logs, wait for `hosted agents up` with `"stores":"upstash"`. If it says `files`, the `UPSTASH_REDIS_REST_URL` or `UPSTASH_REDIS_REST_TOKEN` environment variable is missing: add it back and redeploy.
2. About a minute after start, the publisher runs its first pass (HCS sync and ENS scores). Look for publisher log lines without errors.
3. If the service restarts in a loop with an out-of-memory message (the free plan has 512 MB; a publisher pass peaked at 199 MB locally), set `PUBLISH_MINUTES=0` on Render to turn the publisher off and redeploy. The agents keep selling; run `pnpm testnet:publish --execute` from a laptop once a day instead.
4. If the logs show WRONG_NONCE, something else is sending from Diligence's key at the same time (D-013). Do not run `pnpm testnet:demo` without `--hosted` while the hosted service is up.
5. Run the daily check above.

## If the dashboard (Vercel) breaks

- A building's panel is slow only on its first load (cold start): each panel is its page (`/sybil?page` and so on), which reads the chain on the server. Measured on Dec 5 against a local build: `/sybil?page` took 18 s cold after a quiet spell, then under 0.2 s; the Watchtower panel opened 8.4 s after the click cold, 1.3 to 1.5 s warm (the guide's run included). This is free hosting and caching, not a fault: load the page once and it is fast.

- A 500 on one page can be Hashio or the mirror node timing out (three were seen on Dec 5, R10); the next load after 45 s normally works. If it persists, check the Vercel function logs.
- A config warning on the agents page means an environment variable was lost; `docs/HOSTING.md` step 4 lists them. After changing one, redeploy.

## Secrets

- `pnpm secrets:scan` (gitleaks over the whole history): 101 commits, no leaks found (Dec 5, 07:31 UTC). The pre-commit hook scans every commit.
- The dashboard's client bundle was scanned on Dec 5 (build of 06:38 UTC): no 64-hex-character strings (private keys), no Google API keys, no `NEXT_PUBLIC_` variables. It does contain the names of the environment variables (the config schema), never their values. To repeat after a rebuild: `grep -rEoh "0x[0-9a-fA-F]{64}" apps/dashboard/.next/static | sort -u` must print nothing.
- If a key ever leaks: move its funds to a fresh key (`cast wallet new`), update `.env`, Render and Vercel, and note it in `docs/process/DECISIONS.md`.
