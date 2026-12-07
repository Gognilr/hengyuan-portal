<?php
namespace GroupCore;

defined('ABSPATH') || exit;

/**
 * 搜索、SEO、分享元数据与 Sitemap 治理（M16 / P10）：
 * - 已按 P01 结论移除自研 lang / translation_of 关联与自研 hreflang 输出（由 Polylang + GroupCore\I18n 提供）；
 * - 统一输出规范 canonical（剥离非规范参数）、OG/Twitter 分享元数据与 description；
 * - 约束前台站内搜索与归档仅在当前语言与已启用公开模块范围内检索，严格排除停用模块、已撤回内容与私密线索/资料；
 * - 治理 WordPress 原生 XML Sitemap，排除 users、停用 CPT、hg_lead、hg_price、非公开分类法与已撤回内容。
 */
final class Seo
{
    public static function register(): void
    {
        add_action('init', static function (): void {
            $types = array_merge(['post', 'page'], PostTypes::names());
            foreach ($types as $t) {
                if (!post_type_exists($t) || in_array($t, ['hg_lead', 'hg_price'], true)) {
                    continue;
                }
                foreach (['seo_title', 'seo_description'] as $k) {
                    register_post_meta($t, $k, [
                        'type'              => 'string',
                        'single'            => true,
                        'show_in_rest'      => true,
                        'sanitize_callback' => 'sanitize_text_field',
                        'auth_callback'     => [MetaFields::class, 'can_edit'],
                    ]);
                }
            }
        }, 12);

        // 移除 WP 核心自带 rel_canonical，由本类统一输出（防止重复 canonical，并自动清理追踪/缺译查询参数）。
        remove_action('wp_head', 'rel_canonical');
        add_action('wp_head', [self::class, 'render_head'], 5);

        // 文档标题：seo_title 优先。
        add_filter('document_title_parts', static function (array $parts): array {
            if (is_singular()) {
                $t = trim((string) get_post_meta((int) get_the_ID(), 'seo_title', true));
                if ($t !== '') {
                    $parts['title'] = $t;
                }
            }
            return $parts;
        });

        // 搜索与归档安全过滤（当前语言 + 已启用公开模块 + 排除已撤回/私密）。
        add_action('pre_get_posts', [self::class, 'filter_public_queries'], 20);

        // XML Sitemap 治理：M16 启用时确保 sitemap 端点可用，排除 users、停用 CPT、私密线索/报价与已撤回内容。
        add_filter('wp_sitemaps_enabled', static fn (): bool => ModuleRegistry::is_enabled('M16'), 20);
        add_filter('wp_sitemaps_add_provider', [self::class, 'filter_sitemap_provider'], 10, 2);
        add_filter('wp_sitemaps_post_types', [self::class, 'filter_sitemap_post_types'], 20);
        add_filter('wp_sitemaps_taxonomies', [self::class, 'filter_sitemap_taxonomies'], 20);
        add_filter('wp_sitemaps_posts_query_args', [self::class, 'filter_sitemap_posts_query'], 20, 2);
    }

    /**
     * 返回当前站点已启用且允许公开搜索/索引的 post_type 白名单。
     *
     * @return string[]
     */
    public static function searchable_post_types(): array
    {
        $allowed = ['page', 'post'];
        foreach (PostTypes::names() as $pt) {
            if (PostTypes::public_slug($pt) === null) {
                continue;
            }
            if (post_type_exists($pt)) {
                $allowed[] = $pt;
            }
        }
        return array_values(array_unique($allowed));
    }

    /**
     * 约束前台搜索与归档主查询：
     * - 仅检索已启用公开模块内容，绝不返回停用模块内容、hg_lead、hg_price、attachment；
     * - 排除已撤回内容（_hg_withdrawn = 1）；
     * - 当 Polylang 启用时，搜索严格限定在当前语言范围。
     */
    public static function filter_public_queries(\WP_Query $query): void
    {
        if (is_admin() || !$query->is_main_query()) {
            return;
        }

        if ($query->is_search()) {
            $query->set('post_type', self::searchable_post_types());
            $query->set('post_status', 'publish');
            if (I18n::is_active()) {
                $query->set('lang', I18n::current_lang());
            }
            self::append_not_withdrawn_meta_query($query);
            return;
        }

        if ($query->is_archive() || $query->is_home()) {
            self::append_not_withdrawn_meta_query($query);
        }
    }

