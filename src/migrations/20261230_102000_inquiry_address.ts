import {sql,type MigrateUpArgs} from '@payloadcms/db-sqlite'

// Only an explicitly configured business intake may collect this field.
export async function up({db}:MigrateUpArgs) {
  await db.run(sql`ALTER TABLE inquiries ADD COLUMN company_address text`)
}
export async function down():Promise<void>{
  throw new Error('RESTORE_VERIFIED_BACKUP_REQUIRED: preserve inquiry records')
}
