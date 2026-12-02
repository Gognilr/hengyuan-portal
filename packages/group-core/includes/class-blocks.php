<?php
namespace GroupCore;

defined('ABSPATH') || exit;

/**
 * 受约束的原生区块（03/04：编辑只能改文字、图、链接与已定义选项，不自由排版）。
 * 全部为服务端渲染动态区块：编辑端用 ServerSideRender 预览，数据一律查共享内容类型，
 * 模块未启用时对应区块不注册。
 */
final class Blocks
{
    public static function register(): void
    {
        $defs = [
            'group/hero' => [
                'cb' => [self::class, 'hero'],
                'attrs' => [
                    'title' => ['type' => 'string', 'default' => ''],
                    'subtitle' => ['type' => 'string', 'default' => ''],
                    'ctaText' => ['type' => 'string', 'default' => ''],
                    'ctaUrl' => ['type' => 'string', 'default' => ''],
                ],
            ],
            'group/product-cats' => [
                'cb' => [self::class, 'product_cats'],
                'attrs' => ['heading' => ['type' => 'string', 'default' => '产品']],
                'module' => 'M03',
            ],
            'group/product-list' => [
                'cb' => [self::class, 'product_list'],
                'attrs' => [
                    'heading' => ['type' => 'string', 'default' => '重点产品'],
                    'count' => ['type' => 'number', 'default' => 6],
                ],
                'module' => 'M03',
            ],
            'group/news-list' => [
                'cb' => [self::class, 'news_list'],
                'attrs' => [
                    'heading' => ['type' => 'string', 'default' => '新闻'],
                    'count' => ['type' => 'number', 'default' => 5],
                ],
                'module' => 'M02',
            ],
            'group/disclosure-list' => [
                'cb' => [self::class, 'disclosure_list'],
                'attrs' => [
                    'heading' => ['type' => 'string', 'default' => '公示披露'],
                    'count' => ['type' => 'number', 'default' => 5],
                ],
                'module' => 'M09',
            ],
            'group/contact-cta' => [
                'cb' => [self::class, 'contact_cta'],
                'attrs' => [
                    'text' => ['type' => 'string', 'default' => '联系我们'],
                    'url' => ['type' => 'string', 'default' => '/contact/'],
                ],
                'module' => 'M11',
            ],
        ];

        foreach ($defs as $name => $def) {
            if (!empty($def['module']) && !ModuleRegistry::is_enabled($def['module'])) {
                continue;
            }
            register_block_type($name, [
                'api_version' => 3,
                'attributes' => $def['attrs'],
                'render_callback' => $def['cb'],
                'editor_script' => 'group-blocks-editor',
            ]);
        }
    }

    public static function editor_assets(): void
    {
        wp_register_script(
            'group-blocks-editor',
            plugins_url('assets/blocks.js', GROUP_CORE_DIR . 'group-core.php'),
            ['wp-blocks', 'wp-element', 'wp-server-side-render', 'wp-block-editor'],
            GROUP_CORE_VERSION,
            true
        );
    }

    // ---------- 渲染 ----------

    public static function hero(array $a): string
    {
        $title = esc_html($a['title'] ?? '');
        $sub = esc_html($a['subtitle'] ?? '');
        $cta = '';
        if (!empty($a['ctaText']) && !empty($a['ctaUrl'])) {
            $cta = '<a class="group-hero__cta" href="' . esc_url($a['ctaUrl']) . '">' . esc_html($a['ctaText']) . '</a>';
        }
        return '<section class="group-hero"><h1>' . $title . '</h1>'
            . ($sub ? '<p class="group-hero__sub">' . $sub . '</p>' : '') . $cta . '</section>';
    }

    public static function product_cats(array $a): string
    {
        $terms = get_terms(['taxonomy' => 'hg_product_cat', 'hide_empty' => false]);
        if (is_wp_error($terms) || $terms === []) {
            return '';
        }
        $items = '';
        foreach ($terms as $t) {
            $items .= '<li><a href="' . esc_url(get_term_link($t)) . '">' . esc_html($t->name) . '</a></li>';
        }
        return '<section class="group-cats"><h2>' . esc_html($a['heading']) . '</h2><ul>' . $items . '</ul></section>';
    }

    public static function product_list(array $a): string
    {
        return self::post_list('hg_product', (int) ($a['count'] ?? 6), (string) $a['heading'], 'group-products');
    }

    public static function news_list(array $a): string
    {
        return self::post_list('hg_news', (int) ($a['count'] ?? 5), (string) $a['heading'], 'group-news');
    }

    public static function disclosure_list(array $a): string
    {
        $q = new \WP_Query([
            'post_type' => 'hg_disclosure',
            'posts_per_page' => (int) ($a['count'] ?? 5),
            'post_status' => 'publish',
            'orderby' => 'date',
            'order' => 'DESC',
        ]);
        if (!$q->have_posts()) {
            return '';
        }
        $items = '';
        while ($q->have_posts()) {
            $q->the_post();
            $no = esc_html((string) get_post_meta(get_the_ID(), 'document_no', true));
            $items .= '<li><a href="' . esc_url(get_permalink()) . '">' . esc_html(get_the_title()) . '</a>'
                . ($no ? '<span class="doc-no">' . $no . '</span>' : '')
                . '<time datetime="' . esc_attr(get_the_date('c')) . '">' . esc_html(get_the_date('Y-m-d')) . '</time></li>';
        }
        wp_reset_postdata();
        return '<section class="group-disclosures"><h2>' . esc_html($a['heading']) . '</h2><ul>' . $items . '</ul></section>';
    }

    public static function contact_cta(array $a): string
    {
        return '<p class="group-cta"><a href="' . esc_url($a['url'] ?? '/contact/') . '">'
            . esc_html($a['text'] ?? '联系我们') . '</a></p>';
    }

    private static function post_list(string $type, int $count, string $heading, string $class): string
    {
        $q = new \WP_Query([
            'post_type' => $type,
            'posts_per_page' => max(1, $count),
            'post_status' => 'publish',
            'orderby' => 'date',
            'order' => 'DESC',
        ]);
        if (!$q->have_posts()) {
            return '';
        }
        $items = '';
        while ($q->have_posts()) {
            $q->the_post();
            $items .= '<li><a href="' . esc_url(get_permalink()) . '">' . esc_html(get_the_title()) . '</a>'
                . '<time datetime="' . esc_attr(get_the_date('c')) . '">' . esc_html(get_the_date('Y-m-d')) . '</time></li>';
        }
        wp_reset_postdata();
        return '<section class="' . esc_attr($class) . '"><h2>' . esc_html($heading) . '</h2><ul>' . $items . '</ul></section>';
    }
}
