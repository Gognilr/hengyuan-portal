<?php
namespace GroupCore;

defined('ABSPATH') || exit;

/**
 * 搜索与传播底座（M16/T07）+ 双语输出侧（M15 的最小实现，待 T01 对照验证定型）：
 * - 每条内容可填 seo_title / seo_description，未填时回退标题与摘要；
 * - OG 基础标签与描述输出；
 * - 语言关联用 lang + translation_of 两个字段表达：页面输出 hreflang 互指，
 *   语言切换区块据此跳转。若 T01 结论改用 Polylang，本类整体由过滤器 group_seo_enabled 关闭。
 */
final class Seo
{
    public static function register(): void
    {
        add_action('init', static function (): void {
            $types = ['post', 'page', 'hg_product', 'hg_news', 'hg_application', 'hg_research',
                      'hg_disclosure', 'hg_procurement', 'hg_responsibility', 'hg_job', 'hg_unit'];
            foreach ($types as $t) {
                foreach (['seo_title', 'seo_description'] as $k) {
                    register_post_meta($t, $k, [
                        'type' => 'string', 'single' => true, 'show_in_rest' => true,
                        'sanitize_callback' => 'sanitize_text_field',
                        'auth_callback' => static fn (): bool => current_user_can('edit_posts'),
                    ]);
                }
                register_post_meta($t, 'lang', [
                    'type' => 'string', 'single' => true, 'show_in_rest' => true,
                    'sanitize_callback' => 'sanitize_key',
                    'auth_callback' => static fn (): bool => current_user_can('edit_posts'),
                ]);
                register_post_meta($t, 'translation_of', [
                    'type' => 'integer', 'single' => true, 'show_in_rest' => true,
                    'sanitize_callback' => 'absint',
                    'auth_callback' => static fn (): bool => current_user_can('edit_posts'),
                ]);
            }
        });

        add_action('wp_head', static function (): void {
            if (!apply_filters('group_seo_enabled', true) || !is_singular()) {
                return;
            }
            $id = get_the_ID();
            $desc = (string) get_post_meta($id, 'seo_description', true);
            if ($desc === '') {
                $desc = wp_trim_words((string) get_the_excerpt(), 40);
            }
            if ($desc !== '') {
                echo '<meta name="description" content="' . esc_attr($desc) . '">' . "\n";
            }
            echo '<meta property="og:title" content="' . esc_attr(get_the_title()) . '">' . "\n";
            echo '<meta property="og:type" content="article">' . "\n";
            echo '<meta property="og:url" content="' . esc_url(get_permalink()) . '">' . "\n";
            $thumb = get_the_post_thumbnail_url($id, 'large');
            if ($thumb) {
                echo '<meta property="og:image" content="' . esc_url($thumb) . '">' . "\n";
            }
            // hreflang：与关联译文互指（x-default 指向中文原件）。
            $lang = (string) get_post_meta($id, 'lang', true) ?: 'zh';
            $other = self::counterpart($id);
            if ($other) {
                $other_lang = (string) get_post_meta($other, 'lang', true) ?: 'en';
                echo '<link rel="alternate" hreflang="' . esc_attr($lang) . '" href="' . esc_url(get_permalink($id)) . '">' . "\n";
                echo '<link rel="alternate" hreflang="' . esc_attr($other_lang) . '" href="' . esc_url(get_permalink($other)) . '">' . "\n";
                $zh = $lang === 'zh' ? $id : $other;
                echo '<link rel="alternate" hreflang="x-default" href="' . esc_url(get_permalink($zh)) . '">' . "\n";
            }
        }, 5);

        // 文档标题：seo_title 优先。
        add_filter('document_title_parts', static function (array $parts): array {
            if (is_singular()) {
                $t = (string) get_post_meta(get_the_ID(), 'seo_title', true);
                if ($t !== '') {
                    $parts['title'] = $t;
                }
            }
            return $parts;
        });
    }

    /** 找到双向关联的译文条目 ID（任一方向登记即可）。 */
    public static function counterpart(int $id): ?int
    {
        $direct = (int) get_post_meta($id, 'translation_of', true);
        if ($direct > 0 && get_post_status($direct) === 'publish') {
            return $direct;
        }
        $found = get_posts([
            'post_type' => get_post_type($id) ?: 'post',
            'post_status' => 'publish', 'fields' => 'ids', 'posts_per_page' => 1,
            'meta_key' => 'translation_of', 'meta_value' => $id,
        ]);
        return $found ? (int) $found[0] : null;
    }
}
