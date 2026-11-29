export function Status({ pass }: { pass: boolean }) {
  return (
    <span
      className={`inline-grid size-[18px] flex-none place-items-center rounded-full text-[11px] leading-none font-bold ${
        pass ? "bg-pass-bg text-pass" : "bg-fail-bg text-fail"
      }`}
      aria-label={pass ? "pass" : "fail"}
    >
      {pass ? "✓" : "✕"}
    </span>
  );
}
