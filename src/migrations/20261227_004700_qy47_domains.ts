import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

export async function up({db}:MigrateUpArgs) {
  // Private operational records. A request alone owns no host. The assignment
  // survives unbinding until cleanup AND the end of the quarantine window.
  await db.run(sql`CREATE TABLE domain_books (
    site_id integer NOT NULL CHECK(site_id > 0),
    transfer_id integer NOT NULL CHECK(transfer_id >= 0),
    version integer NOT NULL CHECK(version > 0),
    content text NOT NULL CHECK(json_valid(content) AND json_type(content)='object'),
    PRIMARY KEY(site_id,transfer_id)
  )`)
  await db.run(sql`CREATE TABLE domain_claims (
    environment text NOT NULL CHECK(environment='local'),
    host text NOT NULL CHECK(length(host) BETWEEN 3 AND 253 AND host=lower(host)),
    site_id integer NOT NULL CHECK(site_id > 0),
    transfer_id integer NOT NULL CHECK(transfer_id >= 0),
    binding_id text NOT NULL UNIQUE,
    release_after text,
    PRIMARY KEY(environment,host)
  )`)
}

export async function down() {
  throw new Error('QY47_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve domain ownership and cooldowns')
}
