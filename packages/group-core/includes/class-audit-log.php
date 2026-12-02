<?php
namespace GroupCore;

defined('ABSPATH') || exit;

/**
 * 审计日志（M17 内容治理的底座）：记录共享内容类型的发布/下线/删除与模块开关变更。
 * 表独立于文章表，避免被内容编辑误删；后台仅 manage_options 可见。
 */
final class AuditLog
{
    private static function table(): string
    {
        global $wpdb;
        return $wpdb->prefix . 'group_audit';
    }

    public static function install(): void
    {
        global $wpdb;
        $table = self::table();
        $charset = $wpdb->get_charset_collate();
        require_once ABSPATH . 'wp-admin/includes/upgrade.php';
        dbDelta("CREATE TABLE {$table} (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            user_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
            action VARCHAR(64) NOT NULL,
            object_type VARCHAR(64) NOT NULL DEFAULT '',
            object_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
            summary TEXT NULL,
            created_at DATETIME NOT NULL,
            PRIMARY KEY (id),
            KEY action_idx (action),
            KEY object_idx (object_type, object_id)
        ) {$charset};");
    }

    public static function hook(): void
    {
        add_action('transition_post_status', static function (string $new, string $old, \WP_Post $post): void {
            if ($new === $old || !str_starts_with($post->post_type, 'hg_')) {
                return;
            }
            self::record("status:{$old}->{$new}", $post->post_type, (int) $post->ID, $post->post_title);
        }, 10, 3);

        add_action('update_option_group_enabled_modules', static function ($old, $new): void {
            self::record('modules:update', 'option', 0, '启用集 ' . implode(',', (array) $old) . ' -> ' . implode(',', (array) $new));
        }, 10, 2);
    }

    public static function record(string $action, string $object_type, int $object_id, string $summary): void
    {
        global $wpdb;
        $wpdb->insert(self::table(), [
            'user_id' => get_current_user_id(),
            'action' => $action,
            'object_type' => $object_type,
            'object_id' => $object_id,
            'summary' => $summary,
            'created_at' => current_time('mysql'),
        ]);
    }
}
