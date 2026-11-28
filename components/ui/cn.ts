import { twMerge } from "tailwind-merge";

/**
 * Joins class names, skipping falsy values. Later classes win over earlier
 * ones that set the same property, so a component's defaults can be
 * overridden through `className` (e.g. `h-8` over a default `h-9`).
 */
export function cn(...classes: Array<string | false | null | undefined>): string {
  return twMerge(classes.filter(Boolean).join(" "));
}
