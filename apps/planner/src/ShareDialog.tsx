import { useEffect, useRef, useState } from "react";

const button =
  "min-h-11 cursor-pointer rounded-lg border px-3.5 py-2 font-semibold disabled:cursor-not-allowed disabled:opacity-50";

/**
 * A link to the day or one meal: shown in full to copy or select by hand, with Copy and, where
 * the browser has one (phones), the system share sheet. Opening the link shows the plan to load;
 * nothing goes to a server (it is all after the #).
 */
export function ShareDialog({
  title,
  link,
  onClose,
}: {
  title: string;
  /** The full link, once made. */
  link: Promise<string>;
  onClose: () => void;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [url, setUrl] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const [copied, setCopied] = useState<"yes" | "failed" | null>(null);
  const canShare = typeof navigator.share === "function";
  useEffect(() => {
    ref.current?.showModal();
    let live = true;
    link.then(
      (u) => live && setUrl(u),
      () => live && setFailed(true),
    );
    return () => {
      live = false;
    };
  }, [link]);

  const copy = () => {
    if (!url) return;
    navigator.clipboard.writeText(url).then(
      () => setCopied("yes"),
      () => {
        // No clipboard here: select the link to copy by hand.
        setCopied("failed");
        input.current?.select();
      },
    );
  };

  return (
    <dialog
      ref={ref}
      aria-labelledby="share-title"
      onClose={onClose}
      className="m-auto max-h-[calc(100dvh-32px)] w-[min(560px,calc(100vw-32px))] overflow-y-auto rounded-[14px] border border-line bg-surface p-0 text-ink shadow-xl backdrop:bg-black/40 max-sm:mt-[max(16px,env(safe-area-inset-top,0px))] max-sm:mb-auto"
    >
      <div className="grid grid-cols-1 gap-4 p-5">
        <header className="flex items-baseline justify-between gap-3">
          <h2 id="share-title" className="text-[17px] font-bold">
            {title}
          </h2>
          <button
            type="button"
            className="grid size-7 flex-none cursor-pointer place-items-center rounded-md text-lg leading-none text-muted hover:bg-surface-2 hover:text-ink pointer-coarse:-my-2 pointer-coarse:size-11"
            aria-label="Close"
            onClick={() => ref.current?.close()}
          >
            ×
          </button>
        </header>
        <p className="text-[12.5px] text-muted">
          Whoever opens this link sees the plan and can load it into their planner; theirs does not
          change until they do. The plan is in the link itself: nothing is stored anywhere else.
        </p>
        <label htmlFor="share-link" className="sr-only">
          Link
        </label>
        <input
          ref={input}
          id="share-link"
          readOnly
          value={url ?? (failed ? "Could not make the link" : "Making the link…")}
          onFocus={(e) => e.currentTarget.select()}
          className="w-full rounded-lg border border-line bg-surface-2 px-3 py-2 font-mono text-[12.5px] pointer-coarse:min-h-11 pointer-coarse:text-base"
        />
        <div className="flex flex-wrap items-center justify-end gap-2">
          <span aria-live="polite" className="mr-auto text-[12.5px] text-muted">
            {copied === "yes" ? "Copied" : copied === "failed" ? "Select the link to copy it" : ""}
          </span>
          {canShare && (
            <button
              type="button"
              className={`${button} border-line hover:border-accent hover:text-accent`}
              disabled={!url}
              onClick={() => url && navigator.share({ title, url }).catch(() => {})}
            >
              Share…
            </button>
          )}
          <button
            type="button"
            className={`${button} border-accent bg-accent text-accent-ink hover:brightness-110`}
            disabled={!url}
            onClick={copy}
          >
            Copy link
          </button>
        </div>
      </div>
    </dialog>
  );
}
