"use client";

import { forwardRef, useId, useImperativeHandle, useLayoutEffect, useRef, useState } from "react";
import { AlertCircle, Plus, X } from "lucide-react";
import { Button, Textarea } from "@/components/ui";
import type { InvalidCreatorEntry } from "@/lib/creator-handles";

export type AddCreatorsFieldHandle = {
  focus: () => void;
  /** Puts text back in the field to be corrected, selected and focused. */
  edit: (text: string) => void;
};

const MAX_FIELD_HEIGHT = 112;

/**
 * "Add creators": type a handle and press Enter or comma, or paste a whole
 * list (commas, spaces, new lines or a spreadsheet column) and it is read at
 * once. The draft lives here so typing never re-renders the list below.
 */
export const AddCreatorsField = forwardRef<
  AddCreatorsFieldHandle,
  {
    onAdd: (text: string) => void;
    /** The filled button of the view while the list is still empty. */
    primary: boolean;
    /** What the last add did ("3 creators added, 1 not added"); shown in place of the hint. */
    result: string;
  }
>(function AddCreatorsField({ onAdd, primary, result }, ref) {
  const [draft, setDraft] = useState("");
  const [selectAll, setSelectAll] = useState(0);
  const field = useRef<HTMLTextAreaElement>(null);
  const id = useId();

  useImperativeHandle(ref, () => ({
    focus: () => field.current?.focus(),
    edit: (text) => {
      setDraft(text);
      setSelectAll((n) => n + 1);
    },
  }));

  // Grow with the text (a long wrapped draft), up to a few lines.
  useLayoutEffect(() => {
    const el = field.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${Math.min(el.scrollHeight + 2, MAX_FIELD_HEIGHT)}px`;
  }, [draft]);

  useLayoutEffect(() => {
    if (selectAll === 0) return;
    field.current?.focus();
    field.current?.select();
  }, [selectAll]);

  const commit = (text: string) => {
    if (text.trim()) onAdd(text);
    setDraft("");
  };

  return (
    <div className="min-w-0">
      <label htmlFor={id} className="mb-1.5 block text-13 font-medium text-slate-700">
        Add creators
      </label>
      <div className="flex items-start gap-2">
        <Textarea
          ref={field}
          id={id}
          rows={1}
          value={draft}
          placeholder="asha, vish, rohan"
          aria-describedby={`${id}-hint`}
          autoCapitalize="off"
          autoCorrect="off"
          autoComplete="off"
          spellCheck={false}
          enterKeyHint="done"
          onChange={(e) => {
            const value = e.target.value;
            // A comma (or a new line, which is what phone keyboards send) adds what is before it.
            const cut = Math.max(value.lastIndexOf(","), value.lastIndexOf(";"), value.lastIndexOf("\n"));
            if (cut === -1) {
              // A lone space is not the start of a handle (it would only hide the placeholder).
              setDraft(value.trim() ? value : "");
              return;
            }
            const head = value.slice(0, cut);
            if (head.trim()) onAdd(head);
            setDraft(value.slice(cut + 1).replace(/^\s+/, ""));
          }}
          onKeyDown={(e) => {
            if (e.key === "Enter" && !e.nativeEvent.isComposing) {
              e.preventDefault();
              commit(draft);
            }
          }}
          onPaste={(e) => {
            const text = e.clipboardData.getData("text");
            if (!text.trim()) return;
            // One more piece of a handle that is being typed: let it land in the field.
            if (draft.trim() !== "" && !/[\s,;]/.test(text.trim())) return;
            e.preventDefault();
            const el = e.currentTarget;
            commit(draft.slice(0, el.selectionStart) + text + draft.slice(el.selectionEnd));
          }}
          className="min-h-9 flex-1 resize-none py-[7px] font-mono pointer-coarse:min-h-10 pointer-coarse:py-[9px]"
        />
        <Button
          variant={primary ? "primary" : "secondary"}
          icon={Plus}
          onClick={() => {
            commit(draft);
            field.current?.focus();
          }}
        >
          Add
        </Button>
      </div>
      <p id={`${id}-hint`} className="mt-1.5 text-xs leading-5 text-slate-500">
        {result ? (
          <span className="font-medium text-slate-700">{result}</span>
        ) : (
          "Type or paste a list: handles, @names or profile links. Press Enter to add."
        )}
      </p>
    </div>
  );
});

/**
 * Entries that could not be added, each with its reason. Nothing is dropped
 * silently: an entry stays here until it is fixed (one click when the fix is
 * obvious, or edited in the field) or dismissed.
 */
export function NotAddedList({
  entries,
  onUseSuggestion,
  onEdit,
  onDismiss,
  onDismissAll,
}: {
  entries: InvalidCreatorEntry[];
  onUseSuggestion: (entry: InvalidCreatorEntry, index: number) => void;
  onEdit: (entry: InvalidCreatorEntry) => void;
  onDismiss: (entry: InvalidCreatorEntry, index: number) => void;
  onDismissAll: () => void;
}) {
  const id = useId();
  if (entries.length === 0) return null;
  return (
    <div role="group" aria-labelledby={id} className="rounded-lg border border-rose-200 bg-rose-50/60">
      <div className="flex items-center justify-between gap-2 py-1 pr-1 pl-3">
        <p id={id} className="flex items-center gap-1.5 text-13 font-medium text-rose-800">
          <AlertCircle className="h-4 w-4 shrink-0" aria-hidden />
          {entries.length} not added
        </p>
        {entries.length > 1 ? (
          <Button variant="ghost" size="sm" onClick={onDismissAll} className="text-slate-700 hover:bg-rose-100">
            Dismiss all
          </Button>
        ) : (
          <span className="h-8 pointer-coarse:h-9" />
        )}
      </div>
      <ul className="ui-scroll max-h-44 divide-y divide-rose-100 overflow-y-auto border-t border-rose-100">
        {entries.map((entry, index) => (
          <li
            key={entry.input}
            data-not-added={index}
            className="flex flex-wrap items-center justify-end gap-x-2 gap-y-0.5 py-1 pr-1 pl-3"
          >
            <p className="min-w-0 flex-1 basis-48 text-13 leading-5 text-slate-700">
              <span className="font-mono font-medium break-all text-slate-900" translate="no">
                {entry.input}
              </span>{" "}
              <span>{entry.reason}</span>
            </p>
            <div className="flex shrink-0 items-center gap-0.5">
              {entry.suggestion && (
                <Button
                  variant="secondary"
                  size="sm"
                  data-action="use"
                  onClick={() => onUseSuggestion(entry, index)}
                  className="max-w-[11rem]"
                >
                  <span className="truncate">
                    Add <span className="font-mono">{entry.suggestion}</span>
                  </span>
                </Button>
              )}
              <Button
                variant="ghost"
                size="sm"
                aria-label={`Edit ${entry.input}`}
                onClick={() => onEdit(entry)}
                className="text-slate-700 hover:bg-rose-100"
              >
                Edit
              </Button>
              <Button
                variant="ghost"
                size="sm"
                icon={X}
                label={`Dismiss ${entry.input}`}
                data-action="dismiss"
                onClick={() => onDismiss(entry, index)}
                className="text-slate-700 hover:bg-rose-100"
              />
            </div>
          </li>
        ))}
      </ul>
    </div>
  );
}
