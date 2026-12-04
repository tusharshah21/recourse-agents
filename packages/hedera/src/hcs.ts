// HCS writes with @hashgraph/sdk (brief 4.2: the SDK only for HCS; contracts stay on viem). A separate entry point
// (`@recourse/hedera/hcs`) so the dashboard never loads the SDK. Diligence pays for and signs its own ledger: the
// topic's submit key is Diligence's key, so nobody else can write to it.
import { AccountId, Client, PrivateKey, Status, TopicCreateTransaction, TopicMessageSubmitTransaction } from "@hashgraph/sdk";
import { ledgerKey, type LedgerEntry } from "./ledger";
import type { Mirror } from "./mirror";

export function hcsClient(accountId: string, ecdsaKeyHex: string): Client {
  return Client.forTestnet().setOperator(AccountId.fromString(accountId), PrivateKey.fromStringECDSA(ecdsaKeyHex.replace(/^0x/, "")));
}

/** A topic only the operator can write to; no admin key, so it can never be changed or deleted. */
export async function createTopic(client: Client, memo: string): Promise<{ topicId: string; tx: string }> {
  const sent = await new TopicCreateTransaction().setTopicMemo(memo).setSubmitKey(client.operatorPublicKey!).execute(client);
  const r = await sent.getReceipt(client);
  if (r.status !== Status.Success || !r.topicId) throw new Error(`topic create: ${r.status.toString()}`);
  return { topicId: r.topicId.toString(), tx: sent.transactionId.toString() };
}

/** One message; throws unless the receipt says SUCCESS. */
export async function submitMessage(client: Client, topicId: string, text: string): Promise<{ seq: string; tx: string }> {
  const tx = await new TopicMessageSubmitTransaction().setTopicId(topicId).setMessage(text).execute(client);
  const r = await tx.getReceipt(client);
  if (r.status !== Status.Success) throw new Error(`HCS submit to ${topicId}: ${r.status.toString()}`);
  return { seq: r.topicSequenceNumber?.toString() ?? "?", tx: tx.transactionId.toString() };
}

/** Keys already on the topic, from the mirror node (a message that is not ledger JSON is ignored). */
export async function ledgerKeysOn(mirror: Mirror, topicId: string): Promise<Set<string>> {
  const keys = new Set<string>();
  for (const m of await mirror.topicMessages(topicId)) {
    try {
      keys.add(ledgerKey(JSON.parse(m.text) as LedgerEntry));
    } catch {
      /* not ours */
    }
  }
  return keys;
}

/**
 * Submits the entries the topic does not hold yet, oldest first. `sent` remembers this process's own submissions,
 * because the mirror node shows a message a few seconds after consensus.
 */
export async function syncLedger(client: Client, mirror: Mirror, topicId: string, entries: LedgerEntry[], sent = new Set<string>()) {
  const have = await ledgerKeysOn(mirror, topicId);
  const submitted: { key: string; seq: string; tx: string }[] = [];
  for (const e of entries) {
    const key = ledgerKey(e);
    if (have.has(key) || sent.has(key)) continue;
    const r = await submitMessage(client, topicId, JSON.stringify(e));
    sent.add(key);
    submitted.push({ key, ...r });
  }
  return { already: have.size, submitted };
}
