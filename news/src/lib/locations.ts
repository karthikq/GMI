// Geographic classification catalogue — stable location ids used on
// articles.locations and to aggregate geography-tagged stories onto the
// legacy state/country subsection pages. Pure module (no framework/database)
// so tests and scripts can import it directly.
//
// Ids are slugs ("india", "in-karnataka", "city-bengaluru"), never display
// names, so a rename can't break stored references. Admins can extend the
// city list through the `locations` Mongo collection — the seed set below is
// the built-in baseline the API validates against.
import { COUNTRIES, INDIAN_STATES } from "./regions";
import { slugify } from "./taxonomy";

export type LocationKind = "country" | "region" | "state" | "ut" | "city" | "district";

export type LocationEntry = {
  id: string;
  name: string;
  kind: LocationKind;
  // State/UT entries point at their country; cities/districts at their state.
  parentId?: string;
};

// Indian union territories — INDIAN_STATES lists them mixed with states.
const UNION_TERRITORIES = new Set([
  "Andaman and Nicobar Islands",
  "Chandigarh",
  "Dadra and Nagar Haveli and Daman and Diu",
  "Delhi",
  "Jammu and Kashmir",
  "Ladakh",
  "Lakshadweep",
  "Puducherry",
]);

export const INDIA_ID = "india";

// ── Countries ──────────────────────────────────────────────────────────────
export const COUNTRY_LOCATIONS: LocationEntry[] = COUNTRIES.map((name) => ({
  id: slugify(name),
  name,
  kind: "country" as const,
}));
const COUNTRY_BY_ID = new Map(COUNTRY_LOCATIONS.map((c) => [c.id, c]));
// Common aliases that don't slugify from the canonical name.
COUNTRY_BY_ID.set("uae", COUNTRY_BY_ID.get("united-arab-emirates")!);
COUNTRY_BY_ID.set("usa", COUNTRY_BY_ID.get("united-states")!);
COUNTRY_BY_ID.set("uk", COUNTRY_BY_ID.get("united-kingdom")!);

// ── World regions ──────────────────────────────────────────────────────────
export const WORLD_REGION_LOCATIONS: LocationEntry[] = [
  { id: "south-asia", name: "South Asia", kind: "region" },
  { id: "east-asia", name: "East Asia", kind: "region" },
  { id: "southeast-asia", name: "Southeast Asia", kind: "region" },
  { id: "europe", name: "Europe", kind: "region" },
  { id: "middle-east", name: "Middle East", kind: "region" },
  { id: "africa", name: "Africa", kind: "region" },
  { id: "north-america", name: "North America", kind: "region" },
  { id: "latin-america", name: "Latin America", kind: "region" },
  { id: "oceania", name: "Oceania", kind: "region" },
];

