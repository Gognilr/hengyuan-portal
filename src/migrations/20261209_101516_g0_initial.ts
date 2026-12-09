import { MigrateUpArgs, MigrateDownArgs, sql } from '@payloadcms/db-sqlite'

export async function up({ db, payload, req }: MigrateUpArgs): Promise<void> {
  await db.run(sql`CREATE TABLE \`sites_navigation_children\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`href\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`sites_navigation\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`sites_navigation_children_order_idx\` ON \`sites_navigation_children\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`sites_navigation_children_parent_id_idx\` ON \`sites_navigation_children\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`sites_navigation_children_locales\` (
    \`label\` text,
    \`description\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`sites_navigation_children\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`sites_navigation_children_locales_locale_parent_id_unique\` ON \`sites_navigation_children_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`sites_navigation_children_locales_parent_id_idx\` ON \`sites_navigation_children_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`sites_navigation\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`href\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`sites\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`sites_navigation_order_idx\` ON \`sites_navigation\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`sites_navigation_parent_id_idx\` ON \`sites_navigation\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`sites_navigation_locales\` (
    \`label\` text,
    \`badge\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`sites_navigation\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`sites_navigation_locales_locale_parent_id_unique\` ON \`sites_navigation_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`sites_navigation_locales_parent_id_idx\` ON \`sites_navigation_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`sites\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`slug\` text,
    \`domain\` text,
    \`site_status\` text DEFAULT 'active',
    \`theme\` text DEFAULT 'industrial-blue-dark',
    \`brand_primary\` text DEFAULT '#0052D9',
    \`brand_accent\` text DEFAULT '#B8893A',
    \`logo_id\` integer,
    \`logo_monogram\` text DEFAULT 'HY',
    \`cover_image_url\` text,
    \`enabled_modules_products\` integer DEFAULT true,
    \`enabled_modules_prices\` integer DEFAULT true,
    \`enabled_modules_news\` integer DEFAULT true,
    \`enabled_modules_procurement\` integer DEFAULT true,
    \`enabled_modules_careers\` integer DEFAULT true,
    \`enabled_modules_inquiries\` integer DEFAULT true,
    \`enabled_modules_bilingual\` integer DEFAULT true,
    \`enabled_modules_search\` integer DEFAULT true,
    \`enabled_modules_downloads\` integer DEFAULT true,
    \`enabled_modules_certificates\` integer DEFAULT true,
    \`enabled_modules_footprint\` integer DEFAULT true,
    \`enabled_modules_suppliers\` integer DEFAULT true,
    \`enabled_modules_self_service\` integer DEFAULT true,
    \`enabled_modules_custom_forms\` integer DEFAULT true,
    \`enabled_modules_investor_relations\` integer DEFAULT false,
    \`contact_phone\` text,
    \`contact_email\` text,
    \`contact_stock_or_code\` text,
    \`footer_icp\` text,
    \`footer_police_record\` text,
    \`seo_og_image_id\` integer,
    \`seo_og_image_url\` text,
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`_status\` text DEFAULT 'draft',
    FOREIGN KEY (\`logo_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`seo_og_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`sites_slug_idx\` ON \`sites\` (\`slug\`);`)
  await db.run(sql`CREATE INDEX \`sites_logo_idx\` ON \`sites\` (\`logo_id\`);`)
  await db.run(sql`CREATE INDEX \`sites_seo_seo_og_image_idx\` ON \`sites\` (\`seo_og_image_id\`);`)
  await db.run(sql`CREATE INDEX \`sites_updated_at_idx\` ON \`sites\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`sites_created_at_idx\` ON \`sites\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`sites__status_idx\` ON \`sites\` (\`_status\`);`)
  await db.run(sql`CREATE TABLE \`sites_locales\` (
    \`name\` text,
    \`short_name\` text,
    \`industry_sector\` text,
    \`tagline\` text,
    \`overview\` text,
    \`contact_address\` text,
    \`contact_work_hours\` text,
    \`footer_copyright\` text,
    \`seo_meta_title\` text,
    \`seo_meta_description\` text,
    \`seo_meta_keywords\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`sites\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`sites_locales_locale_parent_id_unique\` ON \`sites_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`sites_locales_parent_id_idx\` ON \`sites_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_sites_v_version_navigation_children\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`href\` text,
    \`_uuid\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_sites_v_version_navigation\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_sites_v_version_navigation_children_order_idx\` ON \`_sites_v_version_navigation_children\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_sites_v_version_navigation_children_parent_id_idx\` ON \`_sites_v_version_navigation_children\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_sites_v_version_navigation_children_locales\` (
    \`label\` text,
    \`description\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_sites_v_version_navigation_children\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_sites_v_version_navigation_children_locales_locale_parent_i\` ON \`_sites_v_version_navigation_children_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_sites_v_version_navigation_children_locales_parent_id_idx\` ON \`_sites_v_version_navigation_children_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_sites_v_version_navigation\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`href\` text,
    \`_uuid\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_sites_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_sites_v_version_navigation_order_idx\` ON \`_sites_v_version_navigation\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_sites_v_version_navigation_parent_id_idx\` ON \`_sites_v_version_navigation\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_sites_v_version_navigation_locales\` (
    \`label\` text,
    \`badge\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_sites_v_version_navigation\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_sites_v_version_navigation_locales_locale_parent_id_unique\` ON \`_sites_v_version_navigation_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_sites_v_version_navigation_locales_parent_id_idx\` ON \`_sites_v_version_navigation_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_sites_v\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`parent_id\` integer,
    \`version_slug\` text,
    \`version_domain\` text,
    \`version_site_status\` text DEFAULT 'active',
    \`version_theme\` text DEFAULT 'industrial-blue-dark',
    \`version_brand_primary\` text DEFAULT '#0052D9',
    \`version_brand_accent\` text DEFAULT '#B8893A',
    \`version_logo_id\` integer,
    \`version_logo_monogram\` text DEFAULT 'HY',
    \`version_cover_image_url\` text,
    \`version_enabled_modules_products\` integer DEFAULT true,
    \`version_enabled_modules_prices\` integer DEFAULT true,
    \`version_enabled_modules_news\` integer DEFAULT true,
    \`version_enabled_modules_procurement\` integer DEFAULT true,
    \`version_enabled_modules_careers\` integer DEFAULT true,
    \`version_enabled_modules_inquiries\` integer DEFAULT true,
    \`version_enabled_modules_bilingual\` integer DEFAULT true,
    \`version_enabled_modules_search\` integer DEFAULT true,
    \`version_enabled_modules_downloads\` integer DEFAULT true,
    \`version_enabled_modules_certificates\` integer DEFAULT true,
    \`version_enabled_modules_footprint\` integer DEFAULT true,
    \`version_enabled_modules_suppliers\` integer DEFAULT true,
    \`version_enabled_modules_self_service\` integer DEFAULT true,
    \`version_enabled_modules_custom_forms\` integer DEFAULT true,
    \`version_enabled_modules_investor_relations\` integer DEFAULT false,
    \`version_contact_phone\` text,
    \`version_contact_email\` text,
    \`version_contact_stock_or_code\` text,
    \`version_footer_icp\` text,
    \`version_footer_police_record\` text,
    \`version_seo_og_image_id\` integer,
    \`version_seo_og_image_url\` text,
    \`version_updated_at\` text,
    \`version_created_at\` text,
    \`version__status\` text DEFAULT 'draft',
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`snapshot\` integer,
    \`published_locale\` text,
    \`latest\` integer,
    FOREIGN KEY (\`parent_id\`) REFERENCES \`sites\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`version_logo_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`version_seo_og_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`_sites_v_parent_idx\` ON \`_sites_v\` (\`parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_sites_v_version_version_slug_idx\` ON \`_sites_v\` (\`version_slug\`);`)
  await db.run(sql`CREATE INDEX \`_sites_v_version_version_logo_idx\` ON \`_sites_v\` (\`version_logo_id\`);`)
  await db.run(sql`CREATE INDEX \`_sites_v_version_seo_version_seo_og_image_idx\` ON \`_sites_v\` (\`version_seo_og_image_id\`);`)
  await db.run(sql`CREATE INDEX \`_sites_v_version_version_updated_at_idx\` ON \`_sites_v\` (\`version_updated_at\`);`)
  await db.run(sql`CREATE INDEX \`_sites_v_version_version_created_at_idx\` ON \`_sites_v\` (\`version_created_at\`);`)
  await db.run(sql`CREATE INDEX \`_sites_v_version_version__status_idx\` ON \`_sites_v\` (\`version__status\`);`)
  await db.run(sql`CREATE INDEX \`_sites_v_created_at_idx\` ON \`_sites_v\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`_sites_v_updated_at_idx\` ON \`_sites_v\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`_sites_v_snapshot_idx\` ON \`_sites_v\` (\`snapshot\`);`)
  await db.run(sql`CREATE INDEX \`_sites_v_published_locale_idx\` ON \`_sites_v\` (\`published_locale\`);`)
  await db.run(sql`CREATE INDEX \`_sites_v_latest_idx\` ON \`_sites_v\` (\`latest\`);`)
  await db.run(sql`CREATE TABLE \`_sites_v_locales\` (
    \`version_name\` text,
    \`version_short_name\` text,
    \`version_industry_sector\` text,
    \`version_tagline\` text,
    \`version_overview\` text,
    \`version_contact_address\` text,
    \`version_contact_work_hours\` text,
    \`version_footer_copyright\` text,
    \`version_seo_meta_title\` text,
    \`version_seo_meta_description\` text,
    \`version_seo_meta_keywords\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_sites_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_sites_v_locales_locale_parent_id_unique\` ON \`_sites_v_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_sites_v_locales_parent_id_idx\` ON \`_sites_v_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_hero_slider_slides\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`image_id\` integer,
    \`image_url\` text,
    \`primary_cta_href\` text,
    \`secondary_cta_href\` text,
    FOREIGN KEY (\`image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_hero_slider\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_hero_slider_slides_order_idx\` ON \`pages_blocks_hero_slider_slides\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_hero_slider_slides_parent_id_idx\` ON \`pages_blocks_hero_slider_slides\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_hero_slider_slides_image_idx\` ON \`pages_blocks_hero_slider_slides\` (\`image_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_hero_slider_slides_locales\` (
    \`eyebrow\` text,
    \`highlight_tag\` text,
    \`title\` text,
    \`subtitle\` text,
    \`primary_cta_label\` text,
    \`secondary_cta_label\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_hero_slider_slides\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_hero_slider_slides_locales_locale_parent_id_uni\` ON \`pages_blocks_hero_slider_slides_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_hero_slider_slides_locales_parent_id_idx\` ON \`pages_blocks_hero_slider_slides_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_hero_slider\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`block_name\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_hero_slider_order_idx\` ON \`pages_blocks_hero_slider\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_hero_slider_parent_id_idx\` ON \`pages_blocks_hero_slider\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_hero_slider_path_idx\` ON \`pages_blocks_hero_slider\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_stats_wall_items\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_stats_wall\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_stats_wall_items_order_idx\` ON \`pages_blocks_stats_wall_items\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_stats_wall_items_parent_id_idx\` ON \`pages_blocks_stats_wall_items\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_stats_wall_items_locales\` (
    \`value\` text,
    \`unit\` text,
    \`label\` text,
    \`sublabel\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_stats_wall_items\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_stats_wall_items_locales_locale_parent_id_uniqu\` ON \`pages_blocks_stats_wall_items_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_stats_wall_items_locales_parent_id_idx\` ON \`pages_blocks_stats_wall_items_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_stats_wall\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`style_variant\` text DEFAULT 'theme',
    \`block_name\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_stats_wall_order_idx\` ON \`pages_blocks_stats_wall\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_stats_wall_parent_id_idx\` ON \`pages_blocks_stats_wall\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_stats_wall_path_idx\` ON \`pages_blocks_stats_wall\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_stats_wall_locales\` (
    \`eyebrow\` text,
    \`heading\` text,
    \`description\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_stats_wall\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_stats_wall_locales_locale_parent_id_unique\` ON \`pages_blocks_stats_wall_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_stats_wall_locales_parent_id_idx\` ON \`pages_blocks_stats_wall_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_data_analytics_capacity_bars\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`value\` numeric,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_data_analytics\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_data_analytics_capacity_bars_order_idx\` ON \`pages_blocks_data_analytics_capacity_bars\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_data_analytics_capacity_bars_parent_id_idx\` ON \`pages_blocks_data_analytics_capacity_bars\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_data_analytics_capacity_bars_locales\` (
    \`label\` text,
    \`display_value\` text,
    \`tag\` text,
    \`note\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_data_analytics_capacity_bars\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_data_analytics_capacity_bars_locales_locale_par\` ON \`pages_blocks_data_analytics_capacity_bars_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_data_analytics_capacity_bars_locales_parent_idx\` ON \`pages_blocks_data_analytics_capacity_bars_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_data_analytics_radar_axes\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`score\` numeric,
    \`benchmark\` numeric,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_data_analytics\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_data_analytics_radar_axes_order_idx\` ON \`pages_blocks_data_analytics_radar_axes\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_data_analytics_radar_axes_parent_id_idx\` ON \`pages_blocks_data_analytics_radar_axes\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_data_analytics_radar_axes_locales\` (
    \`axis\` text,
    \`actual_spec\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_data_analytics_radar_axes\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_data_analytics_radar_axes_locales_locale_parent\` ON \`pages_blocks_data_analytics_radar_axes_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_data_analytics_radar_axes_locales_parent_id_idx\` ON \`pages_blocks_data_analytics_radar_axes_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_data_analytics\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`block_name\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_data_analytics_order_idx\` ON \`pages_blocks_data_analytics\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_data_analytics_parent_id_idx\` ON \`pages_blocks_data_analytics\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_data_analytics_path_idx\` ON \`pages_blocks_data_analytics\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_data_analytics_locales\` (
    \`eyebrow\` text,
    \`heading\` text,
    \`description\` text,
    \`bar_chart_title\` text,
    \`bar_chart_unit\` text,
    \`radar_title\` text,
    \`radar_primary_legend\` text,
    \`radar_benchmark_legend\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_data_analytics\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_data_analytics_locales_locale_parent_id_unique\` ON \`pages_blocks_data_analytics_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_data_analytics_locales_parent_id_idx\` ON \`pages_blocks_data_analytics_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_industry_accordion_items\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`code\` text,
    \`image_id\` integer,
    \`image_url\` text,
    \`link_href\` text,
    FOREIGN KEY (\`image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_industry_accordion\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_industry_accordion_items_order_idx\` ON \`pages_blocks_industry_accordion_items\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_industry_accordion_items_parent_id_idx\` ON \`pages_blocks_industry_accordion_items\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_industry_accordion_items_image_idx\` ON \`pages_blocks_industry_accordion_items\` (\`image_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_industry_accordion_items_locales\` (
    \`title\` text,
    \`subtitle\` text,
    \`description\` text,
    \`metrics\` text,
    \`link_label\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_industry_accordion_items\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_industry_accordion_items_locales_locale_parent_\` ON \`pages_blocks_industry_accordion_items_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_industry_accordion_items_locales_parent_id_idx\` ON \`pages_blocks_industry_accordion_items_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_industry_accordion\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`block_name\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_industry_accordion_order_idx\` ON \`pages_blocks_industry_accordion\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_industry_accordion_parent_id_idx\` ON \`pages_blocks_industry_accordion\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_industry_accordion_path_idx\` ON \`pages_blocks_industry_accordion\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_industry_accordion_locales\` (
    \`eyebrow\` text,
    \`heading\` text,
    \`description\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_industry_accordion\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_industry_accordion_locales_locale_parent_id_uni\` ON \`pages_blocks_industry_accordion_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_industry_accordion_locales_parent_id_idx\` ON \`pages_blocks_industry_accordion_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_featured_products\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`max_items\` numeric DEFAULT 6,
    \`cta_href\` text DEFAULT '/products',
    \`block_name\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_featured_products_order_idx\` ON \`pages_blocks_featured_products\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_featured_products_parent_id_idx\` ON \`pages_blocks_featured_products\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_featured_products_path_idx\` ON \`pages_blocks_featured_products\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_featured_products_locales\` (
    \`eyebrow\` text,
    \`heading\` text,
    \`description\` text,
    \`cta_label\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_featured_products\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_featured_products_locales_locale_parent_id_uniq\` ON \`pages_blocks_featured_products_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_featured_products_locales_parent_id_idx\` ON \`pages_blocks_featured_products_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_process_chain_steps\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`step_number\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_process_chain\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_process_chain_steps_order_idx\` ON \`pages_blocks_process_chain_steps\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_process_chain_steps_parent_id_idx\` ON \`pages_blocks_process_chain_steps\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_process_chain_steps_locales\` (
    \`title\` text,
    \`subtitle\` text,
    \`description\` text,
    \`key_output\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_process_chain_steps\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_process_chain_steps_locales_locale_parent_id_un\` ON \`pages_blocks_process_chain_steps_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_process_chain_steps_locales_parent_id_idx\` ON \`pages_blocks_process_chain_steps_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_process_chain\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`block_name\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_process_chain_order_idx\` ON \`pages_blocks_process_chain\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_process_chain_parent_id_idx\` ON \`pages_blocks_process_chain\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_process_chain_path_idx\` ON \`pages_blocks_process_chain\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_process_chain_locales\` (
    \`eyebrow\` text,
    \`heading\` text,
    \`description\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_process_chain\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_process_chain_locales_locale_parent_id_unique\` ON \`pages_blocks_process_chain_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_process_chain_locales_parent_id_idx\` ON \`pages_blocks_process_chain_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_rd_innovation_highlights\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_rd_innovation\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_rd_innovation_highlights_order_idx\` ON \`pages_blocks_rd_innovation_highlights\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_rd_innovation_highlights_parent_id_idx\` ON \`pages_blocks_rd_innovation_highlights\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_rd_innovation_highlights_locales\` (
    \`value\` text,
    \`label\` text,
    \`detail\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_rd_innovation_highlights\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_rd_innovation_highlights_locales_locale_parent_\` ON \`pages_blocks_rd_innovation_highlights_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_rd_innovation_highlights_locales_parent_id_idx\` ON \`pages_blocks_rd_innovation_highlights_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_rd_innovation_capabilities\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_rd_innovation\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_rd_innovation_capabilities_order_idx\` ON \`pages_blocks_rd_innovation_capabilities\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_rd_innovation_capabilities_parent_id_idx\` ON \`pages_blocks_rd_innovation_capabilities\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_rd_innovation_capabilities_locales\` (
    \`title\` text,
    \`description\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_rd_innovation_capabilities\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_rd_innovation_capabilities_locales_locale_paren\` ON \`pages_blocks_rd_innovation_capabilities_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_rd_innovation_capabilities_locales_parent_i_idx\` ON \`pages_blocks_rd_innovation_capabilities_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_rd_innovation\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`image_id\` integer,
    \`image_url\` text,
    \`block_name\` text,
    FOREIGN KEY (\`image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_rd_innovation_order_idx\` ON \`pages_blocks_rd_innovation\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_rd_innovation_parent_id_idx\` ON \`pages_blocks_rd_innovation\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_rd_innovation_path_idx\` ON \`pages_blocks_rd_innovation\` (\`_path\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_rd_innovation_image_idx\` ON \`pages_blocks_rd_innovation\` (\`image_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_rd_innovation_locales\` (
    \`eyebrow\` text,
    \`heading\` text,
    \`description\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_rd_innovation\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_rd_innovation_locales_locale_parent_id_unique\` ON \`pages_blocks_rd_innovation_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_rd_innovation_locales_parent_id_idx\` ON \`pages_blocks_rd_innovation_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_timeline_milestones\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`year\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_timeline\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_timeline_milestones_order_idx\` ON \`pages_blocks_timeline_milestones\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_timeline_milestones_parent_id_idx\` ON \`pages_blocks_timeline_milestones\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_timeline_milestones_locales\` (
    \`title\` text,
    \`description\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_timeline_milestones\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_timeline_milestones_locales_locale_parent_id_un\` ON \`pages_blocks_timeline_milestones_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_timeline_milestones_locales_parent_id_idx\` ON \`pages_blocks_timeline_milestones_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_timeline\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`block_name\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_timeline_order_idx\` ON \`pages_blocks_timeline\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_timeline_parent_id_idx\` ON \`pages_blocks_timeline\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_timeline_path_idx\` ON \`pages_blocks_timeline\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_timeline_locales\` (
    \`eyebrow\` text,
    \`heading\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_timeline\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_timeline_locales_locale_parent_id_unique\` ON \`pages_blocks_timeline_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_timeline_locales_parent_id_idx\` ON \`pages_blocks_timeline_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_honors_items\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`code\` text,
    \`year\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_honors\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_honors_items_order_idx\` ON \`pages_blocks_honors_items\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_honors_items_parent_id_idx\` ON \`pages_blocks_honors_items\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_honors_items_locales\` (
    \`title\` text,
    \`category\` text,
    \`issuer\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_honors_items\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_honors_items_locales_locale_parent_id_unique\` ON \`pages_blocks_honors_items_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_honors_items_locales_parent_id_idx\` ON \`pages_blocks_honors_items_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_honors\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`block_name\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_honors_order_idx\` ON \`pages_blocks_honors\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_honors_parent_id_idx\` ON \`pages_blocks_honors\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_honors_path_idx\` ON \`pages_blocks_honors\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_honors_locales\` (
    \`eyebrow\` text,
    \`heading\` text,
    \`description\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_honors\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_honors_locales_locale_parent_id_unique\` ON \`pages_blocks_honors_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_honors_locales_parent_id_idx\` ON \`pages_blocks_honors_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_editorial_split_bullets\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_editorial_split\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_editorial_split_bullets_order_idx\` ON \`pages_blocks_editorial_split_bullets\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_editorial_split_bullets_parent_id_idx\` ON \`pages_blocks_editorial_split_bullets\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_editorial_split_bullets_locales\` (
    \`text\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_editorial_split_bullets\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_editorial_split_bullets_locales_locale_parent_i\` ON \`pages_blocks_editorial_split_bullets_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_editorial_split_bullets_locales_parent_id_idx\` ON \`pages_blocks_editorial_split_bullets_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_editorial_split\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`image_position\` text DEFAULT 'right',
    \`image_id\` integer,
    \`image_url\` text,
    \`cta_href\` text,
    \`block_name\` text,
    FOREIGN KEY (\`image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_editorial_split_order_idx\` ON \`pages_blocks_editorial_split\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_editorial_split_parent_id_idx\` ON \`pages_blocks_editorial_split\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_editorial_split_path_idx\` ON \`pages_blocks_editorial_split\` (\`_path\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_editorial_split_image_idx\` ON \`pages_blocks_editorial_split\` (\`image_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_editorial_split_locales\` (
    \`eyebrow\` text,
    \`heading\` text,
    \`body\` text,
    \`cta_label\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_editorial_split\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_editorial_split_locales_locale_parent_id_unique\` ON \`pages_blocks_editorial_split_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_editorial_split_locales_parent_id_idx\` ON \`pages_blocks_editorial_split_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_cta_banner\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`image_id\` integer,
    \`image_url\` text,
    \`primary_href\` text,
    \`secondary_href\` text,
    \`block_name\` text,
    FOREIGN KEY (\`image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_cta_banner_order_idx\` ON \`pages_blocks_cta_banner\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_cta_banner_parent_id_idx\` ON \`pages_blocks_cta_banner\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_cta_banner_path_idx\` ON \`pages_blocks_cta_banner\` (\`_path\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_cta_banner_image_idx\` ON \`pages_blocks_cta_banner\` (\`image_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_cta_banner_locales\` (
    \`eyebrow\` text,
    \`heading\` text,
    \`description\` text,
    \`primary_label\` text,
    \`secondary_label\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_cta_banner\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_cta_banner_locales_locale_parent_id_unique\` ON \`pages_blocks_cta_banner_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_cta_banner_locales_parent_id_idx\` ON \`pages_blocks_cta_banner_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_global_footprint_locations\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`code\` text,
    \`node_type\` text DEFAULT 'base',
    \`coord_x\` numeric DEFAULT 58,
    \`coord_y\` numeric DEFAULT 34,
    \`phone\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_global_footprint\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_global_footprint_locations_order_idx\` ON \`pages_blocks_global_footprint_locations\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_global_footprint_locations_parent_id_idx\` ON \`pages_blocks_global_footprint_locations\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_global_footprint_locations_locales\` (
    \`name\` text,
    \`region\` text,
    \`capacity_tag\` text,
    \`description\` text,
    \`address\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_global_footprint_locations\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_global_footprint_locations_locales_locale_paren\` ON \`pages_blocks_global_footprint_locations_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_global_footprint_locations_locales_parent_i_idx\` ON \`pages_blocks_global_footprint_locations_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_global_footprint\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`block_name\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_global_footprint_order_idx\` ON \`pages_blocks_global_footprint\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_global_footprint_parent_id_idx\` ON \`pages_blocks_global_footprint\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_global_footprint_path_idx\` ON \`pages_blocks_global_footprint\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_global_footprint_locales\` (
    \`eyebrow\` text,
    \`heading\` text,
    \`description\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_global_footprint\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_global_footprint_locales_locale_parent_id_uniqu\` ON \`pages_blocks_global_footprint_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_global_footprint_locales_parent_id_idx\` ON \`pages_blocks_global_footprint_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_embedded_form\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`form_id\` integer,
    \`block_name\` text,
    FOREIGN KEY (\`form_id\`) REFERENCES \`custom_forms\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_blocks_embedded_form_order_idx\` ON \`pages_blocks_embedded_form\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_embedded_form_parent_id_idx\` ON \`pages_blocks_embedded_form\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_embedded_form_path_idx\` ON \`pages_blocks_embedded_form\` (\`_path\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_embedded_form_form_idx\` ON \`pages_blocks_embedded_form\` (\`form_id\`);`)
  await db.run(sql`CREATE TABLE \`pages_blocks_embedded_form_locales\` (
    \`eyebrow\` text,
    \`heading\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages_blocks_embedded_form\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_blocks_embedded_form_locales_locale_parent_id_unique\` ON \`pages_blocks_embedded_form_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_blocks_embedded_form_locales_parent_id_idx\` ON \`pages_blocks_embedded_form_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`pages\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`site_id\` integer,
    \`slug\` text,
    \`is_home\` integer DEFAULT false,
    \`page_hero_image_url\` text,
    \`seo_og_image_id\` integer,
    \`seo_og_image_url\` text,
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`_status\` text DEFAULT 'draft',
    FOREIGN KEY (\`site_id\`) REFERENCES \`sites\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`seo_og_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`pages_site_idx\` ON \`pages\` (\`site_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_seo_seo_og_image_idx\` ON \`pages\` (\`seo_og_image_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_updated_at_idx\` ON \`pages\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`pages_created_at_idx\` ON \`pages\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`pages__status_idx\` ON \`pages\` (\`_status\`);`)
  await db.run(sql`CREATE TABLE \`pages_locales\` (
    \`title\` text,
    \`page_hero_eyebrow\` text,
    \`page_hero_summary\` text,
    \`seo_meta_title\` text,
    \`seo_meta_description\` text,
    \`seo_meta_keywords\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`pages_locales_locale_parent_id_unique\` ON \`pages_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`pages_locales_parent_id_idx\` ON \`pages_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_hero_slider_slides\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`image_id\` integer,
    \`image_url\` text,
    \`primary_cta_href\` text,
    \`secondary_cta_href\` text,
    \`_uuid\` text,
    FOREIGN KEY (\`image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_hero_slider\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_hero_slider_slides_order_idx\` ON \`_pages_v_blocks_hero_slider_slides\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_hero_slider_slides_parent_id_idx\` ON \`_pages_v_blocks_hero_slider_slides\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_hero_slider_slides_image_idx\` ON \`_pages_v_blocks_hero_slider_slides\` (\`image_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_hero_slider_slides_locales\` (
    \`eyebrow\` text,
    \`highlight_tag\` text,
    \`title\` text,
    \`subtitle\` text,
    \`primary_cta_label\` text,
    \`secondary_cta_label\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_hero_slider_slides\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_hero_slider_slides_locales_locale_parent_id_\` ON \`_pages_v_blocks_hero_slider_slides_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_hero_slider_slides_locales_parent_id_idx\` ON \`_pages_v_blocks_hero_slider_slides_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_hero_slider\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_uuid\` text,
    \`block_name\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_hero_slider_order_idx\` ON \`_pages_v_blocks_hero_slider\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_hero_slider_parent_id_idx\` ON \`_pages_v_blocks_hero_slider\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_hero_slider_path_idx\` ON \`_pages_v_blocks_hero_slider\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_stats_wall_items\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_uuid\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_stats_wall\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_stats_wall_items_order_idx\` ON \`_pages_v_blocks_stats_wall_items\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_stats_wall_items_parent_id_idx\` ON \`_pages_v_blocks_stats_wall_items\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_stats_wall_items_locales\` (
    \`value\` text,
    \`unit\` text,
    \`label\` text,
    \`sublabel\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_stats_wall_items\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_stats_wall_items_locales_locale_parent_id_un\` ON \`_pages_v_blocks_stats_wall_items_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_stats_wall_items_locales_parent_id_idx\` ON \`_pages_v_blocks_stats_wall_items_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_stats_wall\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`style_variant\` text DEFAULT 'theme',
    \`_uuid\` text,
    \`block_name\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_stats_wall_order_idx\` ON \`_pages_v_blocks_stats_wall\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_stats_wall_parent_id_idx\` ON \`_pages_v_blocks_stats_wall\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_stats_wall_path_idx\` ON \`_pages_v_blocks_stats_wall\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_stats_wall_locales\` (
    \`eyebrow\` text,
    \`heading\` text,
    \`description\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_stats_wall\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_stats_wall_locales_locale_parent_id_unique\` ON \`_pages_v_blocks_stats_wall_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_stats_wall_locales_parent_id_idx\` ON \`_pages_v_blocks_stats_wall_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_data_analytics_capacity_bars\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`value\` numeric,
    \`_uuid\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_data_analytics\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_data_analytics_capacity_bars_order_idx\` ON \`_pages_v_blocks_data_analytics_capacity_bars\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_data_analytics_capacity_bars_parent_id_idx\` ON \`_pages_v_blocks_data_analytics_capacity_bars\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_data_analytics_capacity_bars_locales\` (
    \`label\` text,
    \`display_value\` text,
    \`tag\` text,
    \`note\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_data_analytics_capacity_bars\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_data_analytics_capacity_bars_locales_locale_\` ON \`_pages_v_blocks_data_analytics_capacity_bars_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_data_analytics_capacity_bars_locales_par_idx\` ON \`_pages_v_blocks_data_analytics_capacity_bars_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_data_analytics_radar_axes\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`score\` numeric,
    \`benchmark\` numeric,
    \`_uuid\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_data_analytics\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_data_analytics_radar_axes_order_idx\` ON \`_pages_v_blocks_data_analytics_radar_axes\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_data_analytics_radar_axes_parent_id_idx\` ON \`_pages_v_blocks_data_analytics_radar_axes\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_data_analytics_radar_axes_locales\` (
    \`axis\` text,
    \`actual_spec\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_data_analytics_radar_axes\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_data_analytics_radar_axes_locales_locale_par\` ON \`_pages_v_blocks_data_analytics_radar_axes_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_data_analytics_radar_axes_locales_parent_idx\` ON \`_pages_v_blocks_data_analytics_radar_axes_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_data_analytics\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_uuid\` text,
    \`block_name\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_data_analytics_order_idx\` ON \`_pages_v_blocks_data_analytics\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_data_analytics_parent_id_idx\` ON \`_pages_v_blocks_data_analytics\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_data_analytics_path_idx\` ON \`_pages_v_blocks_data_analytics\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_data_analytics_locales\` (
    \`eyebrow\` text,
    \`heading\` text,
    \`description\` text,
    \`bar_chart_title\` text,
    \`bar_chart_unit\` text,
    \`radar_title\` text,
    \`radar_primary_legend\` text,
    \`radar_benchmark_legend\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_data_analytics\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_data_analytics_locales_locale_parent_id_uniq\` ON \`_pages_v_blocks_data_analytics_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_data_analytics_locales_parent_id_idx\` ON \`_pages_v_blocks_data_analytics_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_industry_accordion_items\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`code\` text,
    \`image_id\` integer,
    \`image_url\` text,
    \`link_href\` text,
    \`_uuid\` text,
    FOREIGN KEY (\`image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_industry_accordion\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_industry_accordion_items_order_idx\` ON \`_pages_v_blocks_industry_accordion_items\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_industry_accordion_items_parent_id_idx\` ON \`_pages_v_blocks_industry_accordion_items\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_industry_accordion_items_image_idx\` ON \`_pages_v_blocks_industry_accordion_items\` (\`image_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_industry_accordion_items_locales\` (
    \`title\` text,
    \`subtitle\` text,
    \`description\` text,
    \`metrics\` text,
    \`link_label\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_industry_accordion_items\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_industry_accordion_items_locales_locale_pare\` ON \`_pages_v_blocks_industry_accordion_items_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_industry_accordion_items_locales_parent__idx\` ON \`_pages_v_blocks_industry_accordion_items_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_industry_accordion\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_uuid\` text,
    \`block_name\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_industry_accordion_order_idx\` ON \`_pages_v_blocks_industry_accordion\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_industry_accordion_parent_id_idx\` ON \`_pages_v_blocks_industry_accordion\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_industry_accordion_path_idx\` ON \`_pages_v_blocks_industry_accordion\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_industry_accordion_locales\` (
    \`eyebrow\` text,
    \`heading\` text,
    \`description\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_industry_accordion\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_industry_accordion_locales_locale_parent_id_\` ON \`_pages_v_blocks_industry_accordion_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_industry_accordion_locales_parent_id_idx\` ON \`_pages_v_blocks_industry_accordion_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_featured_products\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`max_items\` numeric DEFAULT 6,
    \`cta_href\` text DEFAULT '/products',
    \`_uuid\` text,
    \`block_name\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_featured_products_order_idx\` ON \`_pages_v_blocks_featured_products\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_featured_products_parent_id_idx\` ON \`_pages_v_blocks_featured_products\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_featured_products_path_idx\` ON \`_pages_v_blocks_featured_products\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_featured_products_locales\` (
    \`eyebrow\` text,
    \`heading\` text,
    \`description\` text,
    \`cta_label\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_featured_products\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_featured_products_locales_locale_parent_id_u\` ON \`_pages_v_blocks_featured_products_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_featured_products_locales_parent_id_idx\` ON \`_pages_v_blocks_featured_products_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_process_chain_steps\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`step_number\` text,
    \`_uuid\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_process_chain\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_process_chain_steps_order_idx\` ON \`_pages_v_blocks_process_chain_steps\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_process_chain_steps_parent_id_idx\` ON \`_pages_v_blocks_process_chain_steps\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_process_chain_steps_locales\` (
    \`title\` text,
    \`subtitle\` text,
    \`description\` text,
    \`key_output\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_process_chain_steps\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_process_chain_steps_locales_locale_parent_id\` ON \`_pages_v_blocks_process_chain_steps_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_process_chain_steps_locales_parent_id_idx\` ON \`_pages_v_blocks_process_chain_steps_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_process_chain\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_uuid\` text,
    \`block_name\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_process_chain_order_idx\` ON \`_pages_v_blocks_process_chain\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_process_chain_parent_id_idx\` ON \`_pages_v_blocks_process_chain\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_process_chain_path_idx\` ON \`_pages_v_blocks_process_chain\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_process_chain_locales\` (
    \`eyebrow\` text,
    \`heading\` text,
    \`description\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_process_chain\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_process_chain_locales_locale_parent_id_uniqu\` ON \`_pages_v_blocks_process_chain_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_process_chain_locales_parent_id_idx\` ON \`_pages_v_blocks_process_chain_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_rd_innovation_highlights\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_uuid\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_rd_innovation\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_rd_innovation_highlights_order_idx\` ON \`_pages_v_blocks_rd_innovation_highlights\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_rd_innovation_highlights_parent_id_idx\` ON \`_pages_v_blocks_rd_innovation_highlights\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_rd_innovation_highlights_locales\` (
    \`value\` text,
    \`label\` text,
    \`detail\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_rd_innovation_highlights\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_rd_innovation_highlights_locales_locale_pare\` ON \`_pages_v_blocks_rd_innovation_highlights_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_rd_innovation_highlights_locales_parent__idx\` ON \`_pages_v_blocks_rd_innovation_highlights_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_rd_innovation_capabilities\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_uuid\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_rd_innovation\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_rd_innovation_capabilities_order_idx\` ON \`_pages_v_blocks_rd_innovation_capabilities\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_rd_innovation_capabilities_parent_id_idx\` ON \`_pages_v_blocks_rd_innovation_capabilities\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_rd_innovation_capabilities_locales\` (
    \`title\` text,
    \`description\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_rd_innovation_capabilities\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_rd_innovation_capabilities_locales_locale_pa\` ON \`_pages_v_blocks_rd_innovation_capabilities_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_rd_innovation_capabilities_locales_paren_idx\` ON \`_pages_v_blocks_rd_innovation_capabilities_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_rd_innovation\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`image_id\` integer,
    \`image_url\` text,
    \`_uuid\` text,
    \`block_name\` text,
    FOREIGN KEY (\`image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_rd_innovation_order_idx\` ON \`_pages_v_blocks_rd_innovation\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_rd_innovation_parent_id_idx\` ON \`_pages_v_blocks_rd_innovation\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_rd_innovation_path_idx\` ON \`_pages_v_blocks_rd_innovation\` (\`_path\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_rd_innovation_image_idx\` ON \`_pages_v_blocks_rd_innovation\` (\`image_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_rd_innovation_locales\` (
    \`eyebrow\` text,
    \`heading\` text,
    \`description\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_rd_innovation\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_rd_innovation_locales_locale_parent_id_uniqu\` ON \`_pages_v_blocks_rd_innovation_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_rd_innovation_locales_parent_id_idx\` ON \`_pages_v_blocks_rd_innovation_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_timeline_milestones\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`year\` text,
    \`_uuid\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_timeline\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_timeline_milestones_order_idx\` ON \`_pages_v_blocks_timeline_milestones\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_timeline_milestones_parent_id_idx\` ON \`_pages_v_blocks_timeline_milestones\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_timeline_milestones_locales\` (
    \`title\` text,
    \`description\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_timeline_milestones\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_timeline_milestones_locales_locale_parent_id\` ON \`_pages_v_blocks_timeline_milestones_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_timeline_milestones_locales_parent_id_idx\` ON \`_pages_v_blocks_timeline_milestones_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_timeline\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_uuid\` text,
    \`block_name\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_timeline_order_idx\` ON \`_pages_v_blocks_timeline\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_timeline_parent_id_idx\` ON \`_pages_v_blocks_timeline\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_timeline_path_idx\` ON \`_pages_v_blocks_timeline\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_timeline_locales\` (
    \`eyebrow\` text,
    \`heading\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_timeline\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_timeline_locales_locale_parent_id_unique\` ON \`_pages_v_blocks_timeline_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_timeline_locales_parent_id_idx\` ON \`_pages_v_blocks_timeline_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_honors_items\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`code\` text,
    \`year\` text,
    \`_uuid\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_honors\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_honors_items_order_idx\` ON \`_pages_v_blocks_honors_items\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_honors_items_parent_id_idx\` ON \`_pages_v_blocks_honors_items\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_honors_items_locales\` (
    \`title\` text,
    \`category\` text,
    \`issuer\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_honors_items\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_honors_items_locales_locale_parent_id_unique\` ON \`_pages_v_blocks_honors_items_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_honors_items_locales_parent_id_idx\` ON \`_pages_v_blocks_honors_items_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_honors\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_uuid\` text,
    \`block_name\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_honors_order_idx\` ON \`_pages_v_blocks_honors\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_honors_parent_id_idx\` ON \`_pages_v_blocks_honors\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_honors_path_idx\` ON \`_pages_v_blocks_honors\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_honors_locales\` (
    \`eyebrow\` text,
    \`heading\` text,
    \`description\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_honors\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_honors_locales_locale_parent_id_unique\` ON \`_pages_v_blocks_honors_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_honors_locales_parent_id_idx\` ON \`_pages_v_blocks_honors_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_editorial_split_bullets\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_uuid\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_editorial_split\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_editorial_split_bullets_order_idx\` ON \`_pages_v_blocks_editorial_split_bullets\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_editorial_split_bullets_parent_id_idx\` ON \`_pages_v_blocks_editorial_split_bullets\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_editorial_split_bullets_locales\` (
    \`text\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_editorial_split_bullets\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_editorial_split_bullets_locales_locale_paren\` ON \`_pages_v_blocks_editorial_split_bullets_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_editorial_split_bullets_locales_parent_i_idx\` ON \`_pages_v_blocks_editorial_split_bullets_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_editorial_split\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`image_position\` text DEFAULT 'right',
    \`image_id\` integer,
    \`image_url\` text,
    \`cta_href\` text,
    \`_uuid\` text,
    \`block_name\` text,
    FOREIGN KEY (\`image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_editorial_split_order_idx\` ON \`_pages_v_blocks_editorial_split\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_editorial_split_parent_id_idx\` ON \`_pages_v_blocks_editorial_split\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_editorial_split_path_idx\` ON \`_pages_v_blocks_editorial_split\` (\`_path\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_editorial_split_image_idx\` ON \`_pages_v_blocks_editorial_split\` (\`image_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_editorial_split_locales\` (
    \`eyebrow\` text,
    \`heading\` text,
    \`body\` text,
    \`cta_label\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_editorial_split\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_editorial_split_locales_locale_parent_id_uni\` ON \`_pages_v_blocks_editorial_split_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_editorial_split_locales_parent_id_idx\` ON \`_pages_v_blocks_editorial_split_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_cta_banner\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`image_id\` integer,
    \`image_url\` text,
    \`primary_href\` text,
    \`secondary_href\` text,
    \`_uuid\` text,
    \`block_name\` text,
    FOREIGN KEY (\`image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_cta_banner_order_idx\` ON \`_pages_v_blocks_cta_banner\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_cta_banner_parent_id_idx\` ON \`_pages_v_blocks_cta_banner\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_cta_banner_path_idx\` ON \`_pages_v_blocks_cta_banner\` (\`_path\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_cta_banner_image_idx\` ON \`_pages_v_blocks_cta_banner\` (\`image_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_cta_banner_locales\` (
    \`eyebrow\` text,
    \`heading\` text,
    \`description\` text,
    \`primary_label\` text,
    \`secondary_label\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_cta_banner\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_cta_banner_locales_locale_parent_id_unique\` ON \`_pages_v_blocks_cta_banner_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_cta_banner_locales_parent_id_idx\` ON \`_pages_v_blocks_cta_banner_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_global_footprint_locations\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`code\` text,
    \`node_type\` text DEFAULT 'base',
    \`coord_x\` numeric DEFAULT 58,
    \`coord_y\` numeric DEFAULT 34,
    \`phone\` text,
    \`_uuid\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_global_footprint\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_global_footprint_locations_order_idx\` ON \`_pages_v_blocks_global_footprint_locations\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_global_footprint_locations_parent_id_idx\` ON \`_pages_v_blocks_global_footprint_locations\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_global_footprint_locations_locales\` (
    \`name\` text,
    \`region\` text,
    \`capacity_tag\` text,
    \`description\` text,
    \`address\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_global_footprint_locations\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_global_footprint_locations_locales_locale_pa\` ON \`_pages_v_blocks_global_footprint_locations_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_global_footprint_locations_locales_paren_idx\` ON \`_pages_v_blocks_global_footprint_locations_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_global_footprint\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_uuid\` text,
    \`block_name\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_global_footprint_order_idx\` ON \`_pages_v_blocks_global_footprint\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_global_footprint_parent_id_idx\` ON \`_pages_v_blocks_global_footprint\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_global_footprint_path_idx\` ON \`_pages_v_blocks_global_footprint\` (\`_path\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_global_footprint_locales\` (
    \`eyebrow\` text,
    \`heading\` text,
    \`description\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_global_footprint\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_global_footprint_locales_locale_parent_id_un\` ON \`_pages_v_blocks_global_footprint_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_global_footprint_locales_parent_id_idx\` ON \`_pages_v_blocks_global_footprint_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_embedded_form\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`_path\` text NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`form_id\` integer,
    \`_uuid\` text,
    \`block_name\` text,
    FOREIGN KEY (\`form_id\`) REFERENCES \`custom_forms\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_embedded_form_order_idx\` ON \`_pages_v_blocks_embedded_form\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_embedded_form_parent_id_idx\` ON \`_pages_v_blocks_embedded_form\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_embedded_form_path_idx\` ON \`_pages_v_blocks_embedded_form\` (\`_path\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_embedded_form_form_idx\` ON \`_pages_v_blocks_embedded_form\` (\`form_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_blocks_embedded_form_locales\` (
    \`eyebrow\` text,
    \`heading\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v_blocks_embedded_form\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_blocks_embedded_form_locales_locale_parent_id_uniqu\` ON \`_pages_v_blocks_embedded_form_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_blocks_embedded_form_locales_parent_id_idx\` ON \`_pages_v_blocks_embedded_form_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`parent_id\` integer,
    \`version_site_id\` integer,
    \`version_slug\` text,
    \`version_is_home\` integer DEFAULT false,
    \`version_page_hero_image_url\` text,
    \`version_seo_og_image_id\` integer,
    \`version_seo_og_image_url\` text,
    \`version_updated_at\` text,
    \`version_created_at\` text,
    \`version__status\` text DEFAULT 'draft',
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`snapshot\` integer,
    \`published_locale\` text,
    \`latest\` integer,
    FOREIGN KEY (\`parent_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`version_site_id\`) REFERENCES \`sites\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`version_seo_og_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`_pages_v_parent_idx\` ON \`_pages_v\` (\`parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_version_version_site_idx\` ON \`_pages_v\` (\`version_site_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_version_seo_version_seo_og_image_idx\` ON \`_pages_v\` (\`version_seo_og_image_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_version_version_updated_at_idx\` ON \`_pages_v\` (\`version_updated_at\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_version_version_created_at_idx\` ON \`_pages_v\` (\`version_created_at\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_version_version__status_idx\` ON \`_pages_v\` (\`version__status\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_created_at_idx\` ON \`_pages_v\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_updated_at_idx\` ON \`_pages_v\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_snapshot_idx\` ON \`_pages_v\` (\`snapshot\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_published_locale_idx\` ON \`_pages_v\` (\`published_locale\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_latest_idx\` ON \`_pages_v\` (\`latest\`);`)
  await db.run(sql`CREATE TABLE \`_pages_v_locales\` (
    \`version_title\` text,
    \`version_page_hero_eyebrow\` text,
    \`version_page_hero_summary\` text,
    \`version_seo_meta_title\` text,
    \`version_seo_meta_description\` text,
    \`version_seo_meta_keywords\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_pages_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_pages_v_locales_locale_parent_id_unique\` ON \`_pages_v_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_pages_v_locales_parent_id_idx\` ON \`_pages_v_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`product_categories\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`site_id\` integer NOT NULL,
    \`slug\` text NOT NULL,
    \`sort_order\` numeric DEFAULT 10,
    \`code\` text,
    \`image_url\` text,
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    FOREIGN KEY (\`site_id\`) REFERENCES \`sites\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`product_categories_site_idx\` ON \`product_categories\` (\`site_id\`);`)
  await db.run(sql`CREATE INDEX \`product_categories_updated_at_idx\` ON \`product_categories\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`product_categories_created_at_idx\` ON \`product_categories\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`product_categories_locales\` (
    \`name\` text NOT NULL,
    \`description\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`product_categories\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`product_categories_locales_locale_parent_id_unique\` ON \`product_categories_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`product_categories_locales_parent_id_idx\` ON \`product_categories_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`products_applications\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`products_applications_order_idx\` ON \`products_applications\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`products_applications_parent_id_idx\` ON \`products_applications\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`products_applications_locales\` (
    \`label\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`products_applications\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`products_applications_locales_locale_parent_id_unique\` ON \`products_applications_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`products_applications_locales_parent_id_idx\` ON \`products_applications_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`products_highlights\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`products_highlights_order_idx\` ON \`products_highlights\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`products_highlights_parent_id_idx\` ON \`products_highlights\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`products_highlights_locales\` (
    \`title\` text,
    \`detail\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`products_highlights\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`products_highlights_locales_locale_parent_id_unique\` ON \`products_highlights_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`products_highlights_locales_parent_id_idx\` ON \`products_highlights_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`products_grades\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`grade_code\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`products_grades_order_idx\` ON \`products_grades\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`products_grades_parent_id_idx\` ON \`products_grades\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`products_grades_locales\` (
    \`grade_tag\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`products_grades\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`products_grades_locales_locale_parent_id_unique\` ON \`products_grades_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`products_grades_locales_parent_id_idx\` ON \`products_grades_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`products_spec_matrix_grade_values\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` text NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`value\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`products_spec_matrix\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`products_spec_matrix_grade_values_order_idx\` ON \`products_spec_matrix_grade_values\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`products_spec_matrix_grade_values_parent_id_idx\` ON \`products_spec_matrix_grade_values\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`products_spec_matrix\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`unit\` text,
    \`method\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`products_spec_matrix_order_idx\` ON \`products_spec_matrix\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`products_spec_matrix_parent_id_idx\` ON \`products_spec_matrix\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`products_spec_matrix_locales\` (
    \`indicator\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`products_spec_matrix\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`products_spec_matrix_locales_locale_parent_id_unique\` ON \`products_spec_matrix_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`products_spec_matrix_locales_parent_id_idx\` ON \`products_spec_matrix_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`products\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`site_id\` integer,
    \`category_id\` integer,
    \`series_code\` text,
    \`slug\` text,
    \`featured\` integer DEFAULT true,
    \`image_id\` integer,
    \`image_url\` text,
    \`tds_version\` text DEFAULT 'Rev 2026.1',
    \`sds_available\` integer DEFAULT true,
    \`tds_file_id\` integer,
    \`seo_og_image_id\` integer,
    \`seo_og_image_url\` text,
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`_status\` text DEFAULT 'draft',
    FOREIGN KEY (\`site_id\`) REFERENCES \`sites\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`category_id\`) REFERENCES \`product_categories\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`tds_file_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`seo_og_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`products_site_idx\` ON \`products\` (\`site_id\`);`)
  await db.run(sql`CREATE INDEX \`products_category_idx\` ON \`products\` (\`category_id\`);`)
  await db.run(sql`CREATE INDEX \`products_image_idx\` ON \`products\` (\`image_id\`);`)
  await db.run(sql`CREATE INDEX \`products_tds_file_idx\` ON \`products\` (\`tds_file_id\`);`)
  await db.run(sql`CREATE INDEX \`products_seo_seo_og_image_idx\` ON \`products\` (\`seo_og_image_id\`);`)
  await db.run(sql`CREATE INDEX \`products_updated_at_idx\` ON \`products\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`products_created_at_idx\` ON \`products\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`products__status_idx\` ON \`products\` (\`_status\`);`)
  await db.run(sql`CREATE TABLE \`products_locales\` (
    \`name\` text,
    \`subtitle\` text,
    \`summary\` text,
    \`standard_code\` text,
    \`packaging\` text,
    \`tds_title\` text,
    \`seo_meta_title\` text,
    \`seo_meta_description\` text,
    \`seo_meta_keywords\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`products_locales_locale_parent_id_unique\` ON \`products_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`products_locales_parent_id_idx\` ON \`products_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_products_v_version_applications\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_uuid\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_products_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_products_v_version_applications_order_idx\` ON \`_products_v_version_applications\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_applications_parent_id_idx\` ON \`_products_v_version_applications\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_products_v_version_applications_locales\` (
    \`label\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_products_v_version_applications\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_products_v_version_applications_locales_locale_parent_id_un\` ON \`_products_v_version_applications_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_applications_locales_parent_id_idx\` ON \`_products_v_version_applications_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_products_v_version_highlights\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_uuid\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_products_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_products_v_version_highlights_order_idx\` ON \`_products_v_version_highlights\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_highlights_parent_id_idx\` ON \`_products_v_version_highlights\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_products_v_version_highlights_locales\` (
    \`title\` text,
    \`detail\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_products_v_version_highlights\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_products_v_version_highlights_locales_locale_parent_id_uniq\` ON \`_products_v_version_highlights_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_highlights_locales_parent_id_idx\` ON \`_products_v_version_highlights_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_products_v_version_grades\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`grade_code\` text,
    \`_uuid\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_products_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_products_v_version_grades_order_idx\` ON \`_products_v_version_grades\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_grades_parent_id_idx\` ON \`_products_v_version_grades\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_products_v_version_grades_locales\` (
    \`grade_tag\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_products_v_version_grades\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_products_v_version_grades_locales_locale_parent_id_unique\` ON \`_products_v_version_grades_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_grades_locales_parent_id_idx\` ON \`_products_v_version_grades_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_products_v_version_spec_matrix_grade_values\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`value\` text,
    \`_uuid\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_products_v_version_spec_matrix\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_products_v_version_spec_matrix_grade_values_order_idx\` ON \`_products_v_version_spec_matrix_grade_values\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_spec_matrix_grade_values_parent_id_idx\` ON \`_products_v_version_spec_matrix_grade_values\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_products_v_version_spec_matrix\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`unit\` text,
    \`method\` text,
    \`_uuid\` text,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_products_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_products_v_version_spec_matrix_order_idx\` ON \`_products_v_version_spec_matrix\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_spec_matrix_parent_id_idx\` ON \`_products_v_version_spec_matrix\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_products_v_version_spec_matrix_locales\` (
    \`indicator\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_products_v_version_spec_matrix\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_products_v_version_spec_matrix_locales_locale_parent_id_uni\` ON \`_products_v_version_spec_matrix_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_spec_matrix_locales_parent_id_idx\` ON \`_products_v_version_spec_matrix_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_products_v\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`parent_id\` integer,
    \`version_site_id\` integer,
    \`version_category_id\` integer,
    \`version_series_code\` text,
    \`version_slug\` text,
    \`version_featured\` integer DEFAULT true,
    \`version_image_id\` integer,
    \`version_image_url\` text,
    \`version_tds_version\` text DEFAULT 'Rev 2026.1',
    \`version_sds_available\` integer DEFAULT true,
    \`version_tds_file_id\` integer,
    \`version_seo_og_image_id\` integer,
    \`version_seo_og_image_url\` text,
    \`version_updated_at\` text,
    \`version_created_at\` text,
    \`version__status\` text DEFAULT 'draft',
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`snapshot\` integer,
    \`published_locale\` text,
    \`latest\` integer,
    FOREIGN KEY (\`parent_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`version_site_id\`) REFERENCES \`sites\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`version_category_id\`) REFERENCES \`product_categories\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`version_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`version_tds_file_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`version_seo_og_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`_products_v_parent_idx\` ON \`_products_v\` (\`parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_version_site_idx\` ON \`_products_v\` (\`version_site_id\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_version_category_idx\` ON \`_products_v\` (\`version_category_id\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_version_image_idx\` ON \`_products_v\` (\`version_image_id\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_version_tds_file_idx\` ON \`_products_v\` (\`version_tds_file_id\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_seo_version_seo_og_image_idx\` ON \`_products_v\` (\`version_seo_og_image_id\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_version_updated_at_idx\` ON \`_products_v\` (\`version_updated_at\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_version_created_at_idx\` ON \`_products_v\` (\`version_created_at\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_version_version__status_idx\` ON \`_products_v\` (\`version__status\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_created_at_idx\` ON \`_products_v\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_updated_at_idx\` ON \`_products_v\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_snapshot_idx\` ON \`_products_v\` (\`snapshot\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_published_locale_idx\` ON \`_products_v\` (\`published_locale\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_latest_idx\` ON \`_products_v\` (\`latest\`);`)
  await db.run(sql`CREATE TABLE \`_products_v_locales\` (
    \`version_name\` text,
    \`version_subtitle\` text,
    \`version_summary\` text,
    \`version_standard_code\` text,
    \`version_packaging\` text,
    \`version_tds_title\` text,
    \`version_seo_meta_title\` text,
    \`version_seo_meta_description\` text,
    \`version_seo_meta_keywords\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_products_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_products_v_locales_locale_parent_id_unique\` ON \`_products_v_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_products_v_locales_parent_id_idx\` ON \`_products_v_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`prices\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`site_id\` integer NOT NULL,
    \`product_id\` integer,
    \`price\` numeric NOT NULL,
    \`currency\` text DEFAULT 'CNY' NOT NULL,
    \`quoted_at\` text NOT NULL,
    \`valid_until\` text NOT NULL,
    \`archived\` integer DEFAULT false,
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    FOREIGN KEY (\`site_id\`) REFERENCES \`sites\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`product_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`prices_site_idx\` ON \`prices\` (\`site_id\`);`)
  await db.run(sql`CREATE INDEX \`prices_product_idx\` ON \`prices\` (\`product_id\`);`)
  await db.run(sql`CREATE INDEX \`prices_updated_at_idx\` ON \`prices\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`prices_created_at_idx\` ON \`prices\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`prices_locales\` (
    \`grade_name\` text NOT NULL,
    \`unit\` text DEFAULT '吨',
    \`trade_term\` text,
    \`note\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`prices\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`prices_locales_locale_parent_id_unique\` ON \`prices_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`prices_locales_parent_id_idx\` ON \`prices_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`posts_attachments\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`file_id\` integer,
    \`external_url\` text,
    FOREIGN KEY (\`file_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`posts\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`posts_attachments_order_idx\` ON \`posts_attachments\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`posts_attachments_parent_id_idx\` ON \`posts_attachments\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`posts_attachments_file_idx\` ON \`posts_attachments\` (\`file_id\`);`)
  await db.run(sql`CREATE TABLE \`posts_attachments_locales\` (
    \`title\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`posts_attachments\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`posts_attachments_locales_locale_parent_id_unique\` ON \`posts_attachments_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`posts_attachments_locales_parent_id_idx\` ON \`posts_attachments_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`posts\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`site_id\` integer,
    \`category\` text DEFAULT 'company_news',
    \`published_at\` text,
    \`slug\` text,
    \`cover_image_id\` integer,
    \`cover_image_url\` text,
    \`notice_code\` text,
    \`deadline\` text,
    \`procurement_stage\` text,
    \`related_post_id\` integer,
    \`seo_og_image_id\` integer,
    \`seo_og_image_url\` text,
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`_status\` text DEFAULT 'draft',
    FOREIGN KEY (\`site_id\`) REFERENCES \`sites\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`cover_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`related_post_id\`) REFERENCES \`posts\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`seo_og_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`posts_site_idx\` ON \`posts\` (\`site_id\`);`)
  await db.run(sql`CREATE INDEX \`posts_cover_image_idx\` ON \`posts\` (\`cover_image_id\`);`)
  await db.run(sql`CREATE INDEX \`posts_related_post_idx\` ON \`posts\` (\`related_post_id\`);`)
  await db.run(sql`CREATE INDEX \`posts_seo_seo_og_image_idx\` ON \`posts\` (\`seo_og_image_id\`);`)
  await db.run(sql`CREATE INDEX \`posts_updated_at_idx\` ON \`posts\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`posts_created_at_idx\` ON \`posts\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`posts__status_idx\` ON \`posts\` (\`_status\`);`)
  await db.run(sql`CREATE TABLE \`posts_locales\` (
    \`title\` text,
    \`summary\` text,
    \`content\` text,
    \`seo_meta_title\` text,
    \`seo_meta_description\` text,
    \`seo_meta_keywords\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`posts\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`posts_locales_locale_parent_id_unique\` ON \`posts_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`posts_locales_parent_id_idx\` ON \`posts_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_posts_v_version_attachments\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`file_id\` integer,
    \`external_url\` text,
    \`_uuid\` text,
    FOREIGN KEY (\`file_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_posts_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`_posts_v_version_attachments_order_idx\` ON \`_posts_v_version_attachments\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`_posts_v_version_attachments_parent_id_idx\` ON \`_posts_v_version_attachments\` (\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_posts_v_version_attachments_file_idx\` ON \`_posts_v_version_attachments\` (\`file_id\`);`)
  await db.run(sql`CREATE TABLE \`_posts_v_version_attachments_locales\` (
    \`title\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_posts_v_version_attachments\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_posts_v_version_attachments_locales_locale_parent_id_unique\` ON \`_posts_v_version_attachments_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_posts_v_version_attachments_locales_parent_id_idx\` ON \`_posts_v_version_attachments_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`_posts_v\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`parent_id\` integer,
    \`version_site_id\` integer,
    \`version_category\` text DEFAULT 'company_news',
    \`version_published_at\` text,
    \`version_slug\` text,
    \`version_cover_image_id\` integer,
    \`version_cover_image_url\` text,
    \`version_notice_code\` text,
    \`version_deadline\` text,
    \`version_procurement_stage\` text,
    \`version_related_post_id\` integer,
    \`version_seo_og_image_id\` integer,
    \`version_seo_og_image_url\` text,
    \`version_updated_at\` text,
    \`version_created_at\` text,
    \`version__status\` text DEFAULT 'draft',
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`snapshot\` integer,
    \`published_locale\` text,
    \`latest\` integer,
    FOREIGN KEY (\`parent_id\`) REFERENCES \`posts\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`version_site_id\`) REFERENCES \`sites\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`version_cover_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`version_related_post_id\`) REFERENCES \`posts\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`version_seo_og_image_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`_posts_v_parent_idx\` ON \`_posts_v\` (\`parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_posts_v_version_version_site_idx\` ON \`_posts_v\` (\`version_site_id\`);`)
  await db.run(sql`CREATE INDEX \`_posts_v_version_version_cover_image_idx\` ON \`_posts_v\` (\`version_cover_image_id\`);`)
  await db.run(sql`CREATE INDEX \`_posts_v_version_version_related_post_idx\` ON \`_posts_v\` (\`version_related_post_id\`);`)
  await db.run(sql`CREATE INDEX \`_posts_v_version_seo_version_seo_og_image_idx\` ON \`_posts_v\` (\`version_seo_og_image_id\`);`)
  await db.run(sql`CREATE INDEX \`_posts_v_version_version_updated_at_idx\` ON \`_posts_v\` (\`version_updated_at\`);`)
  await db.run(sql`CREATE INDEX \`_posts_v_version_version_created_at_idx\` ON \`_posts_v\` (\`version_created_at\`);`)
  await db.run(sql`CREATE INDEX \`_posts_v_version_version__status_idx\` ON \`_posts_v\` (\`version__status\`);`)
  await db.run(sql`CREATE INDEX \`_posts_v_created_at_idx\` ON \`_posts_v\` (\`created_at\`);`)
  await db.run(sql`CREATE INDEX \`_posts_v_updated_at_idx\` ON \`_posts_v\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`_posts_v_snapshot_idx\` ON \`_posts_v\` (\`snapshot\`);`)
  await db.run(sql`CREATE INDEX \`_posts_v_published_locale_idx\` ON \`_posts_v\` (\`published_locale\`);`)
  await db.run(sql`CREATE INDEX \`_posts_v_latest_idx\` ON \`_posts_v\` (\`latest\`);`)
  await db.run(sql`CREATE TABLE \`_posts_v_locales\` (
    \`version_title\` text,
    \`version_summary\` text,
    \`version_content\` text,
    \`version_seo_meta_title\` text,
    \`version_seo_meta_description\` text,
    \`version_seo_meta_keywords\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`_posts_v\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`_posts_v_locales_locale_parent_id_unique\` ON \`_posts_v_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`_posts_v_locales_parent_id_idx\` ON \`_posts_v_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`jobs\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`site_id\` integer NOT NULL,
    \`job_code\` text,
    \`employment_type\` text DEFAULT 'fulltime',
    \`deadline\` text NOT NULL,
    \`status\` text DEFAULT 'open',
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    FOREIGN KEY (\`site_id\`) REFERENCES \`sites\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`jobs_site_idx\` ON \`jobs\` (\`site_id\`);`)
  await db.run(sql`CREATE INDEX \`jobs_updated_at_idx\` ON \`jobs\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`jobs_created_at_idx\` ON \`jobs\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`jobs_locales\` (
    \`title\` text NOT NULL,
    \`department\` text NOT NULL,
    \`location\` text NOT NULL,
    \`salary_range\` text,
    \`education\` text,
    \`experience\` text,
    \`responsibilities\` text NOT NULL,
    \`requirements\` text NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`jobs\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`jobs_locales_locale_parent_id_unique\` ON \`jobs_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`jobs_locales_parent_id_idx\` ON \`jobs_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`inquiries\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`receipt_no\` text NOT NULL,
    \`site_id\` integer NOT NULL,
    \`category\` text DEFAULT 'inquiry' NOT NULL,
    \`status\` text DEFAULT 'new' NOT NULL,
    \`contact_name\` text NOT NULL,
    \`company_name\` text,
    \`phone\` text NOT NULL,
    \`email\` text,
    \`product_interest\` text,
    \`quantity_or_budget\` text,
    \`source_page\` text,
    \`message\` text NOT NULL,
    \`attachment_id\` integer,
    \`attachment_note\` text,
    \`is_anonymous\` integer DEFAULT false,
    \`public_reply\` text,
    \`internal_notes\` text,
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    FOREIGN KEY (\`site_id\`) REFERENCES \`sites\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`attachment_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`inquiries_receipt_no_idx\` ON \`inquiries\` (\`receipt_no\`);`)
  await db.run(sql`CREATE INDEX \`inquiries_site_idx\` ON \`inquiries\` (\`site_id\`);`)
  await db.run(sql`CREATE INDEX \`inquiries_attachment_idx\` ON \`inquiries\` (\`attachment_id\`);`)
  await db.run(sql`CREATE INDEX \`inquiries_updated_at_idx\` ON \`inquiries\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`inquiries_created_at_idx\` ON \`inquiries\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`documents\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`site_id\` integer NOT NULL,
    \`category\` text DEFAULT 'tds' NOT NULL,
    \`doc_code\` text NOT NULL,
    \`version\` text DEFAULT 'Rev 2026.1',
    \`file_id\` integer,
    \`language_tag\` text DEFAULT 'zh-en',
    \`file_size_label\` text DEFAULT 'PDF · 1.2 MB',
    \`download_count\` numeric DEFAULT 0,
    \`published_at\` text,
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    FOREIGN KEY (\`site_id\`) REFERENCES \`sites\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`file_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`documents_site_idx\` ON \`documents\` (\`site_id\`);`)
  await db.run(sql`CREATE INDEX \`documents_file_idx\` ON \`documents\` (\`file_id\`);`)
  await db.run(sql`CREATE INDEX \`documents_updated_at_idx\` ON \`documents\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`documents_created_at_idx\` ON \`documents\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`documents_locales\` (
    \`title\` text NOT NULL,
    \`summary\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`documents\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`documents_locales_locale_parent_id_unique\` ON \`documents_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`documents_locales_parent_id_idx\` ON \`documents_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`certificates\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`site_id\` integer NOT NULL,
    \`category\` text DEFAULT 'system' NOT NULL,
    \`cert_code\` text NOT NULL,
    \`issued_at\` text,
    \`valid_until\` text,
    \`hide_when_expired\` integer DEFAULT true,
    \`sort_order\` numeric DEFAULT 10,
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    FOREIGN KEY (\`site_id\`) REFERENCES \`sites\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`certificates_site_idx\` ON \`certificates\` (\`site_id\`);`)
  await db.run(sql`CREATE INDEX \`certificates_updated_at_idx\` ON \`certificates\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`certificates_created_at_idx\` ON \`certificates\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`certificates_locales\` (
    \`title\` text NOT NULL,
    \`issuer\` text NOT NULL,
    \`scope\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`certificates\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`certificates_locales_locale_parent_id_unique\` ON \`certificates_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`certificates_locales_parent_id_idx\` ON \`certificates_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`suppliers\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`receipt_no\` text NOT NULL,
    \`site_id\` integer NOT NULL,
    \`status\` text DEFAULT 'pending' NOT NULL,
    \`company_name\` text NOT NULL,
    \`credit_code\` text NOT NULL,
    \`supply_category\` text DEFAULT 'raw_material' NOT NULL,
    \`contact_name\` text NOT NULL,
    \`phone\` text NOT NULL,
    \`email\` text,
    \`qualifications\` text NOT NULL,
    \`review_note\` text,
    \`internal_notes\` text,
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    FOREIGN KEY (\`site_id\`) REFERENCES \`sites\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`suppliers_receipt_no_idx\` ON \`suppliers\` (\`receipt_no\`);`)
  await db.run(sql`CREATE INDEX \`suppliers_site_idx\` ON \`suppliers\` (\`site_id\`);`)
  await db.run(sql`CREATE INDEX \`suppliers_updated_at_idx\` ON \`suppliers\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`suppliers_created_at_idx\` ON \`suppliers\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`faqs\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`site_id\` integer NOT NULL,
    \`category\` text DEFAULT 'product' NOT NULL,
    \`sort_order\` numeric DEFAULT 10,
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    FOREIGN KEY (\`site_id\`) REFERENCES \`sites\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`faqs_site_idx\` ON \`faqs\` (\`site_id\`);`)
  await db.run(sql`CREATE INDEX \`faqs_updated_at_idx\` ON \`faqs\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`faqs_created_at_idx\` ON \`faqs\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`faqs_locales\` (
    \`question\` text NOT NULL,
    \`answer\` text NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`faqs\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`faqs_locales_locale_parent_id_unique\` ON \`faqs_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`faqs_locales_parent_id_idx\` ON \`faqs_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`custom_forms_fields\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`name\` text NOT NULL,
    \`field_type\` text DEFAULT 'text' NOT NULL,
    \`required\` integer DEFAULT true,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`custom_forms\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`custom_forms_fields_order_idx\` ON \`custom_forms_fields\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`custom_forms_fields_parent_id_idx\` ON \`custom_forms_fields\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`custom_forms_fields_locales\` (
    \`label\` text NOT NULL,
    \`placeholder\` text,
    \`options_text\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`custom_forms_fields\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`custom_forms_fields_locales_locale_parent_id_unique\` ON \`custom_forms_fields_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`custom_forms_fields_locales_parent_id_idx\` ON \`custom_forms_fields_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`custom_forms\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`site_id\` integer NOT NULL,
    \`slug\` text NOT NULL,
    \`active\` integer DEFAULT true,
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    FOREIGN KEY (\`site_id\`) REFERENCES \`sites\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`custom_forms_site_idx\` ON \`custom_forms\` (\`site_id\`);`)
  await db.run(sql`CREATE INDEX \`custom_forms_updated_at_idx\` ON \`custom_forms\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`custom_forms_created_at_idx\` ON \`custom_forms\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`custom_forms_locales\` (
    \`title\` text NOT NULL,
    \`description\` text,
    \`submit_label\` text DEFAULT '提交登记并获取回执号',
    \`success_message\` text DEFAULT '您的登记信息已成功提交，我们将尽快安排专员与您联系。',
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`custom_forms\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`custom_forms_locales_locale_parent_id_unique\` ON \`custom_forms_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`custom_forms_locales_parent_id_idx\` ON \`custom_forms_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`form_submissions\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`receipt_no\` text NOT NULL,
    \`site_id\` integer NOT NULL,
    \`form_id\` integer NOT NULL,
    \`status\` text DEFAULT 'new',
    \`contact_phone\` text,
    \`submission_data\` text NOT NULL,
    \`public_reply\` text,
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    FOREIGN KEY (\`site_id\`) REFERENCES \`sites\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`form_id\`) REFERENCES \`custom_forms\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`form_submissions_receipt_no_idx\` ON \`form_submissions\` (\`receipt_no\`);`)
  await db.run(sql`CREATE INDEX \`form_submissions_site_idx\` ON \`form_submissions\` (\`site_id\`);`)
  await db.run(sql`CREATE INDEX \`form_submissions_form_idx\` ON \`form_submissions\` (\`form_id\`);`)
  await db.run(sql`CREATE INDEX \`form_submissions_updated_at_idx\` ON \`form_submissions\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`form_submissions_created_at_idx\` ON \`form_submissions\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`ir_reports\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`site_id\` integer NOT NULL,
    \`category\` text DEFAULT 'periodic' NOT NULL,
    \`report_code\` text NOT NULL,
    \`published_at\` text NOT NULL,
    \`exchange_tag\` text,
    \`file_id\` integer,
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    FOREIGN KEY (\`site_id\`) REFERENCES \`sites\`(\`id\`) ON UPDATE no action ON DELETE set null,
    FOREIGN KEY (\`file_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`ir_reports_site_idx\` ON \`ir_reports\` (\`site_id\`);`)
  await db.run(sql`CREATE INDEX \`ir_reports_file_idx\` ON \`ir_reports\` (\`file_id\`);`)
  await db.run(sql`CREATE INDEX \`ir_reports_updated_at_idx\` ON \`ir_reports\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`ir_reports_created_at_idx\` ON \`ir_reports\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`ir_reports_locales\` (
    \`title\` text NOT NULL,
    \`summary\` text,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`ir_reports\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`ir_reports_locales_locale_parent_id_unique\` ON \`ir_reports_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`ir_reports_locales_parent_id_idx\` ON \`ir_reports_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`redirects\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`site_id\` integer NOT NULL,
    \`from\` text NOT NULL,
    \`to\` text NOT NULL,
    \`status_code\` text DEFAULT '301',
    \`active\` integer DEFAULT true,
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    FOREIGN KEY (\`site_id\`) REFERENCES \`sites\`(\`id\`) ON UPDATE no action ON DELETE set null
  );
  `)
  await db.run(sql`CREATE INDEX \`redirects_site_idx\` ON \`redirects\` (\`site_id\`);`)
  await db.run(sql`CREATE INDEX \`redirects_updated_at_idx\` ON \`redirects\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`redirects_created_at_idx\` ON \`redirects\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`media\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`category\` text DEFAULT 'photo',
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`url\` text,
    \`thumbnail_u_r_l\` text,
    \`filename\` text,
    \`mime_type\` text,
    \`filesize\` numeric,
    \`width\` numeric,
    \`height\` numeric,
    \`focal_x\` numeric,
    \`focal_y\` numeric
  );
  `)
  await db.run(sql`CREATE INDEX \`media_updated_at_idx\` ON \`media\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`media_created_at_idx\` ON \`media\` (\`created_at\`);`)
  await db.run(sql`CREATE UNIQUE INDEX \`media_filename_idx\` ON \`media\` (\`filename\`);`)
  await db.run(sql`CREATE TABLE \`media_locales\` (
    \`alt\` text NOT NULL,
    \`id\` integer PRIMARY KEY NOT NULL,
    \`_locale\` text NOT NULL,
    \`_parent_id\` integer NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`media_locales_locale_parent_id_unique\` ON \`media_locales\` (\`_locale\`,\`_parent_id\`);`)
  await db.run(sql`CREATE INDEX \`media_locales_parent_id_idx\` ON \`media_locales\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`users_sessions\` (
    \`_order\` integer NOT NULL,
    \`_parent_id\` integer NOT NULL,
    \`id\` text PRIMARY KEY NOT NULL,
    \`created_at\` text,
    \`expires_at\` text NOT NULL,
    FOREIGN KEY (\`_parent_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`users_sessions_order_idx\` ON \`users_sessions\` (\`_order\`);`)
  await db.run(sql`CREATE INDEX \`users_sessions_parent_id_idx\` ON \`users_sessions\` (\`_parent_id\`);`)
  await db.run(sql`CREATE TABLE \`users\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`display_name\` text NOT NULL,
    \`role\` text DEFAULT 'site_editor' NOT NULL,
    \`department\` text,
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`email\` text NOT NULL,
    \`reset_password_token\` text,
    \`reset_password_expiration\` text,
    \`salt\` text,
    \`hash\` text,
    \`reset_password_requested_at\` text,
    \`login_attempts\` numeric DEFAULT 0,
    \`lock_until\` text
  );
  `)
  await db.run(sql`CREATE INDEX \`users_updated_at_idx\` ON \`users\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`users_created_at_idx\` ON \`users\` (\`created_at\`);`)
  await db.run(sql`CREATE UNIQUE INDEX \`users_email_idx\` ON \`users\` (\`email\`);`)
  await db.run(sql`CREATE TABLE \`users_rels\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`order\` integer,
    \`parent_id\` integer NOT NULL,
    \`path\` text NOT NULL,
    \`sites_id\` integer,
    FOREIGN KEY (\`parent_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`sites_id\`) REFERENCES \`sites\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`users_rels_order_idx\` ON \`users_rels\` (\`order\`);`)
  await db.run(sql`CREATE INDEX \`users_rels_parent_idx\` ON \`users_rels\` (\`parent_id\`);`)
  await db.run(sql`CREATE INDEX \`users_rels_path_idx\` ON \`users_rels\` (\`path\`);`)
  await db.run(sql`CREATE INDEX \`users_rels_sites_id_idx\` ON \`users_rels\` (\`sites_id\`);`)
  await db.run(sql`CREATE TABLE \`payload_kv\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`key\` text NOT NULL,
    \`data\` text NOT NULL
  );
  `)
  await db.run(sql`CREATE UNIQUE INDEX \`payload_kv_key_idx\` ON \`payload_kv\` (\`key\`);`)
  await db.run(sql`CREATE TABLE \`payload_locked_documents\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`global_slug\` text,
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  );
  `)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_global_slug_idx\` ON \`payload_locked_documents\` (\`global_slug\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_updated_at_idx\` ON \`payload_locked_documents\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_created_at_idx\` ON \`payload_locked_documents\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`payload_locked_documents_rels\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`order\` integer,
    \`parent_id\` integer NOT NULL,
    \`path\` text NOT NULL,
    \`sites_id\` integer,
    \`pages_id\` integer,
    \`product_categories_id\` integer,
    \`products_id\` integer,
    \`prices_id\` integer,
    \`posts_id\` integer,
    \`jobs_id\` integer,
    \`inquiries_id\` integer,
    \`documents_id\` integer,
    \`certificates_id\` integer,
    \`suppliers_id\` integer,
    \`faqs_id\` integer,
    \`custom_forms_id\` integer,
    \`form_submissions_id\` integer,
    \`ir_reports_id\` integer,
    \`redirects_id\` integer,
    \`media_id\` integer,
    \`users_id\` integer,
    FOREIGN KEY (\`parent_id\`) REFERENCES \`payload_locked_documents\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`sites_id\`) REFERENCES \`sites\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`pages_id\`) REFERENCES \`pages\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`product_categories_id\`) REFERENCES \`product_categories\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`products_id\`) REFERENCES \`products\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`prices_id\`) REFERENCES \`prices\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`posts_id\`) REFERENCES \`posts\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`jobs_id\`) REFERENCES \`jobs\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`inquiries_id\`) REFERENCES \`inquiries\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`documents_id\`) REFERENCES \`documents\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`certificates_id\`) REFERENCES \`certificates\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`suppliers_id\`) REFERENCES \`suppliers\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`faqs_id\`) REFERENCES \`faqs\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`custom_forms_id\`) REFERENCES \`custom_forms\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`form_submissions_id\`) REFERENCES \`form_submissions\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`ir_reports_id\`) REFERENCES \`ir_reports\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`redirects_id\`) REFERENCES \`redirects\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`media_id\`) REFERENCES \`media\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`users_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_order_idx\` ON \`payload_locked_documents_rels\` (\`order\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_parent_idx\` ON \`payload_locked_documents_rels\` (\`parent_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_path_idx\` ON \`payload_locked_documents_rels\` (\`path\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_sites_id_idx\` ON \`payload_locked_documents_rels\` (\`sites_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_pages_id_idx\` ON \`payload_locked_documents_rels\` (\`pages_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_product_categories_id_idx\` ON \`payload_locked_documents_rels\` (\`product_categories_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_products_id_idx\` ON \`payload_locked_documents_rels\` (\`products_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_prices_id_idx\` ON \`payload_locked_documents_rels\` (\`prices_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_posts_id_idx\` ON \`payload_locked_documents_rels\` (\`posts_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_jobs_id_idx\` ON \`payload_locked_documents_rels\` (\`jobs_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_inquiries_id_idx\` ON \`payload_locked_documents_rels\` (\`inquiries_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_documents_id_idx\` ON \`payload_locked_documents_rels\` (\`documents_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_certificates_id_idx\` ON \`payload_locked_documents_rels\` (\`certificates_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_suppliers_id_idx\` ON \`payload_locked_documents_rels\` (\`suppliers_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_faqs_id_idx\` ON \`payload_locked_documents_rels\` (\`faqs_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_custom_forms_id_idx\` ON \`payload_locked_documents_rels\` (\`custom_forms_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_form_submissions_id_idx\` ON \`payload_locked_documents_rels\` (\`form_submissions_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_ir_reports_id_idx\` ON \`payload_locked_documents_rels\` (\`ir_reports_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_redirects_id_idx\` ON \`payload_locked_documents_rels\` (\`redirects_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_media_id_idx\` ON \`payload_locked_documents_rels\` (\`media_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_locked_documents_rels_users_id_idx\` ON \`payload_locked_documents_rels\` (\`users_id\`);`)
  await db.run(sql`CREATE TABLE \`payload_preferences\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`key\` text,
    \`value\` text,
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  );
  `)
  await db.run(sql`CREATE INDEX \`payload_preferences_key_idx\` ON \`payload_preferences\` (\`key\`);`)
  await db.run(sql`CREATE INDEX \`payload_preferences_updated_at_idx\` ON \`payload_preferences\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`payload_preferences_created_at_idx\` ON \`payload_preferences\` (\`created_at\`);`)
  await db.run(sql`CREATE TABLE \`payload_preferences_rels\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`order\` integer,
    \`parent_id\` integer NOT NULL,
    \`path\` text NOT NULL,
    \`users_id\` integer,
    FOREIGN KEY (\`parent_id\`) REFERENCES \`payload_preferences\`(\`id\`) ON UPDATE no action ON DELETE cascade,
    FOREIGN KEY (\`users_id\`) REFERENCES \`users\`(\`id\`) ON UPDATE no action ON DELETE cascade
  );
  `)
  await db.run(sql`CREATE INDEX \`payload_preferences_rels_order_idx\` ON \`payload_preferences_rels\` (\`order\`);`)
  await db.run(sql`CREATE INDEX \`payload_preferences_rels_parent_idx\` ON \`payload_preferences_rels\` (\`parent_id\`);`)
  await db.run(sql`CREATE INDEX \`payload_preferences_rels_path_idx\` ON \`payload_preferences_rels\` (\`path\`);`)
  await db.run(sql`CREATE INDEX \`payload_preferences_rels_users_id_idx\` ON \`payload_preferences_rels\` (\`users_id\`);`)
  await db.run(sql`CREATE TABLE \`payload_migrations\` (
    \`id\` integer PRIMARY KEY NOT NULL,
    \`name\` text,
    \`batch\` numeric,
    \`updated_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL,
    \`created_at\` text DEFAULT (strftime('%Y-%m-%dT%H:%M:%fZ', 'now')) NOT NULL
  );
  `)
  await db.run(sql`CREATE INDEX \`payload_migrations_updated_at_idx\` ON \`payload_migrations\` (\`updated_at\`);`)
  await db.run(sql`CREATE INDEX \`payload_migrations_created_at_idx\` ON \`payload_migrations\` (\`created_at\`);`)
}

