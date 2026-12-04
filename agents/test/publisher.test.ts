import { describe, expect, it } from "vitest";
import { scoreText, scoreUpdates } from "../src/publisher";

describe("ENS score publishing", () => {
  it("writes the grounded score to one decimal, with its label and receipt count", () => {
    expect(scoreText({ score: 29.4817, label: "low", countedReceipts: 2 })).toBe("29.5 (low, 2 receipts)");
    expect(scoreText({ score: 51.2, label: "insufficient evidence", countedReceipts: 1 })).toBe("51.2 (insufficient evidence, 1 receipt)");
  });

  it("updates only the agents whose published score differs, each with recourse.updated", () => {
    const calls = scoreUpdates(
      [
        { name: "diligence.recourse-agents.eth", current: "51.2 (insufficient evidence, 3 receipts)", next: "51.2 (insufficient evidence, 3 receipts)" },
        { name: "shady.recourse-agents.eth", current: null, next: "29.5 (low, 2 receipts)" },
      ],
      "2026-12-05T00:00:00.000Z",
    );
    expect(calls).toEqual([
      { name: "shady.recourse-agents.eth", key: "recourse.score", value: "29.5 (low, 2 receipts)" },
      { name: "shady.recourse-agents.eth", key: "recourse.updated", value: "2026-12-05T00:00:00.000Z" },
    ]);
  });

  it("writes nothing when every score is unchanged", () => {
    expect(scoreUpdates([{ name: "a.eth", current: "50.0 (low, 1 receipt)", next: "50.0 (low, 1 receipt)" }], "t")).toEqual([]);
  });
});
