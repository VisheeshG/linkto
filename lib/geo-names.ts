/**
 * Country names → places on the world map.
 *
 * Clicks store the country as an English name ("United States", "Türkiye",
 * "Ivory Coast", "Hong Kong SAR China"...). The spelling depends on where the
 * location came from: ip-api.com, ipapi.co, or Intl.DisplayNames through the
 * host's country header. `resolveCountry` maps any of them to one place:
 *
 * - a shape in public/geo/world-110m.json (`shapeId`, its ISO numeric code), or
 * - a dot at a fixed position (`point`), for places too small to have a shape
 *   at that scale (Singapore, Hong Kong, Bahrain, Maldives, Mauritius...).
 *
 * This file is also the code table the shape file is generated with
 * (scripts/geo/build-world.ts), so the two cannot drift apart.
 */

export type CountryPlace = {
  /** ISO 3166-1 alpha-2 code ("IN"). Kosovo uses the customary "XK". */
  code: string;
  /** English short name, shown on the map when the data has no name of its own. */
  name: string;
  /** `id` of the country's shape in the shape file, or null when it has none. */
  shapeId: string | null;
  /** [longitude, latitude] of the dot that stands in for a missing shape. */
  point: [number, number] | null;
};

/**
 * Countries that have a shape: alpha-2, ISO 3166-1 numeric, name.
 * Kosovo has no ISO numeric code; "983" is a placeholder used only as its id.
 */
