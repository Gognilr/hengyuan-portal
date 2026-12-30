import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

// A null order preserves the existing sort. The old localized summary column
// already accepts null for drafts. Do not rewrite live or historical rows.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  for (const [table, prefix] of [['products', ''], ['_products_v', 'version_']] as const) {
    await db.run(sql`ALTER TABLE ${sql.identifier(table)} ADD COLUMN ${sql.identifier(prefix + 'catalogue_order')} numeric`)
    await db.run(sql`ALTER TABLE ${sql.identifier(table)} ADD COLUMN ${sql.identifier(prefix + 'featured_order')} numeric`)
    await db.run(sql`ALTER TABLE ${sql.identifier(table)} ADD COLUMN ${sql.identifier(prefix + 'catalogue_photo_only')} integer`)
  }
}

export async function down(): Promise<void> {
  throw new Error('PRODUCT_SHOWCASE_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve catalogue display rules and product versions')
}
