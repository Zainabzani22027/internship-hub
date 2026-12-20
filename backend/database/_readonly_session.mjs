// Shared by the read-only audit scripts. Opens a READ ONLY transaction, proves
// that PostgreSQL rejects writes, and never prints credentials.
// Connection comes ONLY from the process environment (backend/.env is not read):
//   DATABASE_URL, or DB_HOST + DB_NAME + DB_USER + DB_PASSWORD (+ DB_PORT).
import path from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const here = path.dirname(fileURLToPath(import.meta.url));
const pg = createRequire(path.join(here, "../package.json"))("pg");

export const stop = (message) => {
  console.error(`\nAUDIT NOT RUN: ${message}\n`);
  process.exit(2);
};

export const openReadOnlySession = async () => {
  const e = process.env;
  let config;
  let hostName = "";

  if (e.DATABASE_URL) {
    try { hostName = new URL(e.DATABASE_URL).hostname; } catch { stop("DATABASE_URL is not a valid connection string."); }
    config = { connectionString: e.DATABASE_URL };
  } else {
    const missing = ["DB_HOST", "DB_NAME", "DB_USER", "DB_PASSWORD"].filter((k) => !e[k]);
    if (missing.length) stop(`set DATABASE_URL, or all of DB_HOST, DB_NAME, DB_USER, DB_PASSWORD (missing: ${missing.join(", ")}).`);
    hostName = e.DB_HOST;
    config = { host: e.DB_HOST, port: Number(e.DB_PORT) || 5432, database: e.DB_NAME, user: e.DB_USER, password: e.DB_PASSWORD };
  }

  const isLocal = ["localhost", "127.0.0.1", "::1"].includes(hostName);
  config.ssl = (e.DB_SSL ? e.DB_SSL.toLowerCase() === "true" : !isLocal) ? { rejectUnauthorized: false } : false;
  config.connectionTimeoutMillis = 15000;

  const client = new pg.Client(config);
  try {
    await client.connect();
  } catch (error) {
    stop(`could not connect (${error.code || error.name}). Check the host, database name, user and password.`);
  }

  // No startup options (Neon's pooled endpoints reject them).
  await client.query("BEGIN READ ONLY");
  await client.query("SET LOCAL statement_timeout = '20s'");

  await client.query("SAVEPOINT write_probe");
  let writeRejected = false;
  try {
    await client.query("CREATE TEMP TABLE _readonly_probe (x int)");
  } catch (error) {
    writeRejected = error.code === "25006"; // read_only_sql_transaction
  }
  await client.query("ROLLBACK TO SAVEPOINT write_probe");
  if (!writeRejected) {
    await client.end().catch(() => {});
    stop("the database accepted a write inside the read-only session. Stopped.");
  }

  const identity = (await client.query(
    `SELECT current_database() AS database, current_schema() AS schema, current_setting('server_version') AS server_version`
  )).rows[0];

  return {
    client,
    identity: {
      ...identity,
      // The host label (for Neon: ep-<name>-<id>) identifies an endpoint; it is not a secret.
      endpoint: isLocal ? "local" : hostName.split(".")[0].replace(/-pooler$/, ""),
      pooled_connection: /-pooler\./.test(hostName),
      read_only_enforced: true,
    },
    close: async () => {
      await client.query("ROLLBACK").catch(() => {});
      await client.end().catch(() => {});
    },
  };
};
