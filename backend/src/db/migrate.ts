import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import postgres from "postgres";
import { config } from "../config.js";

const adminUrl = config.DATABASE_ADMIN_URL;
const appPassword = config.APP_DB_PASSWORD;

if (!adminUrl) {
  throw new Error("DATABASE_ADMIN_URL is required to run migrations");
}

if (!appPassword) {
  throw new Error("APP_DB_PASSWORD is required to provision the runtime role");
}

const migrationsDir = path.resolve(process.cwd(), "migrations");
const sql = postgres(adminUrl, { max: 1, onnotice: () => undefined });

try {
  await sql`
    create table if not exists schema_migrations (
      version text primary key,
      applied_at timestamptz not null default now()
    )
  `;

  await sql`
    do $$
    begin
      if not exists (select 1 from pg_roles where rolname = 'teegrid_app') then
        create role teegrid_app login;
      end if;
    end
    $$;
  `;

  const files = (await readdir(migrationsDir))
    .filter((file) => file.endsWith(".sql"))
    .sort();

  for (const file of files) {
    const applied = await sql`
      select 1 from schema_migrations where version = ${file}
    `;

    if (applied.length > 0) {
      continue;
    }

    const contents = await readFile(path.join(migrationsDir, file), "utf8");

    await sql.begin(async (tx) => {
      await tx.unsafe(contents);
      await tx`insert into schema_migrations (version) values (${file})`;
    });

    process.stdout.write(`applied ${file}\n`);
  }

  const [{ statement }] = await sql`
    select format('alter role teegrid_app password %L', ${appPassword}::text) as statement
  `;

  if (statement) {
    await sql.unsafe(statement);
  }

  await sql`grant usage on schema public to teegrid_app`;
  await sql`grant select, insert, update, delete on all tables in schema public to teegrid_app`;
  await sql`grant usage, select on all sequences in schema public to teegrid_app`;
  await sql`alter default privileges in schema public grant select, insert, update, delete on tables to teegrid_app`;
  await sql`alter default privileges in schema public grant usage, select on sequences to teegrid_app`;
  await sql`revoke all on table schema_migrations from teegrid_app`;
  await sql`revoke update, delete, truncate on table audit_log from teegrid_app`;

  process.stdout.write("migrations complete\n");
} finally {
  await sql.end();
}
