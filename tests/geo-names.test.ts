import { describe, expect, it } from "vitest";
import {
  POINT_COUNTRIES,
  SHAPE_COUNTRIES,
  countryByCode,
  normalizeCountryName,
  resolveCountry,
} from "@/lib/geo-names";
import { countryNameFromCode } from "@/lib/geo-regions";

/** Name as a click stores it → ISO alpha-2 code of the place it must land on. */
const REAL_WORLD_NAMES: [name: string, code: string][] = [
  // India and its neighbours.
  ["India", "IN"],
  ["Nepal", "NP"],
  ["Bangladesh", "BD"],
  ["Sri Lanka", "LK"],
  ["Pakistan", "PK"],
  ["Bhutan", "BT"],
  ["Maldives", "MV"],
  ["Myanmar", "MM"],
  ["Myanmar (Burma)", "MM"],
  ["Afghanistan", "AF"],
  ["China", "CN"],
  // Where the Indian diaspora is: the Gulf, South-East Asia, the Anglosphere.
  ["United Arab Emirates", "AE"],
  ["UAE", "AE"],
  ["Saudi Arabia", "SA"],
  ["Qatar", "QA"],
  ["Kuwait", "KW"],
  ["Oman", "OM"],
  ["Bahrain", "BH"],
  ["Singapore", "SG"],
  ["Malaysia", "MY"],
  ["Indonesia", "ID"],
  ["Thailand", "TH"],
  ["Vietnam", "VN"],
  ["Viet Nam", "VN"],
  ["Philippines", "PH"],
  ["Hong Kong", "HK"],
  ["Hong Kong SAR China", "HK"],
  ["Macao", "MO"],
  ["Macau", "MO"],
  ["Japan", "JP"],
  ["South Korea", "KR"],
  ["Korea, Republic of", "KR"],
  ["Republic of Korea", "KR"],
  ["Taiwan", "TW"],
  ["United States", "US"],
  ["United States of America", "US"],
  ["USA", "US"],
  ["Canada", "CA"],
  ["United Kingdom", "GB"],
  ["UK", "GB"],
  ["Great Britain", "GB"],
  ["Ireland", "IE"],
  ["Australia", "AU"],
  ["New Zealand", "NZ"],
  ["South Africa", "ZA"],
  ["Mauritius", "MU"],
  ["Kenya", "KE"],
  ["Nigeria", "NG"],
  ["Tanzania", "TZ"],
  ["Fiji", "FJ"],
  ["Seychelles", "SC"],
  // Europe.
  ["Germany", "DE"],
  ["France", "FR"],
  ["Netherlands", "NL"],
  ["The Netherlands", "NL"],
  ["Italy", "IT"],
  ["Spain", "ES"],
  ["Switzerland", "CH"],
  ["Sweden", "SE"],
  ["Poland", "PL"],
  ["Czechia", "CZ"],
  ["Czech Republic", "CZ"],
  ["Russia", "RU"],
  ["Russian Federation", "RU"],
  ["Türkiye", "TR"],
  ["Turkey", "TR"],
  ["Ukraine", "UA"],
  ["North Macedonia", "MK"],
  ["Bosnia and Herzegovina", "BA"],
  ["Bosnia & Herzegovina", "BA"],
  ["Malta", "MT"],
  // Africa, the Americas and names with awkward spellings.
  ["Côte d'Ivoire", "CI"],
  ["Côte d’Ivoire", "CI"],
  ["Cote d'Ivoire", "CI"],
  ["Ivory Coast", "CI"],
  ["Democratic Republic of the Congo", "CD"],
  ["DR Congo", "CD"],
  ["Congo - Kinshasa", "CD"],
  ["Congo Republic", "CG"],
  ["Congo - Brazzaville", "CG"],
  ["Egypt", "EG"],
  ["Eswatini", "SZ"],
  ["Swaziland", "SZ"],
  ["Cape Verde", "CV"],
  ["Cabo Verde", "CV"],
  ["Brazil", "BR"],
  ["Mexico", "MX"],
  ["Argentina", "AR"],
  ["Trinidad and Tobago", "TT"],
  ["Trinidad & Tobago", "TT"],
  ["St. Kitts & Nevis", "KN"],
  ["Saint Lucia", "LC"],
  ["Curaçao", "CW"],
  ["Réunion", "RE"],
  ["São Tomé & Príncipe", "ST"],
  ["Palestine", "PS"],
  ["Palestinian Territories", "PS"],
  ["Iran", "IR"],
  ["Iran, Islamic Republic of", "IR"],
  ["Syria", "SY"],
  ["Laos", "LA"],
  ["Brunei", "BN"],
  ["Timor-Leste", "TL"],
  ["Kosovo", "XK"],
];

