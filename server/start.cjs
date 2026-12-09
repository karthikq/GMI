"use strict";

// Hostinger's LiteSpeed loader requires a CommonJS entry point. The backend
// itself remains ESM; this shim only loads it and starts the shared bootstrap.
async function main() {
  const appModule = await import("./src/index.js");
  await appModule.start();
}

void main().catch((error) => {
  console.error("[server] bootstrap failed:", error);
  process.exit(1);
});
