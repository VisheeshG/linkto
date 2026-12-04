import { buttonClasses } from "@/components/ui/button-classes";

/** Page gutters and width shared by every public page. */
export const marketingContainer = "mx-auto w-full max-w-6xl px-4 sm:px-6 lg:px-8";

/**
 * The one filled action on the deep teal block (`bg-brand-deep`): white with
 * ink text, since the ink button would sink into the teal. Same size and
 * shape as the large ink button. Hover tints it primary-100, a step the eye
 * catches (primary-50 is only 1.05:1 against white); ink stays 15.9:1.
 */
export const deepButtonClasses = buttonClasses({
  size: "lg",
  className: "bg-white text-slate-900 shadow-[0_1px_2px_rgb(1_20_24/0.4)] hover:bg-primary-100 active:bg-primary-200",
});
