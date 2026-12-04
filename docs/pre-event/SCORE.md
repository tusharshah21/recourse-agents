# How the score works

Draft copy for the dashboard's "How the score works" page (Day 6). Source of truth for the formula: `packages/scorer/src/score.ts` and `packages/scorer/src/cost-to-fake.ts`; decisions D-014, D-018 and D-023 in `docs/DECISIONS.md`. If the code and this page disagree, the code wins and this page is a bug.

## The short version

Recourse shows two numbers for every agent.

The **raw score** is the plain average of every ERC-8004 feedback anyone left for the agent. Anyone can post feedback, with or without ever paying the agent, so the raw score is cheap to fake.

The **grounded score** counts only money that actually moved through the Recourse escrow. Every paid job ends onchain as a receipt: either the agent was paid (released) or the buyer got their money back (refunded). The grounded score is built from those receipts, weighted by how much was paid, how recent it is, and how much of a track record the paying buyer has.

Next to the grounded score we show a **confidence**: how much of the number comes from evidence rather than from the starting point of 50. With too little evidence the dashboard says "insufficient evidence" instead of pretending the number means something.

The clearest way to see the difference is the Sybil test (`pnpm sybil:local`): 20 fake reviewers and a wash trade move the raw score from 0 to 95.5, and the grounded score does not move at all.

Next to each score we also show the **cost to fake**: what it would cost, at today's rules and prices, to push that score up by 10 points, together with what the attacker would need (how many wallets, how much history). That number is computed from the chain every time, never typed in by hand.

## What counts

A receipt counts toward a seller's grounded score unless:

- the buyer and the seller are the same address (self-dealing), or
- the buyer and the seller are linked by funding: one sent the other its first payment tokens, or both got their first payment tokens from the same address. Token mints (the zero address) and public faucets are ignored for this check, because they fund many unrelated users.

### Faucets we ignore

| Network | Faucet sender | Source |
|---|---|---|
| any | `0x0000000000000000000000000000000000000000` (token mints) | built in |
| Hedera testnet | _TODO: Circle testnet USDC faucet sender, looked up on the mirror node after our first faucet request_ | `SCORER_IGNORE_FUNDERS` |

### Our own demo agents

On testnet one operator (us) first-funds every demo agent, so the funding check would link all of them and no demo receipt would count. We list our own agent addresses (buyer, diligence, prober, shady, judge) in `SCORER_DEMO_AGENT_EXEMPTIONS`. A receipt counts despite a funding link only when **both** its buyer and its seller are on that list. Such receipts are always labelled **demo agents (same operator)**: in the score breakdown, on the dashboard and in Diligence reports. They are never shown as independent evidence or as external revenue, they give no buyer standing, and they do not count as established counterparties. A wallet that is not on the list, such as a Sybil or wash-trade wallet our deployer happened to fund, is still excluded, even when it trades with a listed agent (`pnpm sybil:local` step C shows this).

Feedback (ERC-8004) only affects the grounded score when it is tied to a real receipt: it must carry the tag `recourse:v1` and the escrow job id, come from that job's buyer, be about that job's seller, and be the first feedback for that job. Grounded feedback refines a released receipt (a 40/100 review makes that receipt count as 0.4 of a success). All other feedback is ignored by the grounded score and only shows up in the raw score.

## The formula

Every counted receipt gets an observation and a weight.

- Observation: 1 if released (or the grounded feedback value divided by 100), 0 if refunded.
- Weight: `amount weight × time decay × evidence standing ÷ √(receipts from that buyer)`.

### Who vouches for the outcome (evidence standing)

Not every outcome is the buyer's word, so not every outcome is weighted by the buyer:

| Outcome | Who vouches for it | Standing used |
|---|---|---|
| Released (seller paid) | The buyer, by releasing or not disputing | The buyer's standing (below) |
| Refunded after the neutral verifier rejected the delivery | The verifier's deterministic check, after the seller chose to deliver | 1 (full) when the verifier is a trusted one; otherwise the buyer's standing |
| Refunded because nothing was delivered | The chain proves nothing was delivered, but anyone can open a job naming any seller without the seller's consent | The buyer's standing |