// prettier-ignore
export const SHAPE_COUNTRIES: ReadonlyArray<readonly [code: string, id: string, name: string]> = [
  ["AF", "004", "Afghanistan"], ["AL", "008", "Albania"], ["DZ", "012", "Algeria"], ["AO", "024", "Angola"],
  ["AR", "032", "Argentina"], ["AM", "051", "Armenia"], ["AU", "036", "Australia"], ["AT", "040", "Austria"],
  ["AZ", "031", "Azerbaijan"], ["BS", "044", "Bahamas"], ["BD", "050", "Bangladesh"], ["BY", "112", "Belarus"],
  ["BE", "056", "Belgium"], ["BZ", "084", "Belize"], ["BJ", "204", "Benin"], ["BT", "064", "Bhutan"],
  ["BO", "068", "Bolivia"], ["BA", "070", "Bosnia and Herzegovina"], ["BW", "072", "Botswana"], ["BR", "076", "Brazil"],
  ["BN", "096", "Brunei"], ["BG", "100", "Bulgaria"], ["BF", "854", "Burkina Faso"], ["BI", "108", "Burundi"],
  ["KH", "116", "Cambodia"], ["CM", "120", "Cameroon"], ["CA", "124", "Canada"], ["CF", "140", "Central African Republic"],
  ["TD", "148", "Chad"], ["CL", "152", "Chile"], ["CN", "156", "China"], ["CO", "170", "Colombia"],
  ["CG", "178", "Republic of the Congo"], ["CD", "180", "Democratic Republic of the Congo"], ["CR", "188", "Costa Rica"],
  ["CI", "384", "Côte d'Ivoire"], ["HR", "191", "Croatia"], ["CU", "192", "Cuba"], ["CY", "196", "Cyprus"],
  ["CZ", "203", "Czechia"], ["DK", "208", "Denmark"], ["DJ", "262", "Djibouti"], ["DO", "214", "Dominican Republic"],
  ["EC", "218", "Ecuador"], ["EG", "818", "Egypt"], ["SV", "222", "El Salvador"], ["GQ", "226", "Equatorial Guinea"],
  ["ER", "232", "Eritrea"], ["EE", "233", "Estonia"], ["SZ", "748", "Eswatini"], ["ET", "231", "Ethiopia"],
  ["FK", "238", "Falkland Islands"], ["FJ", "242", "Fiji"], ["FI", "246", "Finland"], ["FR", "250", "France"],
  ["TF", "260", "French Southern Territories"], ["GA", "266", "Gabon"], ["GM", "270", "Gambia"], ["GE", "268", "Georgia"],
  ["DE", "276", "Germany"], ["GH", "288", "Ghana"], ["GR", "300", "Greece"], ["GL", "304", "Greenland"],
  ["GT", "320", "Guatemala"], ["GN", "324", "Guinea"], ["GW", "624", "Guinea-Bissau"], ["GY", "328", "Guyana"],
  ["HT", "332", "Haiti"], ["HN", "340", "Honduras"], ["HU", "348", "Hungary"], ["IS", "352", "Iceland"],
  ["IN", "356", "India"], ["ID", "360", "Indonesia"], ["IR", "364", "Iran"], ["IQ", "368", "Iraq"],
  ["IE", "372", "Ireland"], ["IL", "376", "Israel"], ["IT", "380", "Italy"], ["JM", "388", "Jamaica"],
  ["JP", "392", "Japan"], ["JO", "400", "Jordan"], ["KZ", "398", "Kazakhstan"], ["KE", "404", "Kenya"],
  ["XK", "983", "Kosovo"], ["KW", "414", "Kuwait"], ["KG", "417", "Kyrgyzstan"], ["LA", "418", "Laos"],
  ["LV", "428", "Latvia"], ["LB", "422", "Lebanon"], ["LS", "426", "Lesotho"], ["LR", "430", "Liberia"],
  ["LY", "434", "Libya"], ["LT", "440", "Lithuania"], ["LU", "442", "Luxembourg"], ["MG", "450", "Madagascar"],
  ["MW", "454", "Malawi"], ["MY", "458", "Malaysia"], ["ML", "466", "Mali"], ["MR", "478", "Mauritania"],
  ["MX", "484", "Mexico"], ["MD", "498", "Moldova"], ["MN", "496", "Mongolia"], ["ME", "499", "Montenegro"],
  ["MA", "504", "Morocco"], ["MZ", "508", "Mozambique"], ["MM", "104", "Myanmar"], ["NA", "516", "Namibia"],
  ["NP", "524", "Nepal"], ["NL", "528", "Netherlands"], ["NC", "540", "New Caledonia"], ["NZ", "554", "New Zealand"],
  ["NI", "558", "Nicaragua"], ["NE", "562", "Niger"], ["NG", "566", "Nigeria"], ["KP", "408", "North Korea"],
  ["MK", "807", "North Macedonia"], ["NO", "578", "Norway"], ["OM", "512", "Oman"], ["PK", "586", "Pakistan"],
  ["PS", "275", "Palestine"], ["PA", "591", "Panama"], ["PG", "598", "Papua New Guinea"], ["PY", "600", "Paraguay"],
  ["PE", "604", "Peru"], ["PH", "608", "Philippines"], ["PL", "616", "Poland"], ["PT", "620", "Portugal"],
  ["PR", "630", "Puerto Rico"], ["QA", "634", "Qatar"], ["RO", "642", "Romania"], ["RU", "643", "Russia"],
  ["RW", "646", "Rwanda"], ["SA", "682", "Saudi Arabia"], ["SN", "686", "Senegal"], ["RS", "688", "Serbia"],
  ["SL", "694", "Sierra Leone"], ["SK", "703", "Slovakia"], ["SI", "705", "Slovenia"], ["SB", "090", "Solomon Islands"],
  ["SO", "706", "Somalia"], ["ZA", "710", "South Africa"], ["KR", "410", "South Korea"], ["SS", "728", "South Sudan"],
  ["ES", "724", "Spain"], ["LK", "144", "Sri Lanka"], ["SD", "729", "Sudan"], ["SR", "740", "Suriname"],
  ["SE", "752", "Sweden"], ["CH", "756", "Switzerland"], ["SY", "760", "Syria"], ["TW", "158", "Taiwan"],
  ["TJ", "762", "Tajikistan"], ["TZ", "834", "Tanzania"], ["TH", "764", "Thailand"], ["TL", "626", "Timor-Leste"],
  ["TG", "768", "Togo"], ["TT", "780", "Trinidad and Tobago"], ["TN", "788", "Tunisia"], ["TR", "792", "Türkiye"],
  ["TM", "795", "Turkmenistan"], ["UG", "800", "Uganda"], ["UA", "804", "Ukraine"], ["AE", "784", "United Arab Emirates"],
  ["GB", "826", "United Kingdom"], ["US", "840", "United States"], ["UY", "858", "Uruguay"], ["UZ", "860", "Uzbekistan"],
  ["VU", "548", "Vanuatu"], ["VE", "862", "Venezuela"], ["VN", "704", "Vietnam"], ["EH", "732", "Western Sahara"],
  ["YE", "887", "Yemen"], ["ZM", "894", "Zambia"], ["ZW", "716", "Zimbabwe"],
];

