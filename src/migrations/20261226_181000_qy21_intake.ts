import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

// No historical submission acquires consent, a recipient or an expiry by migration.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE intake_rules (
    id integer PRIMARY KEY NOT NULL, scope_key text NOT NULL, content text NOT NULL, version numeric NOT NULL
  )`)
  await db.run(sql`CREATE UNIQUE INDEX intake_rules_scope_key_idx ON intake_rules(scope_key)`)
  await db.run(sql`CREATE TABLE intake_cases (
    id integer PRIMARY KEY NOT NULL, site_id numeric NOT NULL, kind text NOT NULL, record_id numeric NOT NULL,
    form_id numeric, recipient_id numeric, request_key text, input_hash text, snapshot text NOT NULL,
    expires_at text, cleared_at text, notification text NOT NULL, attempts numeric NOT NULL, notified_at text,
    assigned_to numeric, claimed_by numeric, claimed_at text, state text, notes text, version numeric NOT NULL
  )`)
  await db.run(sql`CREATE UNIQUE INDEX kind_recordId_idx ON intake_cases(kind,record_id)`)
  await db.run(sql`CREATE UNIQUE INDEX siteId_requestKey_idx ON intake_cases(site_id,request_key)`)
  await db.run(sql`CREATE INDEX siteId_clearedAt_expiresAt_idx ON intake_cases(site_id,cleared_at,expires_at)`)
  await db.run(sql`CREATE TABLE intake_attempts (
    id integer PRIMARY KEY NOT NULL, case_id numeric NOT NULL, attempt numeric NOT NULL,
    at text NOT NULL, outcome text NOT NULL, reason text NOT NULL
  )`)
  await db.run(sql`CREATE UNIQUE INDEX caseId_attempt_idx ON intake_attempts(case_id,attempt)`)
}

export async function down(): Promise<void> {
  throw new Error('QY21_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve private cases, consent and receipt history')
}
