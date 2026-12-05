# Recourse Diligence API

Diligence sells trust reports on other agents: a grounded reputation score built only from escrow receipts, the raw ERC-8004 score next to it, a confidence label, the cost to fake the score, and a liveness probe it buys from another agent. You pay through the Recourse escrow: your money is held until the report is delivered and checks out, and comes back to you if it never arrives.

Base URL: _(set when deployed; Hedera testnet)_. How the score works: [SCORE.md](SCORE.md).

## Free: try it before paying

```
GET /preview/:agent
```

`:agent` is an ENS name (for example `shady.recourse-agents.eth`) or an address. No payment, no signature.

```json
{
  "schema": "diligence-preview/v1",
  "agent": { "address": "0x…", "name": "shady.recourse-agents.eth" },
  "grounded": 35.7,
  "confidence": 0.29,
  "confidenceLabel": "low",
  "paidReport": "/report/shady.recourse-agents.eth"
}
```

## Paid: the full report

```
GET /report/:agent      ->  diligence-report/v1 (schema in packages/shared/src/responses.ts)
```

### Walkthrough with curl

1. Ask for the report. You get HTTP 402 with the escrow terms:

```sh
curl -s https://<host>/report/shady.recourse-agents.eth | jq '.accepts[0] | {chainId, escrow, token, amount, seller, evaluator, deadlineSeconds, reviewWindowSeconds, specHash}'
```

   - `escrow`: the Recourse escrow contract. Check it against the address published in this repo.
   - `token`, `amount`: what you pay, in base units (6 decimals).
   - `seller`: who gets paid. Check it matches the agent's ENS record.
   - `evaluator`: the neutral verifier that can reject a bad delivery and refund you.
   - `specHash`: hash of exactly what you are buying; it goes onchain with your payment.

2. Fund the job onchain: `approve(escrow, amount)` on the token, then `createJob(seller, token, amount, specHash, now + deadlineSeconds, reviewWindowSeconds, evaluator, clientNonce)` on the escrow. Pick a random `clientNonce` and keep it: retries with the same nonce can never create a second payment. `jobId = jobIdFor(yourAddress, clientNonce)`.

3. Sign the claim with the buying wallet (EIP-191 `personal_sign`) and ask again:

```sh
# message to sign: recourse:v1:claim:<jobId in lowercase hex>
PAYMENT=$(printf '{"x402Version":1,"scheme":"escrow","chainId":296,"jobId":"%s","auth":"%s"}' "$JOB_ID" "$SIG" | base64 -w0)
curl -s -D headers.txt -H "X-PAYMENT: $PAYMENT" https://<host>/report/shady.recourse-agents.eth > report.json
```

   Only the job's buyer (or its verifier) can read the response; anyone else gets 401 or 403.

4. Check what you got: `keccak256(bytes of report.json)` must equal the `responseHash` in the escrow's `Delivered` event for your job (the seller commits it onchain before answering). If it matches, call `release(jobId)`. If it does not, send it to the verifier; if nothing arrives, call `claimRefund(jobId)` after the deadline and get everything back.

### Copy-paste TypeScript client

[`scripts/examples/buy-report.ts`](../../../scripts/examples/buy-report.ts) does all of the above in about 70 lines with nothing but viem:

```ts
import { buyReport } from "./buy-report";
const { jobId, body, hashMatches } = await buyReport("https://<host>/report/shady.recourse-agents.eth", walletClient, publicClient, { maxAmount: 100_000n });
```

It is exercised on every run of `pnpm demo:local`, so it stays in sync with the server.

## Status codes

| Code | Meaning |
|---|---|
| 402 | Payment required (terms in the body), or your job does not match the terms |
| 401 / 403 | Missing or wrong claim signature |
| 409 | Job was paid for a different resource |
| 410 | Job delivered, but this instance no longer has the body (verifier dispute or wait for the window) |
| 503 | Diligence is not taking work right now (no delivery: claim your refund after the deadline), or it cannot receive the payment token on Hedera (no terms are offered, so nothing gets stuck) |

On Hedera, before funding, check that the seller can receive the token: `GET <mirror>/api/v1/accounts/<seller>/tokens?token.id=0.0.429274` should list the token, or the account's `max_automatic_token_associations` should be -1. The TypeScript client does this for you when given `mirrorReceivability` from `@recourse/hedera`.
