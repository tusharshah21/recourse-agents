/** HashScan (testnet) links for the dashboard, logs and the README. */
const BASE = "https://hashscan.io/testnet";

export const hashscan = {
  tx: (hash: string) => `${BASE}/transaction/${hash}`,
  account: (idOrEvm: string) => `${BASE}/account/${idOrEvm}`,
  contract: (idOrEvm: string) => `${BASE}/contract/${idOrEvm}`,
  token: (id: string) => `${BASE}/token/${id}`,
  topic: (id: string) => `${BASE}/topic/${id}`,
};
