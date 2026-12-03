import { CopyButton } from "@/components/ui";

/**
 * Copy-paste code sample: dark block with its label and a Copy button. Long
 * lines wrap on phones (a comment cut at "// wh" helps nobody; Copy still
 * copies the original lines) and scroll sideways on wider screens; the code
 * area takes keyboard focus so it can be scrolled with the arrow keys.
 */
export function CodeBlock({ code, label }: { code: string; label: string }) {
  return (
    <div className="min-w-0 overflow-hidden rounded-xl bg-slate-900 shadow-xs ring-1 ring-slate-900/10">
      <div className="flex items-center justify-between gap-3 border-b border-white/10 py-1.5 pl-4 pr-1.5">
        <span className="truncate text-xs font-medium text-slate-300">{label}</span>
        <CopyButton text={code} label="Copy" size="sm" variant="secondary" />
      </div>
      <pre
        tabIndex={0}
        role="region"
        aria-label={`${label}, code`}
        className="ui-scroll overflow-x-auto px-4 py-3.5 font-mono text-[13px] leading-6 max-sm:whitespace-pre-wrap max-sm:px-3 max-sm:text-xs max-sm:leading-5 max-sm:[overflow-wrap:anywhere] text-slate-100 focus-visible:outline-offset-[-2px] focus-visible:outline-primary-400"
      >
        <code>{code}</code>
      </pre>
    </div>
  );
}
