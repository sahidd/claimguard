import { describe, expect, it } from "vitest";
import {
  findCatalogMatches,
  IRDAI_CATALOG,
  matchCatalogItem,
  normalizeItemDescription,
  selectCircularVersion,
} from "../src/index.js";

describe("Annexure I registry", () => {
  it.each([
    ["I", 68, null],
    ["II", 37, "room"],
    ["III", 23, "procedure"],
    ["IV", 18, "treatment"],
  ] as const)("List %s has %i correctly mapped entries", (list, count, target) => {
    const entries = IRDAI_CATALOG.filter((entry) => entry.list === list);
    expect(entries.map((entry) => entry.itemNumber)).toEqual(
      Array.from({ length: count }, (_, index) => index + 1),
    );
    expect(entries.every((entry) => entry.subsumedInto === target)).toBe(true);
  });

  it("provides source names and exact citations for all 146 distinct items", () => {
    expect(IRDAI_CATALOG).toHaveLength(146);
    expect(new Set(IRDAI_CATALOG.map(({ list, itemNumber }) => `${list}:${itemNumber}`)).size).toBe(146);
    for (const entry of IRDAI_CATALOG) {
      expect(entry.officialName.trim()).not.toBe("");
      expect(entry.source.circular).toBe("IRDAI/HLT/REG/CIR/193/07/2020");
      expect(entry.source.page).toBeGreaterThanOrEqual(26);
      expect(entry.source.page).toBeLessThanOrEqual(31);
      expect(entry.source.url).toMatch(/\.pdf#page=[1-6]$/);
      const match = findCatalogMatches(entry.officialName).find((candidate) => candidate.entry === entry);
      expect(match?.citation).toContain(`Annexure I, List ${entry.list}, Item ${entry.itemNumber} — ${entry.officialName}`);
      expect(match?.confidence).toBe("HIGH");
    }
  });
});

describe("circular lookup profile", () => {
  it.each([
    ["2024-05-28", "IRDAI-2020-07-22"],
    ["2024-05-29", "IRDAI-2024-05-29"],
    ["2020-02-29", "IRDAI-2020-07-22"],
    ["2023-02-29", "IRDAI-2024-05-29"],
    ["2023-02-30", "IRDAI-2024-05-29"],
    ["05/04/2023", "IRDAI-2024-05-29"],
    [undefined, "IRDAI-2024-05-29"],
  ])("selects the profile for %s", (date, version) => {
    expect(selectCircularVersion(date)).toBe(version);
  });

  it("honors an explicit override in either direction", () => {
    expect(selectCircularVersion("2025-01-01", "IRDAI-2020-07-22")).toBe("IRDAI-2020-07-22");
    expect(selectCircularVersion("2023-01-01", "IRDAI-2024-05-29")).toBe("IRDAI-2024-05-29");
  });

  it("preserves 2020 Annexure I provenance under either profile", () => {
    const current = matchCatalogItem("Pulse Oximeter Charges");
    const legacy = matchCatalogItem("Pulse Oximeter Charges", "IRDAI-2020-07-22");
    expect(current?.listCitation).toMatchObject({
      circularVersion: "IRDAI-2020-07-22",
      annexure: "I",
      list: "II",
      itemNumber: 37,
      page: 29,
      applicability: "historical",
    });
    expect(legacy?.listCitation.applicability).toBe("unknown");
    expect(legacy?.citation).toBe(current?.citation);
  });
});

describe("hospital bill matching", () => {
  it("normalizes formatting and explicit codes while retaining meaningful qualifiers", () => {
    expect(normalizeItemDescription("  Item Code: MRD-031 — MRD / Charges [B12] ")).toBe("mrd charges");
    expect(normalizeItemDescription(" O2 MASK 2 L ")).toBe("o2 mask 2 l");
  });

  it.each([
    ["[MRD-01] M.R.D. CHARGES", "I", 31, "MEDIUM"],
    ["Guest F&B charges", "I", 9, "MEDIUM"],
    ["CREPE BANDAGE", "I", 16, "HIGH"],
    ["underpad / diaper", "I", 17, "MEDIUM"],
    ["ECG Electrodes", "I", 55, "HIGH"],
    ["Gloves (Exam / Nitrile)", "I", 56, "MEDIUM"],
    ["Nebulization kit", "I", 57, "MEDIUM"],
    ["Luxury tax", "II", 20, "HIGH"],
    ["IV injection admin", "II", 24, "MEDIUM"],
    ["Admission Kit", "II", 27, "HIGH"],
    ["RMO / Documentation Fee", "II", 29, "MEDIUM"],
    ["Pulse Oximeter Probe", "II", 37, "MEDIUM"],
    ["Gauze swab", "III", 8, "MEDIUM"],
    ["Surgical blade", "III", 12, "MEDIUM"],
    ["Cotton roll", "III", 18, "MEDIUM"],
    ["Admission fee", "IV", 1, "MEDIUM"],
    ["Syringe pump rent", "IV", 7, "MEDIUM"],
    ["Dietician charges", "IV", 9, "MEDIUM"],
    ["Hand rub / Sterillium", "IV", 16, "MEDIUM"],
    ["Urine bag", "IV", 18, "HIGH"],
  ] as const)("maps %s to List %s item %i", (label, list, itemNumber, confidence) => {
    expect(matchCatalogItem(label)).toMatchObject({ entry: { list, itemNumber }, confidence });
  });

  it.each([
    ["Admission / file opening fee", ["II:34", "IV:1"]],
    ["Cotton roll / gauze swab", ["III:8", "III:18"]],
  ])("keeps ambiguous candidates for %s and declines to pick one", (label, expected) => {
    expect(findCatalogMatches(label).map(({ entry }) => `${entry.list}:${entry.itemNumber}`)).toEqual(expected);
    expect(matchCatalogItem(label)).toBeNull();
  });

  it.each([
    "Clopidogrel 75 mg", "Meropenem IV 1 g", "Paracetamol infusion",
    "Drug-eluting coronary stent", "Orthopaedic hip implant", "Chemotherapy infusion",
    "Surgeon fees", "ICU bed", "ICU room rent", "MRI brain with contrast",
    "CT scan chest", "Pediatric consultation", "Cotton-wool spot diagnosis",
    "Patient diet included in bed charge", "IV cannula", "Cautery pad",
    "HEP B VACCINE 10 mcg", "Sterile surgical gloves", "RMO fees", "",
  ])("abstains for %s", (label) => {
    expect(matchCatalogItem(label)).toBeNull();
  });
});