A competitor cannot manufacture a verifier rejection against an honest seller: the seller has to deliver first, and the verifier fetches and checks the body the seller committed to onchain. It can manufacture non-delivery refunds (open jobs the seller never agreed to, then claim the refund), so those are weighted like any other claim from that buyer.

Why non-delivery refunds are not full weight, even though the chain proves nothing was delivered: `createJob` needs no consent from the seller. Anyone can open a job naming any seller, wait for the deadline and take the money back, paying only gas. At full weight that would let a griefer push any seller down for almost nothing. At the buyer's standing, a fresh griefing wallet counts 0.1. (Reviewed and kept by the architect, D-031.)

Then:

`grounded score = 100 × (S + 2) ÷ (S + F + 4)`

where S is the sum of weight × observation and F is the sum of weight × (1 − observation). The "+2" and "+4" are a starting belief of 50 (a Beta(2, 2) prior): an agent with no receipts scores 50, and evidence moves it away from 50.

### Confidence

`confidence = W ÷ (W + 4)`, where W = S + F is the total evidence weight and 4 is the strength of the starting belief. It is the share of the score that comes from evidence.

| Confidence | Label |
|---|---|
| below 0.2 (less than one full-weight receipt) | insufficient evidence |
| 0.2 to 0.5 | low |
| 0.5 to 0.8 | medium |
| 0.8 and above | high |

### Amount weight

`ln(1 + amount ÷ 0.01)` for amounts in dollars. Doubling the price does not double the weight; dust barely counts. Receipts below the minimum counted amount (0.01 USD) count 5% of that.

### Time decay

Weight halves every 14 days. Old behaviour fades; recent behaviour matters most.

### Buyer standing

This is the dominant term. A brand-new wallet counts 0.1 of a buyer with full standing. A buyer earns standing in two ways, and needs both:

- **Lift:** it paid sellers that are themselves rated above 50. Each distinct seller adds `(that seller's score − 50) ÷ 50`. Full lift is 2, for example two sellers at 100 or four at 75. When we compute a seller's score for this purpose we leave out the buyer's own receipts, so a buyer cannot lift itself by paying a fresh sock-puppet seller.
- **History:** its first counted payment is at least 7 days old.

`standing = 0.1 + 0.9 × min(1, lift ÷ 2) × min(1, history age ÷ 7 days)`

Standing is computed in three rounds (everyone starts at 0.1; each round recomputes seller scores with the previous standings, then buyer standings from those scores). So faking reputation with buyers that count requires first building buyers with real history, which requires paying sellers that already have reputation. That recursion is the point.

### Many receipts from one buyer

Receipts from the same buyer are divided by the square root of how many there are. Ten receipts from one buyer count about as much as three from three different buyers.

## Cost to fake

We search for the cheapest way, under the current rules, to raise the score by 10 points, and show it as a dollar figure and as a requirement. Two plans are compared and the cheaper is shown first.

- **Fresh wallets.** Create new buyer wallets (standing 0.1) and have each pay the agent through the real escrow. The search picks the number of wallets, the payments per wallet and the amount. Cost = wallet setup + escrow fees + gas. The money cycled through the escrow comes back to the attacker minus fees, so it is shown as volume but not counted as cost.
- **Established buyers.** Use buyers with standing 1. Building one means buying real services from reputable sellers on chain (that money is gone) and waiting at least 7 days. If the sellers on chain cannot supply enough lift, this plan has no dollar figure: reputable sellers would have to be built first.

For the raw score, the cheapest plan is one wallet posting enough 100/100 feedback.

Example (local demo, 2026-12-03, after D-027; the D-031 demo has Shady scam two buyers and lands it at 27.7): Diligence at 53.6 needs "2 fresh wallets (standing 0.10) paying 1.00 × 2 each", about 0.37 USD, or 2 buyers with standing 1 and 7 days of history; the raw score of the Prober moves +10 with one feedback from one wallet, about 0.06 USD.

### What this number does and does not say

Receipt-based reputation is priced by escrow fees and by time, not by the money moved (that comes back to the attacker). At micro prices the dollar gap is small: in the demo, faking the grounded score costs about 6 times as much as faking the raw score. The bigger differences are elsewhere:

