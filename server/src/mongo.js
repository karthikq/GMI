// Centralised MongoDB client lifecycle for the Express process.
//
// Exactly one MongoClient (one connection pool) exists per process — shared
// by every API route and the push notification service. Individual requests
// must NEVER call client.close() — the pool is closed only by closeMongo()
// during process shutdown.
import { MongoClient } from "mongodb";

const MONGO_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017";
const MONGO_DB = process.env.MONGODB_DB || "meridian";

// Host + db for logs — never the URI, which embeds the credentials.
function mongoTarget() {
  try {
    return `${new URL(MONGO_URI).hostname}/${MONGO_DB}`;
  } catch {
    return `unparseable MONGODB_URI/${MONGO_DB}`;
  }
}

export const client = new MongoClient(MONGO_URI, {
  // Sized for the Atlas M0 ceiling: the whole process tops out at 10
  // sockets, and quiet periods give them back after 30s idle.
  maxPoolSize: 10,
  minPoolSize: 0,
  maxIdleTimeMS: 30_000,
  appName: "news-server",
});
client.on("connectionPoolCreated", () =>
  console.log(`[mongo] connection pool created → ${mongoTarget()}`),
);
client.on("connectionPoolClosed", () =>
  console.log(`[mongo] connection pool closed → ${mongoTarget()}`),
);

export const db = client.db(MONGO_DB);

// Idempotent connect: concurrent callers share one in-flight connect, and a
// failure clears the cached promise so the next call retries instead of
// staying stuck on a rejected singleton.
let connecting = null;
export function connectMongo() {
  connecting ??= client.connect().catch((error) => {
    connecting = null;
    console.error(
      `[mongo] connect failed → ${mongoTarget()}:`,
      error instanceof Error ? error.message : error,
    );
    throw error;
  });
  return connecting;
}

export async function closeMongo() {
  connecting = null;
  await client.close();
}
