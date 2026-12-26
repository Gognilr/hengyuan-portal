import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE release_rules (
    id integer PRIMARY KEY NOT NULL, scope_key text NOT NULL, content text NOT NULL, version numeric NOT NULL
  )`)
  await db.run(sql`CREATE UNIQUE INDEX release_rules_scope_key_idx ON release_rules(scope_key)`)
  await db.run(sql`CREATE TABLE release_changes (
    id integer PRIMARY KEY NOT NULL, site_id text NOT NULL, basis text NOT NULL,
    state text NOT NULL, snapshot text NOT NULL, version numeric NOT NULL, changed_at text NOT NULL
  )`)
  await db.run(sql`CREATE INDEX release_changes_site_id_basis_idx ON release_changes(site_id,basis)`)
  await db.run(sql`CREATE INDEX release_changes_site_id_state_idx ON release_changes(site_id,state)`)
  await db.run(sql`CREATE TABLE release_checks (
    id integer PRIMARY KEY NOT NULL, digest text NOT NULL, binding text NOT NULL,
    site_id text NOT NULL, actor_id text NOT NULL, expires_at numeric NOT NULL
  )`)
  await db.run(sql`CREATE UNIQUE INDEX release_checks_digest_idx ON release_checks(digest)`)
  await db.run(sql`CREATE TABLE release_authors (
    id integer PRIMARY KEY NOT NULL, version_key text NOT NULL, site_id text NOT NULL,
    object_id text NOT NULL, actor_id text NOT NULL, stamp text NOT NULL
  )`)
  await db.run(sql`CREATE UNIQUE INDEX release_authors_version_key_idx ON release_authors(version_key)`)
  // Older versions deliberately have no evidence of authorship.
}

export async function down(): Promise<void> {
  throw new Error('QY26_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve publication decisions, history and author evidence')
}
