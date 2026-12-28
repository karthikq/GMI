import mongoose from "mongoose";

const SPORT_DEFAULTS = [
  { id: "cricket", label: "Cricket", enabled: true, showInNav: true, order: 0 },
  { id: "football", label: "Football", enabled: true, showInNav: true, order: 1 },
  { id: "basketball", label: "Basketball", enabled: true, showInNav: false, order: 2 },
  { id: "nba", label: "NBA", enabled: false, showInNav: false, order: 3 },
  { id: "american-football", label: "American Football", enabled: false, showInNav: false, order: 4 },
  { id: "hockey", label: "Hockey", enabled: false, showInNav: false, order: 5 },
  { id: "nhl", label: "NHL", enabled: false, showInNav: false, order: 6 },
  { id: "baseball", label: "Baseball", enabled: false, showInNav: false, order: 7 },
  { id: "rugby", label: "Rugby", enabled: false, showInNav: false, order: 8 },
  { id: "volleyball", label: "Volleyball", enabled: false, showInNav: false, order: 9 },
  { id: "handball", label: "Handball", enabled: false, showInNav: false, order: 10 },
];

export const SPORTS = Object.freeze(SPORT_DEFAULTS.map((sport) => Object.freeze({ ...sport, defaultLeagueId: "" })));

const sportsSchema = new mongoose.Schema({
  id: { type: String, required: true, enum: SPORT_DEFAULTS.map((sport) => sport.id) },
  label: { type: String, required: true, trim: true, maxlength: 80 },
  enabled: { type: Boolean, default: false },
  showInNav: { type: Boolean, default: false },
  defaultLeagueId: { type: String, default: "", trim: true, maxlength: 100 },
  order: { type: Number, required: true, min: 0 },
}, { _id: false });

const SportsConfigSchema = new mongoose.Schema({
  key: { type: String, default: "default", unique: true, immutable: true },
  enabled: { type: Boolean, default: true },
  provider: { type: String, enum: ["rapidapi", "direct"], default: "rapidapi" },
  cacheTTL: {
    matchesSeconds: { type: Number, default: 300, min: 0 },
    highlightsSeconds: { type: Number, default: 900, min: 0 },
    standingsSeconds: { type: Number, default: 1800, min: 0 },
    staticSeconds: { type: Number, default: 86400, min: 0 },
  },
  sports: {
    type: [sportsSchema],
    default: () => SPORT_DEFAULTS.map((sport) => ({ ...sport, defaultLeagueId: "" })),
  },
  quota: {
    limit: { type: Number, default: 0, min: 0 },
    remaining: { type: Number, default: 0, min: 0 },
    lastUpdated: { type: Date, default: null },
  },
  stats: {
    cacheHits: { type: Number, default: 0, min: 0 },
    apiCalls: { type: Number, default: 0, min: 0 },
  },
}, {
  timestamps: true,
  versionKey: false,
});

export const SportsConfig = mongoose.models.SportsConfig
  ?? mongoose.model("SportsConfig", SportsConfigSchema);

let connectionPromise;

async function ensureConnected() {
  if (mongoose.connection.readyState !== 1) {
    connectionPromise ??= mongoose.connect(
      process.env.MONGODB_URI || "mongodb://127.0.0.1:27017",
      {
        dbName: process.env.MONGODB_DB || "meridian",
        maxPoolSize: 5,
        minPoolSize: 0,
        serverSelectionTimeoutMS: 5000,
      },
    ).catch((error) => {
      connectionPromise = undefined;
      throw error;
    });
    await connectionPromise;
  }
  await SportsConfig.init();
}

export async function getOrCreateSportsConfig() {
  await ensureConnected();
  return SportsConfig.findOneAndUpdate(
    { key: "default" },
    { $setOnInsert: { key: "default" } },
    {
      upsert: true,
      returnDocument: "after",
      setDefaultsOnInsert: true,
      runValidators: true,
    },
  );
}

export async function closeSportsConfig() {
  connectionPromise = undefined;
  if (mongoose.connection.readyState !== 0) await mongoose.disconnect();
}
