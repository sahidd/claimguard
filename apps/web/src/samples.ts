const bill = (admission: string, lines: object[]) => JSON.stringify({
  hospital: "[Synthetic hospital]", admission, discharge: admission, lines,
}, null, 2);
const line = (id: string, description: string, category: string, amount: number) =>
  ({ id, description, category, amount, separateCharge: "yes" });
const settlement = (rows: readonly (readonly [string, string, number, number])[]) => JSON.stringify({
  entries: rows.map(([id, description, billed, cut]) => ({
    id: "t-" + id, billLineRefs: [id], description, billed, approved: billed - cut,
    deductions: cut ? [{ amount: cut, kind: "proportionate", reason: "Room-rent ratio" }] : [],
  })),
}, null, 2);

export const samples = [
  { id: "billing", mode: "bill", title: "2024 billing review", detail: "Repeated visit fees and three separately billed catalog items.",
    bill: bill("2025-02-01", [
      line("r", "Room rent", "room", 5000), line("h", "Handwash", "consumable", 150),
      line("p", "Procedure fee", "procedure", 16000), line("g", "Gauze", "consumable", 240),
      line("t", "Treatment fee", "treatment", 4000), line("u", "Urine container", "consumable", 130),
      line("v1", "Doctor visit", "doctor", 900), line("v2", "Doctor visit", "doctor", 900),
    ].map(row => ({ ...row, date: "2025-02-01" }))) },
  { id: "exempt", mode: "settlement", title: "Cuts on exempt items", detail: "Reported room-rent cuts on medicines and an implant.",
    bill: bill("2025-02-01", [line("m", "Medicines", "pharmacy", 4000), line("i", "Cardiac implant", "implant", 18000)]),
    settlement: settlement([["m", "Medicines", 4000, 800], ["i", "Cardiac implant", 18000, 3600]]) },
  { id: "tariff", mode: "settlement", title: "Missing tariff proof", detail: "The TPA reports a ratio cut on a surgeon fee.",
    bill: bill("2025-02-01", [line("s", "Surgeon fee", "surgeon", 9500)]),
    settlement: settlement([["s", "Surgeon fee", 9500, 1900]]) },
  { id: "legacy", mode: "bill", title: "Legacy 2020 billing review", detail: "An older admission and a separate room item.",
    bill: bill("2023-07-01", [line("r", "Room rent", "room", 3800), line("h", "Handwash", "consumable", 200)]) },
] as const;
export type Mode = typeof samples[number]["mode"];