/**
 * Places with no shape on a 1:110m map: alpha-2, name, longitude, latitude.
 * They are drawn as a dot at this position.
 */
// prettier-ignore
export const POINT_COUNTRIES: ReadonlyArray<readonly [code: string, name: string, lon: number, lat: number]> = [
  ["SG", "Singapore", 103.82, 1.35], ["HK", "Hong Kong", 114.17, 22.32], ["MO", "Macao", 113.55, 22.16],
  ["BH", "Bahrain", 50.55, 26.05], ["MV", "Maldives", 73.5, 4.2], ["MU", "Mauritius", 57.55, -20.3],
  ["SC", "Seychelles", 55.47, -4.65], ["KM", "Comoros", 43.3, -11.7], ["RE", "Réunion", 55.53, -21.13],
  ["YT", "Mayotte", 45.15, -12.83], ["IO", "British Indian Ocean Territory", 72.4, -7.3],
  ["MT", "Malta", 14.4, 35.9], ["AD", "Andorra", 1.52, 42.55], ["MC", "Monaco", 7.42, 43.74],
  ["LI", "Liechtenstein", 9.55, 47.16], ["SM", "San Marino", 12.46, 43.94], ["VA", "Vatican City", 12.45, 41.9],
  ["GI", "Gibraltar", -5.35, 36.14], ["GG", "Guernsey", -2.57, 49.46], ["JE", "Jersey", -2.13, 49.21],
  ["IM", "Isle of Man", -4.55, 54.23], ["FO", "Faroe Islands", -6.9, 62], ["AX", "Åland Islands", 19.95, 60.2],
  ["SJ", "Svalbard and Jan Mayen", 16, 78.5], ["CV", "Cape Verde", -23.6, 15.1],
  ["ST", "São Tomé and Príncipe", 6.6, 0.25], ["SH", "Saint Helena", -5.72, -15.95],
  ["BM", "Bermuda", -64.75, 32.3], ["KY", "Cayman Islands", -81.25, 19.3],
  ["TC", "Turks and Caicos Islands", -71.8, 21.75], ["VG", "British Virgin Islands", -64.6, 18.43],
  ["VI", "U.S. Virgin Islands", -64.8, 17.73], ["AI", "Anguilla", -63.05, 18.22],
  ["MF", "Saint Martin", -63.05, 18.08], ["SX", "Sint Maarten", -63.07, 18.03],
  ["BL", "Saint Barthélemy", -62.83, 17.9], ["KN", "Saint Kitts and Nevis", -62.75, 17.33],
  ["AG", "Antigua and Barbuda", -61.8, 17.07], ["MS", "Montserrat", -62.2, 16.75],
  ["GP", "Guadeloupe", -61.55, 16.25], ["DM", "Dominica", -61.37, 15.42], ["MQ", "Martinique", -61, 14.65],
  ["LC", "Saint Lucia", -60.98, 13.9], ["VC", "Saint Vincent and the Grenadines", -61.2, 13.25],
  ["BB", "Barbados", -59.55, 13.17], ["GD", "Grenada", -61.68, 12.12], ["AW", "Aruba", -69.97, 12.52],
  ["CW", "Curaçao", -68.99, 12.17], ["BQ", "Caribbean Netherlands", -68.27, 12.18],
  ["GF", "French Guiana", -53.1, 3.9], ["PM", "Saint Pierre and Miquelon", -56.3, 46.9],
  ["GS", "South Georgia and South Sandwich Islands", -36.6, -54.3], ["BV", "Bouvet Island", 3.4, -54.42],
  ["HM", "Heard and McDonald Islands", 73.5, -53.1], ["CC", "Cocos (Keeling) Islands", 96.85, -12.15],
  ["CX", "Christmas Island", 105.65, -10.48], ["NF", "Norfolk Island", 167.95, -29.03],
  ["GU", "Guam", 144.78, 13.45], ["MP", "Northern Mariana Islands", 145.75, 15.2], ["PW", "Palau", 134.55, 7.45],
  ["FM", "Micronesia", 158.2, 6.9], ["MH", "Marshall Islands", 171.2, 7.1], ["NR", "Nauru", 166.93, -0.53],
  ["KI", "Kiribati", 173, 1.4], ["TV", "Tuvalu", 179.2, -8.52], ["WS", "Samoa", -172.1, -13.75],
  ["AS", "American Samoa", -170.7, -14.3], ["TO", "Tonga", -175.2, -21.15], ["TK", "Tokelau", -171.85, -9.2],
  ["WF", "Wallis and Futuna", -176.2, -13.3], ["NU", "Niue", -169.87, -19.05], ["CK", "Cook Islands", -159.78, -21.23],
  ["PF", "French Polynesia", -149.4, -17.65], ["PN", "Pitcairn Islands", -130.1, -25.07],
  ["UM", "U.S. Outlying Islands", -169.5, 16.7],
];