export async function down({ db, payload, req }: MigrateDownArgs): Promise<void> {
  await db.run(sql`DROP TABLE \`sites_navigation_children\`;`)
  await db.run(sql`DROP TABLE \`sites_navigation_children_locales\`;`)
  await db.run(sql`DROP TABLE \`sites_navigation\`;`)
  await db.run(sql`DROP TABLE \`sites_navigation_locales\`;`)
  await db.run(sql`DROP TABLE \`sites\`;`)
  await db.run(sql`DROP TABLE \`sites_locales\`;`)
  await db.run(sql`DROP TABLE \`_sites_v_version_navigation_children\`;`)
  await db.run(sql`DROP TABLE \`_sites_v_version_navigation_children_locales\`;`)
  await db.run(sql`DROP TABLE \`_sites_v_version_navigation\`;`)
  await db.run(sql`DROP TABLE \`_sites_v_version_navigation_locales\`;`)
  await db.run(sql`DROP TABLE \`_sites_v\`;`)
  await db.run(sql`DROP TABLE \`_sites_v_locales\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_hero_slider_slides\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_hero_slider_slides_locales\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_hero_slider\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_stats_wall_items\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_stats_wall_items_locales\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_stats_wall\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_stats_wall_locales\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_data_analytics_capacity_bars\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_data_analytics_capacity_bars_locales\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_data_analytics_radar_axes\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_data_analytics_radar_axes_locales\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_data_analytics\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_data_analytics_locales\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_industry_accordion_items\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_industry_accordion_items_locales\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_industry_accordion\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_industry_accordion_locales\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_featured_products\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_featured_products_locales\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_process_chain_steps\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_process_chain_steps_locales\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_process_chain\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_process_chain_locales\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_rd_innovation_highlights\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_rd_innovation_highlights_locales\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_rd_innovation_capabilities\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_rd_innovation_capabilities_locales\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_rd_innovation\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_rd_innovation_locales\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_timeline_milestones\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_timeline_milestones_locales\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_timeline\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_timeline_locales\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_honors_items\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_honors_items_locales\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_honors\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_honors_locales\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_editorial_split_bullets\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_editorial_split_bullets_locales\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_editorial_split\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_editorial_split_locales\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_cta_banner\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_cta_banner_locales\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_global_footprint_locations\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_global_footprint_locations_locales\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_global_footprint\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_global_footprint_locales\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_embedded_form\`;`)
  await db.run(sql`DROP TABLE \`pages_blocks_embedded_form_locales\`;`)
  await db.run(sql`DROP TABLE \`pages\`;`)
  await db.run(sql`DROP TABLE \`pages_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_hero_slider_slides\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_hero_slider_slides_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_hero_slider\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_stats_wall_items\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_stats_wall_items_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_stats_wall\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_stats_wall_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_data_analytics_capacity_bars\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_data_analytics_capacity_bars_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_data_analytics_radar_axes\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_data_analytics_radar_axes_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_data_analytics\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_data_analytics_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_industry_accordion_items\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_industry_accordion_items_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_industry_accordion\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_industry_accordion_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_featured_products\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_featured_products_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_process_chain_steps\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_process_chain_steps_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_process_chain\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_process_chain_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_rd_innovation_highlights\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_rd_innovation_highlights_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_rd_innovation_capabilities\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_rd_innovation_capabilities_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_rd_innovation\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_rd_innovation_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_timeline_milestones\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_timeline_milestones_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_timeline\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_timeline_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_honors_items\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_honors_items_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_honors\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_honors_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_editorial_split_bullets\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_editorial_split_bullets_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_editorial_split\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_editorial_split_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_cta_banner\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_cta_banner_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_global_footprint_locations\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_global_footprint_locations_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_global_footprint\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_global_footprint_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_embedded_form\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_blocks_embedded_form_locales\`;`)
  await db.run(sql`DROP TABLE \`_pages_v\`;`)
  await db.run(sql`DROP TABLE \`_pages_v_locales\`;`)
  await db.run(sql`DROP TABLE \`product_categories\`;`)
  await db.run(sql`DROP TABLE \`product_categories_locales\`;`)
  await db.run(sql`DROP TABLE \`products_applications\`;`)
  await db.run(sql`DROP TABLE \`products_applications_locales\`;`)
  await db.run(sql`DROP TABLE \`products_highlights\`;`)
  await db.run(sql`DROP TABLE \`products_highlights_locales\`;`)
  await db.run(sql`DROP TABLE \`products_grades\`;`)
  await db.run(sql`DROP TABLE \`products_grades_locales\`;`)
  await db.run(sql`DROP TABLE \`products_spec_matrix_grade_values\`;`)
  await db.run(sql`DROP TABLE \`products_spec_matrix\`;`)
  await db.run(sql`DROP TABLE \`products_spec_matrix_locales\`;`)
  await db.run(sql`DROP TABLE \`products\`;`)
  await db.run(sql`DROP TABLE \`products_locales\`;`)
  await db.run(sql`DROP TABLE \`_products_v_version_applications\`;`)
  await db.run(sql`DROP TABLE \`_products_v_version_applications_locales\`;`)
  await db.run(sql`DROP TABLE \`_products_v_version_highlights\`;`)
  await db.run(sql`DROP TABLE \`_products_v_version_highlights_locales\`;`)
  await db.run(sql`DROP TABLE \`_products_v_version_grades\`;`)
  await db.run(sql`DROP TABLE \`_products_v_version_grades_locales\`;`)
  await db.run(sql`DROP TABLE \`_products_v_version_spec_matrix_grade_values\`;`)
  await db.run(sql`DROP TABLE \`_products_v_version_spec_matrix\`;`)
  await db.run(sql`DROP TABLE \`_products_v_version_spec_matrix_locales\`;`)
  await db.run(sql`DROP TABLE \`_products_v\`;`)
  await db.run(sql`DROP TABLE \`_products_v_locales\`;`)
  await db.run(sql`DROP TABLE \`prices\`;`)
  await db.run(sql`DROP TABLE \`prices_locales\`;`)
  await db.run(sql`DROP TABLE \`posts_attachments\`;`)
  await db.run(sql`DROP TABLE \`posts_attachments_locales\`;`)
  await db.run(sql`DROP TABLE \`posts\`;`)
  await db.run(sql`DROP TABLE \`posts_locales\`;`)
  await db.run(sql`DROP TABLE \`_posts_v_version_attachments\`;`)
  await db.run(sql`DROP TABLE \`_posts_v_version_attachments_locales\`;`)
  await db.run(sql`DROP TABLE \`_posts_v\`;`)
  await db.run(sql`DROP TABLE \`_posts_v_locales\`;`)
  await db.run(sql`DROP TABLE \`jobs\`;`)
  await db.run(sql`DROP TABLE \`jobs_locales\`;`)
  await db.run(sql`DROP TABLE \`inquiries\`;`)
  await db.run(sql`DROP TABLE \`documents\`;`)
  await db.run(sql`DROP TABLE \`documents_locales\`;`)
  await db.run(sql`DROP TABLE \`certificates\`;`)
  await db.run(sql`DROP TABLE \`certificates_locales\`;`)
  await db.run(sql`DROP TABLE \`suppliers\`;`)
  await db.run(sql`DROP TABLE \`faqs\`;`)
  await db.run(sql`DROP TABLE \`faqs_locales\`;`)
  await db.run(sql`DROP TABLE \`custom_forms_fields\`;`)
  await db.run(sql`DROP TABLE \`custom_forms_fields_locales\`;`)
  await db.run(sql`DROP TABLE \`custom_forms\`;`)
  await db.run(sql`DROP TABLE \`custom_forms_locales\`;`)
  await db.run(sql`DROP TABLE \`form_submissions\`;`)
  await db.run(sql`DROP TABLE \`ir_reports\`;`)
  await db.run(sql`DROP TABLE \`ir_reports_locales\`;`)
  await db.run(sql`DROP TABLE \`redirects\`;`)
  await db.run(sql`DROP TABLE \`media\`;`)
  await db.run(sql`DROP TABLE \`media_locales\`;`)
  await db.run(sql`DROP TABLE \`users_sessions\`;`)
  await db.run(sql`DROP TABLE \`users\`;`)
  await db.run(sql`DROP TABLE \`users_rels\`;`)
  await db.run(sql`DROP TABLE \`payload_kv\`;`)
  await db.run(sql`DROP TABLE \`payload_locked_documents\`;`)
  await db.run(sql`DROP TABLE \`payload_locked_documents_rels\`;`)
  await db.run(sql`DROP TABLE \`payload_preferences\`;`)
  await db.run(sql`DROP TABLE \`payload_preferences_rels\`;`)
  await db.run(sql`DROP TABLE \`payload_migrations\`;`)
}
