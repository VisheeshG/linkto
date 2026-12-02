import { describe, expect, it } from "vitest";
import { linkNotFoundResponse, pageNotFoundResponse, serviceUnavailableResponse } from "@/lib/tracking-redirect";
import { buildMobileAppRedirectHtml } from "@/lib/mobile-app-redirect";

const LIMIT = 6 * 1024;

/** Any attribute or CSS that would make the browser fetch something else. */
function externalReferences(html: string): string[] {
  return [
    ...html.matchAll(/\b(?:src|href)="(?!\/"|#")([^"]*)"/g),
    ...html.matchAll(/url\((?!#)([^)]*)\)/g),
    ...html.matchAll(/@import/g),
  ].map((m) => m[1] ?? m[0]);
}

describe("visitor pages", () => {
  it("keep their status codes and headers", async () => {
    const notFound = linkNotFoundResponse();
    expect(notFound.status).toBe(404);
    expect(notFound.headers.get("content-type")).toBe("text/html; charset=utf-8");
    expect(notFound.headers.get("cache-control")).toBe("no-store");
    const unavailable = serviceUnavailableResponse();
    expect(unavailable.status).toBe(503);
    expect(unavailable.headers.get("retry-after")).toBe("60");
  });

  it("are small, self-contained, branded and dark-mode aware", async () => {
    const pages = [
      await linkNotFoundResponse().text(),
      await serviceUnavailableResponse().text(),
      buildMobileAppRedirectHtml({ webUrl: "https://youtu.be/x", appUrl: "vnd.youtube://x", androidIntent: null }),
    ];
    for (const html of pages) {
      expect(new TextEncoder().encode(html).length).toBeLessThan(LIMIT);
      expect(externalReferences(html)).toEqual([]);
      expect(html).toContain('<meta name="viewport"');
      expect(html).toContain("prefers-color-scheme:dark");
      expect(html).toMatch(/<svg[^>]*aria-hidden="true"/);
    }
    expect(pages[0]).toContain("<h1>Link not found</h1>");
    expect(pages[0]).toContain('<a href="/">Go to Linkto</a>');
    expect(pages[0]).not.toContain("<script");
  });

  it("keeps the deep-link fallback link the script fills in", () => {
    const html = buildMobileAppRedirectHtml({ webUrl: "https://youtu.be/x", appUrl: null, androidIntent: null });
    expect(html).toContain('<a id="fallback" href="#">Continue in browser</a>');
    expect(html).toContain('var webUrl = "https://youtu.be/x";');
  });

  it("say 'Page not found' (not 'Link not found') for a mistyped app address", async () => {
    const page = pageNotFoundResponse();
    expect(page.status).toBe(404);
    const html = await page.text();
    expect(html).toContain("<h1>Page not found</h1>");
    expect(html).not.toContain("tracking link");
  });
});
