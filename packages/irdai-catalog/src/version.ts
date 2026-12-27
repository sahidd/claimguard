import type { CircularVersion } from "./types.js";

const CURRENT_EFFECTIVE_DATE = "2024-05-29";

/** Selects a lookup profile. It does not establish applicability to a claim. */
export function selectCircularVersion(
  admissionDateIso?: string,
  override?: CircularVersion,
): CircularVersion {
  if (override !== undefined) return override;
  if (admissionDateIso && /^\d{4}-\d{2}-\d{2}$/.test(admissionDateIso)) {
    const admission = new Date(admissionDateIso);
    if (
      Number.isFinite(admission.getTime()) &&
      admission.getUTCFullYear() > 0 &&
      admission.toISOString().slice(0, 10) === admissionDateIso &&
      admissionDateIso < CURRENT_EFFECTIVE_DATE
    ) {
      return "IRDAI-2020-07-22";
    }
  }
  return "IRDAI-2024-05-29";
}