/**
 * Other spellings in use, by alpha-2 code. Case, accents, punctuation, "&" and
 * a leading "the" are ignored when matching, so only real differences in
 * wording need a line here.
 */
// prettier-ignore
const ALIASES: Record<string, string[]> = {
  US: ["USA", "United States of America", "America"],
  GB: ["UK", "Great Britain", "Britain", "England", "Scotland", "Wales", "Northern Ireland", "United Kingdom of Great Britain and Northern Ireland"],
  AE: ["UAE", "Emirates"],
  IN: ["Republic of India", "Bharat"],
  RU: ["Russian Federation"],
  KR: ["Korea", "Republic of Korea", "Korea, Republic of", "Korea South", "S. Korea"],
  KP: ["Democratic People's Republic of Korea", "Korea, Democratic People's Republic of", "Korea North", "N. Korea", "DPRK"],
  CZ: ["Czech Republic"],
  TR: ["Turkey", "Republic of Türkiye", "Republic of Turkey"],
  CI: ["Ivory Coast"],
  HK: ["Hong Kong SAR China", "Hong Kong SAR", "Hong Kong S.A.R.", "Hongkong"],
  MO: ["Macau", "Macao SAR China", "Macao SAR", "Macau SAR"],
  VN: ["Viet Nam"],
  CD: ["DR Congo", "DRC", "Congo - Kinshasa", "Congo (Kinshasa)", "Dem. Rep. Congo", "Democratic Republic of Congo", "Congo, Democratic Republic of the", "Congo, The Democratic Republic of the", "Zaire"],
  CG: ["Congo", "Congo Republic", "Republic of Congo", "Congo - Brazzaville", "Congo (Brazzaville)"],
  MM: ["Burma", "Myanmar (Burma)"],
  PS: ["Palestinian Territories", "Palestinian Territory", "State of Palestine", "Palestine, State of", "Occupied Palestinian Territory"],
  BA: ["Bosnia", "Bosnia and Herz."],
  MK: ["Macedonia", "Republic of North Macedonia", "Macedonia, the former Yugoslav Republic of", "FYROM"],
  SZ: ["Swaziland"],
  TL: ["East Timor"],
  CV: ["Cabo Verde"],
  LA: ["Lao People's Democratic Republic", "Lao PDR", "Lao"],
  SY: ["Syrian Arab Republic"],
  IR: ["Iran, Islamic Republic of", "Islamic Republic of Iran"],
  TZ: ["Tanzania, United Republic of", "United Republic of Tanzania"],
  BO: ["Bolivia, Plurinational State of", "Plurinational State of Bolivia"],
  VE: ["Venezuela, Bolivarian Republic of", "Bolivarian Republic of Venezuela"],
  MD: ["Moldova, Republic of", "Republic of Moldova"],
  BN: ["Brunei Darussalam"],
  TW: ["Taiwan, Province of China", "Republic of China", "Chinese Taipei"],
  CN: ["People's Republic of China", "Mainland China", "PRC"],
  FM: ["Federated States of Micronesia", "Micronesia, Federated States of"],
  VA: ["Vatican", "Holy See", "Holy See (Vatican City State)"],
  NL: ["Holland"],
  DO: ["Dominican Rep."],
  CF: ["Central African Rep."],
  GQ: ["Eq. Guinea"],
  SS: ["S. Sudan"],
  EH: ["W. Sahara"],
  SB: ["Solomon Is."],
  FK: ["Falkland Is.", "Falkland Islands (Malvinas)"],
  TF: ["Fr. S. Antarctic Lands", "French Southern and Antarctic Lands"],
  IE: ["Republic of Ireland"],
  SA: ["Kingdom of Saudi Arabia", "KSA"],
  ZA: ["Republic of South Africa"],
  PK: ["Islamic Republic of Pakistan"],
  BD: ["People's Republic of Bangladesh"],
  KG: ["Kyrgyz Republic"],
  SK: ["Slovak Republic"],
  XK: ["Republic of Kosovo"],
  LY: ["Libyan Arab Jamahiriya", "State of Libya"],
  TT: ["Trinidad"],
  PG: ["PNG"],
  VC: ["Saint Vincent and Grenadines"],
  SH: ["Saint Helena, Ascension and Tristan da Cunha"],
  BQ: ["Bonaire, Sint Eustatius and Saba", "Bonaire"],
  SJ: ["Svalbard"],
  PN: ["Pitcairn"],
  CC: ["Cocos Islands"],
  GS: ["South Georgia", "South Georgia and the South Sandwich Islands"],
  HM: ["Heard Island and McDonald Islands"],
  UM: ["United States Minor Outlying Islands"],
  VI: ["US Virgin Islands", "United States Virgin Islands", "Virgin Islands, U.S."],
  VG: ["Virgin Islands, British"],
  MF: ["Saint Martin (French part)"],
  SX: ["Sint Maarten (Dutch part)"],
  AX: ["Åland"],
};

