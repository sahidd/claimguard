import duplicateBill from "../../../benchmarks/fixtures/cases/16-reverse-duplicates/bill.json?raw";
import packageBill from "../../../benchmarks/fixtures/cases/11-overlapping-requests/bill.json?raw";
import packageSettlement from "../../../benchmarks/fixtures/cases/11-overlapping-requests/settlement.json?raw";
import packagePolicy from "../../../benchmarks/fixtures/cases/11-overlapping-requests/policy.json";
import optionalBill from "../../../benchmarks/fixtures/cases/04-optional-excluded/bill.json?raw";
import roomBill from "../../../benchmarks/fixtures/cases/01-room-boundary/bill.csv?raw";

export type Mode = "bill" | "settlement";

interface SampleFile {
  name: string;
  text: string;
}

export interface SamplePolicy {
  version: string;
  proportionateClause: string;
}

export interface Sample {
  mode: Mode;
  title: string;
  detail: string;
  bill: SampleFile;
  settlement?: SampleFile;
  policy?: SamplePolicy;
}

export const samples: readonly Sample[] = [
  {
    mode: "bill", title: "Sample: bill only",
    detail: "Review repeated doctor visit and nursing charges.",
    bill: { name: "sample-duplicate-bill.json", text: duplicateBill },
  },
  {
    mode: "settlement", title: "Sample: bill + TPA settlement",
    detail: "Check a separate surgeon fee and a room-linked deduction on medicines.",
    bill: { name: "sample-package-bill.json", text: packageBill },
    settlement: { name: "sample-package-settlement.json", text: packageSettlement },
    policy: {
      version: packagePolicy.terms.version,
      proportionateClause: packagePolicy.terms.proportionate.source.clause,
    },
  },
];

export const catalogSamples: readonly Sample[] = [
  {
    mode: "bill", title: "Sample: List I coverage",
    detail: "Check why nitrile gloves need a policy and rider review.",
    bill: { name: "sample-list-i-bill.json", text: optionalBill },
  },
  {
    mode: "bill", title: "Sample: List II room charge",
    detail: "Review handwash billed separately from room rent.",
    bill: { name: "sample-list-ii-bill.csv", text: roomBill },
  },
];
