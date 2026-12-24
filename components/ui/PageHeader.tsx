import type { ReactNode } from "react";
import { cn } from "./cn";

/** A last word up to this long is kept on one line with the title's action. */
const GLUE_MAX = 24;

/**
 * The title with `action` (an icon button) after its last word. The two are
 * kept on one line, so a title that wraps never leaves the button alone on a
 * line of its own. The heading is named by the title only.
 */
function TitleWithAction({ title, action }: { title: string; action: ReactNode }) {
  const text = title.trim();
  const cut = text.lastIndexOf(" ") + 1;
  const last = text.slice(cut);
  const button = <span className="ml-1.5 inline-flex -my-1 align-middle">{action}</span>;
  return (
    <h1
      aria-label={text}
      className="min-w-0 break-words text-2xl font-semibold tracking-tight text-slate-900"
    >
      {last.length <= GLUE_MAX ? (
        <>
          {text.slice(0, cut)}
          <span className="whitespace-nowrap">
            {last}
            {button}
          </span>
        </>
      ) : (
        <>
          {text}
          {button}
        </>
      )}
    </h1>
  );
}

/** Page title block: optional overline, title (+ inline meta), description and actions. */
export function PageHeader({
  title,
  titleAction,
  description,
  meta,
  actions,
  icon,
  eyebrow,
  className,
}: {
  title: ReactNode;
  /**
   * An icon button that belongs to the title (e.g. "Edit name"), shown right
   * after its last word. Needs a string title; otherwise it goes with `meta`.
   */
  titleAction?: ReactNode;
  description?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  icon?: ReactNode;
  /** Small line above the title (e.g. the parent brand). */
  eyebrow?: ReactNode;
  className?: string;
}) {
  return (
    <div
      className={cn(
        "mb-6 flex flex-col gap-4 sm:flex-row sm:items-start sm:justify-between",
        className
      )}
    >
      <div className="flex min-w-0 items-start gap-3">
        {icon}
        <div className="min-w-0">
          {eyebrow && <div className="mb-1 text-13 font-medium text-slate-500">{eyebrow}</div>}
          <div className="flex flex-wrap items-center gap-x-2.5 gap-y-1">
            {titleAction && typeof title === "string" ? (
              <TitleWithAction title={title} action={titleAction} />
            ) : (
              <>
                <h1 className="min-w-0 break-words text-2xl font-semibold tracking-tight text-slate-900">
                  {title}
                </h1>
                {titleAction}
              </>
            )}
            {meta}
          </div>
          {description && <div className="mt-1 text-sm text-slate-600">{description}</div>}
        </div>
      </div>
      {actions && <div className="flex flex-wrap items-center gap-2 sm:shrink-0">{actions}</div>}
    </div>
  );
}
