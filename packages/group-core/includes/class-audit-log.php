<?php
namespace GroupCore;

defined('ABSPATH') || exit;

/**
 * 审计日志（M17 内容治理的底座）：记录共享内容类型的发布/下线/删除与模块开关变更。
 * 表独立于文章表，避免被内容编辑误删；后台仅 manage_options 可见。
 */
final class AuditLog
{
    private const VERSION = 1;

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
            created_at_gmt DATETIME NULL,
            PRIMARY KEY (id),
            KEY action_idx (action),
            KEY object_idx (object_type, object_id)
        ) {$charset};");
        if ($wpdb->get_var("SHOW COLUMNS FROM {$table} LIKE 'created_at_gmt'") === 'created_at_gmt') {
            update_option('group_audit_version', self::VERSION);
        }
    }

    public static function hook(): void
    {
        add_action('init', static function (): void {
            if ((int) get_option('group_audit_version') !== self::VERSION) {
                self::install();
            }
        }, 4);
        add_action('admin_menu', static function (): void {
            add_management_page('内容审计', '内容审计', 'manage_options', 'hg-audit', [self::class, 'page']);
        });
        add_action('transition_post_status', static function (string $new, string $old, \WP_Post $post): void {
            if ($new === $old || $new === 'auto-draft' || !in_array($post->post_type, PostTypes::names(), true)) {
                return;
            }
            self::record("status:{$old}->{$new}", $post->post_type, (int) $post->ID, '');
        }, 10, 3);

        add_action('_wp_put_post_revision', static function (int $revision_id, int $post_id): void {
            if (!wp_is_post_autosave($revision_id)) {
                self::revision('revision:saved', $post_id, $revision_id);
            }
        }, 10, 2);
        add_action('wp_restore_post_revision', static function (int $post_id, int $revision_id): void {
            self::revision('revision:restored', $post_id, $revision_id);
        }, 10, 2);
        add_action('deleted_post', static function (int $post_id, \WP_Post $post): void {
            if (in_array($post->post_type, PostTypes::names(), true)) {
                self::record('post:deleted', $post->post_type, $post_id, '');
            }
        }, 10, 2);

        add_action('update_option_group_enabled_modules', static function ($old, $new): void {
            self::record('modules:update', 'option', 0, '启用集 ' . implode(',', (array) $old) . ' -> ' . implode(',', (array) $new));
        }, 10, 2);
    }

    private static function revision(string $action, int $post_id, int $revision_id): void
    {
        $type = get_post_type($post_id);
        if (in_array($type, PostTypes::names(), true)) {
            self::record($action, $type, $post_id, 'revision_id=' . $revision_id);
        }
    }

    public static function page(): void
    {
        if (!current_user_can('manage_options')) {
            wp_die('无权查看审计。', '', ['response' => 403]);
        }
        global $wpdb;
        $offset = 50 * (min(1000000, max(1, absint($_GET['paged'] ?? 1))) - 1);
        $table = self::table();
        $rows = $wpdb->get_results($wpdb->prepare("SELECT * FROM {$table} ORDER BY id DESC LIMIT 50 OFFSET %d", $offset));
        echo '<div class="wrap"><h1>内容审计</h1><table class="widefat striped"><thead><tr>';
        foreach (['时间', '账号 ID', '动作', '对象', '摘要'] as $label) {
            echo '<th>' . esc_html($label) . '</th>';
        }
        echo '</tr></thead><tbody>';
        foreach ($rows as $row) {
            printf('<tr><td>%s</td><td>%d</td><td>%s</td><td>%s #%d</td><td>%s</td></tr>',
                esc_html($row->created_at_gmt ? get_date_from_gmt($row->created_at_gmt) : $row->created_at),
                $row->user_id, esc_html($row->action),
                esc_html($row->object_type), $row->object_id, esc_html($row->summary ?? ''));
        }
        echo '</tbody></table>';
        $page = intdiv($offset, 50) + 1;
        if ($page > 1) {
            echo '<a href="' . esc_url(add_query_arg('paged', $page - 1)) . '">上一页</a> ';
        }
        if (count($rows) === 50) {
            echo '<a href="' . esc_url(add_query_arg('paged', $page + 1)) . '">下一页</a>';
        }
        echo '</div>';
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
            'created_at_gmt' => current_time('mysql', true),
        ]);
    }
}
