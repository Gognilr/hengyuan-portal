import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

// No backfill from names, old availability flags, prices or PDF approvals.
// In particular, legacy entries retain their product-level scope.
export async function up({db}:MigrateUpArgs):Promise<void> {
  await db.run(sql`CREATE TABLE substances (
    id integer PRIMARY KEY NOT NULL, site_id text NOT NULL, owner_key text NOT NULL,
    content text NOT NULL, version numeric NOT NULL
  )`)
  await db.run(sql`CREATE TABLE site_supply_evidence (
    id integer PRIMARY KEY NOT NULL, site_id text NOT NULL, product_id text NOT NULL,
    form_key text NOT NULL, content text NOT NULL, version numeric NOT NULL
  )`)
  await db.run(sql`CREATE INDEX siteId_productId_formKey_version_idx
    ON site_supply_evidence(site_id,product_id,form_key,version)`)

  for (const [page,product,prefix] of [['pages','products',''],['_pages_v','_products_v','version_']]) {
    const forms = product+'_'+prefix+'forms'
    const texts = forms+'_locales'
    const keyType = prefix ? 'integer' : 'text'
    await db.run(sql.raw(`ALTER TABLE ${product} ADD COLUMN ${prefix}substance_id numeric`))
    await db.run(sql.raw(`ALTER TABLE ${page} ADD COLUMN ${prefix}application_forms text`))
    await db.run(sql.raw(`ALTER TABLE ${page} ADD COLUMN ${prefix}application_source text`))
    await db.run(sql.raw(`ALTER TABLE ${page}_locales ADD COLUMN ${prefix}application_body text`))
    await db.run(sql.raw(`CREATE TABLE ${forms} (
      _order integer NOT NULL, _parent_id integer NOT NULL, id ${keyType} PRIMARY KEY NOT NULL,
      key text, image numeric, image_revision numeric, produced_at text, production_ref text,
      ${prefix ? '_uuid text,' : ''}
      FOREIGN KEY (_parent_id) REFERENCES ${product}(id) ON DELETE cascade
    )`))
    await db.run(sql.raw(`CREATE TABLE ${texts} (
      name text, packaging text, inquiry text, id integer PRIMARY KEY NOT NULL,
      _locale text NOT NULL, _parent_id ${keyType} NOT NULL,
      FOREIGN KEY (_parent_id) REFERENCES ${forms}(id) ON DELETE cascade
    )`))
    await db.run(sql.raw(`CREATE INDEX ${forms}_order_idx ON ${forms}(_order)`))
    await db.run(sql.raw(`CREATE INDEX ${forms}_parent_id_idx ON ${forms}(_parent_id)`))
    await db.run(sql.raw(`CREATE INDEX ${texts}_parent_id_idx ON ${texts}(_parent_id)`))
    await db.run(sql.raw(`CREATE UNIQUE INDEX ${texts}_locale_parent_id_unique ON ${texts}(_locale,_parent_id)`))
  }
}

export async function down():Promise<void> {
  throw new Error('QY20_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve scoped originals, identities, applications and supply history')
}