// Country id → region id (cascading dropdowns + region aggregation).
export const COUNTRY_REGION: Record<string, string> = {
  india: "south-asia",
  pakistan: "south-asia",
  bangladesh: "south-asia",
  "sri-lanka": "south-asia",
  nepal: "south-asia",
  bhutan: "south-asia",
  maldives: "south-asia",
  afghanistan: "south-asia",
  china: "east-asia",
  japan: "east-asia",
  "south-korea": "east-asia",
  "north-korea": "east-asia",
  mongolia: "east-asia",
  taiwan: "east-asia",
  "hong-kong": "east-asia",
  singapore: "southeast-asia",
  indonesia: "southeast-asia",
  malaysia: "southeast-asia",
  thailand: "southeast-asia",
  vietnam: "southeast-asia",
  philippines: "southeast-asia",
  myanmar: "southeast-asia",
  cambodia: "southeast-asia",
  laos: "southeast-asia",
  brunei: "southeast-asia",
  "timor-leste": "southeast-asia",
  "united-kingdom": "europe",
  ireland: "europe",
  france: "europe",
  germany: "europe",
  italy: "europe",
  spain: "europe",
  portugal: "europe",
  netherlands: "europe",
  belgium: "europe",
  switzerland: "europe",
  austria: "europe",
  poland: "europe",
  ukraine: "europe",
  russia: "europe",
  sweden: "europe",
  norway: "europe",
  denmark: "europe",
  finland: "europe",
  greece: "europe",
  czechia: "europe",
  romania: "europe",
  hungary: "europe",
  "vatican-city": "europe",
  israel: "middle-east",
  palestine: "middle-east",
  iran: "middle-east",
  iraq: "middle-east",
  "saudi-arabia": "middle-east",
  "united-arab-emirates": "middle-east",
  qatar: "middle-east",
  kuwait: "middle-east",
  bahrain: "middle-east",
  oman: "middle-east",
  yemen: "middle-east",
  jordan: "middle-east",
  lebanon: "middle-east",
  syria: "middle-east",
  turkey: "middle-east",
  egypt: "africa",
  nigeria: "africa",
  "south-africa": "africa",
  kenya: "africa",
  ethiopia: "africa",
  ghana: "africa",
  morocco: "africa",
  algeria: "africa",
  tunisia: "africa",
  sudan: "africa",
  "south-sudan": "africa",
  tanzania: "africa",
  uganda: "africa",
  "democratic-republic-of-the-congo": "africa",
  congo: "africa",
  angola: "africa",
  mozambique: "africa",
  zimbabwe: "africa",
  zambia: "africa",
  namibia: "africa",
  botswana: "africa",
  senegal: "africa",
  mali: "africa",
  niger: "africa",
  chad: "africa",
  cameroon: "africa",
  rwanda: "africa",
  libya: "africa",
  somalia: "africa",
  eritrea: "africa",
  djibouti: "africa",
  "united-states": "north-america",
  canada: "north-america",
  mexico: "north-america",
  cuba: "north-america",
  "dominican-republic": "north-america",
  haiti: "north-america",
  jamaica: "north-america",
  panama: "north-america",
  "costa-rica": "north-america",
  guatemala: "north-america",
  "el-salvador": "north-america",
  honduras: "north-america",
  nicaragua: "north-america",
  belize: "north-america",
  "trinidad-and-tobago": "north-america",
  bahamas: "north-america",
  barbados: "north-america",
  brazil: "latin-america",
  argentina: "latin-america",
  chile: "latin-america",
  peru: "latin-america",
  colombia: "latin-america",
  venezuela: "latin-america",
  ecuador: "latin-america",
  bolivia: "latin-america",
  paraguay: "latin-america",
  uruguay: "latin-america",
  guyana: "latin-america",
  suriname: "latin-america",
  australia: "oceania",
  "new-zealand": "oceania",
  fiji: "oceania",
  "papua-new-guinea": "oceania",
  "solomon-islands": "oceania",
  vanuatu: "oceania",
  samoa: "oceania",
  tonga: "oceania",
  kiribati: "oceania",
  "marshall-islands": "oceania",
  micronesia: "oceania",
  palau: "oceania",
  nauru: "oceania",
  tuvalu: "oceania",
};

// ── Indian states & union territories ──────────────────────────────────────
export const INDIA_STATE_LOCATIONS: LocationEntry[] = INDIAN_STATES.map((name) => ({
  id: `in-${slugify(name)}`,
  name,
  kind: (UNION_TERRITORIES.has(name) ? "ut" : "state") as LocationKind,
  parentId: INDIA_ID,
}));
const INDIA_STATE_BY_ID = new Map(INDIA_STATE_LOCATIONS.map((s) => [s.id, s]));

