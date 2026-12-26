import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

// Nullable additions leave historical issues, their bilingual versions and
// existing point IDs intact. No licence or publication date can be inferred.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE site_enterprise_records (
    id integer PRIMARY KEY NOT NULL, site_id text NOT NULL, locale text NOT NULL,
    kind text NOT NULL, content text NOT NULL, version numeric NOT NULL
  )`)
  await db.run(sql`CREATE TABLE site_sharing (
    id integer PRIMARY KEY NOT NULL, site_id text NOT NULL, target_id text NOT NULL,
    kind text NOT NULL, content text NOT NULL, version numeric NOT NULL
  )`)
  for (const [pages,locales,stops,prefix] of [
    ['pages','pages_locales','pages_tour_stops',''],
    ['_pages_v','_pages_v_locales','_pages_v_version_tour_stops','version_'],
  ]) {
    for (const column of ['journal_key text','issue_total numeric','issue_date text','archive_post_ids text','cover_revision numeric']) {
      await db.run(sql.raw('ALTER TABLE ' + pages + ' ADD COLUMN ' + prefix + column))
    }
    for (const column of ['journal_name text','issue_contents text']) {
      await db.run(sql.raw('ALTER TABLE ' + locales + ' ADD COLUMN ' + prefix + column))
    }
    for (const column of ['image_revision numeric','reading_page_id numeric']) {
      await db.run(sql.raw('ALTER TABLE ' + stops + ' ADD COLUMN ' + column))
    }
  }
}

export async function down(): Promise<void> {
  throw new Error('QY19_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve grant history, versioned issues and tours')
}
