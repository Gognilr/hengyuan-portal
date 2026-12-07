<?php
namespace GroupCore;

defined('ABSPATH') || exit;

final class Roles
{
    private const VERSION = 2;
    private const SECTION_OPTION = 'group_content_sections';
    private const LEAD_CATEGORY_OPTION = 'group_lead_categories';

    public const LEAD_CATEGORIES = [
        'inquiry'     => '询价/留言',
        'complaint'   => '投诉',
        'application' => '招聘投递',
    ];

    private const EDITOR_SECTIONS = [
        'hg_news', 'hg_product', 'hg_application', 'hg_research',
        'hg_procurement', 'hg_disclosure', 'hg_price',
    ];

    public const IMPORTANT = ['hg_procurement', 'hg_disclosure', 'hg_price'];

    public static function register(): void
    {
        add_action('init', [self::class, 'upgrade'], 4);
        add_filter('user_has_cap', [self::class, 'scope_caps'], 10, 4);
        add_filter('map_meta_cap', [self::class, 'protect_posts'], 10, 4);
        add_action('edit_user_profile', [self::class, 'section_fields']);
        add_action('edit_user_profile_update', [self::class, 'save_sections']);
    }

    public static function upgrade(): void
    {
        if ((int) get_option('group_roles_version') !== self::VERSION) {
            self::install();
        }
    }

    public static function install(): void
    {
        $editor = ['read' => true, 'upload_files' => true];
        $reviewer = ['read' => true, 'hg_review_queue' => true];
        $handler = ['read' => true];
        $admin = get_role('administrator');

        foreach (PostTypes::names() as $type) {
            $caps = self::post_caps($type);
            foreach ($caps as $cap) {
                $admin?->add_cap($cap);
            }
            if ($type === 'hg_lead') {
                foreach (['edit_posts', 'edit_others_posts', 'edit_private_posts', 'read_private_posts'] as $key) {
                    $handler[$caps[$key]] = true;
                }
                continue;
            }
            if (in_array($type, self::IMPORTANT, true)) {
                $reviewer['hg_review_' . $type] = true;
                foreach (['edit_posts', 'edit_others_posts', 'edit_published_posts', 'publish_posts'] as $key) {
                    $reviewer[$caps[$key]] = true;
                }
            }
            foreach (['create_posts', 'edit_posts', 'edit_others_posts', 'delete_posts'] as $key) {
                $editor[$caps[$key]] = true;
            }
            if ($type === 'hg_news') {
                foreach (['publish_posts', 'edit_published_posts', 'delete_published_posts'] as $key) {
                    $editor[$caps[$key]] = true;
                }
            }
        }

        // Reconcile the managed roles in place so existing user IDs and role assignments survive.
        foreach ([
            'hg_content_editor' => ['内容编辑', $editor],
            'hg_dept_publisher' => ['审核人员', $reviewer],
            'hg_lead_handler' => ['线索处理', $handler],
            'hg_inspector' => ['只读巡检', ['read' => true]],
        ] as $name => [$label, $desired]) {
            $role = get_role($name) ?? add_role($name, $label, $desired);
            foreach (array_diff_key($role->capabilities, $desired) as $cap => $old_value) {
                $role->remove_cap($cap);
            }
            foreach ($desired as $cap => $value) {
                if (empty($role->capabilities[$cap])) {
                    $role->add_cap($cap);
                }
            }
        }
        // WP_Role has no rename method. Persist the name of the existing reviewer role too.
        $roles = wp_roles();
        if ($roles->roles['hg_dept_publisher']['name'] !== '审核人员') {
            $roles->roles['hg_dept_publisher']['name'] = '审核人员';
            $roles->role_names['hg_dept_publisher'] = '审核人员';
            update_option($roles->role_key, $roles->roles);
        }
        $admin?->add_cap('hg_review_queue');
        foreach (self::IMPORTANT as $type) {
            $admin?->add_cap('hg_review_' . $type);
        }
        update_option('group_roles_version', self::VERSION);
    }

