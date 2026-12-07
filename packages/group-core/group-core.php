<?php
/**
 * Plugin Name:       集团核心（Group Core）
 * Description:       恒源多站门户共享核心：内容类型、模块注册、角色权限、审计日志与治理。站点差异由 sites/ 配置与后台选项注入，本插件不含任何单站硬编码。
 * Version:           0.4.0
 * Requires PHP:      8.3
 * Text Domain:       group-core
 */

defined('ABSPATH') || exit;

define('GROUP_CORE_VERSION', '0.4.0');
define('GROUP_CORE_DIR', plugin_dir_path(__FILE__));

require_once GROUP_CORE_DIR . 'includes/class-module-registry.php';
require_once GROUP_CORE_DIR . 'includes/class-post-types.php';
require_once GROUP_CORE_DIR . 'includes/class-roles.php';
require_once GROUP_CORE_DIR . 'includes/class-audit-log.php';
require_once GROUP_CORE_DIR . 'includes/class-meta-fields.php';
require_once GROUP_CORE_DIR . 'includes/class-panorama.php';
require_once GROUP_CORE_DIR . 'includes/class-materials.php';
require_once GROUP_CORE_DIR . 'includes/class-editorial.php';
require_once GROUP_CORE_DIR . 'includes/class-blocks.php';
require_once GROUP_CORE_DIR . 'includes/class-leads.php';
require_once GROUP_CORE_DIR . 'includes/class-expiry.php';
require_once GROUP_CORE_DIR . 'includes/class-prices.php';
require_once GROUP_CORE_DIR . 'includes/class-i18n.php';
require_once GROUP_CORE_DIR . 'includes/class-seo.php';
require_once GROUP_CORE_DIR . 'includes/class-governance.php';
require_once GROUP_CORE_DIR . 'includes/class-import.php';
require_once GROUP_CORE_DIR . 'includes/class-settings.php';

register_activation_hook(__FILE__, static function (): void {
    GroupCore\Roles::install();
    GroupCore\AuditLog::install();
    GroupCore\Import::install();
    GroupCore\Leads::install();
    GroupCore\Governance::install();
    // 首次启用时把本站配置的默认模块集写入选项（值由部署脚本按 sites/<site>/site.yaml 注入 option 前缀 group_enabled_modules）。
    if (false === get_option('group_enabled_modules', false)) {
        add_option('group_enabled_modules', GroupCore\ModuleRegistry::default_enabled());
    }
    update_option('group_routes_version', 2);
    flush_rewrite_rules();
});

register_deactivation_hook(__FILE__, static function (): void {
    flush_rewrite_rules();
});

add_action('init', static function (): void {
    GroupCore\PostTypes::register();
    GroupCore\MetaFields::register();
    GroupCore\Materials::register_meta();
    GroupCore\Blocks::register();
    if (!defined('WP_CLI') && (int) get_option('group_routes_version') !== 2) {
        update_option('group_routes_version', 2);
        flush_rewrite_rules(false);
    }
}, 5);

add_action('enqueue_block_editor_assets', static function (): void {
    GroupCore\Blocks::editor_assets();
});

GroupCore\Roles::register();
GroupCore\AuditLog::hook();
GroupCore\Materials::hook();
GroupCore\Editorial::register();
GroupCore\Prices::register();
GroupCore\Leads::register();
GroupCore\Expiry::register();
GroupCore\I18n::register();
GroupCore\Seo::register();
GroupCore\Governance::register();
GroupCore\Import::register();
GroupCore\Settings::register();
