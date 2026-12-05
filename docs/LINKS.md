# Verified links

Every public URL we put in the README, the submission and the video, with what it proves. "Checked" is when a fresh, logged-out headless browser (no wallet, no cookies) loaded it and found the text named in the last column. HashScan answers deep links with HTTP 404 and then renders the page in the browser, so its pages are checked by their rendered content. The dashboard rows are checked by the developer (this build machine cannot resolve `*.vercel.app`); the click-list for that is at the end.

## Live service and code

| URL | What it proves | Checked (UTC) | Found on the page |
|---|---|---|---|
| https://recourse-agents.onrender.com/health | The hosted agents service is up, with its stores on Upstash | 2026-12-05 07:15 | `"stores":"upstash"` |
| https://recourse-agents.onrender.com/diligence/preview/shady | Diligence's free preview: Shady's grounded score and label, no wallet needed | 2026-12-05 07:15 | `"score":`, `"label":` |
| https://recourse-agents.onrender.com/.well-known/ucp | The UCP-style discovery document: four agents with endpoints, prices, ENS names and ERC-8004 ids; the x402 escrow payment handler | (developer, after Render's manual deploy) | `"payment_handlers"` with `"escrow": "0xccED...7361"` |
| https://github.com/tusharshah21/recourse-agents | The code | 2026-12-05 07:20 | repository page |
| https://github.com/tusharshah21/recourse-agents/blob/main/docs/API.md | How an outside agent buys a report (HTTP 402, curl and viem) | 2026-12-05 07:20 | API document |

## Hedera testnet

| URL | What it proves | Checked (UTC) | Found on the page |
|---|---|---|---|
| https://hashscan.io/testnet/contract/0xccED0d0de249b4B021c8c5CCA4E8E10D0Ae17361 | The escrow contract (0.0.11725278) | 2026-12-05 07:19 | `0.0.11725278` |
| https://hashscan.io/testnet/transaction/0x7ee05d88ef9421283e62a261b3d93318ae28666375955fee6510b8e487318513 | A release: the buyer's 0.05 USDC paid out to Diligence after delivery (Dec 5, 02:50 run) | 2026-12-05 07:19 | `SUCCESS` |
| https://hashscan.io/testnet/transaction/0xbc43dfdf2350d1d86de110e61656e1869682adc7c26f5fdfa50f5d21e84d90cc | The same job's createJob (the money going into escrow) | not loaded; from the demo output | |
| https://hashscan.io/testnet/transaction/0xf9cabc7c7cc56d408eed20a3b729244debfa5b47ec4800421045a2677566eff0 | A refund: the verifier rejects Shady's junk and the naive buyer gets 0.03 USDC back | 2026-12-05 07:20 | `SUCCESS` |
| https://hashscan.io/testnet/topic/0.0.11732993 | Diligence's books on HCS: every receipt and P&L line, written with its own key | 2026-12-05 07:19 | `0.0.11732993` |
| https://hashscan.io/testnet/topic/0.0.11733485 | The decisions topic: the third buyer's refusal of Shady, before any money moved | 2026-12-05 07:19 | `0.0.11733485` |
| https://hashscan.io/testnet/contract/0x8004A818BFB912233c491871b3d84c89A494BD9e | The official ERC-8004 Identity registry on Hedera testnet | 2026-12-05 07:20 | `0x8004` |
| https://hashscan.io/testnet/transaction/0x024d4cf5ee7e86cd2adfafad3cdc887db12cb01c78bf5d5c5cb10ad666b48e4c | ERC-8004 agentId 237 (buyer) registered by its own wallet | 2026-12-05 07:20 | `SUCCESS` |
| https://hashscan.io/testnet/transaction/0xc5bb3d18839cc173b8eaeb4f0fab14541dabc7080f820999c6ef35ad48387b7d | agentId 238 (Diligence) | 2026-12-05 07:20 | `SUCCESS` |
| https://hashscan.io/testnet/transaction/0x474ce7551e5dae514f5bf41a4862e29636864809a80b4f7e19582547b969730d | agentId 239 (Prober) | 2026-12-05 07:20 | `SUCCESS` |
| https://hashscan.io/testnet/transaction/0x51dde9f5351b6dbb0059e2e5f1441c766e79b85100161e3ecce61d2b792ae676 | agentId 240 (Shady, demo adversary) | 2026-12-05 07:20 | `SUCCESS` |
| https://hashscan.io/testnet/transaction/0x0131848529ec4f6ab4804e4f48afd023577c044ef3aae46038128e406ad3b22b | agentId 241 (judge, the verifier) | 2026-12-05 07:20 | `SUCCESS` |
| https://hashscan.io/testnet/transaction/0xe585d2fc8c98687f41081b22c7349968144f3c20e14434c39168dcad3694e438 | ENSIP-25, registry half: Diligence's ERC-8004 card now names `diligence.recourse-agents.eth` in an `ENS` service (`setAgentURI`, sent by Diligence's own key) | not loaded; receipt status success checked by `testnet:register` at 10:00 | |
| https://hashscan.io/testnet/transaction/0x3936e6543800dfa97fe8a7b6b709e34f65f94703d946f73d74df70dcc21cc9d5 | The same for the Prober (agentId 239) | as above | |
| https://hashscan.io/testnet/transaction/0x313811ae47e42af5810d4b94527ed3ba280fe66e10fa3cebe5d04bfe874e273c | The same for Shady (agentId 240) | as above | |
| https://hashscan.io/testnet/transaction/0x792712f8706e60612ddba0e1b434c078793b68f35ac680926765e4bc18693136 | The same for the judge (agentId 241) | as above | |
| https://hashscan.io/testnet/transaction/0xa6450183eb8377d6fc586830d6e09c410d04d36bfabaa664f6549cfdcb8ecca9 | The buyer's card (agentId 237) no longer looks like an ENS name (buyers have none) | as above | |