    public static function post_caps(string $type): array
    {
        $caps = [];
        foreach ([
            'create_posts', 'edit_posts', 'edit_others_posts', 'edit_private_posts',
            'edit_published_posts', 'publish_posts', 'read_private_posts', 'delete_posts',
            'delete_others_posts', 'delete_private_posts', 'delete_published_posts',
        ] as $key) {
            $caps[$key] = str_replace('_posts', '_' . $type . 's', $key);
        }
        return $caps;
    }

    private static function sections(\WP_User $user): array
    {
        global $wpdb;
        $key = $wpdb->get_blog_prefix() . self::SECTION_OPTION;
        if (metadata_exists('user', $user->ID, $key)) {
            return (array) get_user_meta($user->ID, $key, true);
        }
        $defaults = [];
        foreach ([
            'hg_content_editor' => self::EDITOR_SECTIONS,
            'hg_dept_publisher' => self::IMPORTANT,
            'hg_lead_handler' => ['hg_lead'],
        ] as $role => $sections) {
            if (in_array($role, $user->roles, true)) {
                $defaults = array_merge($defaults, $sections);
            }
        }
        return $defaults;
    }

    public static function scope_caps(array $granted, array $required, array $args, \WP_User $user): array
    {
        if (empty($granted['manage_options'])) {
            $sections = self::sections($user);
            $can_edit_content = false;
            foreach (PostTypes::names() as $type) {
                if (!post_type_exists($type) || !in_array($type, $sections, true)) {
                    foreach (self::post_caps($type) as $cap) {
                        unset($granted[$cap]);
                    }
                    unset($granted['hg_review_' . $type]);
                } elseif ($type !== 'hg_lead' && !empty($granted[self::post_caps($type)['edit_posts']])) {
                    $can_edit_content = true;
                }
            }
            if (in_array('hg_content_editor', $user->roles, true) && !$can_edit_content && empty($granted['edit_posts'])) {
                unset($granted['upload_files']);
            }
        }
        foreach (PostTypes::term_caps() as $taxonomy => $types) {
            foreach ($types as $type) {
                if (!empty($granted[self::post_caps($type)['edit_posts']])) {
                    $granted['assign_' . $taxonomy] = true;
                }
            }
        }
        return $granted;
    }

    public static function protect_posts(array $caps, string $cap, int $user_id, array $args): array
    {
        if (!in_array($cap, ['read_post', 'edit_post', 'delete_post'], true) || empty($args[0])) {
            return $caps;
        }
        $post = get_post($args[0]);
        if ($post?->post_type === 'revision') {
            $post = get_post($post->post_parent);
        }
        if ($post?->post_type === 'attachment' && $cap === 'edit_post' && $user_id === (int) $post->post_author) {
            $parent_type = $post->post_parent ? get_post_type($post->post_parent) : false;
            if ($parent_type === 'hg_lead') {
                return ['manage_options'];
            }
            if (in_array($parent_type, PostTypes::names(), true)) {
                return array_merge(['upload_files'], map_meta_cap('edit_post', $user_id, $post->post_parent));
            }
            return ['upload_files'];
        }
        if (!$post || !in_array($post->post_type, PostTypes::names(), true)) {
            return $caps;
        }
        $type = get_post_type_object($post->post_type);
        if (!$type) {
            return ['do_not_allow'];
        }
        if ($cap === 'read_post') {
            if ($post->post_type === 'hg_lead') {
                return [$type->cap->read_private_posts];
            }
            return $post->post_status === 'publish' ? $caps : map_meta_cap('edit_post', $user_id, $post->ID);
        }
        // Treat a public or scheduled record as a publishing operation, including revisions.
        if ($post->post_type !== 'hg_lead' && in_array($post->post_status, ['publish', 'future', 'private'], true)) {
            $caps[] = $type->cap->publish_posts;
        }
        return $caps;
    }

    public static function can_revise_published(int $user_id, int $post_id): bool
    {
        $post = get_post($post_id);
        if (!$post || !in_array($post->post_type, self::IMPORTANT, true)) {
            return false;
        }
        $caps = self::post_caps($post->post_type);
        return user_can($user_id, $caps['edit_posts']) || user_can($user_id, 'manage_options');
    }

