import { describe, expect, it } from "vitest";
import { cn } from "@/components/ui/cn";

describe("cn", () => {
  it("keeps a custom font size next to a text color", () => {
    expect(cn("text-white", "text-13")).toBe("text-white text-13");
    expect(cn("text-11 font-medium", "text-slate-500")).toBe("text-11 font-medium text-slate-500");
  });

  it("lets a later class override an earlier one for the same property", () => {
    expect(cn("h-9", "h-8")).toBe("h-8");
    expect(cn("text-sm", "text-13")).toBe("text-13");
    expect(cn("shadow-xs", "shadow-card")).toBe("shadow-card");
  });

  it("skips falsy values", () => {
    expect(cn("a", false, null, undefined, "b")).toBe("a b");
  });
});