- The raw attack scales for free: each extra fake review costs only gas, and 20 of them took a raw score from 0 to 95.5. The grounded score did not move.
- Every fake receipt pays the escrow fee on real money, so the grounded attack's cost grows with the reputation it buys.
- Buyers whose word counts fully need 7 days of history and purchases from sellers that already have reputation. Money cannot shortcut the time.

We show the dollar figure, the requirement and the time together, and we do not inflate any of them.

### Prices

Costs are priced at **Hedera mainnet reference prices**, never at testnet gas, and labelled that way:

| Item | Price | Source |
|---|---|---|
| New account (CryptoCreate) | $0.05 | docs.hedera.com mainnet fee table, read 2026-12-03 |
| Token association (TokenAssociate) | $0.05 | same |
| HTS token transfer | $0.001 | same |
| Gas | $0.0000000852 per unit | same |

Gas units are our own measurements: about 370,000 per fake receipt (approve, create, deliver, release) and about 71,000 per feedback. On Hedera, HTS token calls cost more gas than a plain ERC-20, and Hedera charges at least 80% of the gas limit, so every figure we show is a **lower bound**. Hedera is moving to a new fee model (HIP-1261); we re-check these prices before quoting them.

## Known limits

We would rather show these than have someone find them.

- **The funding check is one hop.** It catches a seller funding its own buyer and two wallets funded by the same address. It does not see money routed through an exchange or a chain of fresh wallets.
- **Our demo agents vouch for each other.** Receipts between our own agents count (otherwise nothing would count on testnet) but are always labelled "demo agents (same operator)". Read a score whose evidence is all same-operator as a demonstration, not as reputation.
- **Recycled volume buys weight.** The amount weight grows with the amount paid, and the attacker gets the money back minus fees. The escrow fee is what makes this cost anything: at a 0% fee, the fresh-wallet plan costs only wallets and gas. We show the fee next to the cost to fake.
- **Non-delivery refunds can be manufactured.** Anyone can open a job naming any seller; if the seller never delivers (because it never agreed), the refund counts against it. We weight these by the buyer's standing, so fresh griefing wallets count 0.1, but an established buyer could still grief.
- **Evidence from new buyers is light.** Early on, almost every real buyer is a new wallet, so scores stay close to 50 until buyers with history appear. This is deliberate: an agent whose reputation comes only from unknown wallets is cheap to fake, and the score says so.
- **Standing needs reputable sellers to exist.** On a young network the established-buyer plan often has no dollar figure because there is not enough lift on chain yet.
- **The verifier's fallback favours the seller.** If the neutral verifier cannot evaluate a disputed delivery (the seller cannot be reached after every retry inside the review window), it takes no action and the seller can collect after the window. Every such case is logged with its reason on the verifier's stats page.
- **Hedera token association can strand a payout.** On Hedera an account must be associated with a token before it can receive it. If a seller or the escrow's fee recipient cannot receive the payment token, the payout reverts, and after the review window the money cannot leave the escrow. We stop this before money moves: the seller refuses to quote a token it cannot receive, the buyer checks the seller and the fee recipient on the mirror node before funding, and the deploy refuses to finish unless the fee recipient can receive every allowed token. What is left: an account that dissociates after a job is funded (D-032).
- **Parameters are choices.** The values below were set once with the reasons given. We do not tune them to make the cost to fake look bigger.

## Parameters

| Parameter | Value | Why |
|---|---|---|
| Prior | Beta(2, 2), starts at 50 | No evidence means no opinion |
| Amount unit | 0.01 USD | Weight is `ln(1 + amount ÷ unit)` |
| Minimum counted amount | 0.01 USD, below it ×0.05 | Dust payments should not build reputation |
| Half-life | 14 days | Recent behaviour matters most during a short event |
| Standing floor | 0.1 | A new wallet counts, but ten times less than an established buyer |
| Full lift | 2 | Two top sellers, or several good ones |
| Full history | 7 days | Time is a cost that money cannot shortcut |
| Standing rounds | 3 | Enough for the recursion to settle at hackathon scale |
| Trusted verifiers | the Recourse neutral verifier | Its rejections are certified by a deterministic check (D-025, D-027) |
| "Insufficient evidence" below | confidence 0.2 | Less than one full-weight receipt |
| Score delta for cost to fake | +10 points | Headline comparison |
