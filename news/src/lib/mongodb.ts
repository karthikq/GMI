// Centralised MongoDB client lifecycle for the Next.js process.
//
// Exactly one MongoClient (one connection pool) exists per process — shared
// by API routes, server actions, cron ticks, newsletter delivery and the
// notification engine. The client lives on globalThis so a dev hot reload
// reuses the same pool instead of opening a second one against Atlas.
// Individual requests must NEVER call client.close() — the pool is closed
// only on process shutdown.
import { MongoClient } from "mongodb";

const MONGO_URI = process.env.MONGODB_URI || "mongodb://127.0.0.1:27017";
const MONGO_DB = process.env.MONGODB_DB || "meridian";

const globalForMongo = globalThis as unknown as {
  mongoClient?: MongoClient;
  mongoClientPromise?: Promise<MongoClient>;
  mongoShutdownHooks?: boolean;
};

// Host + db for logs — never the URI, which embeds the credentials.
function mongoTarget(): string {
  try {
    return `${new URL(MONGO_URI).hostname}/${MONGO_DB}`;
  } catch {
    return `unparseable MONGODB_URI/${MONGO_DB}`;
  }
}

function createClient(): MongoClient {
  const created = new MongoClient(MONGO_URI, {
    // Sized for the Atlas M0 ceiling: the whole process tops out at 10
    // sockets, and quiet periods give them back after 30s idle.
    maxPoolSize: 10,
    minPoolSize: 0,
    maxIdleTimeMS: 30_000,
    appName: "news",
  });
  created.on("connectionPoolCreated", () =>
    console.log(`[mongo] connection pool created → ${mongoTarget()}`),
  );
  created.on("connectionPoolClosed", () =>
    console.log(`[mongo] connection pool closed → ${mongoTarget()}`),
  );
  return created;
}

export const client = (globalForMongo.mongoClient ??= createClient());
export const db = client.db(MONGO_DB);

// Idempotent connect: concurrent callers share one in-flight connect, and a
// failure clears the cached promise so the next call retries instead of
// staying stuck on a rejected singleton.
export function connectMongo(): Promise<MongoClient> {
  globalForMongo.mongoClientPromise ??= client.connect().catch((error) => {
    globalForMongo.mongoClientPromise = undefined;
    console.error(
      `[mongo] connect failed → ${mongoTarget()}:`,
      error instanceof Error ? error.message : error,
    );
    throw error;
  });
  return globalForMongo.mongoClientPromise;
}

export async function closeMongo(): Promise<void> {
  globalForMongo.mongoClientPromise = undefined;
  await client.close();
}

// One shutdown hook set per process. `once` + re-emitting the signal keeps
// the default exit semantics (and Next's own handlers) intact after the
// pool has drained.
if (!globalForMongo.mongoShutdownHooks) {
  globalForMongo.mongoShutdownHooks = true;
  for (const signal of ["SIGINT", "SIGTERM"] as const) {
    process.once(signal, () => {
      console.log(`[mongo] ${signal} received — closing connection pool`);
      void closeMongo().finally(() => process.kill(process.pid, signal));
    });
  }
}
