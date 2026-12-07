<?php
namespace GroupCore;

defined('ABSPATH') || exit;

final class Editorial
{
    private const LEAD_STATUSES = [
        'new' => '新线索', 'in_progress' => '处理中', 'closed' => '已处理',
    ];

    public static function register(): void
    {
        add_action('admin_menu', [self::class, 'review_menu']);
        add_action('add_meta_boxes_hg_lead', static function (): void {
            add_meta_box('hg-lead-handling', '线索处理', [self::class, 'lead_box'], 'hg_lead');
        });
        add_action('save_post_hg_lead', [self::class, 'save_lead']);
        add_filter('wp_insert_post_empty_content', [self::class, 'guard_important_status'], 10, 2);
        add_filter('wp_insert_post_data', [self::class, 'preserve_lead'], 10, 2);
    }

    public static function guard_important_status(bool $empty, array $post): bool
    {
        $type = $post['post_type'] ?? '';
        // Trusted CLI and scheduled WordPress jobs run without a logged-in editorial account.
        if (!get_current_user_id() || !in_array($type, Roles::IMPORTANT, true)) {
            return $empty;
        }
        if (in_array($post['post_status'] ?? '', ['publish', 'future', 'private'], true)
            && !current_user_can(Roles::post_caps($type)['publish_posts'])) {
            return true;
        }
        return $empty;
    }

    public static function review_menu(): void
    {
        if (self::review_types()) {
            add_menu_page('待审内容', '待审内容', 'hg_review_queue', 'hg-review',
                [self::class, 'review_page'], 'dashicons-visibility', 26);
        }
    }

    private static function review_types(): array
    {
        return array_values(array_filter(Roles::IMPORTANT, static fn (string $type): bool =>
            post_type_exists($type) && current_user_can('hg_review_' . $type)));
    }

    public static function review_page(): void
    {
        $types = self::review_types();
        if (!$types || !current_user_can('hg_review_queue')) {
            wp_die('无权查看待审内容。', '', ['response' => 403]);
        }
        $page = max(1, absint($_GET['paged'] ?? 1));
        $query = new \WP_Query([
            'post_type' => $types, 'post_status' => 'pending',
            'posts_per_page' => 20, 'paged' => $page, 'orderby' => ['modified' => 'DESC', 'ID' => 'DESC'],
        ]);
        echo '<div class="wrap"><h1>待审内容</h1>';
        if (!$query->posts) {
            echo '<p>暂无待审内容。</p>';
        }
        foreach ($query->posts as $post) {
            printf('<article><h2>%s</h2><p>%s · #%d · %s</p><div>%s</div></article>',
                esc_html($post->post_title), esc_html(get_post_type_object($post->post_type)->labels->name),
                $post->ID, esc_html(get_the_modified_date('', $post)), wp_kses_post(wpautop($post->post_content)));
        }
        echo wp_kses_post(paginate_links(['current' => $page, 'total' => (int) $query->max_num_pages]) ?: '');
        echo '</div>';
    }

    public static function preserve_lead(array $data, array $post): array
    {
        if ($data['post_type'] !== 'hg_lead' || empty($post['ID']) || !get_current_user_id()
            || current_user_can('manage_options')) {
            return $data;
        }
        $stored = get_post((int) $post['ID']);
        foreach (['post_title', 'post_content', 'post_excerpt', 'post_status', 'post_type',
            'post_author', 'post_name', 'post_parent', 'post_date', 'post_date_gmt',
            'comment_status', 'ping_status', 'post_password'] as $key) {
            $data[$key] = wp_slash($stored->$key);
        }
        return $data;
    }

    public static function lead_box(\WP_Post $post): void
    {
        foreach (['contact_name' => '联系人', 'contact_info' => '联系方式', 'message' => '留言'] as $key => $label) {
            printf('<p><strong>%s</strong><br>%s</p>', esc_html($label),
                nl2br(esc_html(get_post_meta($post->ID, $key, true))));
        }
        wp_nonce_field('hg_handle_lead_' . $post->ID, 'hg_lead_nonce');
        $status = get_post_meta($post->ID, 'lead_status', true);
        echo '<label for="hg-lead-status">处理状态</label> <select id="hg-lead-status" name="hg_lead_status">';
        foreach (self::LEAD_STATUSES as $key => $label) {
            printf('<option value="%s"%s>%s</option>', esc_attr($key),
                selected($status ?: 'new', $key, false), esc_html($label));
        }
        echo '</select>';
    }

    public static function save_lead(int $post_id): void
    {
        if (!isset($_POST['hg_lead_nonce'], $_POST['hg_lead_status'])
            || !current_user_can('edit_post', $post_id)
            || !wp_verify_nonce(sanitize_text_field(wp_unslash($_POST['hg_lead_nonce'])), 'hg_handle_lead_' . $post_id)) {
            return;
        }
        $next = sanitize_key($_POST['hg_lead_status']);
        if (isset(self::LEAD_STATUSES[$next]) && update_post_meta($post_id, 'lead_status', $next)) {
            AuditLog::record('lead:status', 'hg_lead', $post_id, $next);
        }
    }
}
