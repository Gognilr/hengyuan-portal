import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

// A missing dossier is distinct from a reviewed empty sheet. Do not re-map
// existing grade values, invent units or populate historical snapshots.
export async function up({db}:MigrateUpArgs):Promise<void> {
  await db.run(sql`ALTER TABLE products ADD COLUMN technical_data text`)
  await db.run(sql`ALTER TABLE _products_v ADD COLUMN version_technical_data text`)
}

export async function down():Promise<void> {
  throw new Error('QY33_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve technical sheets, references and original values')
}
