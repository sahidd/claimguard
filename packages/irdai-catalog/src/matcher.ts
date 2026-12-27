import { IRDAI_CATALOG } from "./data/annexure-i.js";
import type { CatalogEntry, CircularVersion, ListCitation } from "./types.js";
import { selectCircularVersion } from "./version.js";

export interface CatalogMatch {
  entry: CatalogEntry;
  matchedAlias: string;
  confidence: "HIGH" | "MEDIUM";
  citation: string;
  listCitation: ListCitation;
}

/**
 * Removes explicitly labeled codes and bracketed alphanumeric inventory codes
 * at a description's edges. Other numbers and qualifiers stay in the label.
 */
export function normalizeItemDescription(description: string): string {
  return description
    .normalize("NFKC")
    .trim()
    .replace(/^(?:hsn|sac|item\s+code)\s*[:#]?\s*[a-z-]*\d[a-z\d-]*\s*[:–—-]?\s+/i, "")
    .replace(/^\[(?:[a-z]+-?\d[\da-z-]*)\]\s*/i, "")
    .replace(/\s*\[(?:[a-z]+-?\d[\da-z-]*)\]$/i, "")
    .toLowerCase()
    .replace(/\b(?:[a-z]\.)+[a-z]\b\.?/g, (abbreviation) => abbreviation.replace(/\./g, ""))
    .replace(/&/g, " and ")
    .replace(/[^\p{L}\p{N}]+/gu, " ")
    .trim();
}

type Candidate = Pick<CatalogMatch, "entry" | "matchedAlias" | "confidence">;
const index = new Map<string, Candidate[]>();
for (const entry of IRDAI_CATALOG) {
  for (const label of [entry.officialName, ...entry.aliases]) {
    const key = normalizeItemDescription(label);
    const candidates = index.get(key) ?? [];
    if (candidates.some((candidate) => candidate.entry === entry)) continue;
    candidates.push({
      entry,
      matchedAlias: label,
      confidence: label === entry.officialName ? "HIGH" : "MEDIUM",
    });
    index.set(key, candidates);
  }
}

/** Returns every full-label match in stable list and item order. */
export function findCatalogMatches(
  description: string,
  circularVersion: CircularVersion = selectCircularVersion(),
): readonly CatalogMatch[] {
  const candidates = index.get(normalizeItemDescription(description)) ?? [];
  return candidates.map((candidate) => {
    const { entry } = candidate;
    const { source } = entry;
    return {
      ...candidate,
      citation:
        `IRDAI Master Circular on Standardization of Health Insurance Products (22 July 2020), ${source.circular}, Annexure ${source.annexure}, List ${entry.list}, Item ${entry.itemNumber} — ${entry.officialName}`,
      listCitation: {
        kind: "irdai-list",
        circular: source.circular,
        circularVersion: entry.circularVersion,
        annexure: source.annexure,
        list: entry.list,
        itemNumber: entry.itemNumber,
        page: source.page,
        sourceUrl: source.url,
        applicability: circularVersion === entry.circularVersion ? "unknown" : "historical",
      },
    };
  });
}

/** Returns a match only when the label identifies a single catalog entry. */
export function matchCatalogItem(
  description: string,
  circularVersion?: CircularVersion,
): CatalogMatch | null {
  const matches = findCatalogMatches(description, circularVersion);
  return matches.length === 1 ? matches[0] ?? null : null;
}
