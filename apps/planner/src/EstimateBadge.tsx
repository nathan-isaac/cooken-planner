/** Marks an ingredient whose values are an estimate; the tooltip says why. Never shrinks, so a truncated name never clips it. */
export function EstimateBadge({ why }: { why: string }) {
  return (
    <span
      title={why}
      className="ml-1.5 inline-block shrink-0 rounded-sm border border-line px-1 align-[1px] text-[10.5px] leading-[14px] font-medium tracking-[0.04em] text-muted"
    >
      <span aria-hidden="true">est.</span>
      <span className="sr-only">(estimate)</span>
    </span>
  );
}
