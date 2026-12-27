import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

// Deliberately outside Payload CRUD, relationships, search and version history.
// The owner includes the last transfer event, even on transfer back.
export async function up({db}:MigrateUpArgs):Promise<void> {
  await db.run(sql`CREATE TABLE protected_rules (
    site_id integer NOT NULL, owner text NOT NULL, queue text NOT NULL CHECK(queue IN ('complaint','report')),
    version integer NOT NULL, content text NOT NULL, PRIMARY KEY(site_id,owner,queue)
  )`)
  await db.run(sql`CREATE TABLE protected_cases (
    id integer PRIMARY KEY, site_id integer NOT NULL, owner text NOT NULL,
    queue text NOT NULL CHECK(queue IN ('complaint','report')), locale text CHECK(locale IN ('zh','en')),
    receipt text UNIQUE, request_key text, input_hash text, snapshot text NOT NULL, recipient_id integer,
    anonymous integer NOT NULL, contact_name text, phone text, message text,
    expires_at text, created_at text NOT NULL, updated_at text NOT NULL, cleared_at text,
    state text NOT NULL DEFAULT 'new' CHECK(state IN ('new','working','resolved','sealed')),
    version integer NOT NULL DEFAULT 1, owner_id integer, first_by integer, internal text,
    proposed text, proposed_by integer, reply text, legacy_id integer UNIQUE,
    UNIQUE(site_id,queue,request_key), UNIQUE(site_id,queue,id),
    CHECK(queue='complaint' OR (proposed IS NULL AND proposed_by IS NULL AND reply IS NULL)),
    CHECK(legacy_id IS NOT NULL OR (expires_at IS NOT NULL AND locale IS NOT NULL AND request_key IS NOT NULL))
  )`)
  await db.run(sql`CREATE INDEX protected_scope ON protected_cases(site_id,owner,queue,cleared_at,state,created_at)`)
  await db.run(sql`CREATE TABLE protected_files (
    case_id integer PRIMARY KEY REFERENCES protected_cases(id), digest text NOT NULL, content text NOT NULL
  )`)
  await db.run(sql`CREATE TABLE protected_audit (
    id integer PRIMARY KEY, site_id integer NOT NULL, queue text NOT NULL CHECK(queue IN ('complaint','report')),
    case_id integer, actor integer, action text NOT NULL, target integer, at text NOT NULL,
    FOREIGN KEY(site_id,queue,case_id) REFERENCES protected_cases(site_id,queue,id)
  )`)
  await db.run(sql`CREATE INDEX protected_timeline ON protected_audit(site_id,queue,case_id,id)`)
  // The old mixed inbox accepted visitor-supplied source pages and anonymity flags.
  // Neither establishes a queue grant. Leave originals and attachments in place.
}

export async function down():Promise<void> {
  throw new Error('QY35_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve restricted files, assignments and audit')
}
