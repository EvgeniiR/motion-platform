import type { MotionDatabase } from './database'

const migrations = [
  `
  create table motion.documents (
    owner_id uuid not null references public.users (id) on delete cascade,
    document_key text not null check (document_key = 'draft' or char_length(document_key) = 36),
    revision integer not null check (revision > 0),
    updated_at timestamptz not null default clock_timestamp(),
    document jsonb check (jsonb_typeof(document) = 'object'),
    primary key (owner_id, document_key),
    check (document_key <> 'draft' or document is not null)
  );

  create index motion_live_lessons on motion.documents (owner_id, document_key)
    where document_key <> 'draft' and document is not null;
  `,
  `
  create table motion.snapshots (
    token text collate "C" primary key check (token ~ '^[A-Za-z0-9_-]{32}$'),
    owner_id uuid not null references public.users (id) on delete cascade,
    kind text not null check (kind in ('share', 'publication')),
    request_id uuid not null,
    snapshot jsonb not null check (jsonb_typeof(snapshot) = 'object'),
    check (coalesce(char_length(snapshot -> 'lesson' ->> 'title'), 0) between 1 and 160),
    byline text check (byline is null or (kind = 'publication' and char_length(byline) between 1 and 100)),
    created_at timestamptz not null default clock_timestamp(),
    active boolean not null default true,
    unique (owner_id, request_id)
  );

  create index motion_snapshots_owner on motion.snapshots (owner_id, token);
  create index motion_taskbook on motion.snapshots (token) where kind = 'publication' and active;

  create function motion.keep_snapshot_content() returns trigger language plpgsql as $$
  begin
    if (to_jsonb(new) - 'active') is distinct from (to_jsonb(old) - 'active')
      or (new.active and not old.active) then
      raise exception 'Motion snapshot content and identity are immutable';
    end if;
    return new;
  end;
  $$;

  create trigger motion_snapshot_immutable before update on motion.snapshots
    for each row execute function motion.keep_snapshot_content();
  `,
]

export async function migrateMotion(database: MotionDatabase): Promise<void> {
  await database.transaction(async (connection) => {
    // MOTN and 1 identify this migration lock within the shared PostgreSQL database.
    await connection.query('select pg_advisory_xact_lock($1::integer, $2::integer)', [0x4d4f544e, 1])
    const { rows: [schema] } = await connection.query<{ exists: boolean }>(
      "select to_regnamespace('motion') is not null as exists",
    )
    // Production can provision this schema for a role without database-wide CREATE.
    if (!schema.exists) await connection.exec('create schema if not exists motion')
    await connection.exec('create table if not exists motion.schema_migrations (version integer primary key)')

    const { rows } = await connection.query<{ version: number }>(
      'select version from motion.schema_migrations order by version',
    )
    for (const [index, { version }] of rows.entries()) {
      if (version !== index + 1 || version > migrations.length) {
        throw new Error('Unexpected Motion database migration history')
      }
    }

    for (let index = rows.length; index < migrations.length; index += 1) {
      await connection.exec(migrations[index])
      await connection.query(
        'insert into motion.schema_migrations (version) values ($1)',
        [index + 1],
      )
    }
  })
}
