# Hosting at $0 (D-008)

Three free accounts, all created by the developer (Claude never signs up for anything). Do them in this order. Never paste a key or token into a chat; copy it straight from `.env` or the provider's page into the other provider's form.

Before you start: the Hedera bootstrap must have run with USDC (`pnpm testnet:bootstrap --execute`), so `.recourse/world.testnet.json` exists and its `ignoreFunders` holds the faucet sender.

## 1. Upstash Redis (stores for deliveries and purchase intents)

1. Open https://console.upstash.com and sign up (GitHub or email). Free plan; no card needed.
2. Click **Create Database**. Name: `recourse-agents`. Type: **Regional**. Region: **US West (Oregon), us-west-2**, or the closest US West region offered (the Render service runs in Oregon). Leave **Eviction** off, so records are never dropped.
3. Open the database, find the **REST API** section, and keep the page open. You need two values: `UPSTASH_REDIS_REST_URL` and `UPSTASH_REDIS_REST_TOKEN` (the read-write token, not the read-only one).
4. Note the free plan's limits shown on the page and tell the architect if they look tight.

## 2. Render (the agents service)

1. Open https://dashboard.render.com and sign up with GitHub. When GitHub asks which repositories Render may see, choose **Only select repositories** and pick `recourse-agents`.
2. Click **New** > **Blueprint**, pick the `recourse-agents` repository, branch `main`. Render reads `render.yaml` and shows one free web service, `recourse-agents`.
3. Render asks for the values marked `sync: false`. Fill them:
   - `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN`: from step 1.3.
   - `DILIGENCE_PRIVATE_KEY`, `PROBER_PRIVATE_KEY`, `SHADY_PRIVATE_KEY`, `JUDGE_PRIVATE_KEY`: copy each from `.env` (WSL: `grep ^DILIGENCE_PRIVATE_KEY= ~/code/recourse-agents/.env`, and so on). Do not add the deployer, buyer or ENS keys: the service does not need them.
   - `RECOURSE_WORLD_JSON`: the whole contents of `.recourse/world.testnet.json` (WSL: `cat ~/code/recourse-agents/.recourse/world.testnet.json`). It holds addresses only.
   - `AGENTS_PUBLIC_URL`: `https://recourse-agents.onrender.com` (if Render gives the service a different URL, use that one and update it in step 5).
4. Click **Apply**. The first build takes a few minutes.
5. When it is live, open `https://<your-service>.onrender.com/health`: it must answer `{"ok":true}`. If the service URL differs from what you entered for `AGENTS_PUBLIC_URL`, fix that variable under **Environment** and click **Manual Deploy** > **Deploy latest commit**.
6. Put the same URL in your local `.env` as `AGENTS_PUBLIC_URL=...` and run `pnpm testnet:bootstrap --execute` once more: with the escrow and agents already in place it only tops up what is missing and rewrites the world file with the public endpoints. Then paste the new `world.testnet.json` into `RECOURSE_WORLD_JSON` on Render if it changed.

Deploys are manual (`autoDeploy: false`): after pushing, click **Manual Deploy** when you want the hosted service updated.

## 3. UptimeRobot (keeps the free service awake)

1. Open https://uptimerobot.com and sign up for the free plan.
2. Click **New monitor**. Type: **HTTP(s)**. URL: `https://<your-service>.onrender.com/health`. Interval: **5 minutes**.
3. Save. Free Render services sleep after 15 minutes without traffic; a ping every 5 minutes keeps it awake.

## 4. Vercel (dashboard, later)

The dashboard is not built yet. When it is, the steps are: sign up at https://vercel.com with GitHub (Hobby plan, free), import `recourse-agents`, set the root directory to `apps/dashboard`, and add `RECOURSE_WORLD_JSON` with the same JSON as on Render. Exact steps will be added here with the dashboard.

## After setup, tell the architect

- The service URL and the `/health` answer.
- The Upstash region and the plan limits you saw.
