import { loadEnvConfig } from "@next/env";

loadEnvConfig(process.cwd());
async function main() {
  const { ensureDataDirectories, getSqlite } = await import(
    "../src/lib/db/client"
  );
  ensureDataDirectories();
  getSqlite();
  console.log("Database schema is ready.");
}

void main();

