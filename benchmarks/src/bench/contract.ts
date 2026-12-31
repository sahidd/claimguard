import Ajv from "ajv";
import type { CircularVersion, DisputeRecipient } from "@claimguard/irdai-catalog";

export type Citation =
  | { kind: "irdai-list"; circular: string; edition: CircularVersion; annexure: "I";
      list: "I" | "II" | "III" | "IV"; itemNumber: number; applicability: Applicability }
  | { kind: "irdai-clause"; circular: string; edition: string; clause: string; applicability: Applicability }
  | { kind: "policy-clause"; edition: string; clause: string };

type Applicability = "confirmed" | "historical" | "unknown";
export type Finding = {
  rule: string;
  lineIds: string[];
  recipient: DisputeRecipient;
  status: "confirmed" | "review" | "abstain";
  citations: Citation[];
  disputedPaise: number | null;
  inLetter: boolean;
};
export type Balance = { billed: number; approved: number; deducted: number; payable: number };
export type Candidate = {
  edition: CircularVersion | null;
  findings: Finding[];
  lines: ({ id: string } & Balance)[];
  reconciliation: { status: "complete" | "partial" | "unavailable"; expected: Balance | null; observed: Balance | null };
  requestedPaise: Record<DisputeRecipient, number | null>;
  dataEgress: boolean;
};

const object = (properties: Record<string, unknown>) => ({
  type: "object", properties, required: Object.keys(properties), additionalProperties: false,
});
const array = (items: unknown) => ({ type: "array", items });
const oneOf = (...values: string[]) => ({ enum: values });
const nullable = (value: unknown) => ({ anyOf: [value, { type: "null" }] });
const string = { type: "string" };
const integer = { type: "integer" };
const boolean = { type: "boolean" };
const validity = oneOf("confirmed", "historical", "unknown");
const editions = oneOf("IRDAI-2020-07-22", "IRDAI-2024-05-29");
const recipients = oneOf("HOSPITAL", "INSURER_GRO");
const balance = { billed: integer, approved: integer, deducted: integer, payable: integer };

export const outputSchema = object({
  edition: nullable(editions),
  findings: array(object({
    rule: string, lineIds: array(string), recipient: recipients,
    status: oneOf("confirmed", "review", "abstain"),
    citations: array({ anyOf: [
      object({ kind: oneOf("irdai-list"), circular: string, edition: editions, annexure: oneOf("I"),
        list: oneOf("I", "II", "III", "IV"), itemNumber: integer, applicability: validity }),
      object({ kind: oneOf("irdai-clause"), circular: string, edition: string, clause: string, applicability: validity }),
      object({ kind: oneOf("policy-clause"), edition: string, clause: string }),
    ] }),
    disputedPaise: nullable(integer), inLetter: boolean,
  })),
  lines: array(object({ id: string, ...balance })),
  reconciliation: object({
    status: oneOf("complete", "partial", "unavailable"),
    expected: nullable(object(balance)), observed: nullable(object(balance)),
  }),
  requestedPaise: object({ HOSPITAL: nullable(integer), INSURER_GRO: nullable(integer) }),
  dataEgress: boolean,
});

const validate = new Ajv({ allErrors: true }).compile<Candidate>(outputSchema);

export function validateCandidate(value: unknown): Candidate {
  if (!validate(value)) throw new Error("Invalid candidate JSON: " + JSON.stringify(validate.errors));
  return value;
}
