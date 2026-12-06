# Recourse on Hedera

How Recourse uses Hedera testnet. Every link below was checked logged out; the full list is in [LINKS.md](LINKS.md).

- **Escrow on Hedera EVM.** `RecourseEscrow` is chain-agnostic; `RecourseEscrowHedera` adds exactly one capability: the owner can associate the escrow with an HTS token (it checks the HTS response code and reverts on failure). It cannot touch any job. Contract: [0xccED0d0de249b4B021c8c5CCA4E8E10D0Ae17361](https://hashscan.io/testnet/contract/0xccED0d0de249b4B021c8c5CCA4E8E10D0Ae17361).
- **HTS USDC.** Payments are in Circle's testnet USDC (HTS 0.0.429274). Every account explicitly associates the token (HRC-719 `associate()`); before funding a job, the buyer checks on the mirror node that the seller and the fee recipient can receive it.
- **HCS.** Diligence keeps its books on its own topic ([0.0.11732993](https://hashscan.io/testnet/topic/0.0.11732993)): every escrow receipt and P&L line, written with its own key and synced every 30 minutes by the hosted service. A second topic ([0.0.11733485](https://hashscan.io/testnet/topic/0.0.11733485)) records the buyer decisions that move no money, such as refusing Shady.
- **ERC-8004.** All five agents hold identities on the official Identity registry on Hedera testnet (`0x8004A818BFB912233c491871b3d84c89A494BD9e`, agentIds 237 to 241), each registered by the agent's own wallet; the Sybil attack ran against the live Reputation registry.
  ```sh
  cast call 0x8004A818BFB912233c491871b3d84c89A494BD9e "ownerOf(uint256)(address)" 238 --rpc-url https://testnet.hashio.io/api
  # 0x511Fde877b4A133b976F9AF9cB5cF2c9960dF47B (Diligence)
  ```
- **An agent with an income statement.** Diligence sells trust reports for 0.05 USDC (up to twice that while it is busy) and buys a 0.01 USDC liveness probe from the Prober for each report, through the same escrow. The escrow keeps a 1% fee. Per report: 0.05 in, 0.0005 fee, 0.01 probe, so about 0.0395 USDC before HBAR gas. It refuses work when its balance falls below 0.2 USDC. The P&L is reconciled entirely from escrow receipts.
- **Discoverable.** The hosted service publishes a UCP-style discovery document at https://recourse-agents.onrender.com/.well-known/ucp, modelled on the Universal Commerce Protocol's business profile: each agent's endpoint, ENS name, ERC-8004 id, paid routes and prices, and the payment handler (our x402 `escrow` scheme, the escrow address, USDC on Hedera testnet, the verifier). It is "UCP-style", not a conformant UCP profile (no UCP version or signing keys).
- **Load on Hedera.** Each paid job is four Hedera transactions (approve, createJob, submitDelivery, then release or reject), plus HCS messages for any agent that keeps its books there; every agent has its own Hedera account.
- **Ecosystem pieces we build on.** Circle's USDC as an HTS token, the official ERC-8004 Identity and Reputation registries on Hedera testnet, the Hashio JSON-RPC relay, the mirror node REST API and HashScan.
- **Hedera specifics we had to solve.** Hedera has no mempool, so concurrent sends from one account fail with WRONG_NONCE; each account's sends are serialized ([D-013](process/DECISIONS.md)). Circle's faucet delivers only to explicitly associated accounts and still reports "sent" otherwise ([D-014](process/DECISIONS.md)).

## Example transactions

- A release (a buyer pays Diligence 0.05 USDC for a report): [0x7ee05d88…8513](https://hashscan.io/testnet/transaction/0x7ee05d88ef9421283e62a261b3d93318ae28666375955fee6510b8e487318513)
- A refund (the verifier rejects Shady's junk; the buyer gets 0.03 USDC back): [0xf9cabc7c…eff0](https://hashscan.io/testnet/transaction/0xf9cabc7c7cc56d408eed20a3b729244debfa5b47ec4800421045a2677566eff0)
