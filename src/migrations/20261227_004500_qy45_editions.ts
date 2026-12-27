import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

// Private command tables. No Payload REST, GraphQL or direct admin mutations.
export async function up({ db }: MigrateUpArgs) {
  await db.run(sql`CREATE TABLE edition_catalog (
    id integer PRIMARY KEY, kind text NOT NULL CHECK(kind IN ('theme','template','component','module')),
    subject text NOT NULL, number integer NOT NULL CHECK(number > 0),
    manifest text NOT NULL CHECK(json_valid(manifest) AND json_type(manifest)='object'),
    state text NOT NULL CHECK(state IN ('registered','published','deprecated')),
    version integer NOT NULL CHECK(version > 0), changed_at text NOT NULL,
    UNIQUE(kind,subject,number)
  )`)
  await db.run(sql`CREATE TABLE edition_policies (
    site_id integer NOT NULL CHECK(site_id > 0), page_id integer NOT NULL CHECK(page_id >= 0),
    locked integer NOT NULL CHECK(locked IN (0,1)), quota integer NOT NULL CHECK(quota BETWEEN 0 AND 100),
    version integer NOT NULL CHECK(version > 0), PRIMARY KEY(site_id,page_id)
  )`)
  await db.run(sql`CREATE TABLE edition_jobs (
    id integer PRIMARY KEY, edition_id integer NOT NULL REFERENCES edition_catalog(id),
    edition_version integer NOT NULL CHECK(edition_version > 0),
    owner_id integer NOT NULL CHECK(owner_id > 0),
    phase text NOT NULL CHECK(phase IN ('pilot','batch')),
    pilot_site integer CHECK(pilot_site > 0), paused integer NOT NULL CHECK(paused IN (0,1)),
    version integer NOT NULL CHECK(version > 0), changed_at text NOT NULL,
    CHECK(phase='pilot' OR pilot_site IS NOT NULL)
  )`)
  await db.run(sql`CREATE TABLE edition_targets (
    job_id integer NOT NULL REFERENCES edition_jobs(id), site_id integer NOT NULL CHECK(site_id > 0),
    page_id integer CHECK(page_id > 0), block_key text,
    state text NOT NULL CHECK(state IN ('pending','ready','conflict','failed','skipped','applied','restored')),
    report text NOT NULL CHECK(json_valid(report) AND json_type(report)='object'),
    version integer NOT NULL CHECK(version > 0), changed_at text NOT NULL,
    PRIMARY KEY(job_id,site_id), CHECK(block_key IS NULL OR page_id IS NOT NULL)
  )`)
  await db.run(sql`CREATE INDEX edition_site_queue ON edition_targets(site_id,state,job_id)`)
  await db.run(sql`CREATE INDEX edition_site_history ON edition_targets(site_id,job_id)`)
  // History is append-only in the job reports. This pointer is for ordering
  // overlapping upgrades of the same site field, page or component.
  await db.run(sql`CREATE TABLE edition_bindings (
    site_id integer NOT NULL CHECK(site_id > 0), slot text NOT NULL,
    job_id integer REFERENCES edition_jobs(id), version integer NOT NULL CHECK(version > 0),
    PRIMARY KEY(site_id,slot)
  )`)
}

export async function down() {
  throw new Error('QY45_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve editions, site decisions and recovery history')
}