On chain (2026-12-05 07:22 UTC, `ownerOf` on the registry above): 237 to 241 are owned by buyer `0x1666...f208`, Diligence `0x511F...F47B`, Prober `0x4627...0B8`, Shady `0x064A...1B2` and judge `0xcD5f...C66`, each with an on-chain `data:` agent card. To repeat: `cast call 0x8004A818BFB912233c491871b3d84c89A494BD9e "ownerOf(uint256)(address)" 238 --rpc-url https://testnet.hashio.io/api`.

## ENS (Sepolia, ENSv2)

| URL | What it proves | Checked (UTC) | Found on the page |
|---|---|---|---|
| https://sepolia.app.ens.domains/recourse-agents.eth | The parent name in the official ENS app | 2026-12-05 07:16 | `recourse-agents.eth` |
| https://sepolia.app.ens.domains/diligence.recourse-agents.eth | Diligence's name resolves to its wallet; ERC-8004 agent card | 2026-12-05 07:16 | name, `0x511F` |
| https://sepolia.app.ens.domains/prober.recourse-agents.eth | The Prober's name | 2026-12-05 07:17 | name, `0x4627` |
| https://sepolia.app.ens.domains/shady.recourse-agents.eth | Shady's name (labelled DEMO ADVERSARY in its records) | 2026-12-05 07:17 | name, `0x064A` |
| https://sepolia.app.ens.domains/judge.recourse-agents.eth | The verifier's name | 2026-12-05 07:17 | name, `0xcD5f` |
| https://sepolia.app.ens.domains/shady.recourse-agents.eth?tab=records | The live `recourse.score` text record the scorer writes (same for every agent name) | 2026-12-05 07:18 | `recourse.score` |
| https://sepolia.explorer.ens.domains/diligence.recourse-agents.eth/roles | Enhanced Access Control: the scorer `0x9ac0...43e9` may set only `recourse.score` and `recourse.updated` | 2026-12-05 07:19 | `0x9ac0`, both keys |
| https://sepolia.etherscan.io/tx/0xe8c8e058b48e8f6867509c459fe04f37727ce1e7de8255e5a278d9cf0e59063e | A score write by the scorer's own key (one multicall, three names) | not loaded; receipt status 1 checked by the publisher | |
| https://sepolia.etherscan.io/tx/0xe9f6e9bad1e82cbafec3cbe61c238c9fc3910acc783399cf5ecff395fa12cc14 | The scorer's limit, on chain: its key tried `setText(shady.recourse-agents.eth, "url", ...)` and the resolver reverted (`EACUnauthorizedAccountRoles`, role bit 16 = set text) | not loaded; receipt status `reverted` (35,736 gas) checked by `ens:denied` at about 10:05 | Etherscan should show "Fail" |
| https://sepolia.etherscan.io/tx/0x2d9cb89c8e23d3f419ad6e84326ac424afc0473d1a3f77f8b25cb44c6aa52db5 | ENSIP-28: each of the four names lists the agent's Hedera account (`accounts[296]`) with the account's EIP-712 consent signature | not loaded; status success at 10:08; `pnpm ens:accounts` read all four back through the UniversalResolver and verified each signature | |

## Dashboard (checked by the developer)

Open each in a private window (logged out). The first load after a quiet spell can take 10 to 30 seconds (free hosting, cold chain reads); the home page shows a loading screen meanwhile, and a reload is then fast. The pages are buildings in the town (D-027): every building's panel except the Notice board shows "Chain data as of HH:MM:SS UTC".