    public static function user_lead_categories(\WP_User $user): array
    {
        if (user_can($user, 'manage_options')) {
            return array_keys(self::LEAD_CATEGORIES);
        }
        if (!in_array('hg_lead_handler', $user->roles, true) && !user_can($user, 'read_private_hg_leads')) {
            return [];
        }
        global $wpdb;
        $key = $wpdb->get_blog_prefix() . self::LEAD_CATEGORY_OPTION;
        if (metadata_exists('user', $user->ID, $key)) {
            $raw = get_user_meta($user->ID, $key, true);
            $list = is_array($raw) ? $raw : [];
            return array_values(array_intersect(array_keys(self::LEAD_CATEGORIES), $list));
        }
        // 未显式配置类别的线索处理者默认仅授予询价类别（最小权限）。
        return ['inquiry'];
    }

    public static function can_handle_lead_category(int $user_id, string $category): bool
    {
        if ($user_id <= 0 || !isset(self::LEAD_CATEGORIES[$category])) {
            return false;
        }
        $user = get_userdata($user_id);
        if (!$user) {
            return false;
        }
        if (user_can($user, 'manage_options')) {
            return true;
        }
        if (!user_can($user, 'read_private_hg_leads')) {
            return false;
        }
        return in_array($category, self::user_lead_categories($user), true);
    }

    public static function section_fields(\WP_User $user): void
    {
        if (!current_user_can('manage_options') || !current_user_can('edit_user', $user->ID)) {
            return;
        }
        echo '<h2>本站内容栏目</h2><fieldset>';
        wp_nonce_field('group_sections_' . $user->ID, 'group_sections_nonce');
        $selected = self::sections($user);
        foreach (PostTypes::names() as $type) {
            $label = get_post_type_object($type)?->labels->name ?? $type;
            printf('<label><input type="checkbox" name="group_sections[]" value="%s"%s> %s</label><br>',
                esc_attr($type), checked(in_array($type, $selected, true), true, false), esc_html($label));
        }
        echo '</fieldset>';
        echo '<h2>线索处理类别授权</h2><fieldset>';
        $selected_cats = self::user_lead_categories($user);
        foreach (self::LEAD_CATEGORIES as $cat => $label) {
            printf('<label><input type="checkbox" name="group_lead_categories[]" value="%s"%s> %s</label><br>',
                esc_attr($cat), checked(in_array($cat, $selected_cats, true), true, false), esc_html($label));
        }
        echo '</fieldset>';
    }

    public static function save_sections(int $user_id): void
    {
        if (!current_user_can('manage_options') || !current_user_can('edit_user', $user_id)
            || !wp_verify_nonce(sanitize_text_field(wp_unslash($_POST['group_sections_nonce'] ?? '')), 'group_sections_' . $user_id)) {
            return;
        }
        $next = array_values(array_intersect(PostTypes::names(), array_map('sanitize_key', (array) ($_POST['group_sections'] ?? []))));
        $previous = self::sections(get_userdata($user_id));
        update_user_option($user_id, self::SECTION_OPTION, $next);
        if (array_diff($previous, $next) || array_diff($next, $previous)) {
            AuditLog::record('sections:update', 'user', $user_id, implode(',', $next));
        }
        $next_cats = array_values(array_intersect(array_keys(self::LEAD_CATEGORIES), array_map('sanitize_key', (array) ($_POST['group_lead_categories'] ?? []))));
        $prev_cats = self::user_lead_categories(get_userdata($user_id));
        update_user_option($user_id, self::LEAD_CATEGORY_OPTION, $next_cats);
        if (array_diff($prev_cats, $next_cats) || array_diff($next_cats, $prev_cats)) {
            AuditLog::record('lead_categories:update', 'user', $user_id, implode(',', $next_cats));
        }
    }

    public static function uninstall(): void
    {
        foreach (['hg_content_editor', 'hg_dept_publisher', 'hg_lead_handler', 'hg_inspector'] as $name) {
            remove_role($name);
        }
        $admin = get_role('administrator');
        foreach (PostTypes::names() as $type) {
            foreach (self::post_caps($type) as $cap) {
                $admin?->remove_cap($cap);
            }
            $admin?->remove_cap('hg_review_' . $type);
        }
        $admin?->remove_cap('hg_review_queue');
        delete_option('group_roles_version');
    }
}
