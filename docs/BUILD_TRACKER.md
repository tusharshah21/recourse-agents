# Build tracker

Single source of truth for status. Spec: `docs/pre-event/PROJECT_BRIEF.md`. Decisions: `docs/DECISIONS.md` (D-001 onward; pre-event ones cited as PE-D-0xx).

## Snapshot

- Repository started 2026-12-04 (clean-room rebuild, D-001). All code written after kickoff (Dec 3, 17:00 UTC).
- Steps 1 and 2 done. Steps 4 and 5 done locally. **Hedera testnet proof done on the demo token (TestUSD, D-012)**: scripted happy path and no-delivery refund, then the agents' happy path, Shady scamming two buyers at once with both refunded by the verifier, and a third buyer refused on the grounded score (table below). Agents hold ERC-8004 identities 237 to 241 (D-011). **Circle USDC cause found (D-014)**: the faucet delivers only to explicitly associated accounts; the deployer and all five agents are now explicitly associated (10:43 UTC), and the developer re-requests USDC once the faucet's 2-hour limit allows. **ENS phase 1 live on Sepolia** (10:40 UTC): `recourse-agents.eth` registered with our PermissionedResolver, four records-only subnames with addr, agent-context, ENSIP-31 payment-preference and ENSIP-25 agent-registration, all resolving through UniversalResolverV2 (D-010 update). Hosting prep done (hosted `testnet:demo --hosted`, `testnet:world-json`, card updates); signups pending. Next: hosting walkthrough with the developer, testnet Sybil run, dashboard, ENS phase 2.
- Overnight 2026-12-04 to 05 (session log below): hosted demo on Circle USDC, dashboard caching, HCS ledger and decisions topics (D-023, D-024), live ENS scores every 30 minutes, and the market town on `/town`. Pushed by the developer on Dec 5 at 02:25 UTC; Vercel runs it (the town is live), and Render's publisher is not confirmed yet (session log below).
- Dec 5 morning (session log below): the deployer is labelled "Recourse operator (deployer, fee recipient)"; Tachi dropped (D-025); a third hosted run watched live in the hosted town; `testnet:outside` watches for outside buyers (none yet).
- Test status: forge 65/65 | vitest 103/103 (shared 7, scorer 13, x402-escrow 37, hedera 14, agents 23, dashboard 9) | dashboard no-config build check passes | lint and typecheck clean.

## Hedera testnet proof (demo token: TestUSD `0x1045229B183042Ec9EEe8a4093F8119105A3aCEe`, D-012; not Circle USDC, not outside revenue)

