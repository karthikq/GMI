export const sportsSubsections = [
  "Cricket",
  "Football",
  "Tennis",
  "Badminton",
  "Hockey",
  "Kabaddi",
  "Chess",
  "Motorsport",
  "Basketball",
  "Athletics",
  "Wrestling",
  "Boxing",
  "Shooting",
  "Archery",
  "Swimming",
  "Table Tennis",
  "Golf",
  "Volleyball",
  "Weightlifting",
  "Squash",
  "Kho Kho",
  "Cycling",
  "Rugby",
  "Gymnastics",
  "Combat Sports",
  "Esports",
  "Olympics",
  "Paralympics",
  "Asian Games",
  "Commonwealth Games",
  "Para Sports",
  "Other Sports",
] as const;

export type SportsSubsectionName = (typeof sportsSubsections)[number];

export function sportsSubsectionSlug(name: SportsSubsectionName): string {
  if (name === "Motorsport") return "motorsports";
  return name
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

export const SPORTS_SUBSECTION_DESCRIPTIONS: Record<SportsSubsectionName, string> = {
  Cricket: "Indian and international cricket news, reporting and analysis.",
  Football: "Indian and global football news, reporting and analysis.",
  Tennis: "Tennis news, tournament coverage and player stories.",
  Badminton: "Badminton news, tournament coverage and player stories.",
  Hockey: "Indian and international hockey news and analysis.",
  Kabaddi: "Kabaddi leagues, teams and player coverage.",
  Chess: "Chess tournaments, players and strategy stories.",
  Motorsport: "Motor racing news, teams, drivers and technology.",
  Basketball: "Basketball news, leagues and player coverage.",
  Athletics: "Track and field news, records and athlete stories.",
  Wrestling: "Wrestling news, competition coverage and athlete stories.",
  Boxing: "Boxing news, bouts and athlete profiles.",
  Shooting: "Shooting sport news, events and athlete coverage.",
  Archery: "Archery news, competitions and athlete stories.",
  Swimming: "Swimming news, competitions and athlete stories.",
  "Table Tennis": "Table tennis news, events and player coverage.",
  Golf: "Golf tournaments, players and course-side stories.",
  Volleyball: "Volleyball news, teams and competition coverage.",
  Weightlifting: "Weightlifting news, records and athlete coverage.",
  Squash: "Squash news, tournaments and player stories.",
  "Kho Kho": "Kho Kho news, competitions and athlete coverage.",
  Cycling: "Cycling news, races and athlete stories.",
  Rugby: "Rugby news, teams and competition coverage.",
  Gymnastics: "Gymnastics news, events and athlete coverage.",
  "Combat Sports": "News and reporting across combat sports.",
  Esports: "Esports tournaments, teams and gaming competition coverage.",
  Olympics: "Olympic movement news, qualification and Games coverage.",
  Paralympics: "Paralympic movement news, qualification and Games coverage.",
  "Asian Games": "Asian Games news, events and athlete coverage.",
  "Commonwealth Games": "Commonwealth Games news and competition coverage.",
  "Para Sports": "News and reporting across para sports.",
  "Other Sports": "News and reporting from across the wider sporting world.",
};

export const SPORTS_SUBSECTIONS = sportsSubsections.map((name) => ({
  name,
  slug: sportsSubsectionSlug(name),
  blurb: SPORTS_SUBSECTION_DESCRIPTIONS[name],
}));
