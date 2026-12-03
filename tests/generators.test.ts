import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  PROJECT_SLUG_ALPHABET,
  RANDOM_PROJECT_SLUG_LENGTH,
  generateRandomProjectSlug,
  generateUniqueProjectSlug,
} from "@/lib/generators";
import { isValidSlug } from "@/lib/slug-utils";

/** A fake client whose slug-availability RPC answers from a set of taken slugs. */
function clientWith(taken: Set<string>) {
  const rpc = vi.fn(async (_name: string, args: { p_slug: string }) => ({
    data: !taken.has(args.p_slug),
    error: null,
  }));
  return { client: { rpc } as unknown as SupabaseClient, rpc };
}

describe("generateRandomProjectSlug", () => {
  it("makes six characters by default, starting with a letter", () => {
    for (let i = 0; i < 500; i++) {
      const slug = generateRandomProjectSlug();
      expect(slug).toHaveLength(RANDOM_PROJECT_SLUG_LENGTH);
      expect(slug).toMatch(/^[a-z][a-z0-9]+$/);
      expect(isValidSlug(slug)).toBe(true);
    }
  });

  it("never uses look-alike characters", () => {
    const seen = new Set<string>();
    for (let i = 0; i < 2000; i++) for (const ch of generateRandomProjectSlug()) seen.add(ch);
    for (const ch of ["0", "1", "o", "l", "i"]) expect(seen.has(ch)).toBe(false);
    for (const ch of seen) expect(PROJECT_SLUG_ALPHABET).toContain(ch);
  });

  it("is practically collision-free", () => {
    const slugs = new Set<string>();
    for (let i = 0; i < 20_000; i++) slugs.add(generateRandomProjectSlug());
    // Birthday bound for 20,000 picks out of ~657 million: well under one collision expected.
    expect(slugs.size).toBeGreaterThanOrEqual(19_998);
  });

  it("honours a length and an injected random source", () => {
    expect(generateRandomProjectSlug(8)).toHaveLength(8);
    expect(generateRandomProjectSlug(1)).toHaveLength(2);
    expect(generateRandomProjectSlug(6, () => 0)).toBe("aaaaaa");
    expect(generateRandomProjectSlug(6, () => 0.999999)).toBe("z99999");
  });
});

describe("generateUniqueProjectSlug", () => {
  it("returns the first free slug with one lookup", async () => {
    const { client, rpc } = clientWith(new Set());
    const slug = await generateUniqueProjectSlug(client);
    expect(slug).toHaveLength(RANDOM_PROJECT_SLUG_LENGTH);
    expect(rpc).toHaveBeenCalledTimes(1);
    expect(rpc).toHaveBeenCalledWith("is_project_slug_available", { p_slug: slug });
  });

  it("tries again when a pick is taken, then grows to eight characters", async () => {
    const sixes = new Set(["aaaaaa"]);
    const { client, rpc } = clientWith(sixes);
    await expect(generateUniqueProjectSlug(client, 3, () => 0)).resolves.toBe("aaaaaaaa");
    expect(rpc).toHaveBeenCalledTimes(4);
  });

  it("gives up with an error instead of returning a taken slug", async () => {
    const { client } = clientWith(new Set(["aaaaaa", "aaaaaaaa"]));
    await expect(generateUniqueProjectSlug(client, 2, () => 0)).rejects.toThrow(/free project slug/);
  });

  it("passes lookup errors on", async () => {
    const client = {
      rpc: async () => ({ data: null, error: new Error("offline") }),
    } as unknown as SupabaseClient;
    await expect(generateUniqueProjectSlug(client)).rejects.toThrow("offline");
  });
});
