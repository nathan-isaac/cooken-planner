import type { Check } from "@cooken/plan";
import { Status } from "./Status.tsx";

export function RulesPanel({ rules }: { rules: Check[] }) {
  const passed = rules.filter((r) => r.pass).length;
  const all = passed === rules.length;
  return (
    <section
      className="min-w-0 rounded-[10px] border border-line bg-surface px-[18px] py-4"
      aria-labelledby="rules-title"
    >
      <header className="mb-2.5 flex items-baseline justify-between gap-3">
        <h2 id="rules-title" className="text-[17px] font-bold">
          Weekly rules
        </h2>
        <span
          className={`rounded-full px-2.5 py-0.5 text-[13px] font-semibold ${
            all ? "bg-pass-bg text-pass" : "bg-fail-bg text-fail"
          }`}
        >
          {passed} of {rules.length} pass
        </span>
      </header>
      <ul className="grid grid-cols-[repeat(auto-fill,minmax(260px,1fr))] gap-x-[18px] gap-y-1.5">
        {rules.map((rule) => (
          <li key={rule.id} className="flex items-start gap-2.5 border-t border-line py-1.5">
            <Status pass={rule.pass} />
            <div className="grid min-w-0">
              <span className="font-medium">{rule.label}</span>
              <span className={`text-[12.5px] ${rule.pass ? "text-muted" : "text-fail"}`}>
                {rule.detail}
              </span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
