import type { AuditReport } from "@claimguard/policy-engine";
import type { DisputeLetters } from "@claimguard/dispute-kit";
import type { CatalogEntry } from "@claimguard/irdai-catalog";
import type { ParsedBill } from "@claimguard/bill-parser";

export type BenchmarkWorkspaceContracts = {
  catalogEntry: CatalogEntry | null;
  parser: ParsedBill | null;
  report: AuditReport | null;
  letters: DisputeLetters | null;
};
