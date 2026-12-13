// Applies a migration file to a Postgres database read from
// PRODUCTION_DATABASE_URL (env or .dev.vars). Single transaction,
// then prints which schema_migrations-style objects now exist.
// Run: node --experimental-strip-types --env-file=.dev.vars .scratch/apply-migration.mts migrations/0005_decomposed_calls.sql
import { readFile } from "node:fs/promises";
import pg from "pg";

const url = process.env.PRODUCTION_DATABASE_URL;
if (!url) throw new Error("PRODUCTION_DATABASE_URL is not set");
const file = process.argv[2];
if (!file) throw new Error("usage: apply-migration.mts <migration.sql>");
const sql = await readFile(file, "utf8");

const client = new pg.Client({ connectionString: url, ssl: { rejectUnauthorized: true } });
await client.connect();
const { rows: [{ version }] } = await client.query("SELECT version() AS version");
console.log(`connected: ${version.split(" ").slice(0, 2).join(" ")}`);
try {
  await client.query("BEGIN");
  await client.query(sql);
  await client.query("COMMIT");
  console.log(`${file}: applied`);
} catch (error) {
  await client.query("ROLLBACK").catch(() => undefined);
  throw error;
}
const { rows } = await client.query(
  `SELECT conname, pg_get_constraintdef(oid) AS def FROM pg_constraint
   WHERE conname = 'model_attempts_call_index_check'`,
);
console.log("constraint:", rows[0]?.conname, "->", rows[0]?.def);
await client.end();
