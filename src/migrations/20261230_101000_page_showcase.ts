import { sql, type MigrateUpArgs } from '@payloadcms/db-sqlite'

// A layout choice belongs to the localized block revision. No default and no
// rewrite of historical pages. Null uses the original visitor renderer.
export async function up({db}:MigrateUpArgs) {
  await db.run(sql`ALTER TABLE pages_blocks_intro_locales ADD COLUMN showcase text`)
  await db.run(sql`ALTER TABLE _pages_v_blocks_intro_locales ADD COLUMN showcase text`)
}
export async function down():Promise<void> {
  throw new Error('RESTORE_VERIFIED_BACKUP_REQUIRED: preserve translated layout choices and page versions')
}