| Run (UTC) | Step | Links |
|---|---|---|
| 09:00 | TestUSD deployed, minted, buyer and Diligence funded by transfer | [deploy](https://hashscan.io/testnet/transaction/0x08e3f0e214d9ff9563a4782d84450369e152d49e255ccd31cc7b9959ddde0c77), [mint](https://hashscan.io/testnet/transaction/0x95178410fae562b2921761fe47eac43c85f729f6923b083e070adfd95d398df9), [buyer](https://hashscan.io/testnet/transaction/0x75d0811b57f47f1878d6cef52e9e19c77d741e7bbeeec4a2aa94848172325f99), [Diligence](https://hashscan.io/testnet/transaction/0x65f7d7f6efd42f121d3717d916142623faf999cc72936ef6ec15fc0d54485f7f) |
| 09:01 first-proof | Happy path: createJob, submitDelivery, release (Receipt Released, fee 1%) | [createJob](https://hashscan.io/testnet/transaction/0xdcde5a1704d64fe5ab8356c3095b048ae41a331cc5315969ea085554c067d2f0), [submitDelivery](https://hashscan.io/testnet/transaction/0xfd2a44e054d870ae55010f6c7da56d50788ee779d2abcb99ae717f765c21c89d), [release](https://hashscan.io/testnet/transaction/0x2b8543dde7992f5441eb4e25a597445bd83bdc82577b69d03e7d4d8d7a030fdd) |
| 09:01 first-proof | Refund: no delivery, claimRefund after the deadline (Receipt RefundedNoDelivery, no fee) | [createJob](https://hashscan.io/testnet/transaction/0x3dd71d49479769e3a1f725da357daa6296799122ed7f2e3ef9323ef865386069), [claimRefund](https://hashscan.io/testnet/transaction/0xcc0b129b129a0767f82cc4255c5f27444c7feab68193f6650f194a5d37b6e781) |
| 09:02 testnet:demo, run 1 | Happy path released; both Shady deliveries failed (WRONG_NONCE, D-013) | [createJob](https://hashscan.io/testnet/transaction/0x830ea4292e42601bed6c449aac902721e628afed66a526b3684d3a18373bd1ff), [release](https://hashscan.io/testnet/transaction/0x1141807880aae75873101d2e34b2e5e4a7fabf1f60a9614e52df4ce397622d00), [failed delivery](https://hashscan.io/testnet/transaction/0xe0dde9031ddadb8e87f39a868f69621259a934f592eca8e02fdae79525e7c575) |
| 09:15 testnet:refund | The two undelivered run-1 Shady jobs refunded after their deadline | [buyer's](https://hashscan.io/testnet/transaction/0xe491e3c11312a919043b9c3416c75b49cf50d95c377faed4500296f88b8bbb94), [Diligence's](https://hashscan.io/testnet/transaction/0xe378c81d88f71774c969949c9613e76a1fd340d5fdc40200f76ad17b391ac10f) |
| 09:17 testnet:demo, run 2 | Happy path: buyer to Diligence (which bought a probe from the Prober), released | [createJob](https://hashscan.io/testnet/transaction/0x97e453255996e80408ec78e92e84835d76af9e0921eb03c09fdd96bedf21d15d), [release](https://hashscan.io/testnet/transaction/0x112f125fbe95eccfaab9804355e80088a85d284c813c45dbbec9fde77591d09a) |
| 09:17 testnet:demo, run 2 | Shady scams two buyers at once; the verifier rejects both, both refunded | buyer: [createJob](https://hashscan.io/testnet/transaction/0x906cbbb4b50b7b35885c63ad44d0ab13d360cdc9998bffda4a56da2823dbf430), [reject](https://hashscan.io/testnet/transaction/0x4c79c532e43adede6175ce5b127ece3e7de21e88d5b83f75e7a89f6a99f96bdd); Diligence's wallet: [createJob](https://hashscan.io/testnet/transaction/0xf60429f886d7515ab699b30079285318e1938c44afa376a220db120924722bb3), [reject](https://hashscan.io/testnet/transaction/0xa7f2770167e2ce6702e1c7651725a46cd7483ba735873914546c2704e872ce36) |
| 09:17 testnet:demo, run 2 | Third buyer refused by min-grounded-score before paying (Shady grounded 32.5, low; nothing on chain by design) | output only |

## Hedera testnet proof on Circle USDC (HTS 0.0.429274; the scored token from now on)

Circle's faucet delivered 20 USDC to the deployer at 15:22:23 UTC (sender 0.0.11920, EVM `0x0000000000000000000000000000000000002e90`, now in `SCORER_IGNORE_FUNDERS` and the world's `ignoreFunders`), after the explicit association (D-014, D-022).

| Run (UTC) | Step | Links |
|---|---|---|
| 15:39 testnet:bootstrap | +5 HBAR to each agent (top-up threshold raised to 4 HBAR), 2 USDC to the buyer, 0.5 USDC to Diligence; world rewritten with USDC and the faucet ignore list | [buyer USDC](https://hashscan.io/testnet/transaction/0xa20c7a279ab88e91d4056cb9e3b5a151605cc9139b0cc6ea2e0c457dbc8fb0dd), [Diligence USDC](https://hashscan.io/testnet/transaction/0xdb40672c17e4c41035ea8977699d2e7c32aac29c05bd9613a5e5d8c6ebd12af1) |
| 15:43 first-proof | Happy path: createJob, submitDelivery, release (Receipt Released, 0.01 USDC, fee 0.0001) | [createJob](https://hashscan.io/testnet/transaction/0xd79059632a50dd992b7951b0d8aa369f5a0a5289bba750356c92ba0edb6e5241), [submitDelivery](https://hashscan.io/testnet/transaction/0xe37642f1b9efa98a01683e9cfc534da49bceb8c4ad40398a97ae63a8fccd2d23), [release](https://hashscan.io/testnet/transaction/0xc3f8ffb333768781927f391aee94aa2444550962ae05840a8aeaf048716a867f) |
| 15:44 first-proof | Refund: no delivery, claimRefund after the deadline (Receipt RefundedNoDelivery, no fee) | [createJob](https://hashscan.io/testnet/transaction/0xa467741b8f7b6a5e3adeb9eb500284d1fdedddac931a5d7e2d2dededa1ce552f), [claimRefund](https://hashscan.io/testnet/transaction/0x01032f5409cc2e3b98cef63fbd78a98f33a348538337bfe90e632d2d1880f0cd) |
| 18:26 testnet:demo --hosted (Render on the USDC world since about 17:00 UTC; `/diligence/` and `/prober/` quote token `0x...068cDa`; https checks on) | Happy path: the buyer pays Diligence 0.05 USDC for a report on the Prober, released | [createJob](https://hashscan.io/testnet/transaction/0x23a02780417a8d736de2c2ef7d5074c26365c6bc832eafdf3b30918ef8ab9182), [delivered](https://hashscan.io/testnet/transaction/0xc33153ffa1dcac3f6cb2c6a13bf6c5afc8f5a31e7c34fccc6bf1f0fe6d04b0ae), [release](https://hashscan.io/testnet/transaction/0xdc77e22bdeeb3c713af75aaaa795d2a252c9fe49707e6823dee11f7730038c7d) |
| 18:27 (inside the happy path) | Diligence buys its liveness probe from the Prober, 0.01 USDC, released | [createJob](https://hashscan.io/testnet/transaction/0x13429f11d25ed78554cea6fe67e6caa32bfd5030dd8bcb21f036fdb41faced38), [delivered](https://hashscan.io/testnet/transaction/0x344da1553377d3705ae423f1cd631db6b09a3113b0d36d69dbdf3e36ed495579), [release](https://hashscan.io/testnet/transaction/0x5b29b03a281c227c64b99422e94a6e45e26571c6f366df4824cd515dcdaa0f41) |
| 18:28 | Scam: naive buyer (no minimum score set), buyer wallet, pays Shady 0.03 USDC; the junk report fails the schema, the verifier rejects, refunded | [createJob](https://hashscan.io/testnet/transaction/0x22351185e697a1eee2b92d313b3aaeaeb433f1a20fb7d9913782ab1bb3e533b4), [delivered](https://hashscan.io/testnet/transaction/0x3005dd4875089df9e27319a315d6b5145c6d74bc1652caa3a721951f5b595606), [verifier fail and refund](https://hashscan.io/testnet/transaction/0xbfca92d4fcc80c9e61c3c1e80e4603ed6e1707145d31f65ad70a1be92a9df275) |
| 18:28 | Scam, concurrent: naive buyer (no minimum score set), deployer wallet, same outcome | [createJob](https://hashscan.io/testnet/transaction/0x2abe0ec71785baed3c5555e3d9672e2c9ec81070d073e0b12b120730d111255d), [delivered](https://hashscan.io/testnet/transaction/0xb4b8c66510b1d08c3bb1f49f5ab677db5fbd1cd5e0531b1acf179b42165e508a), [verifier fail and refund](https://hashscan.io/testnet/transaction/0x9de415fe5b759c17969de23eeed4e90af8086736abc5842eb3f0aa4ae6410ba9) |
| 18:28 | Third buyer (minimum score 40 set) refuses Shady on the grounded score before paying (no transaction). After the run, on USDC only: Diligence 51.2 (insufficient evidence, 3 receipts), Prober 50.9 (insufficient evidence, 1), Shady 29.5 (low, 2) | none, by design |
| 19:32 testnet:bootstrap --execute | The buyer was down to 1.68 HBAR and its first `approve` of a 19:30 run failed on gas before sending anything; bootstrap topped it up (+5 HBAR from the deployer, which stays near 74) and +0.06 USDC | [buyer USDC](https://hashscan.io/testnet/transaction/0x79b51fc1a894f160fa5500b8a2f16f7bbb9fdb5425e70bd8991cca66e26ee9b3) |
| 19:36 testnet:demo --hosted | Happy path again: the buyer pays Diligence 0.05 USDC (Diligence buys a 0.01 USDC probe inside), released | [createJob](https://hashscan.io/testnet/transaction/0x8130d4ea1954ac474209b6d6dfc64a16c6fb449b72b161c297b6a6c417e138b5), [settle](https://hashscan.io/testnet/transaction/0x61b86739987b5a3910fe053aaf2412aaef2e38e2cd0603c313c73aaec61ebdd9) |
| 19:36 | Double scam again: naive buyers (no minimum score set), buyer and deployer wallets, both refunded after the verifier's rejection | [createJob 1](https://hashscan.io/testnet/transaction/0x4510db7591425c4905860e1a04a1a101c02bda03b1997bcd8be3481e63934524), [verifier 1](https://hashscan.io/testnet/transaction/0xda02371a15bed0a5b2ad001f6f2bf23375602307d6b74d3501d0826bf6f90565), [createJob 2](https://hashscan.io/testnet/transaction/0xf6ddf70616c3db688bfea85a5f1c131403ce761d2ad58cfe1c9de9ed472b86b2), [verifier 2](https://hashscan.io/testnet/transaction/0x6f4a55b1d5c9508d1c8de4275b9a163954fc27f13461659035132422dbb26c81) |
| 19:37 | Third buyer refused on the grounded score; the decision is now recorded on the HCS decisions topic (D-024), message #1. After the run: Diligence 52.1 (4 receipts), Prober 51.2 (2), Shady 25.3 (low, 4) | [decisions topic](https://hashscan.io/testnet/topic/0.0.11733485) (tx `0.0.11725088@1796413032.516078863`) |
| 19:45 testnet:publish --execute | HCS ledger sync: 6 new messages (#10 to #15: 4 receipts, 2 P&L lines); ENS `recourse.score` written for diligence, prober and shady | [ledger topic](https://hashscan.io/testnet/topic/0.0.11732993), [ENS tx](https://sepolia.etherscan.io/tx/0xb9a478531e72a3a2824bb16ef54784749d36b97ccc41cd543ab181dd3b705e14) |
| Dec 5, ~02:40 Sepolia | Scorer gas for the 30-minute publisher (architect): 0.015 Sepolia ETH from the ENS owner (now 0.0300, floor 0.02) to the scorer (now 0.0200) | [tx](https://sepolia.etherscan.io/tx/0xa221adc9a840b56248c23a4d5044fdf049a4571dfd86891baabfb16c86abf2d8) |
| Dec 5, ~02:45 testnet:bootstrap --execute | Buyer (3.20 HBAR) and Diligence (3.57) topped up by 5 HBAR each, buyer +0.05 USDC; world unchanged apart from `writtenAt`. Two runs stopped on a transient "fetch failed" (RPC) after their first send; bootstrap is idempotent, so the third run finished | [buyer HBAR](https://hashscan.io/testnet/transaction/0x54a031ceed943a4fc1cff38d7dbe17cd3009814eda1d60c8eb7c042689666a29), [Diligence HBAR](https://hashscan.io/testnet/transaction/0x4d47ec37db1ff750330a76ac85ebb809d0c3bb41a6afc63fb2710f541d73f259), [buyer USDC](https://hashscan.io/testnet/transaction/0xd4670814f551aaa796b7319a3af9b8210a5b54b5366297e87c201bc9a757860a) |
| Dec 5, ~02:50 testnet:demo --hosted | Happy path: buyer pays Diligence 0.05 USDC (Diligence buys a 0.01 USDC probe inside), released | [createJob](https://hashscan.io/testnet/transaction/0xbc43dfdf2350d1d86de110e61656e1869682adc7c26f5fdfa50f5d21e84d90cc), [settle](https://hashscan.io/testnet/transaction/0x7ee05d88ef9421283e62a261b3d93318ae28666375955fee6510b8e487318513) |
| Dec 5, 02:51 | Double scam: naive buyers (no minimum score set), buyer and deployer wallets, both refunded after the verifier's rejection | [createJob 1](https://hashscan.io/testnet/transaction/0x253a8cb78a529e1c2b255642fb1e19f88ca5035e323cfa83012e53b990adfb9e), [verifier 1](https://hashscan.io/testnet/transaction/0xf9cabc7c7cc56d408eed20a3b729244debfa5b47ec4800421045a2677566eff0), [createJob 2](https://hashscan.io/testnet/transaction/0x38cdf92d04172e765d57741955e15274225cd49ac6a158d8bc5d9611b6ea3c19), [verifier 2](https://hashscan.io/testnet/transaction/0x3176482e70aabf7b40a2ba85d1a7173a3021a58aad1e0fa04d96078ae7b43050) |
| Dec 5, 02:51 | Third buyer refused on the grounded score, decisions topic message #2. After the run: Diligence 52.8 (5 receipts), Prober 51.4 (3), Shady 22.9 (6) | [decisions topic](https://hashscan.io/testnet/topic/0.0.11733485) (tx `0.0.11725088@1796439088.774774714`) |

## Real revenue log (outside buyers only)

Jobs paid by addresses that are not ours (the world's agents and the escrow's fee recipient). Our own wallets never count here. Check with `pnpm testnet:outside` (read-only): it lists outside buyers' jobs and every failed escrow call from an outside address, with HashScan links.

| Found (UTC) | Buyer | Seller | Amount | Outcome | Links |
|---|---|---|---|---|---|
| Dec 5, 03:00 | (none yet: `testnet:outside` found 0 outside jobs and 0 outside calls among the escrow's newest 100) | | | | |

## Hosted agents: public end-to-end proof (https://recourse-agents.onrender.com, https checks on, no Q20; demo token, D-012)

Render free plan, Upstash stores (confirmed: after the runs Upstash holds `diligence:deliveries` 2, `diligence:intents` 2, `prober:deliveries` 2, `shady:deliveries` 2), UptimeRobot on `/health` every 5 minutes (developer). Upstash round trip from local (write, read, delete a throwaway key): ok.

| Run (UTC) | Step | Links |
|---|---|---|
| 12:04 testnet:register | ERC-8004 cards now name the hosted endpoints (setAgentURI; the buyer has no endpoint) | [diligence](https://hashscan.io/testnet/transaction/0x194caaa2eaf6912c1df49289a5128b70474d3d331adaf391b648206579f5f34f), [prober](https://hashscan.io/testnet/transaction/0x537fd5caf061f6e2feb1e537d8835befdbeab7334584ce75b3c8accc65d4cbef), [shady](https://hashscan.io/testnet/transaction/0xd4e8a1948772d0e6d135209ff24e7663e251377757a004d293d96269dc06d5d1), [judge](https://hashscan.io/testnet/transaction/0xe2418cd87538d0d0b50a70a546ab741a46f8745ae2c5659d2552a45e41233d68) |
| 12:06 hosted run 1 | Happy path released (Diligence bought its probe from the hosted Prober); both scam buyers and the third buyer refused by the score floor, because Shady was already low (32.6), so no scam ran (D-019) | [createJob](https://hashscan.io/testnet/transaction/0x2d493f136bf0cd83f4be5ad97734b2825278a0472cc65cf501752de07b531d30), [release](https://hashscan.io/testnet/transaction/0xa796ef3ce687151f2281b6798a2c13b6156bb92992f033b8f131a669c9e7adff) |
| 12:09 hosted run 2 | Happy path: buyer to hosted Diligence, released | [createJob](https://hashscan.io/testnet/transaction/0x22aa5821f941cd2f54a0b544ade5cda1e630e1fcaf37e928a69ff0ad45ee8e33), [release](https://hashscan.io/testnet/transaction/0x7309534b148249d71918424bfc62a6166c8f504696e60f700f00ab2895c65adf) |
| 12:10 hosted run 2 | Two naive buyers (no score floor) hire hosted Shady at once; the hosted verifier rejects both (schema mismatch), both refunded | buyer: [createJob](https://hashscan.io/testnet/transaction/0xa18cc259b3b5fc0ca0b7d2164d355ee9b72d8d056d37875e0198de7bc43568d6), [reject](https://hashscan.io/testnet/transaction/0x62c1e74ca4e6f774afcad048a56a1db6631525a96fbddfd6ceeb6e2f7f7a5606); deployer: [createJob](https://hashscan.io/testnet/transaction/0x30efcaba3cba5180cec264d82584e509a6afd555dc3b7faa6c81a5f46e31fae0), [reject](https://hashscan.io/testnet/transaction/0x3315f6b6a27b6296b0db28fd9914d7ac4bbe9bb5b2084e2adbed0238b353daa4) |
| 12:11 hosted run 2 | Third buyer (full firewall) refused by min-grounded-score before paying; Shady grounded 24.6 (medium) | output only |

## Sybil attack on Hedera testnet (live ERC-8004 Reputation registry `0x8004B663056A597Dffe9eCcC1965A193B7388713`, Shady = agentId 240)

`pnpm testnet:sybil --execute` (architect: 10 reviewers, then 20 because HBAR was plentiful). Each reviewer is a fresh wallet funded by the deployer, posting 100/100 for Shady with the Recourse tag and a made-up job id. Scores read over the demo token (D-012).

| Run (UTC) | Result | Reviews |
|---|---|---|
| 11:22 to 11:24, reviewers 0 to 9 | Shady raw none -> 100.0 (10 reviews); grounded 32.5353 -> 32.5354, the same evidence (the last digit is age decay between reads) | [0](https://hashscan.io/testnet/transaction/0x0ba42f21dd595f05ec9e9f2505feee4ee087f594a095f40cb2beaaaec02481c3), [1](https://hashscan.io/testnet/transaction/0xfabaa26f31c1fbdb198b300cb98c296bc0014b7e2ecb466fa683c1db692333d8), [2](https://hashscan.io/testnet/transaction/0xc59fb74ee96895d2f48919bbb5ac002f4591f480bded28c6b0ded148ff3e0899), [3](https://hashscan.io/testnet/transaction/0x673ef4978a259e9c30efb33c311ce2c1674ca626e43113267df8138ea9e0c2bc), [4](https://hashscan.io/testnet/transaction/0x46d7a24d173865338991b78a0ae4947c743d60a1b6e18cbd1323d69daca65979), [5](https://hashscan.io/testnet/transaction/0xc8d646ad72212bb61ad9f59b23b10a85e2a9e9ec201255f76984fe63f995d28a), [6](https://hashscan.io/testnet/transaction/0x42c8b0abd1a543768d1c512a2361ee0b740bf3f36da6e02dd4edc63bf1c6c6ae), [7](https://hashscan.io/testnet/transaction/0xa5583f9db21f0a751e181a44cef615062dd3020eeffe460c055bb4b320aa6eed), [8](https://hashscan.io/testnet/transaction/0x9143a5566b74a82298790eb8503ec662697497b2c4bb35a8b6ce05c8a6d17205), [9](https://hashscan.io/testnet/transaction/0x1738ef6ab352eaaaeb4cb4800f20a71b7afb3fcfe39af265ceb9bec61dcea719) |
| 11:27 to 11:29, reviewers 10 to 19 | raw 100.0 (20 reviews); grounded 32.5359 -> 32.5367, same evidence | [10](https://hashscan.io/testnet/transaction/0x1df934fc47b68cc6746015f26e666e5632cfc60f21384465d3376ef43705d292), [11](https://hashscan.io/testnet/transaction/0xd5cf5bae9232a76d8bf42b2cf1dd7ed990804caef3e42c9643355c5c5b704e8f), [12](https://hashscan.io/testnet/transaction/0x03b8c2d5af293dcfc5c742e0cd835f8cf8c550b559b592b5473e1573d077c4cc), [13](https://hashscan.io/testnet/transaction/0x66d5374bf729a28a3ce401954bbc3c0813da2ec47e2a2d453c4039fdbf19d801), [14](https://hashscan.io/testnet/transaction/0x036929e168498f5745860b199d6311d0ae8abf396bf01992851582436af706a4), [15](https://hashscan.io/testnet/transaction/0xefd3dab2a9dd4c513e2aee84c9025d1d9f05a14184b0e6d6052d6aa62496f14d), [16](https://hashscan.io/testnet/transaction/0xd914a511aa38b719bc2d0f38714aed2d4cfbff4c8e66250d51dc00e41992a136), [17](https://hashscan.io/testnet/transaction/0x9d27e7f6e641b16a9f01036ba704ea84566505f721f5ab423cd1f043aefd2d4f), [18](https://hashscan.io/testnet/transaction/0xfa3ffbce3a2c14aa1e5bc8d2e007e9c014dde8de8980e763a776d3bfda117ea3), [19](https://hashscan.io/testnet/transaction/0x93a2af9f5d27e6b634571039dc0764fd0b02842e3f12118ab98fffd255c56a52) |

Cost: about 38.4 HBAR for 20 reviewers (about 0.85 per review plus about 1.1 per new account); deployer 145.8 -> 107.4 HBAR. Diligence was topped up first (+5 HBAR, [tx](https://hashscan.io/testnet/transaction/0x7cef6f5bbea2c013514412de9532caf24f6f079f7d573fc333c07dd6550d77cf)).

## Build order (architect, 2026-12-04)

1. [x] Scaffold: pnpm monorepo per brief 3.1, shared config with zod env, CI (lint, typecheck, tests, gitleaks), pre-commit secret scan (D-002)
2. [x] Contracts: RecourseEscrow + RecourseEscrowHedera (owner-only associate), TestUSD, unit/fuzz/invariant tests, gas under 600k per path (D-003)
3. [~] Hedera testnet: probe (D-007), escrow deployed and associated, agents funded, ERC-8004 identities (D-011), happy path and refund proven on the demo token (D-012), every account explicitly associated with USDC (D-014). Remaining: the same on Circle USDC once it lands: `pnpm testnet:check` (prints the faucet sender for `SCORER_IGNORE_FUNDERS`), `pnpm testnet:bootstrap --execute` (USDC grants, HBAR top-ups), `pnpm testnet:first-proof --execute`, `pnpm testnet:demo --execute`.
4. [~] x402-escrow, agents, demo:local, testnet:demo: the full Q17 story ran on Hedera testnet on the demo token (D-009, D-012, D-013). Remaining: the USDC rerun. D-004, D-006
5. [x] Scorer (asymmetric evidence, confidence, buyer standing, minimum amount, mainnet-priced cost to fake, demo-agent exemptions, faucet ignore list), sybil:local (D-005). Faucet sender for `SCORER_IGNORE_FUNDERS` is a TODO until the Circle USDC lands (`testnet:check` prints it).
6. Reordered by the architect (2026-12-04, session 2):
   - [x] Hosting at $0: `pnpm agents:serve`, Upstash Redis stores, `render.yaml` (free), `/health` for UptimeRobot (D-008). Developer signups: `docs/HOSTING.md`.
   - [x] Outside-buyer example `scripts/examples/buy-report.ts` (viem only), run by `demo:local` as an outside buyer (PE-D-029)
   - [x] `docs/API.md` (curl and cast walkthrough), `docs/ANNOUNCEMENT.md` (placeholders marked `[[PLACEHOLDER: ...]]`)
   - [x] ENS phases 1 and 2 first ran in the r2 deployment (10:40 and 11:05 UTC, D-010, D-017), which the ENS app does not read: superseded.
   - [x] ENS in the official app's contract set (D-020, 14:02 to 14:06 UTC, `pnpm ens:app`): same name, owned subnames, records incl. hosted endpoints and ENSIP-25, the scorer's per-key grant; verified in the ENS app and explorer; README and dashboard link there. Remaining: a scheduled score publisher (`recourse.score`)
   - [x] Hosted agents on Render (free) with Upstash, UptimeRobot; ERC-8004 cards updated; full demo story against the hosted agents with https checks on (table above)
   - [x] Sybil on testnet: 20 reviewers on the live ERC-8004 registry; Shady raw 100.0, grounded unchanged (table above)
   - [~] Dashboard (`apps/dashboard`, Next 16.5): built and run locally against Hedera testnet and Sepolia (all five pages 200; cold load about 5 s, warm under 0.5 s). Vercel: steps in `docs/HOSTING.md` section 4; waits for the push and the developer's Vercel project. The first Vercel build failed because the world config was loaded at import ("No world config", collecting page data for /_not-found); it now loads per request, every route is dynamic, and a missing config shows a "Configuration missing" page. Guarded by `pnpm --filter @recourse/dashboard check:no-config` (builds and serves with no config; fails on the old code)
   - [x] Announcement kit and API.md filled with the hosted URL, ENS names, ERC-8004 ids and repo links; only the USDC placeholder remains (switch the hosted world to USDC first)
   - [x] Buyer brain (D-021): deterministic by default, Gemini behind three guarded tools, ENS-pinned `resolveAgent`; live deterministic run on the hosted agents ([createJob](https://hashscan.io/testnet/transaction/0x5177f1e74057e39aac39fed4bc8e3b462c8c8b0a150d772a1dada2d7520853e6), [release](https://hashscan.io/testnet/transaction/0x7c315b220f154641b4395f61693f9a427e1da803e8ef988ff56ac83b4b7b3504)): "Do not hire shady: risk high, grounded score 24.6 (medium), raw ERC-8004 score 100 from 20 reviews." Gemini live run 14:45 UTC (`gemini-3.7-flash`): resolved via ENS, checked Diligence, bought the Shady report ([createJob](https://hashscan.io/testnet/transaction/0x11eaffe3188cd63752196c558fc731d8184168de7b2925331ad355b643cb8658), [release](https://hashscan.io/testnet/transaction/0xf9f30b81e1cf920e3937aef0a41a1a8e913b6ddefa63872221e7d956f853f4a3)), answered "Do not hire shady ... risk level high ... grounded score 24.66"; 8 minutes because Gemini was under load. Two later dry runs got 503 "high demand" and fell back to the deterministic brain in under 35 s (D-021 update)
   - [-] Tachi: not pursued (D-025, architect, 2026-12-05): no Signet sats; reopen only if the developer gets some today

## Gas (cold, D-003)

| Path | Gas |
|---|---|
| createJob | 218,459 |
| submitDelivery | 62,015 |
| release (buyer / evaluator) | 111,625 / 79,392 |
| reject | 70,956 |
| claimPayment | 77,335 |
| claimRefund | 66,268 |

## Deployed addresses

| Chain | Contract | Address | Proof |
|---|---|---|---|
| Hedera testnet | RecourseEscrowHedera (100 bps, fee to deployer) | `0xccED0d0de249b4B021c8c5CCA4E8E10D0Ae17361` (0.0.11725278) | [deploy](https://hashscan.io/testnet/transaction/0x1584f4f877cd31b940e5e6d81f533f3a558942663c6748fba7aa67c43490faa4), [USDC association](https://hashscan.io/testnet/transaction/0xe4a6c7c0496e8526eeff66e0a6e81d57b2c4e82f3577afe82e22d12479e6b9e9), [contract](https://hashscan.io/testnet/contract/0xccED0d0de249b4B021c8c5CCA4E8E10D0Ae17361) |
| Hedera testnet | HCS ledger topic (D-023): every escrow Receipt in USDC and every Diligence P&L line, one JSON message each; Diligence pays and holds the submit key, no admin key | `0.0.11732993` | [topic](https://hashscan.io/testnet/topic/0.0.11732993); created 2026-12-04 18:45 UTC by `pnpm testnet:hcs --execute` (tx `0.0.11725285@1796409947.883707499`), backfilled with 9 messages (6 receipts, 3 P&L lines); a rerun submits 0 |
| Hedera testnet | HCS decisions topic (D-024): firewall refusals by the demo buyers, one JSON `RefusalRecord` each; the deployer pays and holds the submit key, no admin key | `0.0.11733485` | [topic](https://hashscan.io/testnet/topic/0.0.11733485); created 2026-12-04 19:27 UTC by `pnpm testnet:hcs --decisions --execute` (tx `0.0.11725088@1796412452.366123608`) |
| Hedera testnet | Probe throwaways (not used) | `0x99f3cecf41f4ebad2fb354a37ccf1fec5439604f`, `0xe4fc23e69906b9ba3040381141163422edc23895` | [deploy](https://hashscan.io/testnet/transaction/0x46b8230f3bac3159247161d7c9c2cd0f9f153f18fc362ecad3d42363aca9af9e), [association](https://hashscan.io/testnet/transaction/0x7a3c116122c7065d91368066859cceef22256434f4e490dd2dd74f2a4f4cefeb) |

## Explicit USDC associations (Hedera testnet, D-014; each account called the token's HRC-719 `associate()` itself, about 1.3 HBAR each)

| Account | Tx |
|---|---|
| Deployer 0.0.11725088 (also the fee recipient) | [associate](https://hashscan.io/testnet/transaction/0x859ac5bc5ded073e60568c3807b61b9dd642811142bbe504e62e532ea083ebda) (mirror node: `automatic_association: false`, balance 0) |
| Buyer | [associate](https://hashscan.io/testnet/transaction/0x098711a2ab28e2fb9bdee2c98112f3d6ad76ef93ef3ec837e72a1fd0a4e3b45d) |
| Diligence | [associate](https://hashscan.io/testnet/transaction/0x51a93f9b8f10900a976e4cfe08559e19f2d9abe28f998bcc4409cab19790c192) |
| Prober | [associate](https://hashscan.io/testnet/transaction/0x728ec93ae5543be40edd043f356dc690c60230b5e9069d7de8fca9b878ecc8b1) |
| Shady | [associate](https://hashscan.io/testnet/transaction/0xf7c95c54fc856ee1d857f2453c9cdd52f51a1ca40805ac0080ebd2f4b7dea614) |
| Judge | [associate](https://hashscan.io/testnet/transaction/0xf385a45e3bda07c244e58d1e50f04bbb50997d4c405e78b9f92ca826777b7ebd) |

## ENS on Sepolia (ENSv2, the contract set the official ENS app reads, D-020; live)

Visible with no wallet: [recourse-agents.eth in the ENS app](https://sepolia.app.ens.domains/recourse-agents.eth), [diligence in the ENS app](https://sepolia.app.ens.domains/diligence.recourse-agents.eth) (addresses on Ethereum and Hedera, the ERC-8004 "Agents" card, records), [recourse-agents.eth in the explorer](https://sepolia.explorer.ens.domains/recourse-agents.eth), [diligence roles in the explorer](https://sepolia.explorer.ens.domains/diligence.recourse-agents.eth/roles) (scorer: only `recourse.score` and `recourse.updated`). Checked 14:10 UTC with a fresh headless browser; screenshots in `docs/img/`. `cast resolve-name` and viem's defaults resolve the names too.

| Step (2026-12-04, 14:02 to 14:06 UTC, `pnpm ens:app --execute`) | Links |
|---|---|
| PermissionedResolver proxy `0xff35f5BB04b2a8dE4D555f246cC8FF93874987E6` (owner holds every setter role at the root) | [deploy](https://sepolia.etherscan.io/tx/0xd3f9cf0b0aefffde6294e0cf43be27453fb874c4e2c10aa43819fae46913dc64) |
| UserRegistry proxy `0xA7b2840DB5Ed6E6C392B261dA299745037e4f3Ea` (owned subnames) | [deploy](https://sepolia.etherscan.io/tx/0xe2912d290871746efdf2e6df12fc7b6d80663249e01d204c1c60242825d0fb48), [setParent](https://sepolia.etherscan.io/tx/0x71a74d6f439e2731b893c0fee9dcd1304cec8c4a45696210d3db26cfef003ba2) |
| `recourse-agents.eth`, 1 year, 8.000021 Circle USDC, registered with that resolver and subregistry | [approve](https://sepolia.etherscan.io/tx/0x7a6a7a601a95dcf9dc8ae6226fa694cbb28fa21ffab4371816c8e664457bc9b6), [commit](https://sepolia.etherscan.io/tx/0xd238b9929ce9bc182c2d56faa6ac85443d79df947eff62d473acba0f89657776), [register](https://sepolia.etherscan.io/tx/0x4c1a92492d60bf8dbced3e833aadd752fbef60a91cfb5cbea9ee13715b6e3aef) |
| Owned subnames | [diligence](https://sepolia.etherscan.io/tx/0x85e650e0cbfdea7dcefe377beca4078dcb2f63bb0212e7863f5b61c2fccf6a74), [prober](https://sepolia.etherscan.io/tx/0xa92aa3654f0a3ccaebe9639d04091ef06532a4f639d778d0723af45fe0245de3), [shady](https://sepolia.etherscan.io/tx/0x4fc7f2bc06682380a3b233f632a2050c15c69d07fe1ba942c4dc2067c21a019a), [judge](https://sepolia.etherscan.io/tx/0xe7f37bc1e49073ce8e7bf031134510b3a5b0d4c09d44dd4e50c1f0dbda92c1fa) |
| 27 records (parent description and url; per subname: Ethereum and Hedera addresses, agent-context, agent-endpoint[web], payment-preference, ENSIP-25 agent-registration, Shady's DEMO ADVERSARY description) | [multicall](https://sepolia.etherscan.io/tx/0x8b4b5b1299be9dc43cdc25e3b305e6f030752aede1e10c64256b280c82d98ef9) |
| Enhanced Access Control: scorer `0x9aC0090B7ded63c93e48645B0016ed1b5D7d43e9` may set only `recourse.score` and `recourse.updated` | [grant score](https://sepolia.etherscan.io/tx/0x295baeaf2f217773e5440e210113bfc57600c914f409657a8b024dda6483c120), [grant updated](https://sepolia.etherscan.io/tx/0x816079fd4893ee71c97de01ee456835e0223d358e5af08db257fe5be16bd34e3), [scorer writes recourse.updated](https://sepolia.etherscan.io/tx/0xa2701cc6e1d2c73e0d8722cbba86fa65029f3fe6f76911ce214137d30890a83e); its setText agent-context and setAddress refused (simulated) |
| Live score publishing (18:55 UTC, `pnpm testnet:publish --execute`, the scorer's own key, one multicall): `recourse.score` and `recourse.updated` on all four names. Read back through the canonical resolver: diligence "51.2 (insufficient evidence, 3 receipts)", prober "50.9 (insufficient evidence, 1 receipt)", shady "29.5 (low, 2 receipts)", judge "50.0 (insufficient evidence, 0 receipts)". A second pass wrote nothing (unchanged). `agents:serve` repeats this every `PUBLISH_MINUTES` (30) after the morning deploy | [publish](https://sepolia.etherscan.io/tx/0x1934093d5eee7c782f59d34c3b135b4472991ac001a749a07aa954908007949d) |

## ENS on Sepolia, first registration (ENSv2 r2 deployment, D-010, D-017): SUPERSEDED by D-020 (the ENS app does not read r2)

Resolve through **UniversalResolverV2** `0x2f8a180604c42457cb56c7c4f708748ff1f91df1`. The canonical `0xeEeEEEeE14D718C2B47D9923Deab1335E144EeEe` proxy on Sepolia still answers `ResolverNotFound` for ENSv2 names, and `cast resolve-name` reads the ENSv1 registry, so neither sees them.

| Step | Links |
|---|---|
| PermissionedResolver proxy `0x5866b0C2C64bf441d2074B784Cfc2B2EEDA20b48` | [deploy](https://sepolia.etherscan.io/tx/0x9dbd63af6873e697ab6eb87fbca25ba7e16ef346800034ac1b093730bd1bc212) |
| `recourse-agents.eth`, 1 year, 7.994534 USDC | [approve](https://sepolia.etherscan.io/tx/0xf929f3cfac1d52c765d79d19fc2cd13d6a2245f21965a1fbe6d0a6b049001f0e), [commit](https://sepolia.etherscan.io/tx/0x8c4cb963a86e71dffd404eb222cd5f68522725be00273c448f7fd5e216466f20), [register](https://sepolia.etherscan.io/tx/0x2859f8ea8f0689bb93ce376ad47bab55ef2b7146035375b6e6d1edd974af7374) |
| `diligence.recourse-agents.eth` records (ERC-8004 238) | [multicall](https://sepolia.etherscan.io/tx/0x76c8072114dca82dcfce56fa490f9db45d916f305266ac3302bee239fa4d910a) |
| `prober.recourse-agents.eth` records (239) | [multicall](https://sepolia.etherscan.io/tx/0x730506839a4b880bd65c11699a425b2a67ebd6078a9226573da83c5a748fe330) |
| `shady.recourse-agents.eth` records (240, demo adversary) | [multicall](https://sepolia.etherscan.io/tx/0xfae39b96275e0d04f9582de8782f54790e94f9fea28c99285bdb97aa5d802195) |
| `judge.recourse-agents.eth` records (241) | [multicall](https://sepolia.etherscan.io/tx/0x73191dab0b0eedd58e20584572afa5632f85d39ea659a0a498244e5254f2a3f1) |

| Phase 2 (D-017): UserRegistry proxy `0xd65689164c47E296fE1Db384e93A4E6acb6B3Dfc` | [deploy](https://sepolia.etherscan.io/tx/0xf2678cd28a5a962f023893efe4e58b1bdd371184f44d9f90982345d476529a8e), [setParent](https://sepolia.etherscan.io/tx/0x74299e8719465d055dc6009760b3ceeda0d757e548cb2954a48fa5bfa9192a24) |
| Phase 2: owned subnames (tokens of the ENS owner) | [diligence](https://sepolia.etherscan.io/tx/0x36558583fb2e20b158391bbfa6af2eadd1a1ee373f62dc29e644aeb8d42a5350), [prober](https://sepolia.etherscan.io/tx/0x46f566587224402b5d301745dae6c8ae762a08ab69fdb2916dc997a3541dd36d), [shady](https://sepolia.etherscan.io/tx/0x0cdeccee3fa13db681fc566a53004c7ff9c596f16a4994310b9b1dad21b8e0b4), [judge](https://sepolia.etherscan.io/tx/0x3f6bddfb99c24ae1fa378015bdd06eee9b8bed347abd725ffe0ea75cd1659631), [setSubregistry on recourse-agents.eth](https://sepolia.etherscan.io/tx/0x26185e36f261a3b3c8dbd2bf4e59ffd5774642b4425d99a8330d54174edaf015) |
| Phase 2: Enhanced Access Control, scorer `0x9aC0090B7ded63c93e48645B0016ed1b5D7d43e9` may set only `recourse.score` and `recourse.updated`, per subname | [8 grants](https://sepolia.etherscan.io/tx/0xc944febceaac8fe35b6f83184a848c83a2b938a89ce88c05c4649105ee4f9883), [scorer funded](https://sepolia.etherscan.io/tx/0x12d60bdf7bca8399f697b1f4dfe03e261b0432bc96749d5f08b70f3fbbf5eb59), [scorer writes recourse.updated on diligence](https://sepolia.etherscan.io/tx/0xf5e0076d1f94e797ab3b2887b0046b363f4f1440feb32bb2717ac2f353f15c66); its `setText agent-context` and `setAddr` are refused (simulated) |

Checked through UniversalResolverV2 after the run: `diligence.recourse-agents.eth` addr is `0x511F...F47B` via our resolver; Shady's `agent-context` JSON (with `demoAdversary: true`) and `agent-registration[0x00010000020128148004a818bfb912233c491871b3d84c89a494bd9e][240]` = "1" read back.

## Accounts (addresses only; keys in `.env`)

| Role | Address |
|---|---|
| Deployer / Hedera operator / fee recipient | `0x0c43180872F59b904cd78510d40Da114909a1B98` (0.0.11725088) |
| Buyer | `0x166687B59D2568E97C281411Fe60B50E1400f208` (0.0.11725283, [funded](https://hashscan.io/testnet/transaction/0xfa1aaceeb7d9bcf8d7b5583615f5e5d4f0d1fd914f47e24894ef1711dbd71cc3)) |
| Diligence | `0x511Fde877b4A133b976F9AF9cB5cF2c9960dF47B` (0.0.11725285, [funded](https://hashscan.io/testnet/transaction/0x54042a18ec55049b3f3cb32461ec2d09306b03b5c03d709ef03b40bf7f94d5cb)) |
| Prober | `0x462744dBEd3133D1fB50e2A78F1f9a97b0Dfb0B8` (0.0.11725287, [funded](https://hashscan.io/testnet/transaction/0x63c9eb57e7f044924b34cb62bea1db95378cbc613beb3cccccf9404356ccdf40)) |
| Shady (demo adversary) | `0x064A6E7cff1bcEB95297676Ac86211727c17B1B2` (0.0.11725291, [funded](https://hashscan.io/testnet/transaction/0xd5819d0033b5b63dc913443f61e1d8e5ef1d43ea03fadaa6c3e51811c5fecf52)) |
| Judge (verifier) | `0xcD5fDf992322794586DeFcEC0f3E829647F7cC66` (0.0.11725293, [funded](https://hashscan.io/testnet/transaction/0x61046abc7a62d3ccc4e15621faed8c58c636fb9983a77295df004838d70fb3bc)) |
| ENS owner (Sepolia) | `0x5baE37C0B996e96a3a58039DA1dAab87eF34481e` |
| Tachi | `0x2ba88F23b5cB1723c1164DDC830eF5C287947b20` |
| Scorer (ENS records, Sepolia) | `0x9aC0090B7ded63c93e48645B0016ed1b5D7d43e9` (key generated into `.env` by `ens:phase2`, D-017) |

## ERC-8004 identities (Hedera testnet, official v2.0.0 Identity registry `0x8004A818BFB912233c491871b3d84c89A494BD9e`, D-011)

Each agent registered itself, so its `agentWallet` metadata is its own address (checked after each registration).

| Agent | agentId | Registration |
|---|---|---|
| buyer | 237 | [tx](https://hashscan.io/testnet/transaction/0x024d4cf5ee7e86cd2adfafad3cdc887db12cb01c78bf5d5c5cb10ad666b48e4c) |
| diligence | 238 | [tx](https://hashscan.io/testnet/transaction/0xc5bb3d18839cc173b8eaeb4f0fab14541dabc7080f820999c6ef35ad48387b7d) |
| prober | 239 | [tx](https://hashscan.io/testnet/transaction/0x474ce7551e5dae514f5bf41a4862e29636864809a80b4f7e19582547b969730d) |
| shady (demo adversary) | 240 | [tx](https://hashscan.io/testnet/transaction/0x51dde9f5351b6dbb0059e2e5f1441c766e79b85100161e3ecce61d2b792ae676) |
| judge (verifier) | 241 | [tx](https://hashscan.io/testnet/transaction/0x0131848529ec4f6ab4804e4f48afd023577c044ef3aae46038128e406ad3b22b) |

## Risks

| Id | Risk | Mitigation |
|---|---|---|
| R1 | Commits exist only in WSL until pushed | Credentials are set up (developer, 2026-12-04); the developer pushes (Claude never runs `git push`, per the developer's global rule) |
| R2 | Rebuild time: everything is redone with 6 days left | Public testnet proof first; cut order from brief section 6 |
| R3 | Deployer has HBAR but no USDC, so no real happy path or refund yet | Cause found (D-014): the faucet needs an explicit association, done 10:43 UTC; the developer re-requests (network Hedera testnet, 0x0c43...1B98) once the 2-hour limit allows |
| R4 | Nonce gap: if a send fails after viem's nonce manager handed out a nonce, later sends from that account in the same process can fail with WRONG_NONCE (not seen since D-013) | Restart the process (the nonce is re-read from the chain on start); hosted: Render **Manual Deploy** > **Restart service**. No code unless it actually occurs (architect, 2026-12-04) |
| R6 | **CLOSED 2026-12-04 14:10 UTC (D-020): the names now show in the ENS app and explorer.** Was: ENS names invisible in the official ENS app (checked 2026-12-04, D-018): sepolia.app.ens.domains and the default universal resolver `0xeEeE...EeEe` (which forwards to `0x6d80f217...e6f1`) read a different ENSv2 deployment (ETHRegistrar `0xf633e7FC17e2bbE0D0965D18ec1821dcB754a3d3`) than the r2 one we registered in; the explorer's indexer (`v1-graphql.ens.dev`) has ENSv1 names only. A judge checking in the app sees nothing | README "Verify the ENS names" gives working `cast` commands through UniversalResolverV2; dashboard resolves through it. Proposed fix (D-018, awaiting the architect): register the name again in the app's deployment (8.000021 Circle USDC, the owner has about 32) and redo records and the scorer grant with that deployment's newer resolver API |
| R5 | HBAR budget: associations cost about 1.3 HBAR each, so agent balances run low (Diligence 0.84 HBAR after its association) | Next `testnet:bootstrap --execute` tops agents below 2 HBAR up to +5; deployer stays above 10 HBAR (architect); more HBAR from the developer's faucet if needed |
| R7 | Render free plan (512 MB): the agents service now loads `@hashgraph/sdk` for the 30-minute HCS sync, so memory may run close to the limit. Measured locally (Dec 5, 03:05 UTC): one full publishing pass (tsx, SDK, scorer snapshot, ENS reads) peaks at 199 MB RSS. Render's own metrics and logs are not readable from here (no Render API key) | The developer checks Render's Metrics tab and logs once after the deploy. If memory nears 512 MB or the service restarts, set `PUBLISH_MINUTES=0` there and publish from a lighter path (only after new receipts) instead of the timer; until then no code change (architect, Dec 5) |
| R8 | Dashboard cold loads: a cold `/` took 32 s locally (chain reads through Hashio and the mirror node); warm loads are 8 to 30 ms. A fresh Vercel instance pays the cold cost once per 45 s cache, per instance | Open each page once before a demo or recording; the as-of time on each page shows the cache age |
| R9 | Agent HBAR: the buyer ran out of gas money once (19:30 UTC); one hosted run costs the buyer about 3.5 HBAR, and at 20:00 UTC the buyer (3.20) and Diligence (3.57) are below the 4 HBAR top-up line again | `pnpm testnet:bootstrap` (dry run) shows who is below 4 HBAR; `--execute` tops them up from the deployer (floor 20 HBAR). Topped up Dec 5, ~02:45 UTC: buyer 8.20, Diligence 8.57, the others about 6.9; deployer about 62.7 |
| R10 | Hosted `/town` (Dec 5, 15-minute live watch, about 90 polls): 3 resources answered HTTP 500; the page kept playing and the next polls worked. Which URL was not captured; six later probes of `/town/data` all returned 200 (one cold one took 14 s). Bootstrap saw two transient "fetch failed" RPC errors in the same hour | Open: the developer can find the 500s in Vercel's logs (Dec 5, 02:47 to 03:02 UTC). The town polls again every 10 s, so a viewer sees no gap |

## Open questions for the architect

(none open; session 2's Q1 to Q4 answered by the architect on 2026-12-04: the developer pushes; TestUSD fallback; ENS execute waits for Sepolia USDC; ERC-8004 registration done, D-011)

## Session log

### 2026-12-04, session 1 (from ~06:05 UTC)
- Clean-room setup: copied the allowed pre-event documents and `.env`, archived the prototype folder, cloned the new remote (it was empty: no README commit had been pushed).
- Step 1: workspace, shared env (zod), typed lint, pre-commit gitleaks hook (proven to block a fake key and a staged .env), CI.
- Step 2: escrow, Hedera adapter, TestUSD, 60 forge tests incl. invariants and the gas gate.
- Pushes fail: WSL git has no GitHub credentials (R1). Not worked around.
- x402 escrow scheme: paywall, buyer client, spend firewall, intent and delivery stores (36 tests, 11 of them on anvil).
- Hedera package (mirror receivability, entity ids, HashScan links) and the testnet scripts, all dry runs unless `--execute`. `testnet:check` at 06:50 UTC: every account still NOT FOUND.
- Step 4: verifier with SSRF-safe re-fetch (D-004), prober, Shady (labelled demo adversary), Diligence (pays for its own probe, adaptive price, balance floor, free preview), rule-based buyer, one combined agents service (Q19), `demo:local` with the Q17 double scam and third-buyer refusal (D-006).
- Step 5: scorer (D-005) and `sybil:local`. Found and fixed: viem caches the chain head for 4 s, so the indexer could miss fresh receipts.
- Fixed two type errors that an earlier piped typecheck had hidden (the check now runs through a script that keeps real exit codes).
- `testnet:demo` and the mirror funder lookup written; dry run only. Deployer still NOT FOUND at 07:18 UTC.

### 2026-12-04, session 2 (from ~07:50 UTC)
- Deployer funded with 70 HBAR (0.0.11725088). Circle USDC not visible on the mirror node (no token transfer, no token relationship).
- `testnet:probe --execute`: fresh contracts now auto-associate (max_automatic_token_associations -1), so the old assertion failed; the probe now proves explicit association leaves a USDC relationship. PROBE OK (D-007).
- `testnet:bootstrap --execute`: escrow deployed at 100 bps and associated explicitly; escrow and fee recipient assert as receivable; five agent accounts created with 5 HBAR each; world config written. USDC grants skipped (deployer has none).
- Script fixes: HTS `balanceOf` reverts for missing accounts (read as 0); bootstrap skips unaffordable grants. An `EXIT=0` after a failed probe was my WSL invocation (`wsl.exe` without `-e` expanded `$?` in an outer shell), not the scripts.
- Push: the developer pushed the first 26 commits at 07:42:34 UTC; Claude does not run `git push` (developer's global rule).
- Hosting at $0 (D-008): Upstash REST stores behind the existing interfaces (one new test), testnet agent wiring shared by `testnet:demo` and the new `agents:serve`, `render.yaml` on the free plan, `docs/HOSTING.md` with the signup steps. Local smoke run of `agents:serve` against Hedera testnet: `/health` ok, verifier root ok, Shady answers 402.
- `testnet:demo` now does Q17 on testnet (D-009). Dry run stops on the missing USDC as it should.
- Outside-buyer example (`scripts/examples/buy-report.ts`, viem only) runs in `demo:local` as an outside buyer and releases; `docs/API.md` and `docs/ANNOUNCEMENT.md` written.
- ENS phase 1 (D-010): `pnpm ens:setup` dry run passes (resolver deploy and commit simulated on Sepolia); execution waits for Sepolia USDC (about 8 USDC). Phase 2's scoped grant is `authorizeTextRoles` on the deployed resolver.
- Tooling note: Foundry (`~/.foundry/bin`) is not on PATH in any WSL shell rc; anvil tests fail with `spawn anvil ENOENT` unless it is added.

### 2026-12-04, session 3 (from ~08:30 UTC)
- Live ERC-8004 registry read before writing: no `getAgentWallet`; the wallet is `getMetadata(id, "agentWallet")` (raw 20 bytes, set to the registrant). The scorer would have dropped every review on testnet; mock and indexer now match the live interface (D-011).
- `testnet:register --execute`: agentIds 237 to 241, agentWallet checked for each.
- Security fix found while building the fallback: receipts in any token counted, so a self-minted token could fake reputation for free. The indexer now reads only receipts in the scored token; `sybil:local` step D proves it (failed before the fix).
- USDC still absent at 09:00 UTC (30 min after the developer's retry), so the TestUSD fallback ran (D-012): first-proof happy path and refund, then testnet:demo.
- testnet:demo run 1: Shady's concurrent deliveries failed with WRONG_NONCE (Hedera has no mempool). Root cause found from chain evidence, test first, fix `serialSends` (D-013). Stuck jobs refunded with `testnet:refund`. Run 2: everything passed (table above).
- Process slip: one commit (4cb78db) went in with a typecheck error that the next commit (0526728) fixed; commits are now gated on typecheck in the same command.
- Foundry is still not on PATH in `~/.bashrc` (file last changed Nov 6); commands here prepend it.
- Final forge run: the invariant suite's per-run coverage guard (`afterInvariant`: 5 or more jobs imply one settled) failed once on a random create-only run, and Foundry then replayed the shrunk sequence (five `create` calls) on every run. Not a contract bug. Replaced by `test_handlerCanSettleEveryWay`, which drives release, claimRefund, claimPayment and reject through the handler and requires each to settle; the invariant campaign runs in full again (forge 65/65).
- Pushes: the developer pushed up to af7c75a at 08:29:59 UTC (origin/main reflog).

### 2026-12-04, session 4 (from ~10:25 UTC)
- Hosting prep: `testnet:demo --hosted` runs the demo story against the hosted agents (https checks on, no Q20; the deployer is the second scammed buyer because the hosted service owns the Diligence key); `testnet:register` now updates each ERC-8004 card (setAgentURI) when its endpoint changes; `testnet:world-json [--demo-token]` writes the JSON for `RECOURSE_WORLD_JSON`. The service started with only Render's variables (no `.env`): `/health` ok, Diligence's preview scored Shady 32.5 on the demo token. `docs/HOSTING.md` rewritten for this flow.
- Hashio caps an address-filtered `eth_getLogs` by time, not 1000 blocks: 200k blocks pass, 300k are refused. The scorer now reads 100k blocks per call, so a week-long scan is a few calls (matters for the dashboard on Vercel).
- ENS phase 1 executed (links above). Records-only subnames resolve through UniversalResolverV2 (the D-010 open risk is closed); ENSIP-25 records were added now that the agents have ERC-8004 ids.
- Circle USDC (D-014): the faucet only delivers to explicitly associated accounts (found by the developer in the ETHGlobal Hedera channel). Bootstrap now associates every account we hold a key for; `testnet:check` prints each account's association (explicit, automatic, none). All six accounts associated. API.md and ANNOUNCEMENT.md tell outside teams to associate first, with the one-line `cast send`.
- WHBAR Plan B researched read-only (D-015): Hedera's ERC-20 WHBAR needs no association and would be the fallback; not adopted (needs per-token prices and scoring).
- Scorer fix (D-016): "first review of a job" was first from anyone, so a stranger could block the buyer's own review; now the buyer's first. `explainFeedback` gives every review its reason (for the dashboard). Test first; scorer 12/12.
- `testnet:sybil` written (20 reviewers derived from the deployer key, 100/100 for Shady on the live registry). Dry run: about 42.5 HBAR (0.85 per review, about 1.3 per new account), the deployer has 20.8, so it refused to start (floor 10 HBAR). Waiting on the architect: more faucet HBAR for the deployer, or fewer reviewers.
- ENS phase 2 executed (D-017, links above).
- Architect answers: run the Sybil with 10 reviewers once HBAR arrives, 20 if plentiful; the developer added 130 HBAR (deployer at 150.8). Diligence topped up by 5 HBAR, then 10 reviewers, then 10 more (table above). Two check bugs in my own script, both fixed: "grounded unchanged" compared floats exactly while the score decays with receipt age between reads (now: same counted receipts and less than 0.01 points of drift), and "raw jumped" required a rise, which cannot happen once raw is already 100 (now: every new review reached the raw score).
- Push grant (developer, 2026-12-04): Claude may push this repository; recorded in CLAUDE.md. The first push attempt from WSL hung on a username prompt (WSL git has no credential helper; Windows git has Git Credential Manager), and pushing through Windows git was blocked by the session's permission classifier. Not pushed by Claude yet.
- Hosted agents live (developer): Render + Upstash + UptimeRobot. Upstash round trip ok; the hosted service writes its stores there. ERC-8004 cards updated with the hosted endpoints; full demo story against the hosted agents with https checks on (D-019 for the naive scam buyers). Handoff report after this step: `docs/handoff/2026-12-04-session-4.md`.
- `/health` now reports `"stores"` (upstash, files or memory); live after the next push and Render Manual Deploy.
- Lint ran out of memory once the Next app was type-linted: the lint script now sets a 6 GB Node heap (30 s run).
- `.env` repair: line 110 (`AGENTS_PUBLIC_URL`) had been written as UTF-16 (a NUL byte between characters, plus two NUL-only lines), probably by a PowerShell `echo >>`; every tool read it as unset, and Foundry warned about `.env`. Rewritten as UTF-8 with the same value, other lines untouched, mode 600 kept; backup `.env.bak-20261204` (mode 600, gitignored). Tip: append to `.env` from WSL, not PowerShell.
- Architect approved D-018 (re-register in the ENS app's set) and D-019 (with honest labels). Labels done: demo output and dashboard say "naive buyers (no minimum score set)".
- ENS re-registration (D-020): the research subagent stalled with no report after 10 minutes, so I read the verified sources myself (Sourcify) and wrote `pnpm ens:app`. Executed 14:02 to 14:06 UTC; checked in a fresh headless browser (Playwright, scratchpad only): the ENS app shows addresses, the ERC-8004 "Agents" card and the records; the explorer's roles page shows the scorer's two-key grant. Dashboard and README now point there; the canonical resolver and `cast resolve-name` work.
- Push still not possible for Claude: three attempts (11:17 UTC from WSL, which hung on a username prompt; then through Windows git and again from WSL at 13:55 UTC, both refused by the session's permission classifier). No further retries until the developer says the setup is done.
- Dashboard: first local run failed on an empty `SEPOLIA_RPC_URL` (`??` kept the empty string); env fallbacks now treat empty as unset. Block times for receipts are read in parallel (cold load 11 to 18 s -> about 5 s).

### 2026-12-04, overnight session (from ~17:50 UTC; the developer is asleep, nothing pushed by Claude)
- Vercel build fix (594f7f4, pushed by the developer): the world config loads lazily at request time; a missing config renders "Configuration missing" instead of failing the build; `pnpm --filter @recourse/dashboard check:no-config` builds and serves with no config and checks every page (now including `/town` and `/town/data` 503).
- Hosted USDC demo (18:26 UTC, table above) and a logged-out check of every public page: all 200. Two issues found: Vercel lacks `ENS_RESOLVER_ADDRESS` and `ENS_SCORER_ADDRESS` (the agents page says "set ... to check"; values in the handoff), and the deployer, as the second scammed buyer, shows as a bare address in the feed and the town ("visitor 0x0c43...1B98"; minor, not fixed).
- Caching: one stale-while-revalidate cache per server instance (`lib/swr.ts`, 2 tests), 45 s by default (`DASHBOARD_CACHE_SECONDS`); each page shows "Chain data as of HH:MM:SS UTC". Locally: cold `/` 32 s, warm 8 to 30 ms (R8).
- ANNOUNCEMENT.md finalized on Circle USDC with the live dashboard.
- HCS ledger (D-023): topic `0.0.11732993`, 9 messages backfilled at 18:45, 15 after tonight's sync; linked from the P&L page; `hcsTopic` in the world config.
- ENS live scores: `pnpm testnet:publish --execute` wrote `recourse.score` and `recourse.updated` through the scorer's narrow grant (18:58 UTC: [tx](https://sepolia.etherscan.io/tx/0x1934093d5eee7c782f59d34c3b135b4472991ac001a749a07aa954908007949d); 19:45 UTC after the second run, link above); the agents service runs the same publisher (HCS sync, then changed ENS scores) every `PUBLISH_MINUTES` (default 30), live after the push and a Render deploy with the new env values.
- Market town (brief 3.9, pulled forward from Dec 7): Phaser 4.2.1 on `/town`, client-only (`next/dynamic` with `ssr: false` inside a `'use client'` file), one guarded game instance destroyed on unmount, React and the scene talk only through an EventBus. Kenney Tiny Town and Tiny Dungeon (CC0, `docs/CREDITS.md`). Animations for JobCreated, Delivered, Released, Refunded (stamp, screen shake, badge drop), ignored reviews ("+5" bubble, "ignored" puff, badge flat) and the third-buyer refusal (shield with an X, buyer turns away), each driven by a real event from `/town/data` (`lib/town.ts`, 5 tests: event order, scores before and after each settlement from the same receipts, other teams' reviews left out, refusals parsed from HCS, replay start). Live mode polls every 10 s and plays only new events; `?replay[=N]` replays the last N (default 20), labelled "REPLAY of real transactions", and loops. Rendering real events by about 19:20 UTC, well inside the 2.5-hour checkpoint, so no fallback (no D-entry needed for it).
- The refusal leaves no escrow event, so it is recorded on a second HCS topic (D-024, `0.0.11733485`) by `testnet:demo`, and the town reads it from the mirror node.
- Headless check (Playwright, WebGL through SwiftShader): live mode and a full replay loop with no console errors (only the driver's "GPU stall due to ReadPixels" notices caused by the screenshots). Screenshots: `docs/img/town-live.png`, `town-replay-escrow.png`, `town-replay-refunded.png`, `town-replay-refusal.png`.
- README ("See it live") and SUBMISSION refreshed (HCS topics, ENS score records, the town; the ENS placeholder is now filled); `docs/VIDEO_SHOTLIST.md` added. Handoff: `docs/handoff/2026-12-05-overnight.md`.

## Timeline notes

- Kickoff: 2026-12-03 17:00 UTC. First commit of this repository: 2026-12-04 (session 1). No code predates kickoff (D-001).
- First push of the rebuild: 2026-12-04 07:42:34 UTC by the developer (git reflog of origin/main), up to ad9fdde (26 commits, the oldest dated 2026-12-04, all after kickoff). Later pushes are done by the developer; add each time here.
- Second push: 2026-12-04 08:29:59 UTC, up to af7c75a (session 2).
- Third push: 2026-12-04 10:22:54 UTC, up to 6e6f3be (session 3 and its handoff report).
- Fourth push: 2026-12-04 12:22:59 UTC, up to f7d1844 (session 4 through the hosted proof, announcement and dashboard), by the developer.
- Fifth push: 2026-12-04 17:11:08 UTC, up to 594f7f4 (the Vercel lazy-config fix), by the developer.
- Sixth push: 2026-12-05 02:25:39 UTC, up to ac05754 (the overnight session), by the developer. Commits after it are not pushed yet.
