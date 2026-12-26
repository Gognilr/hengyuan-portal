import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

// Same shared columns in the live and versioned arrays. Existing href and
// localized rows are left intact until an editor explicitly saves a mapped tree.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  for (const table of ['sites_navigation', 'sites_navigation_children',
    '_sites_v_version_navigation', '_sites_v_version_navigation_children']) {
    for (const column of ['module_key text', 'target_site_id numeric', 'link_id text',
      'anchor_key text', 'hidden integer DEFAULT false']) {
      await db.run(sql.raw('ALTER TABLE ' + table + ' ADD COLUMN ' + column))
    }
  }
}

export async function down(): Promise<void> {
  throw new Error('QY16_RESTORE_VERIFIED_BACKUP_REQUIRED: retain shared navigation and history')
}
