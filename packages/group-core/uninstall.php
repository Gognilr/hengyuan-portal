<?php
// 卸载清理（仅当用户在后台删除插件时执行）。审计表默认保留：如需一并删除，
// 先定义 GROUP_CORE_DROP_AUDIT 常量再卸载。
defined('WP_UNINSTALL_PLUGIN') || exit;

require_once plugin_dir_path(__FILE__) . 'includes/class-roles.php';
require_once plugin_dir_path(__FILE__) . 'includes/class-post-types.php';
GroupCore\Roles::uninstall();
delete_option('group_enabled_modules');

if (defined('GROUP_CORE_DROP_AUDIT') && GROUP_CORE_DROP_AUDIT) {
    global $wpdb;
    $wpdb->query("DROP TABLE IF EXISTS {$wpdb->prefix}group_audit");
    delete_option('group_audit_version');
}
