import type { AuditReport } from "@claimguard/policy-engine";
import type { DisputeLetters } from "@claimguard/dispute-kit";
import type { CatalogEntry } from "@claimguard/irdai-catalog";
import type { BillParserWorkspaceStub } from "@claimguard/bill-parser";

export type BenchmarkWorkspaceContracts = {
  catalogEntry: CatalogEntry | null;
  parser: BillParserWorkspaceStub | null;
  report: AuditReport | null;
  letters: DisputeLetters | null;
};
