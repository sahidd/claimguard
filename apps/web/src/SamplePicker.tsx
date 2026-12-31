import { catalogSamples, samples } from "./samples.js";
import type { Sample } from "./samples.js";

function SampleCard({ sample, start }: { sample: Sample; start: (sample: Sample) => void }) {
  return <div className="sample">
    <button type="button" onClick={() => start(sample)}>{sample.title}</button>
    <p>{sample.detail}</p>
    <div className="row-actions">
      <a download={sample.bill.name} href={"data:application/octet-stream," + encodeURIComponent(sample.bill.text)}>
        Download {sample.bill.name}
      </a>
      {sample.settlement && <a download={sample.settlement.name}
        href={"data:application/octet-stream," + encodeURIComponent(sample.settlement.text)}>
        Download {sample.settlement.name}
      </a>}
    </div>
  </div>;
}

export function SamplePicker({ start }: { start: (sample: Sample) => void }) {
  return <section className="panel sample-picker" aria-labelledby="sample-title">
    <h2 id="sample-title">Try a sample</h2>
    <p>Synthetic sample – not real patient data</p>
    <div className="split">
      {samples.map(sample => <SampleCard key={sample.title} sample={sample} start={start} />)}
    </div>
    <details><summary>More samples for IRDAI catalog findings</summary>
      <div className="split">
        {catalogSamples.map(sample => <SampleCard key={sample.title} sample={sample} start={start} />)}
      </div>
    </details>
  </section>;
}
