<?php
/** 产品归档（T04）：按分类筛选，条目显示名称、分类与关键规格摘要。 */
defined('ABSPATH') || exit;
get_header();
echo '<h1>产品</h1>';
$terms = get_terms(['taxonomy' => 'hg_product_cat', 'hide_empty' => true]);
if (!is_wp_error($terms) && $terms) {
    echo '<ul class="filter-terms">';
    foreach ($terms as $t) {
        echo '<li><a href="' . esc_url(get_term_link($t)) . '">' . esc_html($t->name) . '</a></li>';
    }
    echo '</ul>';
}
if (have_posts()) {
    echo '<ul class="product-grid">';
    while (have_posts()) {
        the_post();
        $purity = (string) get_post_meta(get_the_ID(), 'purity', true);
        $cas = (string) get_post_meta(get_the_ID(), 'cas', true);
        echo '<li class="product-card"><a href="' . esc_url(get_permalink()) . '">'
            . get_the_post_thumbnail(get_the_ID(), 'medium')
            . '<span class="product-card__name">' . esc_html(get_the_title()) . '</span>'
            . ($cas ? '<span class="product-card__meta">CAS ' . esc_html($cas) . '</span>' : '')
            . ($purity ? '<span class="product-card__meta">' . esc_html($purity) . '</span>' : '')
            . '</a></li>';
    }
    echo '</ul>';
    the_posts_pagination();
} else {
    echo '<p>暂无产品。</p>';
}
get_footer();
