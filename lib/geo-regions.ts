// Region and country names for platform geo headers.
//
// Vercel (x-vercel-ip-country-region) and Cloudflare (cf-region-code) report
// an ISO 3166-2 subdivision code ("MH"), while the geolocation provider
// (ip-api.com) reports a name ("Maharashtra"). The dashboard groups clicks by
// the stored "state" text, so codes are mapped to the provider's names here
// and unknown codes are dropped rather than stored as a bare code.

/** ISO 3166-2 subdivision code (without the country prefix) to region name. */
const REGION_NAMES: Record<string, Record<string, string>> = {
  IN: {
    // States
    AP: "Andhra Pradesh",
    AR: "Arunachal Pradesh",
    AS: "Assam",
    BR: "Bihar",
    CG: "Chhattisgarh",
    CT: "Chhattisgarh", // code before the 2023 ISO update
    GA: "Goa",
    GJ: "Gujarat",
    HR: "Haryana",
    HP: "Himachal Pradesh",
    JH: "Jharkhand",
    KA: "Karnataka",
    KL: "Kerala",
    MP: "Madhya Pradesh",
    MH: "Maharashtra",
    MN: "Manipur",
    ML: "Meghalaya",
    MZ: "Mizoram",
    NL: "Nagaland",
    OD: "Odisha",
    OR: "Odisha", // code before the 2023 ISO update
    PB: "Punjab",
    RJ: "Rajasthan",
    SK: "Sikkim",
    TN: "Tamil Nadu",
    TS: "Telangana",
    TG: "Telangana", // code before the 2023 ISO update
    TR: "Tripura",
    UP: "Uttar Pradesh",
    UK: "Uttarakhand",
    UT: "Uttarakhand", // code before the 2023 ISO update
    WB: "West Bengal",
    // Union territories
    AN: "Andaman and Nicobar Islands",
    CH: "Chandigarh",
    DH: "Dadra and Nagar Haveli and Daman and Diu",
    DN: "Dadra and Nagar Haveli and Daman and Diu", // merged into DH in 2020
    DD: "Dadra and Nagar Haveli and Daman and Diu", // merged into DH in 2020
    DL: "National Capital Territory of Delhi",
    JK: "Jammu and Kashmir",
    LA: "Ladakh",
    LD: "Lakshadweep",
    PY: "Puducherry",
  },
  US: {
    AL: "Alabama",
    AK: "Alaska",
    AZ: "Arizona",
    AR: "Arkansas",
    CA: "California",
    CO: "Colorado",
    CT: "Connecticut",
    DE: "Delaware",
    DC: "District of Columbia",
    FL: "Florida",
    GA: "Georgia",
    HI: "Hawaii",
    ID: "Idaho",
    IL: "Illinois",
    IN: "Indiana",
    IA: "Iowa",
    KS: "Kansas",
    KY: "Kentucky",
    LA: "Louisiana",
    ME: "Maine",
    MD: "Maryland",
    MA: "Massachusetts",
    MI: "Michigan",
    MN: "Minnesota",
    MS: "Mississippi",
    MO: "Missouri",
    MT: "Montana",
    NE: "Nebraska",
    NV: "Nevada",
    NH: "New Hampshire",
    NJ: "New Jersey",
    NM: "New Mexico",
    NY: "New York",
    NC: "North Carolina",
    ND: "North Dakota",
    OH: "Ohio",
    OK: "Oklahoma",
    OR: "Oregon",
    PA: "Pennsylvania",
    RI: "Rhode Island",
    SC: "South Carolina",
    SD: "South Dakota",
    TN: "Tennessee",
    TX: "Texas",
    UT: "Utah",
    VT: "Vermont",
    VA: "Virginia",
    WA: "Washington",
    WV: "West Virginia",
    WI: "Wisconsin",
    WY: "Wyoming",
  },
  CA: {
    AB: "Alberta",
    BC: "British Columbia",
    MB: "Manitoba",
    NB: "New Brunswick",
    NL: "Newfoundland and Labrador",
    NS: "Nova Scotia",
    NT: "Northwest Territories",
    NU: "Nunavut",
    ON: "Ontario",
    PE: "Prince Edward Island",
    QC: "Quebec",
    SK: "Saskatchewan",
    YT: "Yukon",
  },
  AU: {
    ACT: "Australian Capital Territory",
    NSW: "New South Wales",
    NT: "Northern Territory",
    QLD: "Queensland",
    SA: "South Australia",
    TAS: "Tasmania",
    VIC: "Victoria",
    WA: "Western Australia",
  },
  GB: {
    ENG: "England",
    NIR: "Northern Ireland",
    SCT: "Scotland",
    WLS: "Wales",
  },
};

/**
 * Name of an ISO 3166-2 subdivision, e.g. ("IN", "MH") or ("IN", "IN-MH") ->
 * "Maharashtra". Null for unknown countries or codes.
 */
export function regionNameFromCode(
  countryCode: string | null | undefined,
  regionCode: string | null | undefined
): string | null {
  if (!countryCode || !regionCode) return null;
  const country = countryCode.trim().toUpperCase();
  let region = regionCode.trim().toUpperCase();
  if (region.startsWith(`${country}-`)) region = region.slice(country.length + 1);
  const regions = REGION_NAMES[country];
  if (!regions || !Object.prototype.hasOwnProperty.call(regions, region)) return null;
  return regions[region];
}

/** Country codes that have region names, for tests and documentation. */
export function regionCodesFor(countryCode: string): string[] {
  return Object.keys(REGION_NAMES[countryCode.toUpperCase()] ?? {});
}

// Where the runtime's English display name differs from the name the
// geolocation provider stores for the same country.
const COUNTRY_NAME_OVERRIDES: Record<string, string> = {
  BA: "Bosnia and Herzegovina",
  CD: "DR Congo",
  CG: "Congo Republic",
  CI: "Ivory Coast",
  HK: "Hong Kong",
  MM: "Myanmar",
  MO: "Macao",
  PS: "Palestine",
  TT: "Trinidad and Tobago",
};

let displayNames: Intl.DisplayNames | null = null;

/** English country name for an ISO 3166-1 alpha-2 code, or null. */
export function countryNameFromCode(code: string | null | undefined): string | null {
  if (!code) return null;
  const upper = code.trim().toUpperCase();
  // XX: unknown; T1: Tor exit (both Cloudflare conventions).
  if (!/^[A-Z]{2}$/.test(upper) || upper === "XX" || upper === "T1") return null;
  if (COUNTRY_NAME_OVERRIDES[upper]) return COUNTRY_NAME_OVERRIDES[upper];
  try {
    displayNames ??= new Intl.DisplayNames(["en"], { type: "region" });
    const name = displayNames.of(upper);
    // Unassigned codes come back unchanged.
    return name && name !== upper ? name : null;
  } catch {
    return null;
  }
}
