import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

// Null retains the original product, licence and directory semantics. Historical
// identifiers, links, category membership and version rows must remain intact.
export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`ALTER TABLE product_categories ADD COLUMN parent_id_id integer
    REFERENCES product_categories(id) ON UPDATE no action ON DELETE set null`)
  await db.run(sql`CREATE INDEX product_categories_parent_id_idx ON product_categories(parent_id_id)`)
  await db.run(sql`ALTER TABLE product_categories_locales ADD COLUMN aliases text`)
  await db.run(sql`ALTER TABLE sites ADD COLUMN catalog_terms text`)
  await db.run(sql`ALTER TABLE _sites_v ADD COLUMN version_catalog_terms text`)
  await db.run(sql`ALTER TABLE pages_blocks_content_list ADD COLUMN catalog_view text`)
  await db.run(sql`ALTER TABLE _pages_v_blocks_content_list ADD COLUMN catalog_view text`)
  for (const [table, prefix] of [['products', ''], ['_products_v', 'version_']] as const) {
    await db.run(sql`ALTER TABLE ${sql.identifier(table)} ADD COLUMN ${sql.identifier(prefix + 'entry_kind')} text`)
    for (const field of ['image_revision', 'focal_x', 'focal_y', 'mobile_focal_x', 'mobile_focal_y']) {
      await db.run(sql`ALTER TABLE ${sql.identifier(table)} ADD COLUMN ${sql.identifier(prefix + field)} numeric`)
    }
  }
}

export async function down(): Promise<void> {
  throw new Error('QY32_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve catalog identities, images, translations and versions')
}
