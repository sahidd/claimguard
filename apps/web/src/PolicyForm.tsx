import { selectCircularVersion } from "@claimguard/irdai-catalog";
import { policyDefaults } from "./policy.js";
import type { PolicyForm as Values } from "./policy.js";
import { useState } from "react";
import type { SamplePolicy } from "./samples.js";

export function PolicyFields({ admission, daily, samplePolicy }: {
  admission: string; daily?: string; samplePolicy?: SamplePolicy | undefined;
}) {
  const [edition, setEdition] = useState("auto");
  const [limit, setLimit] = useState("unknown");
  const [coverage, setCoverage] = useState("unknown");
  const text = (label: string, name: keyof Values, numeric = false, value = "") =>
    <label>{label}<input name={name} defaultValue={value} inputMode={numeric ? "decimal" : "text"} /></label>;
  return <section className="panel">
    <h3>Policy and edition</h3>
    <div className="fields">
      <label>IRDAI edition<select name="edition" value={edition} onChange={event => setEdition(event.target.value)}>
        <option value="auto">From admission · {admission ? selectCircularVersion(admission) : "Unresolved"}</option>
        <option value="2024">Manual 2024</option><option value="2020">Manual 2020</option><option value="legacy">Documented legacy 2020 override</option>
      </select></label>
      {edition === "legacy" && text("Legacy override basis", "legacyBasis")}
      <label>Claim type<select name="claimType"><option value="unknown">Unknown</option><option value="cashless">Cashless</option><option value="reimbursement">Reimbursement</option></select></label>
    </div>
    <details><summary>Enter verified policy terms</summary>
      {samplePolicy && <p>These terms are from the synthetic settlement example.</p>}
      <p id="adjustment-scope">This form supports whole-claim adjustments in this order. Deductible, then sub-limit, then co-pay. Each uses the balance after earlier deductions. Leave this confirmation unchecked if your policy uses a different scope, order or calculation base.</p>
      <div className="fields">
        {text("Policy version", "version", false, samplePolicy?.version)}{text("Sum insured (INR)", "sumInsured", true)}
        <label>Room rent limit type<select name="limit" value={limit} onChange={event => setLimit(event.target.value)}>
          <option value="unknown">Unknown</option><option value="uncapped">Uncapped</option><option value="amount">Daily amount</option>
          <option value="percent">Daily percentage of sum insured</option><option value="category">Verified room-category daily allowance</option>
        </select></label>
        {limit !== "unknown" && limit !== "uncapped" && text(limit === "percent" ? "Daily room limit (%)" : "Daily room limit (INR)", "roomCap", true)}
        {text("Actual daily room rate (INR)", "actual", true, daily)}
        {text("Daily ICU limit (INR)", "icuCap", true)}{text("Actual daily ICU rate (INR)", "icuActual", true)}
        {text("Room and ICU limit clause", "capClause")}{text("Clause for room-linked professional fees", "proportionateClause", false, samplePolicy?.proportionateClause)}
        {text("1. Remaining deductible (INR)", "deductible", true)}{text("Deductible clause", "deductibleClause")}
        {text("2. Remaining whole-claim sub-limit (INR)", "sublimit", true)}{text("Sub-limit clause", "sublimitClause")}
        {text("3. Co-pay (%)", "copay", true)}{text("Co-pay clause", "copayClause")}
        <label>Cover for all matched List I items<select name="coverage" value={coverage} onChange={event => setCoverage(event.target.value)}>
          <option value="unknown">Unverified or mixed</option><option value="covered">Verified covered</option><option value="excluded">Verified excluded</option>
        </select></label>
        {coverage !== "unknown" && text("List I policy or rider clause", "optionalClause")}
      </div>
      <label className="check"><input type="checkbox" name="confirmed" defaultChecked={Boolean(samplePolicy)} aria-describedby="adjustment-scope" /> I verified the policy terms, whole-claim scopes, remaining bases and adjustment order.</label>
    </details>
  </section>;
}

export function policyValues(form: FormData): Values {
  return Object.fromEntries(Object.entries(policyDefaults).map(([key, value]) =>
    [key, typeof value === "boolean" ? form.has(key) : String(form.get(key) ?? value)])) as Values;
}
