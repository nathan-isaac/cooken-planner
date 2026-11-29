import type { Check } from "@cooken/plan";
import { Status } from "./Status.tsx";

export function RulesPanel({ rules }: { rules: Check[] }) {
  const passed = rules.filter((r) => r.pass).length;
  const all = passed === rules.length;
  return (
    <section className="rules" aria-labelledby="rules-title">
      <header className="rules-head">
        <h2 id="rules-title">Weekly rules</h2>
        <span className={`score ${all ? "pass" : "fail"}`}>
          {passed} of {rules.length} pass
        </span>
      </header>
      <ul className="rule-list">
        {rules.map((rule) => (
          <li key={rule.id} className={rule.pass ? "pass" : "fail"}>
            <Status pass={rule.pass} />
            <div className="rule-text">
              <span className="rule-label">{rule.label}</span>
              <span className="rule-detail">{rule.detail}</span>
            </div>
          </li>
        ))}
      </ul>
    </section>
  );
}