/**
 * The form names are compared in: lower case, no accents or punctuation,
 * "&" as "and", "saint" as "st", no leading "the".
 * "Côte d’Ivoire" → "cote divoire"; "St. Kitts & Nevis" → "st kitts and nevis".
 */
export function normalizeCountryName(name: string): string {
  return name
    .normalize("NFKD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/&/g, " and ")
    .replace(/['’‘`´.]/g, "")
    .replace(/[^a-z0-9]+/g, " ")
    .trim()
    .replace(/^the /, "")
    .replace(/\bsaint\b/g, "st");
}

let byName: Map<string, CountryPlace> | null = null;
let byCode: Map<string, CountryPlace> | null = null;

function build(): { names: Map<string, CountryPlace>; codes: Map<string, CountryPlace> } {
  if (byName && byCode) return { names: byName, codes: byCode };
  const names = new Map<string, CountryPlace>();
  const codes = new Map<string, CountryPlace>();
  const add = (place: CountryPlace) => {
    codes.set(place.code, place);
    names.set(normalizeCountryName(place.name), place);
  };
  for (const [code, id, name] of SHAPE_COUNTRIES) add({ code, name, shapeId: id, point: null });
  for (const [code, name, lon, lat] of POINT_COUNTRIES) add({ code, name, shapeId: null, point: [lon, lat] });
  for (const [code, aliases] of Object.entries(ALIASES)) {
    const place = codes.get(code);
    if (!place) continue;
    for (const alias of aliases) names.set(normalizeCountryName(alias), place);
  }
  byName = names;
  byCode = codes;
  return { names, codes };
}

/** The place for an ISO 3166-1 alpha-2 code, or null. */
export function countryByCode(code: string | null | undefined): CountryPlace | null {
  if (!code) return null;
  return build().codes.get(code.trim().toUpperCase()) ?? null;
}

/**
 * The place a stored country name refers to, or null when it is not a country
 * the map knows (empty, "Unknown", a typo, Antarctica).
 */
export function resolveCountry(name: string | null | undefined): CountryPlace | null {
  if (!name) return null;
  const { names, codes } = build();
  const key = normalizeCountryName(name);
  if (!key) return null;
  const direct = names.get(key);
  if (direct) return direct;
  // "Myanmar (Burma)", "Cocos [Keeling] Islands": try without the aside.
  const bare = name.replace(/\s*[([][^)\]]*[)\]]/g, " ");
  if (bare !== name) {
    const match = names.get(normalizeCountryName(bare));
    if (match) return match;
  }
  // A bare two-letter code ("IN", "ae").
  const trimmed = name.trim();
  if (/^[A-Za-z]{2}$/.test(trimmed)) return codes.get(trimmed.toUpperCase()) ?? null;
  return null;
}
