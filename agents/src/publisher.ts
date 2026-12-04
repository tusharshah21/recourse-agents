// What the scorer publishes to each agent's ENS name (brief 3.5): `recourse.score` (the grounded score, its label and
// receipt count) and `recourse.updated` (when it was written). Only changed scores are written, so a scheduled run
// with nothing new costs no gas.

export const scoreText = (g: { score: number; label: string; countedReceipts: number }) =>
  `${g.score.toFixed(1)} (${g.label}, ${g.countedReceipts} receipt${g.countedReceipts === 1 ? "" : "s"})`;

export function scoreUpdates(agents: { name: string; current: string | null; next: string }[], now: string) {
  return agents
    .filter((a) => a.current !== a.next)
    .flatMap((a) => [
      { name: a.name, key: "recourse.score", value: a.next },
      { name: a.name, key: "recourse.updated", value: now },
    ]);
}
