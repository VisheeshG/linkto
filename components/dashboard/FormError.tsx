import { AlertTriangle } from "lucide-react";

/** A problem that belongs to the whole form (e.g. the network), shown inside the dialog. */
export function FormError({ message }: { message: string | null | undefined }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-13 text-rose-800"
    >
      <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" aria-hidden />
      <p className="min-w-0 break-words">{message}</p>
    </div>
  );
}
