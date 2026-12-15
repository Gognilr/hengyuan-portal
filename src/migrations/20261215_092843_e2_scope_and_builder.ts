import { MigrateUpArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE \`pages_blocks_intro\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`block_key\` text,
    \`version\` numeric DEFAULT 1,
    \`variant\` text DEFAULT 'text',
    \`hidden\` integer DEFAULT false,
    \`media_id\` integer,
    \`mobile_media_id\` integer,
    \`focal_x\` numeric DEFAULT 0.5,
    \`focal_y\` numeric DEFAULT 0.5,
    \`mobile_focal_x\` numeric,
    \`mobile_focal_y\` numeric,
    \`target_page_id_id\` integer,
    \`tone\` text DEFAULT 'inherit',
    \`density\` text DEFAULT 'inherit',
    \`motion_key\` text DEFAULT 'off',
    \`motion_version\` numeric DEFAULT 1,
    \`motion_intensity\` numeric,
    \`motion_period_ms\` numeric,
    \`motion_mobile\` text DEFAULT 'reduce',
    \`block_name\` text,
    FOREIGN KEY (\`media_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`mobile_media_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`target_page_id_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_intro_order_idx\` ON \`pages_blocks_intro\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_intro_parent_id_idx\` ON \`pages_blocks_intro\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_intro_path_idx\` ON \`pages_blocks_intro\` (\`_path\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_intro_media_idx\` ON \`pages_blocks_intro\` (\`media_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_intro_mobile_media_idx\` ON \`pages_blocks_intro\` (\`mobile_media_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_intro_target_page_id_idx\` ON \`pages_blocks_intro\` (\`target_page_id_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_intro_locales\` (
    \`title\` text,
    \`body\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_intro\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_intro_locales_locale_parent_id_unique\` ON \`pages_blocks_intro_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_intro_locales_parent_id_idx\` ON \`pages_blocks_intro_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_rich_text\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`block_key\` text,
    \`version\` numeric DEFAULT 1,
    \`variant\` text DEFAULT 'reading',
    \`hidden\` integer DEFAULT false,
    \`tone\` text DEFAULT 'inherit',
    \`density\` text DEFAULT 'inherit',
    \`motion_key\` text DEFAULT 'off',
    \`motion_version\` numeric DEFAULT 1,
    \`motion_intensity\` numeric,
    \`motion_period_ms\` numeric,
    \`motion_mobile\` text DEFAULT 'reduce',
    \`block_name\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_rich_text_order_idx\` ON \`pages_blocks_rich_text\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_rich_text_parent_id_idx\` ON \`pages_blocks_rich_text\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_rich_text_path_idx\` ON \`pages_blocks_rich_text\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_rich_text_locales\` (
    \`title\` text,
    \`body\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_rich_text\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_rich_text_locales_locale_parent_id_unique\` ON \`pages_blocks_rich_text_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_rich_text_locales_parent_id_idx\` ON \`pages_blocks_rich_text_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_media_figure\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`block_key\` text,
    \`version\` numeric DEFAULT 1,
    \`variant\` text DEFAULT 'wide',
    \`hidden\` integer DEFAULT false,
    \`media_id\` integer,
    \`mobile_media_id\` integer,
    \`focal_x\` numeric DEFAULT 0.5,
    \`focal_y\` numeric DEFAULT 0.5,
    \`mobile_focal_x\` numeric,
    \`mobile_focal_y\` numeric,
    \`tone\` text DEFAULT 'inherit',
    \`density\` text DEFAULT 'inherit',
    \`motion_key\` text DEFAULT 'off',
    \`motion_version\` numeric DEFAULT 1,
    \`motion_intensity\` numeric,
    \`motion_period_ms\` numeric,
    \`motion_mobile\` text DEFAULT 'reduce',
    \`block_name\` text,
    FOREIGN KEY (\`media_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`mobile_media_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_media_figure_order_idx\` ON \`pages_blocks_media_figure\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_media_figure_parent_id_idx\` ON \`pages_blocks_media_figure\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_media_figure_path_idx\` ON \`pages_blocks_media_figure\` (\`_path\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_media_figure_media_idx\` ON \`pages_blocks_media_figure\` (\`media_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_media_figure_mobile_media_idx\` ON \`pages_blocks_media_figure\` (\`mobile_media_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_media_figure_locales\` (
    \`alt\` text,
    \`body\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_media_figure\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_media_figure_locales_locale_parent_id_unique\` ON \`pages_blocks_media_figure_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_media_figure_locales_parent_id_idx\` ON \`pages_blocks_media_figure_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_content_list_items\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`page_id_id\` integer,
    FOREIGN KEY (\`page_id_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_content_list\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_content_list_items_order_idx\` ON \`pages_blocks_content_list_items\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_content_list_items_parent_id_idx\` ON \`pages_blocks_content_list_items\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_content_list_items_page_id_idx\` ON \`pages_blocks_content_list_items\` (\`page_id_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_content_list_items_locales\` (
    \`label\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_content_list_items\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_content_list_items_locales_locale_parent_id_uni\` ON \`pages_blocks_content_list_items_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_content_list_items_locales_parent_id_idx\` ON \`pages_blocks_content_list_items_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_content_list\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`block_key\` text,
    \`version\` numeric DEFAULT 1,
    \`variant\` text DEFAULT 'rows',
    \`hidden\` integer DEFAULT false,
    \`source\` text,
    \`limit\` numeric,
    \`tone\` text DEFAULT 'inherit',
    \`density\` text DEFAULT 'inherit',
    \`motion_key\` text DEFAULT 'off',
    \`motion_version\` numeric DEFAULT 1,
    \`motion_intensity\` numeric,
    \`motion_period_ms\` numeric,
    \`motion_mobile\` text DEFAULT 'reduce',
    \`block_name\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_content_list_order_idx\` ON \`pages_blocks_content_list\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_content_list_parent_id_idx\` ON \`pages_blocks_content_list\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_content_list_path_idx\` ON \`pages_blocks_content_list\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_content_list_locales\` (
    \`title\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_content_list\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_content_list_locales_locale_parent_id_unique\` ON \`pages_blocks_content_list_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_content_list_locales_parent_id_idx\` ON \`pages_blocks_content_list_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_contact_info\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`block_key\` text,
    \`version\` numeric DEFAULT 1,
    \`variant\` text DEFAULT 'inline',
    \`hidden\` integer DEFAULT false,
    \`tone\` text DEFAULT 'inherit',
    \`density\` text DEFAULT 'inherit',
    \`motion_key\` text DEFAULT 'off',
    \`motion_version\` numeric DEFAULT 1,
    \`motion_intensity\` numeric,
    \`motion_period_ms\` numeric,
    \`motion_mobile\` text DEFAULT 'reduce',
    \`block_name\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_contact_info_order_idx\` ON \`pages_blocks_contact_info\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_contact_info_parent_id_idx\` ON \`pages_blocks_contact_info\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_contact_info_path_idx\` ON \`pages_blocks_contact_info\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_contact_info_locales\` (
    \`title\` text,
    \`body\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_contact_info\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_contact_info_locales_locale_parent_id_unique\` ON \`pages_blocks_contact_info_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_contact_info_locales_parent_id_idx\` ON \`pages_blocks_contact_info_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_rels\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`order\` integer,
    \`parent_id\` integer NOT NULL,
    \`path\` text NOT NULL,
    \`products_id\` integer,
    \`documents_id\` integer,
    FOREIGN KEY (\`parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`products_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`documents_id\`) REFERENCES \`documents\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_rels_order_idx\` ON \`pages_rels\` (\`order\`);`)
  await db.run(sql`CREATE INDEX \`pages_rels_parent_idx\` ON \`pages_rels\` (\`parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_rels_path_idx\` ON \`pages_rels\` (\`path\`);`)
  await db.run(sql`CREATE INDEX \`pages_rels_products_id_idx\` ON \`pages_rels\` (\`products_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_rels_documents_id_idx\` ON \`pages_rels\` (\`documents_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_intro\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`block_key\` text,
    \`version\` numeric DEFAULT 1,
    \`variant\` text DEFAULT 'text',
    \`hidden\` integer DEFAULT false,
    \`media_id\` integer,
    \`mobile_media_id\` integer,
    \`focal_x\` numeric DEFAULT 0.5,
    \`focal_y\` numeric DEFAULT 0.5,
    \`mobile_focal_x\` numeric,
    \`mobile_focal_y\` numeric,
    \`target_page_id_id\` integer,
    \`tone\` text DEFAULT 'inherit',
    \`density\` text DEFAULT 'inherit',
    \`motion_key\` text DEFAULT 'off',
    \`motion_version\` numeric DEFAULT 1,
    \`motion_intensity\` numeric,
    \`motion_period_ms\` numeric,
    \`motion_mobile\` text DEFAULT 'reduce',
    \`_uuid\` text,
    \`block_name\` text,
    FOREIGN KEY (\`media_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`mobile_media_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`target_page_id_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_intro_order_idx\` ON \`_pages_v_blocks_intro\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_intro_parent_id_idx\` ON \`_pages_v_blocks_intro\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_intro_path_idx\` ON \`_pages_v_blocks_intro\` (\`_path\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_intro_media_idx\` ON \`_pages_v_blocks_intro\` (\`media_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_intro_mobile_media_idx\` ON \`_pages_v_blocks_intro\` (\`mobile_media_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_intro_target_page_id_idx\` ON \`_pages_v_blocks_intro\` (\`target_page_id_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_intro_locales\` (
    \`title\` text,
    \`body\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_intro\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_intro_locales_locale_parent_id_unique\` ON \`_pages_v_blocks_intro_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_intro_locales_parent_id_idx\` ON \`_pages_v_blocks_intro_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_rich_text\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`block_key\` text,
    \`version\` numeric DEFAULT 1,
    \`variant\` text DEFAULT 'reading',
    \`hidden\` integer DEFAULT false,
    \`tone\` text DEFAULT 'inherit',
    \`density\` text DEFAULT 'inherit',
    \`motion_key\` text DEFAULT 'off',
    \`motion_version\` numeric DEFAULT 1,
    \`motion_intensity\` numeric,
    \`motion_period_ms\` numeric,
    \`motion_mobile\` text DEFAULT 'reduce',
    \`_uuid\` text,
    \`block_name\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_rich_text_order_idx\` ON \`_pages_v_blocks_rich_text\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_rich_text_parent_id_idx\` ON \`_pages_v_blocks_rich_text\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_rich_text_path_idx\` ON \`_pages_v_blocks_rich_text\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_rich_text_locales\` (
    \`title\` text,
    \`body\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_rich_text\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_rich_text_locales_locale_parent_id_unique\` ON \`_pages_v_blocks_rich_text_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_rich_text_locales_parent_id_idx\` ON \`_pages_v_blocks_rich_text_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_media_figure\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`block_key\` text,
    \`version\` numeric DEFAULT 1,
    \`variant\` text DEFAULT 'wide',
    \`hidden\` integer DEFAULT false,
    \`media_id\` integer,
    \`mobile_media_id\` integer,
    \`focal_x\` numeric DEFAULT 0.5,
    \`focal_y\` numeric DEFAULT 0.5,
    \`mobile_focal_x\` numeric,
    \`mobile_focal_y\` numeric,
    \`tone\` text DEFAULT 'inherit',
    \`density\` text DEFAULT 'inherit',
    \`motion_key\` text DEFAULT 'off',
    \`motion_version\` numeric DEFAULT 1,
    \`motion_intensity\` numeric,
    \`motion_period_ms\` numeric,
    \`motion_mobile\` text DEFAULT 'reduce',
    \`_uuid\` text,
    \`block_name\` text,
    FOREIGN KEY (\`media_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`mobile_media_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_media_figure_order_idx\` ON \`_pages_v_blocks_media_figure\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_media_figure_parent_id_idx\` ON \`_pages_v_blocks_media_figure\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_media_figure_path_idx\` ON \`_pages_v_blocks_media_figure\` (\`_path\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_media_figure_media_idx\` ON \`_pages_v_blocks_media_figure\` (\`media_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_media_figure_mobile_media_idx\` ON \`_pages_v_blocks_media_figure\` (\`mobile_media_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_media_figure_locales\` (
    \`alt\` text,
    \`body\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_media_figure\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_media_figure_locales_locale_parent_id_unique\` ON \`_pages_v_blocks_media_figure_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_media_figure_locales_parent_id_idx\` ON \`_pages_v_blocks_media_figure_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_content_list_items\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`page_id_id\` integer,
    \`_uuid\` text,
    FOREIGN KEY (\`page_id_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_content_list\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_content_list_items_order_idx\` ON \`_pages_v_blocks_content_list_items\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_content_list_items_parent_id_idx\` ON \`_pages_v_blocks_content_list_items\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_content_list_items_page_id_idx\` ON \`_pages_v_blocks_content_list_items\` (\`page_id_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_content_list_items_locales\` (
    \`label\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_content_list_items\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_content_list_items_locales_locale_parent_id_\` ON \`_pages_v_blocks_content_list_items_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_content_list_items_locales_parent_id_idx\` ON \`_pages_v_blocks_content_list_items_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_content_list\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`block_key\` text,
    \`version\` numeric DEFAULT 1,
    \`variant\` text DEFAULT 'rows',
    \`hidden\` integer DEFAULT false,
    \`source\` text,
    \`limit\` numeric,
    \`tone\` text DEFAULT 'inherit',
    \`density\` text DEFAULT 'inherit',
    \`motion_key\` text DEFAULT 'off',
    \`motion_version\` numeric DEFAULT 1,
    \`motion_intensity\` numeric,
    \`motion_period_ms\` numeric,
    \`motion_mobile\` text DEFAULT 'reduce',
    \`_uuid\` text,
    \`block_name\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_content_list_order_idx\` ON \`_pages_v_blocks_content_list\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_content_list_parent_id_idx\` ON \`_pages_v_blocks_content_list\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_content_list_path_idx\` ON \`_pages_v_blocks_content_list\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_content_list_locales\` (
    \`title\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_content_list\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_content_list_locales_locale_parent_id_unique\` ON \`_pages_v_blocks_content_list_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_content_list_locales_parent_id_idx\` ON \`_pages_v_blocks_content_list_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_contact_info\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`block_key\` text,
    \`version\` numeric DEFAULT 1,
    \`variant\` text DEFAULT 'inline',
    \`hidden\` integer DEFAULT false,
    \`tone\` text DEFAULT 'inherit',
    \`density\` text DEFAULT 'inherit',
    \`motion_key\` text DEFAULT 'off',
    \`motion_version\` numeric DEFAULT 1,
    \`motion_intensity\` numeric,
    \`motion_period_ms\` numeric,
    \`motion_mobile\` text DEFAULT 'reduce',
    \`_uuid\` text,
    \`block_name\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_contact_info_order_idx\` ON \`_pages_v_blocks_contact_info\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_contact_info_parent_id_idx\` ON \`_pages_v_blocks_contact_info\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_contact_info_path_idx\` ON \`_pages_v_blocks_contact_info\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_contact_info_locales\` (
    \`title\` text,
    \`body\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_contact_info\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_contact_info_locales_locale_parent_id_unique\` ON \`_pages_v_blocks_contact_info_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_contact_info_locales_parent_id_idx\` ON \`_pages_v_blocks_contact_info_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_rels\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`order\` integer,
    \`parent_id\` integer NOT NULL,
    \`path\` text NOT NULL,
    \`products_id\` integer,
    \`documents_id\` integer,
    FOREIGN KEY (\`parent_id\`) REFERENCES \`_pages_v\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`products_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`documents_id\`) REFERENCES \`documents\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_rels_order_idx\` ON \`_pages_v_rels\` (\`order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_rels_parent_idx\` ON \`_pages_v_rels\` (\`parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_rels_path_idx\` ON \`_pages_v_rels\` (\`path\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_rels_products_id_idx\` ON \`_pages_v_rels\` (\`products_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_rels_documents_id_idx\` ON \`_pages_v_rels\` (\`documents_id\`);`)
  await db.run(sql`CREATE TABLE \`builder_requests\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`actor_request\` text NOT NULL,
    \`actor_id\` text NOT NULL,
    \`request_id\` text NOT NULL,
    \`operation\` text NOT NULL,
    \`input_hash\` text NOT NULL,
    \`state\` text NOT NULL,
    \`site_id\` text,
    \`step\` text NOT NULL,
    \`result_ids\` text,
    \`changed_at\` text NOT NULL
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`builder_requests_actor_request_idx\` ON \`builder_requests\` (\`actor_request\`);`)
  await db.run(sql`CREATE TABLE \`route_claims\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`site_id\` text NOT NULL,
    \`path\` text NOT NULL,
    \`kind\` text NOT NULL,
    \`owner_key\` text NOT NULL,
    \`normalized_key\` text NOT NULL
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`route_claims_normalized_key_idx\` ON \`route_claims\` (\`normalized_key\`);`)
  await db.run(sql`CREATE TABLE \`builder_revisions\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`object_key\` text NOT NULL,
    \`kind\` text NOT NULL,
    \`object_id\` text NOT NULL,
    \`revision\` numeric NOT NULL,
    \`stamp\` text NOT NULL
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`builder_revisions_object_key_idx\` ON \`builder_revisions\` (\`object_key\`);`)
  await db.run(sql`CREATE TABLE \`builder_events\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`actor_id\` text NOT NULL,
    \`site_id\` text NOT NULL,
    \`action\` text NOT NULL,
    \`object_kind\` text NOT NULL,
    \`object_id\` text NOT NULL,
    \`from_rev\` numeric,
    \`to_rev\` numeric,
    \`time\` text NOT NULL,
    \`outcome\` text NOT NULL,
    \`request_id\` text NOT NULL
  );
  `)
  await db.run(sql`ALTER TABLE \`sites_navigation_children\` ADD \`target_kind\` text;`)
  await db.run(sql`ALTER TABLE \`sites_navigation_children\` ADD \`page_id\` numeric;`)
  await db.run(sql`ALTER TABLE \`sites_navigation\` ADD \`target_kind\` text;`)
  await db.run(sql`ALTER TABLE \`sites_navigation\` ADD \`page_id\` numeric;`)
  await db.run(sql`ALTER TABLE \`sites\` ADD \`design_version\` text;`)
  await db.run(sql`ALTER TABLE \`sites\` ADD \`starter_key\` text;`)
  await db.run(sql`ALTER TABLE \`sites\` ADD \`starter_version\` numeric;`)
  await db.run(sql`ALTER TABLE \`sites\` ADD \`theme_version\` numeric;`)
  await db.run(sql`ALTER TABLE \`sites\` ADD \`color_mode\` text;`)
  await db.run(sql`ALTER TABLE \`sites\` ADD \`catalog_mode\` text;`)
  await db.run(sql`ALTER TABLE \`sites\` ADD \`primary_locale\` text;`)
  await db.run(sql`ALTER TABLE \`sites\` ADD \`listed\` integer;`)
  await db.run(sql`ALTER TABLE \`sites\` ADD \`directory_group\` text;`)
  await db.run(sql`ALTER TABLE \`sites\` ADD \`shell_header\` text;`)
  await db.run(sql`ALTER TABLE \`sites\` ADD \`shell_footer\` text;`)
  await db.run(sql`ALTER TABLE \`sites\` ADD \`shell_density\` text;`)
  await db.run(sql`ALTER TABLE \`sites\` ADD \`shell_font_preset\` text;`)
  await db.run(sql`ALTER TABLE \`_sites_v_version_navigation_children\` ADD \`target_kind\` text;`)
  await db.run(sql`ALTER TABLE \`_sites_v_version_navigation_children\` ADD \`page_id\` numeric;`)
  await db.run(sql`ALTER TABLE \`_sites_v_version_navigation\` ADD \`target_kind\` text;`)
  await db.run(sql`ALTER TABLE \`_sites_v_version_navigation\` ADD \`page_id\` numeric;`)
  await db.run(sql`ALTER TABLE \`_sites_v\` ADD \`version_design_version\` text;`)
  await db.run(sql`ALTER TABLE \`_sites_v\` ADD \`version_starter_key\` text;`)
  await db.run(sql`ALTER TABLE \`_sites_v\` ADD \`version_starter_version\` numeric;`)
  await db.run(sql`ALTER TABLE \`_sites_v\` ADD \`version_theme_version\` numeric;`)
  await db.run(sql`ALTER TABLE \`_sites_v\` ADD \`version_color_mode\` text;`)
  await db.run(sql`ALTER TABLE \`_sites_v\` ADD \`version_catalog_mode\` text;`)
  await db.run(sql`ALTER TABLE \`_sites_v\` ADD \`version_primary_locale\` text;`)
  await db.run(sql`ALTER TABLE \`_sites_v\` ADD \`version_listed\` integer;`)
  await db.run(sql`ALTER TABLE \`_sites_v\` ADD \`version_directory_group\` text;`)
  await db.run(sql`ALTER TABLE \`_sites_v\` ADD \`version_shell_header\` text;`)
  await db.run(sql`ALTER TABLE \`_sites_v\` ADD \`version_shell_footer\` text;`)
  await db.run(sql`ALTER TABLE \`_sites_v\` ADD \`version_shell_density\` text;`)
  await db.run(sql`ALTER TABLE \`_sites_v\` ADD \`version_shell_font_preset\` text;`)
  await db.run(sql`ALTER TABLE \`pages\` ADD \`page_role\` text;`)
  await db.run(sql`ALTER TABLE \`pages\` ADD \`lead_mode\` text;`)
  await db.run(sql`ALTER TABLE \`pages\` ADD \`intake_placement\` text;`)
  await db.run(sql`ALTER TABLE \`pages\` ADD \`feature_kind\` text;`)
  await db.run(sql`ALTER TABLE \`_pages_v\` ADD \`version_page_role\` text;`)
  await db.run(sql`ALTER TABLE \`_pages_v\` ADD \`version_lead_mode\` text;`)
  await db.run(sql`ALTER TABLE \`_pages_v\` ADD \`version_intake_placement\` text;`)
  await db.run(sql`ALTER TABLE \`_pages_v\` ADD \`version_feature_kind\` text;`)
}

export async function down(): Promise<void> {
  throw new Error('E2_RESTORE_VERIFIED_BACKUP_REQUIRED: preserve new drafts, version history, routing and audit records.')
}
