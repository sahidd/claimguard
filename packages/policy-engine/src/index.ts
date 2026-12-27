import type { CatalogEntry } from "@claimguard/irdai-catalog";
import type { BillParserWorkspaceStub } from "@claimguard/bill-parser";

export type ClaimGuardPolicyEngineWorkspaceStub = {
  catalogEntryType: CatalogEntry | null;
  parserType: BillParserWorkspaceStub | null;
};

export type { AuditReport, DisputeLetters, Paise } from "@claimguard/irdai-catalog";
