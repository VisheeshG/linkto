import { describe, expect, it, vi } from "vitest";

vi.mock("@/lib/supabase", () => ({ supabase: {} }));

import {
  filterChips,
  filterOptions,
  filtersKey,
  postLabel,
  toggleFilter,
  withFilter,
  withPlace,
} from "@/lib/click-filters";

const REPORT = {
  countries: [
    { label: "India", clicks: 90 },
    { label: "", clicks: 4 },
    { label: "United States", clicks: 10 },
  ],
  states: [
    { state: "Maharashtra", country: "India", clicks: 60 },
    { state: "Karnataka", country: "India", clicks: 30 },
    { state: "California", country: "United States", clicks: 10 },
  ],
  cities: [
    { city: "Mumbai", state: "Maharashtra", country: "India", clicks: 40 },
    { city: "Pune", state: "Maharashtra", country: "India", clicks: 20 },
    { city: "Bengaluru", state: "Karnataka", country: "India", clicks: 30 },
    { city: "San Jose", state: "California", country: "United States", clicks: 10 },
  ],
  devices: [{ label: "mobile", clicks: 70 }],
  browsers: [{ label: "Chrome", clicks: 70 }],
  creators: [
    { creator: "asha", clicks: 50, lastClickAt: null },
    { creator: "", clicks: 5, lastClickAt: null },
  ],
  submissions: [
    { label: "sub10", clicks: 1 },
    { label: "sub2", clicks: 30 },
    { label: "sub1", clicks: 60 },
  ],
};

describe("changing filters", () => {
  it("drops the state and city when the country changes, and the city when the state changes", () => {
    const place = { country: "India", state: "Maharashtra", city: "Mumbai", device: "mobile" };
    expect(withFilter(place, "country", "United States")).toEqual({ country: "United States", device: "mobile" });
    expect(withFilter(place, "state", "Karnataka")).toEqual({ country: "India", state: "Karnataka", device: "mobile" });
    expect(withFilter(place, "country", "India")).toEqual(place);
  });

  it("toggles a value off when it is picked again; '' is a value", () => {
    expect(toggleFilter({}, "creator", "")).toEqual({ creator: "" });
    expect(toggleFilter({ creator: "" }, "creator", "")).toEqual({});
  });

  it("replaces the whole place at once", () => {
    expect(withPlace({ city: "Pune", device: "mobile" }, { country: "India" })).toEqual({ country: "India", device: "mobile" });
  });

  it("gives the same cache key whatever the order", () => {
    expect(filtersKey({ city: "Pune", creator: "a" })).toBe(filtersKey({ creator: "a", city: "Pune" }));
    expect(filtersKey({})).toBe(filtersKey(undefined));
  });
});

describe("chips", () => {
  it("shows a place as one chip for its most specific level and removes the whole place", () => {
    const filters = { country: "India", state: "Maharashtra", city: "Mumbai", creator: "" };
    const chips = filterChips(filters);
    expect(chips.map((c) => `${c.label}: ${c.value}`)).toEqual(["City: Mumbai", "Creator: No creator in URL"]);
    expect(chips[0].full).toBe("Mumbai, Maharashtra, India");
    expect(chips[0].remove(filters)).toEqual({ creator: "" });
    expect(chips[1].remove(filters)).toEqual({ country: "India", state: "Maharashtra", city: "Mumbai" });
  });
});

describe("options", () => {
  it("lists named countries by clicks and narrows states and cities to the chosen place", () => {
    expect(filterOptions(REPORT, "country").map((o) => o.value)).toEqual(["India", "United States"]);
    expect(filterOptions(REPORT, "state", { country: "India" }).map((o) => o.value)).toEqual(["Maharashtra", "Karnataka"]);
    expect(filterOptions(REPORT, "city", { state: "Maharashtra" }).map((o) => [o.value, o.sublabel])).toEqual([
      ["Mumbai", "Maharashtra, India"],
      ["Pune", "Maharashtra, India"],
    ]);
  });

  it("keeps the no-creator row and orders posts naturally", () => {
    expect(filterOptions(REPORT, "creator").map((o) => o.label)).toEqual(["asha", "No creator in URL"]);
    expect(filterOptions(REPORT, "submission").map((o) => o.label)).toEqual(["1st post", "2nd post", "10th post"]);
  });

  it("words posts as a reader would", () => {
    expect([postLabel("sub1"), postLabel("SUB3"), postLabel("11"), postLabel("22"), postLabel(""), postLabel("launch")]).toEqual([
      "1st post",
      "3rd post",
      "11th post",
      "22nd post",
      "No post number",
      "launch",
    ]);
  });
});
