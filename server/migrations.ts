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
]

export async function migrateMotion(database: MotionDatabase): Promise<void> {
  await database.transaction(async (connection) => {
    // MOTN and 1 identify this migration lock within the shared PostgreSQL database.
    await connection.query('select pg_advisory_xact_lock($1::integer, $2::integer)', [0x4d4f544e, 1])
    await connection.exec(`
      create schema if not exists motion;
      create table if not exists motion.schema_migrations (version integer primary key);
    `)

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