// ── Cities ─────────────────────────────────────────────────────────────────
// Baseline managed list — admins can add or retire cities without a deploy.
// parentId is the state/UT location id for Indian cities, the country id for
// foreign bureau cities.
const CITY_SEED: [string, string][] = [
  // [city name, parent state/UT or country id]
  ["New Delhi", "in-delhi"],
  ["Delhi", "in-delhi"],
  ["Mumbai", "in-maharashtra"],
  ["Pune", "in-maharashtra"],
  ["Nagpur", "in-maharashtra"],
  ["Thane", "in-maharashtra"],
  ["Navi Mumbai", "in-maharashtra"],
  ["Bengaluru", "in-karnataka"],
  ["Mysuru", "in-karnataka"],
  ["Hubballi", "in-karnataka"],
  ["Mangaluru", "in-karnataka"],
  ["Chennai", "in-tamil-nadu"],
  ["Coimbatore", "in-tamil-nadu"],
  ["Madurai", "in-tamil-nadu"],
  ["Kolkata", "in-west-bengal"],
  ["Hyderabad", "in-telangana"],
  ["Ahmedabad", "in-gujarat"],
  ["Surat", "in-gujarat"],
  ["Vadodara", "in-gujarat"],
  ["Rajkot", "in-gujarat"],
  ["Jaipur", "in-rajasthan"],
  ["Jodhpur", "in-rajasthan"],
  ["Udaipur", "in-rajasthan"],
  ["Lucknow", "in-uttar-pradesh"],
  ["Kanpur", "in-uttar-pradesh"],
  ["Varanasi", "in-uttar-pradesh"],
  ["Noida", "in-uttar-pradesh"],
  ["Agra", "in-uttar-pradesh"],
  ["Prayagraj", "in-uttar-pradesh"],
  ["Bhopal", "in-madhya-pradesh"],
  ["Indore", "in-madhya-pradesh"],
  ["Patna", "in-bihar"],
  ["Thiruvananthapuram", "in-kerala"],
  ["Kochi", "in-kerala"],
  ["Kozhikode", "in-kerala"],
  ["Bhubaneswar", "in-odisha"],
  ["Chandigarh", "in-chandigarh"],
  ["Ludhiana", "in-punjab"],
  ["Amritsar", "in-punjab"],
  ["Guwahati", "in-assam"],
  ["Raipur", "in-chhattisgarh"],
  ["Ranchi", "in-jharkhand"],
  ["Dehradun", "in-uttarakhand"],
  ["Shimla", "in-himachal-pradesh"],
  ["Srinagar", "in-jammu-and-kashmir"],
  ["Jammu", "in-jammu-and-kashmir"],
  ["Leh", "in-ladakh"],
  ["Panaji", "in-goa"],
  ["Shillong", "in-meghalaya"],
  ["Imphal", "in-manipur"],
  ["Aizawl", "in-mizoram"],
  ["Kohima", "in-nagaland"],
  ["Itanagar", "in-arunachal-pradesh"],
  ["Agartala", "in-tripura"],
  ["Gangtok", "in-sikkim"],
  ["Puducherry", "in-puducherry"],
  ["Port Blair", "in-andaman-and-nicobar-islands"],
  ["Visakhapatnam", "in-andhra-pradesh"],
  ["Vijayawada", "in-andhra-pradesh"],
  ["Gurugram", "in-haryana"],
  ["Faridabad", "in-haryana"],
  // Foreign bureau cities — parent is the country location id.
  ["Washington DC", "united-states"],
  ["New York", "united-states"],
  ["London", "united-kingdom"],
  ["Toronto", "canada"],
  ["Sydney", "australia"],
  ["Beijing", "china"],
  ["Moscow", "russia"],
  ["Tokyo", "japan"],
  ["Islamabad", "pakistan"],
  ["Karachi", "pakistan"],
  ["Dhaka", "bangladesh"],
  ["Colombo", "sri-lanka"],
  ["Kathmandu", "nepal"],
  ["Thimphu", "bhutan"],
  ["Malé", "maldives"],
  ["Kabul", "afghanistan"],
  ["Jerusalem", "israel"],
  ["Ramallah", "palestine"],
  ["Tehran", "iran"],
  ["Dubai", "united-arab-emirates"],
  ["Riyadh", "saudi-arabia"],
  ["Paris", "france"],
  ["Berlin", "germany"],
  ["Kyiv", "ukraine"],
  ["Seoul", "south-korea"],
  ["Pyongyang", "north-korea"],
  ["Singapore", "singapore"],
];

export const CITY_LOCATIONS: LocationEntry[] = CITY_SEED.map(([name, parentId]) => ({
  id: `city-${slugify(name)}`,
  name,
  kind: "city" as const,
  parentId,
}));

