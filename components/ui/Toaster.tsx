"use client";

import { Toaster } from "react-hot-toast";

/**
 * App-wide toasts: confirmations of completed actions only (see
 * docs/design-system.md). Dark, compact and out of the way of page headers.
 */
export function AppToaster() {
  return (
    <Toaster
      position="bottom-center"
      gutter={8}
      containerStyle={{ bottom: 20 }}
      toastOptions={{
        duration: 3500,
        style: {
          background: "#0f172a",
          color: "#f8fafc",
          fontSize: "0.875rem",
          fontWeight: 500,
          lineHeight: "1.25rem",
          padding: "10px 14px",
          borderRadius: "10px",
          maxWidth: "min(92vw, 28rem)",
          boxShadow:
            "0 0 0 1px rgb(255 255 255 / 0.06), 0 12px 28px -8px rgb(15 23 42 / 0.45)",
        },
        success: { iconTheme: { primary: "#34d399", secondary: "#0f172a" } },
        error: {
          duration: 6000,
          iconTheme: { primary: "#fb7185", secondary: "#0f172a" },
        },
      }}
    />
  );
}
