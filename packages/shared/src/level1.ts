import { getAddress, isAddress } from "viem";
import type { z } from "zod";
import { diligenceReport, proberCheck, SCHEMA } from "./responses";

export type Level1Verdict =
  | { verdict: "pass"; reasons: string[] }
  | { verdict: "fail"; reasons: string[] }
  | { verdict: "inconclusive"; reasons: string[] };

/** The part of a service spec the deterministic check needs. */
export interface CheckedSpec {
  schema: string;
  params: Record<string, string>;
}

/**
 * Level 1 verification (brief 3.4): deterministic, no model. The body must be JSON, parse against the route's
 * published schema, and answer the question that was asked (the subject in the body equals the one requested).
 * Returns "inconclusive" only when there is no checker for the schema (PE-D-025).
 */
export function checkResponse(spec: CheckedSpec, body: Uint8Array): Level1Verdict {
  let json: unknown;
  try {
    json = JSON.parse(new TextDecoder("utf-8", { fatal: true }).decode(body));
  } catch {
    return { verdict: "fail", reasons: ["body is not UTF-8 JSON"] };
  }
  switch (spec.schema) {
    case SCHEMA.diligenceReport:
      return checkSubject(diligenceReport, json, spec.params.agent, (r) => [r.query, r.agent.address]);
    case SCHEMA.proberCheck:
      return checkSubject(proberCheck, json, spec.params.target, (r) => [r.target, r.address]);
    default:
      return { verdict: "inconclusive", reasons: [`no checker for schema ${spec.schema}`] };
  }
}

function checkSubject<T extends z.ZodType>(
  schema: T,
  json: unknown,
  requested: string | undefined,
  subjectOf: (r: z.infer<T>) => [query: string, address: string],
): Level1Verdict {
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    const issues = parsed.error.issues.slice(0, 5).map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
    return { verdict: "fail", reasons: ["does not match the published schema", ...issues] };
  }
  if (requested === undefined) return { verdict: "fail", reasons: ["spec names no subject"] };
  const [query, subject] = subjectOf(parsed.data);
  const reasons: string[] = [];
  if (query !== requested) reasons.push(`answers "${query}" but "${requested}" was asked`);
  if (isAddress(requested, { strict: false }) && getAddress(requested) !== getAddress(subject)) {
    reasons.push(`reports on ${subject} but ${requested} was asked`);
  }
  return reasons.length ? { verdict: "fail", reasons } : { verdict: "pass", reasons: [] };
}