    private static function append_not_withdrawn_meta_query(\WP_Query $query): void
    {
        $mq = $query->get('meta_query');
        if (!is_array($mq)) {
            $mq = [];
        }
        $mq[] = [
            'relation' => 'OR',
            [
                'key'     => '_hg_withdrawn',
                'compare' => 'NOT EXISTS',
            ],
            [
                'key'     => '_hg_withdrawn',
                'value'   => '1',
                'compare' => '!=',
            ],
        ];
        $query->set('meta_query', $mq);
    }

    /** 禁用 users sitemap，避免暴露后台用户账号列表。 */
    public static function filter_sitemap_provider(mixed $provider, string $name): mixed
    {
        if ($name === 'users') {
            return false;
        }
        return $provider;
    }

    /**
     * 过滤 sitemap 中的内容类型：仅保留已启用的公开类型，排除 hg_lead / hg_price / attachment 与停用模块。
     *
     * @param array<string,\WP_Post_Type> $post_types
     * @return array<string,\WP_Post_Type>
     */
    public static function filter_sitemap_post_types(array $post_types): array
    {
        $allowed = self::searchable_post_types();
        foreach (array_keys($post_types) as $pt) {
            if (!in_array($pt, $allowed, true)) {
                unset($post_types[$pt]);
            }
        }
        return $post_types;
    }

    /**
     * 过滤 sitemap 中的分类法：排除非公开分类法（如 hg_media_cat）及无对应启用内容类型的分类法。
     *
     * @param array<string,\WP_Taxonomy> $taxonomies
     * @return array<string,\WP_Taxonomy>
     */
    public static function filter_sitemap_taxonomies(array $taxonomies): array
    {
        unset($taxonomies['hg_media_cat']);
        foreach ($taxonomies as $name => $tax) {
            if (empty($tax->public)) {
                unset($taxonomies[$name]);
            }
        }
        return $taxonomies;
    }

    /**
     * 过滤 sitemap 查询参数：排除已撤回内容与非 publish 状态。
     *
     * @param array<string,mixed> $args
     * @return array<string,mixed>
     */
    public static function filter_sitemap_posts_query(array $args, string $post_type): array
    {
        $args['post_status'] = 'publish';
        $mq = isset($args['meta_query']) && is_array($args['meta_query']) ? $args['meta_query'] : [];
        $mq[] = [
            'relation' => 'OR',
            [
                'key'     => '_hg_withdrawn',
                'compare' => 'NOT EXISTS',
            ],
            [
                'key'     => '_hg_withdrawn',
                'value'   => '1',
                'compare' => '!=',
            ],
        ];
        $args['meta_query'] = $mq;
        return $args;
    }

    /** 计算当前页面的规范 canonical URL（剥离 untranslated / from / tab 等非规范参数）。 */
    public static function canonical_url(): string
    {
        if (is_search() || is_404()) {
            return '';
        }

        if (is_front_page() || is_home()) {
            return I18n::home_url('/');
        }

        if (is_singular()) {
            $id = (int) get_queried_object_id();
            return $id > 0 ? (string) get_permalink($id) : '';
        }

        $paged = max(1, (int) get_query_var('paged', 1));
        if (is_post_type_archive()) {
            $ptype = get_query_var('post_type');
            if (is_array($ptype)) {
                $ptype = reset($ptype);
            }
            $slug = PostTypes::public_slug((string) $ptype);
            if ($slug !== null) {
                $base = I18n::home_url('/' . $slug . '/');
                return $paged > 1 ? trailingslashit($base) . 'page/' . $paged . '/' : $base;
            }
        }

        if (is_tax() || is_category() || is_tag()) {
            $term = get_queried_object();
            if ($term instanceof \WP_Term) {
                $link = get_term_link($term);
                if (!is_wp_error($link)) {
                    $base = (string) $link;
                    return $paged > 1 ? trailingslashit($base) . 'page/' . $paged . '/' : $base;
                }
            }
        }

        return '';
    }

