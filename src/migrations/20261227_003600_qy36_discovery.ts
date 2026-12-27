import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

export async function up({db}:MigrateUpArgs) {
  await db.run(sql`CREATE TABLE discovery_settings (
    site_id integer NOT NULL, owner text NOT NULL, locale text NOT NULL CHECK(locale IN ('zh','en')),
    revision integer NOT NULL, content text NOT NULL CHECK(json_valid(content)),
    PRIMARY KEY(site_id,owner,locale)
  )`)
  await db.run(sql`CREATE TABLE discovery_reviews (
    site_id integer NOT NULL, owner text NOT NULL, locale text NOT NULL, item text NOT NULL,
    assignee integer, review_at text, rationale text, exception text, evidence text,
    PRIMARY KEY(site_id,owner,locale,item)
  )`)
  // Evidence is scoped to the same grants. Store issue fingerprints, never a
  // copy of the index, search text, withdrawn titles or the contents of a case.
  await db.run(sql`CREATE TABLE discovery_events (
    id integer PRIMARY KEY, site_id integer NOT NULL, owner text NOT NULL, locale text NOT NULL,
    scope text NOT NULL, actor integer NOT NULL, action text NOT NULL, at text NOT NULL,
    version text NOT NULL, indexed_count integer NOT NULL, open_keys text NOT NULL, closed_keys text NOT NULL, subject text
  )`)
  await db.run(sql`CREATE INDEX discovery_history ON discovery_events(site_id,owner,locale,scope,id)`)
  // Optional approved daily totals only. There is deliberately no public
  // event collector, no per-visit storage and no default source or sample data.
  await db.run(sql`CREATE TABLE discovery_daily (
    site_id integer NOT NULL, owner text NOT NULL, locale text NOT NULL CHECK(locale IN ('zh','en')),
    day text NOT NULL, approved integer NOT NULL DEFAULT 0 CHECK(approved IN (0,1)),
    views integer CHECK(views>=0), searches integer CHECK(searches>=0), downloads integer CHECK(downloads>=0),
    gaps text CHECK(gaps IS NULL OR (json_valid(gaps) AND json_type(gaps)='array')),
    PRIMARY KEY(site_id,owner,locale,day)
  )`)
}

export async function down() {
  throw new Error('QY36_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve scope decisions and issue history')
}