describe("resolveCountry", () => {
  it("covers at least 60 real-world names", () => {
    expect(new Set(REAL_WORLD_NAMES.map(([name]) => name)).size).toBeGreaterThanOrEqual(60);
  });

  it.each(REAL_WORLD_NAMES)("%s → %s", (name, code) => {
    expect(resolveCountry(name)?.code).toBe(code);
  });

  it("ignores case, accents, punctuation and surrounding space", () => {
    expect(resolveCountry("  india ")?.code).toBe("IN");
    expect(resolveCountry("UNITED STATES")?.code).toBe("US");
    expect(resolveCountry("turkiye")?.code).toBe("TR");
    expect(resolveCountry("TÜRKİYE")?.code).toBe("TR");
    expect(resolveCountry("cote divoire")?.code).toBe("CI");
    expect(resolveCountry("Guinea Bissau")?.code).toBe("GW");
    expect(resolveCountry("U.S. Virgin Islands")?.code).toBe("VI");
  });

  it("keeps names that contain one another apart", () => {
    expect(resolveCountry("Guinea")?.code).toBe("GN");
    expect(resolveCountry("Guinea-Bissau")?.code).toBe("GW");
    expect(resolveCountry("Equatorial Guinea")?.code).toBe("GQ");
    expect(resolveCountry("Papua New Guinea")?.code).toBe("PG");
    expect(resolveCountry("Niger")?.code).toBe("NE");
    expect(resolveCountry("Nigeria")?.code).toBe("NG");
    expect(resolveCountry("Dominica")?.code).toBe("DM");
    expect(resolveCountry("Dominican Republic")?.code).toBe("DO");
    expect(resolveCountry("Sudan")?.code).toBe("SD");
    expect(resolveCountry("South Sudan")?.code).toBe("SS");
    expect(resolveCountry("North Korea")?.code).toBe("KP");
    expect(resolveCountry("Ireland")?.code).toBe("IE");
    expect(resolveCountry("Northern Ireland")?.code).toBe("GB");
  });

  it("accepts a bare two-letter code", () => {
    expect(resolveCountry("IN")?.code).toBe("IN");
    expect(resolveCountry("ae")?.code).toBe("AE");
    expect(resolveCountry("ZZ")).toBeNull();
  });

  it("returns null for what is not a country on the map", () => {
    for (const name of ["", "   ", "Unknown", "Antarctica", "Atlantis", "Maharashtra", "—", null, undefined]) {
      expect(resolveCountry(name)).toBeNull();
    }
  });

  it("gives large countries a shape and small places a dot", () => {
    expect(resolveCountry("India")).toEqual({ code: "IN", name: "India", shapeId: "356", point: null });
    const singapore = resolveCountry("Singapore");
    expect(singapore?.shapeId).toBeNull();
    expect(singapore?.point?.[0]).toBeCloseTo(103.8, 0);
    expect(singapore?.point?.[1]).toBeCloseTo(1.35, 0);
    for (const name of ["Singapore", "Hong Kong", "Bahrain", "Maldives", "Mauritius", "Macao", "Malta", "Seychelles"]) {
      const place = resolveCountry(name);
      expect(place?.shapeId, name).toBeNull();
      expect(place?.point, name).not.toBeNull();
    }
  });

  it("resolves the name the app stores for every code, from the platform header path", () => {
    const display = new Intl.DisplayNames(["en"], { type: "region" });
    const codes = [...SHAPE_COUNTRIES.map(([code]) => code), ...POINT_COUNTRIES.map(([code]) => code)];
    for (const code of codes) {
      for (const name of [display.of(code), countryNameFromCode(code)]) {
        expect(name, code).toBeTruthy();
        expect(resolveCountry(name)?.code, `${code}: ${name}`).toBe(code);
      }
    }
  });
});

describe("the country tables", () => {
  it("list every code and every name once", () => {
    const codes = [...SHAPE_COUNTRIES.map(([code]) => code), ...POINT_COUNTRIES.map(([code]) => code)];
    expect(new Set(codes).size).toBe(codes.length);
    const names = [...SHAPE_COUNTRIES.map(([, , name]) => name), ...POINT_COUNTRIES.map(([, name]) => name)];
    expect(new Set(names.map(normalizeCountryName)).size).toBe(names.length);
    const ids = SHAPE_COUNTRIES.map(([, id]) => id);
    expect(new Set(ids).size).toBe(ids.length);
    for (const id of ids) expect(id).toMatch(/^\d{3}$/);
    for (const code of codes) expect(code).toMatch(/^[A-Z]{2}$/);
  });

  it("put every dot at a real position", () => {
    for (const [code, , lon, lat] of POINT_COUNTRIES) {
      expect(Math.abs(lon), code).toBeLessThanOrEqual(180);
      expect(lat, code).toBeLessThan(84);
      expect(lat, code).toBeGreaterThan(-57);
    }
  });

  it("look a place up by code", () => {
    expect(countryByCode("in")?.name).toBe("India");
    expect(countryByCode(" SG ")?.name).toBe("Singapore");
    expect(countryByCode("AQ")).toBeNull();
    expect(countryByCode(null)).toBeNull();
  });
});

describe("normalizeCountryName", () => {
  it("folds spelling differences that do not change the name", () => {
    expect(normalizeCountryName("Côte d’Ivoire")).toBe("cote divoire");
    expect(normalizeCountryName("St. Kitts & Nevis")).toBe("st kitts and nevis");
    expect(normalizeCountryName("Saint Kitts and Nevis")).toBe("st kitts and nevis");
    expect(normalizeCountryName("The Bahamas")).toBe("bahamas");
    expect(normalizeCountryName("  Timor-Leste ")).toBe("timor leste");
  });
});