    /** 输出规范 canonical、robots（搜索/404 noindex）与 OG/Twitter 分享元数据。 */
    public static function render_head(): void
    {
        if (!ModuleRegistry::is_enabled('M16') || !apply_filters('group_seo_enabled', true)) {
            return;
        }

        if (is_search() || is_404()) {
            echo '<meta name="robots" content="noindex, follow">' . "\n";
            return;
        }

        $canonical = self::canonical_url();
        if ($canonical !== '') {
            echo '<link rel="canonical" href="' . esc_url($canonical) . '">' . "\n";
        }

        $site_name = (string) get_bloginfo('name');
        $locale = I18n::is_en() ? 'en_US' : 'zh_CN';
        $og_type = is_singular() && !is_front_page() ? 'article' : 'website';
        $title = '';
        $desc = '';
        $image = '';

        if (is_singular()) {
            $id = (int) get_queried_object_id();
            $title = trim((string) get_post_meta($id, 'seo_title', true));
            if ($title === '') {
                $title = (string) get_the_title($id);
            }
            $desc = trim((string) get_post_meta($id, 'seo_description', true));
            if ($desc === '') {
                $raw_excerpt = get_post_field('post_excerpt', $id);
                if ($raw_excerpt === '') {
                    $raw_excerpt = wp_strip_all_tags((string) get_post_field('post_content', $id));
                }
                $desc = wp_trim_words((string) $raw_excerpt, 40);
            }
            $thumb = get_the_post_thumbnail_url($id, 'large');
            if (is_string($thumb) && $thumb !== '') {
                $image = $thumb;
            }
        } elseif (is_front_page() || is_home()) {
            $title = $site_name;
            $desc = trim((string) get_bloginfo('description'));
            if ($desc === '') {
                $desc = I18n::t(
                    $site_name . '官方网站：产品目录、技术研发、招采公示与在线咨询。',
                    $site_name . ' official portal: materials catalog, research, notices, and technical inquiries.'
                );
            }
        } else {
            $title = wp_strip_all_tags((string) get_the_archive_title());
            $desc = trim(wp_strip_all_tags((string) get_the_archive_description()));
            if ($desc === '') {
                $desc = $title . ' - ' . $site_name;
            }
        }

        if ($desc !== '') {
            echo '<meta name="description" content="' . esc_attr($desc) . '">' . "\n";
        }
        echo '<meta property="og:site_name" content="' . esc_attr($site_name) . '">' . "\n";
        echo '<meta property="og:locale" content="' . esc_attr($locale) . '">' . "\n";
        echo '<meta property="og:type" content="' . esc_attr($og_type) . '">' . "\n";
        if ($title !== '') {
            echo '<meta property="og:title" content="' . esc_attr($title) . '">' . "\n";
        }
        if ($desc !== '') {
            echo '<meta property="og:description" content="' . esc_attr($desc) . '">' . "\n";
        }
        if ($canonical !== '') {
            echo '<meta property="og:url" content="' . esc_url($canonical) . '">' . "\n";
        }
        if ($image !== '') {
            echo '<meta property="og:image" content="' . esc_url($image) . '">' . "\n";
        }
        echo '<meta name="twitter:card" content="' . ($image !== '' ? 'summary_large_image' : 'summary') . '">' . "\n";
        if ($title !== '') {
            echo '<meta name="twitter:title" content="' . esc_attr($title) . '">' . "\n";
        }
        if ($desc !== '') {
            echo '<meta name="twitter:description" content="' . esc_attr($desc) . '">' . "\n";
        }
    }
}