// ── Lookups ────────────────────────────────────────────────────────────────
const STATIC_INDEX = new Map<string, LocationEntry>();
for (const entry of [
  ...COUNTRY_LOCATIONS,
  ...WORLD_REGION_LOCATIONS,
  ...INDIA_STATE_LOCATIONS,
  ...CITY_LOCATIONS,
]) {
  STATIC_INDEX.set(entry.id, entry);
}

export function staticLocation(id: string): LocationEntry | undefined {
  return STATIC_INDEX.get(id) ?? COUNTRY_BY_ID.get(id);
}

// A location as stored on the article document — ids plus denormalised names
// so public pages render without a join.
export type ArticleLocation = {
  id: string;
  name: string;
  kind: LocationKind;
  countryId?: string;
  country?: string;
  stateId?: string;
  state?: string;
  district?: string;
};

const REGION_BY_ID = new Map(WORLD_REGION_LOCATIONS.map((r) => [r.id, r]));

// Normalises a pick (country, optional state, optional city — or a whole
// region) into the stored shape. Returns null when the ids don't line up
// (wrong parent, unknown id).
export function buildArticleLocation(pick: {
  countryId?: string;
  stateId?: string;
  cityId?: string;
  regionId?: string;
  district?: string;
}): (ArticleLocation & { district?: string }) | null {
  // A region pick stands alone — the story covers the whole region.
  if (pick.regionId) {
    const region = REGION_BY_ID.get(pick.regionId);
    if (!region) return null;
    return { id: region.id, name: region.name, kind: "region" };
  }
  const country = COUNTRY_BY_ID.get(String(pick.countryId ?? ""));
  if (!country) return null;
  const out: ArticleLocation & { district?: string } = {
    id: pick.cityId || pick.stateId || country.id,
    name: "",
    kind: "country",
    countryId: country.id,
    country: country.name,
  };
  const district = String(pick.district ?? "").trim().slice(0, 80);
  if (district) out.district = district;

  let state: LocationEntry | undefined;
  if (pick.stateId) {
    state = INDIA_STATE_BY_ID.get(pick.stateId) ?? STATIC_INDEX.get(pick.stateId);
    if (!state || state.parentId !== country.id) return null;
    out.stateId = state.id;
    out.state = state.name;
    out.kind = state.kind;
    out.id = state.id;
  }
  if (pick.cityId) {
    const city = STATIC_INDEX.get(pick.cityId);
    const wantParent = state ? state.id : country.id;
    if (!city || city.kind !== "city" || city.parentId !== wantParent) return null;
    out.id = city.id;
    out.name = city.name;
    out.kind = "city";
    if (!state && city.parentId?.startsWith("in-")) {
      // City inside an Indian state fills the state fields automatically.
      const parent = INDIA_STATE_BY_ID.get(city.parentId);
      if (parent) {
        out.stateId = parent.id;
        out.state = parent.name;
      }
    }
    return out;
  }
  out.name = state ? state.name : country.name;
  return out;
}

// Cascading helpers for the editor dropdowns.
export const statesOfCountry = (countryId: string): LocationEntry[] =>
  countryId === INDIA_ID ? INDIA_STATE_LOCATIONS : [];

export const citiesOfParent = (parentId: string): LocationEntry[] =>
  CITY_LOCATIONS.filter((city) => city.parentId === parentId);

export const regionOfCountry = (countryId: string): string | undefined =>
  COUNTRY_REGION[countryId];

// The option tree the editor's cascading location dropdowns bind to. Built
// server-side (fetchLocationOptions merges admin-managed entries in).
export type LocationOptions = {
  countries: LocationEntry[];
  regions: LocationEntry[];
  statesByCountry: Record<string, LocationEntry[]>;
  citiesByParent: Record<string, LocationEntry[]>;
};

export const staticLocationOptions = (): LocationOptions => {
  const citiesByParent: Record<string, LocationEntry[]> = {};
  for (const city of CITY_LOCATIONS) {
    if (!city.parentId) continue;
    (citiesByParent[city.parentId] ??= []).push(city);
  }
  return {
    countries: COUNTRY_LOCATIONS,
    regions: WORLD_REGION_LOCATIONS,
    statesByCountry: { [INDIA_ID]: INDIA_STATE_LOCATIONS },
    citiesByParent,
  };
};
