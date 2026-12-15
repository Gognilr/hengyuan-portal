import { type MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE \`pages_tour_stops\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`key\` text,
    \`sort_order\` numeric,
    \`image_id\` integer,
    FOREIGN KEY (\`image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_tour_stops_order_idx\` ON \`pages_tour_stops\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_tour_stops_parent_id_idx\` ON \`pages_tour_stops\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_tour_stops_image_idx\` ON \`pages_tour_stops\` (\`image_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_tour_stops_locales\` (
    \`title\` text,
    \`body\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_tour_stops\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_tour_stops_locales_locale_parent_id_unique\` ON \`pages_tour_stops_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_tour_stops_locales_parent_id_idx\` ON \`pages_tour_stops_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_version_tour_stops\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`key\` text,
    \`sort_order\` numeric,
    \`image_id\` integer,
    \`_uuid\` text,
    FOREIGN KEY (\`image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_version_tour_stops_order_idx\` ON \`_pages_v_version_tour_stops\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_version_tour_stops_parent_id_idx\` ON \`_pages_v_version_tour_stops\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_version_tour_stops_image_idx\` ON \`_pages_v_version_tour_stops\` (\`image_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_version_tour_stops_locales\` (
    \`title\` text,
    \`body\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_version_tour_stops\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_version_tour_stops_locales_locale_parent_id_unique\` ON \`_pages_v_version_tour_stops_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_version_tour_stops_locales_parent_id_idx\` ON \`_pages_v_version_tour_stops_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`products_spec_matrix_grade_entries\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`grade_code\` text,
    \`value\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`products_spec_matrix\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`products_spec_matrix_grade_entries_order_idx\` ON \`products_spec_matrix_grade_entries\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`products_spec_matrix_grade_entries_parent_id_idx\` ON \`products_spec_matrix_grade_entries\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_products_v_version_spec_matrix_grade_entries\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`grade_code\` text,
    \`value\` text,
    \`_uuid\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_products_v_version_spec_matrix\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_products_v_version_spec_matrix_grade_entries_order_idx\` ON \`_products_v_version_spec_matrix_grade_entries\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_spec_matrix_grade_entries_parent_id_idx\` ON \`_products_v_version_spec_matrix_grade_entries\` (\`_parent_id\`);`)
  await db.run(sql`ALTER TABLE \`pages\` ADD \`issue_year\` numeric;`)
  await db.run(sql`ALTER TABLE \`pages\` ADD \`issue_number\` numeric;`)
  await db.run(sql`ALTER TABLE \`pages\` ADD \`cover_media_id\` integer REFERENCES media(id);`)
  await db.run(sql`CREATE INDEX \`pages_cover_media_idx\` ON \`pages\` (\`cover_media_id\`);`)
  await db.run(sql`ALTER TABLE \`_pages_v\` ADD \`version_issue_year\` numeric;`)
  await db.run(sql`ALTER TABLE \`_pages_v\` ADD \`version_issue_number\` numeric;`)
  await db.run(sql`ALTER TABLE \`_pages_v\` ADD \`version_cover_media_id\` integer REFERENCES media(id);`)
  await db.run(sql`CREATE INDEX \`_pages_v_version_version_cover_media_idx\` ON \`_pages_v\` (\`version_cover_media_id\`);`)
  await db.run(sql`ALTER TABLE \`products_spec_matrix\` ADD \`value_mode\` text;`)
  await db.run(sql`ALTER TABLE \`products\` ADD \`supply_state\` text;`)
  await db.run(sql`ALTER TABLE \`_products_v_version_spec_matrix\` ADD \`value_mode\` text;`)
  await db.run(sql`ALTER TABLE \`_products_v\` ADD \`version_supply_state\` text;`)
}

export async function down(): Promise<void> {
  throw new Error('E789_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve journal, tour, grade records and versions.')
}
