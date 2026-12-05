# Hosting at $0 (D-008)

Three free accounts, all created by the developer (Claude never signs up for anything). Do them in this order. Never paste a key or token into a chat; copy it straight from `.env` or the provider's page into the other provider's form.

Before you start: `.recourse/world.testnet.json` must exist (it does since the Hedera bootstrap on Dec 4). Circle USDC is not needed to host: until it lands, the hosted agents run on the TestUSD demo token (D-012), and switching to USDC later is one re-paste (step 2.7).

Pick the service URL first. Render names a free web service `https://<service-name>.onrender.com`; the blueprint's service name is `recourse-agents`, so expect `https://recourse-agents.onrender.com`. If Render adds a suffix because the name is taken, fix it in step 2.5.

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
   - `AGENTS_PUBLIC_URL`: `https://recourse-agents.onrender.com` (the URL you picked above).
   - `RECOURSE_WORLD_JSON`: first add the same URL to your local `.env` as a line `AGENTS_PUBLIC_URL=https://recourse-agents.onrender.com`, then run `pnpm testnet:world-json --demo-token` in WSL (repo root). It records the hosted endpoints in `.recourse/world.testnet.json` and writes `.recourse/world.hosted.json`; paste that file's whole contents (WSL: `cat ~/code/recourse-agents/.recourse/world.hosted.json`). It holds addresses and URLs only.
4. Click **Apply**. The first build takes a few minutes.
5. When it is live, open `https://<your-service>.onrender.com/health`: it must answer `{"ok":true}`. If the service URL differs from what you entered for `AGENTS_PUBLIC_URL`, fix that variable under **Environment** (and in your local `.env`), rerun step 3's `pnpm testnet:world-json --demo-token`, re-paste `RECOURSE_WORLD_JSON`, and click **Manual Deploy** > **Deploy latest commit**.
6. Tell Claude the URL. Claude then runs `pnpm testnet:register --execute` (each agent's ERC-8004 card gets its hosted endpoint, setAgentURI) and `pnpm testnet:demo --execute --hosted --demo-token` (the demo story against the hosted agents, https checks on).
7. When Circle USDC lands and the USDC bootstrap has run: `pnpm testnet:world-json` (no flag), re-paste `RECOURSE_WORLD_JSON`, **Manual Deploy**.

Deploys are automatic once CI passes (`autoDeployTrigger: checksPass` in `render.yaml`, Render's "After CI Checks Pass"): every push to `main` redeploys the hosted service, but only after every GitHub Actions check on that commit succeeds. If a check fails, or none ran, Render does not deploy, and the service keeps running the previous commit. The Blueprint syncs `render.yaml` on push, so the push that adds this setting turns it on. To confirm, open the service's **Settings** > **Build & Deploy**: **Auto-Deploy** should read "After CI checks pass". **Manual Deploy** still works at any time, for example after changing an environment variable. Because a push now restarts the hosted agents, see `docs/OPERATIONS.md` before pushing during judging.

## 3. UptimeRobot (keeps the free service awake)

1. Open https://uptimerobot.com and sign up for the free plan.
2. Click **New monitor**. Type: **HTTP(s)**. URL: `https://<your-service>.onrender.com/health`. Interval: **5 minutes**.
3. Save. Free Render services sleep after 15 minutes without traffic; a ping every 5 minutes keeps it awake.

## 4. Vercel (dashboard)

The dashboard (`apps/dashboard`, Next.js) is read-only: it holds no keys and only reads Hedera testnet, the mirror node and Sepolia. It must be pushed to GitHub first.

1. Open https://vercel.com and sign up with GitHub (Hobby plan, free). When GitHub asks which repositories Vercel may see, choose **Only select repositories** and pick `recourse-agents`.
2. **Add New** > **Project**, import `recourse-agents`.
3. **Root Directory**: click **Edit** and choose `apps/dashboard`. Framework preset: Next.js (detected). Leave the build and install commands at their defaults; Vercel installs the pnpm workspace from the repository root.
4. **Environment Variables** (all public values, no secrets):
   - `RECOURSE_WORLD_JSON`: the same JSON as on Render (`cat ~/code/recourse-agents/.recourse/world.hosted.json`). Tick both Production and Preview. The value is read per request, not at build time: if it is missing or wrong, the build still succeeds and the pages say "Configuration missing" until you fix it and redeploy.
   - `ENS_RESOLVER_ADDRESS`: `0xff35f5BB04b2a8dE4D555f246cC8FF93874987E6` (our resolver in the set the ENS app reads, D-020)
   - `ENS_SCORER_ADDRESS`: `0x9aC0090B7ded63c93e48645B0016ed1b5D7d43e9`
   - Optional `SEPOLIA_RPC_URL`: leave it out; the dashboard uses a public Sepolia RPC by default. Do not paste the one from `.env` if it carries an API key.
5. **Deploy**. Open the URL Vercel gives (for example `https://recourse-agents.vercel.app`): the Agents page should list diligence, prober, shady and judge with their ENS names marked "resolves".
6. When USDC lands: re-paste `RECOURSE_WORLD_JSON` from `pnpm testnet:world-json` (no flag), then **Deployments** > **Redeploy**.

## After setup, tell the architect

- The service URL and the `/health` answer.
- The Upstash region and the plan limits you saw.
