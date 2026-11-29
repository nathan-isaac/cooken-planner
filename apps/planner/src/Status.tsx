export function Status({ pass }: { pass: boolean }) {
  return (
    <span className={`status ${pass ? "pass" : "fail"}`} aria-label={pass ? "pass" : "fail"}>
      {pass ? "✓" : "✕"}
    </span>
  );
}
