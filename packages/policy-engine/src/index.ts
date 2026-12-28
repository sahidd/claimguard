import type { CatalogEntry } from "@claimguard/irdai-catalog";
import type { ParsedBill } from "@claimguard/bill-parser";

export type ClaimGuardPolicyEngineWorkspaceStub = {
  catalogEntryType: CatalogEntry | null;
  parserType: ParsedBill | null;
};

export type { AuditReport, DisputeLetters, Paise } from "@claimguard/irdai-catalog";