| URL | What it proves | Click, then check | Checked (UTC) |
|---|---|---|---|
| https://dashboard-vvu9-three.vercel.app/ | The market town is the front door: a replay of real transactions | A loading screen ("Recourse", the tagline, a progress bar), then the intro ("Every animation here is a real USDC payment on Hedera testnet."). Press "Watch the replay". The bar above the town reads "REPLAY ... Sybil attack (Dec 4, 11:22 UTC)": ghosts with "+5★" bubbles at Shady's stall, Shady's card shows raw 100 with its review count climbing to 20 and "IGNORED", while its grounded 50.0 does not move. Then "latest demo run (Dec 5, 02:49 UTC)": coins into the chest, parcels, two REFUNDED stamps on Shady's stall, Shady's grounded number dropping, and last a shield with a red X in front of Shady's stall. The replay then loops. Each job is its own character: the buyer walks in, waits under the seller's card until the job settles, then walks off; Diligence steps out to buy its probe from the Prober while its own buyer waits; at Shady's stall two buyers arrive together (both jobs were created in the same block). A yellow arrow, a glow and a yellow name tag mark whoever the caption is about | (developer) |
| (same page) | Every animation links to its transaction | In the "Event log" box (bottom left), click one "HashScan" link: it opens that transaction | (developer) |
| (same page) | The side panel | Click Shady's card: a panel slides in from the right with shady.recourse-agents.eth, "Open in ENS app", ERC-8004 agentId 240, a green "ENSIP-25 verified both ways" badge, grounded and raw scores, "Cost to fake +10", the last receipts with HashScan links. Press Esc: it closes. Click Diligence's card: the same plus a P&L table. Click outside the panel: it closes | (developer) |
| (same page) | The pages are buildings | Along the bottom, five buildings with an emblem each: Bank ($ coin), Ledger office (scroll), Notice board (pinned paper), Registry (ID card), Watchtower (eye). Click the Watchtower: the guide runs to it in under a second, the door opens, and "Watchtower: Sybil attack" opens as a large panel with the same live content and links as the page; the address bar reads /sybil. Press Esc: it closes and the address is / again. "Places" (top left) lists all five; Tab to it, Enter, pick one | (developer) |
| (same page) | The event log points at its character | Click a line in the "Event log": it is outlined, and the arrow moves to that job's character (or to the seller once the character has left) | (developer) |
| (same page, reload) | The intro shows once | Reload: no intro this time (remembered in this browser) | (developer) |
| https://dashboard-vvu9-three.vercel.app/?live | Live mode | The bar reads "LIVE"; the caption says "Live: watching Hedera testnet for the next real transaction ... Last one: Dec 5, ..." | (developer) |
| https://dashboard-vvu9-three.vercel.app/town?replay=12 | Old links still work | Redirects to `/?replay=12`: the bar reads "the last 12 events" and the replay ends on the shield | (developer) |
| https://dashboard-vvu9-three.vercel.app/agents | Both scores per agent, ENS records, the scorer's live EAC grants (opens the town with the Registry panel open) | Shady's row: grounded about 23 next to raw 100.0 from 20 reviews; every agent row shows "ENSIP-25 verified both ways" under its agentId. The "ENS Enhanced Access Control" section shows the two grants checked live, not "set ENS_RESOLVER_ADDRESS ..." | (developer) |
| https://dashboard-vvu9-three.vercel.app/sybil | The Sybil attack: 20 fake reviews move the raw score, not the grounded one (the town with the Watchtower panel open) | Two big numbers side by side: raw 100.0 (red) versus grounded about 23 (blue); each review row says why it is ignored | (developer) |
| https://dashboard-vvu9-three.vercel.app/feed | Every job with its HashScan links | Newest jobs at the top; the earlier second scam buyer reads "naive demo buyer 2 (operator wallet)"; click one HashScan link, it opens the transaction | (developer) |
| https://dashboard-vvu9-three.vercel.app/pnl | Diligence's earnings and spending, from escrow receipts | Revenue from our own demo agents labelled as such; the fee line says "paid to Recourse operator (deployer, fee recipient)"; the HCS ledger link opens topic 0.0.11732993 | (developer) |
| https://dashboard-vvu9-three.vercel.app/how | How the score works | The town with the Notice board panel open | (developer) |
| https://dashboard-vvu9-three.vercel.app/sybil?page | Every page still works on its own | The Sybil page without the town, with the top bar and its "Under the hood" menu (the same for `/agents?page`, `/feed?page`, `/pnl?page`, `/how?page`; "Open as a page" in each panel goes here) | (developer) |

`/feed` opens the Ledger office and `/pnl` the Bank. If the town with buildings ever misbehaves on the live site, set `NEXT_PUBLIC_TOWN_PLACES=off` in Vercel and redeploy: the earlier home page and the standalone pages come back.
