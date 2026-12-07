<?php
/** 研发专题详情（M05）：阶段、周期、正文与关联产品。 */
defined('ABSPATH') || exit;
get_header();
while (have_posts()) {
    the_post();
    $id     = get_the_ID();
    $stage  = trim((string) get_post_meta($id, 'stage', true));
    $period = trim((string) get_post_meta($id, 'period', true));
    echo '<article class="research-detail">';
    echo '<header class="detail-head">';
    if ($stage !== '' || $period !== '') {
        echo '<p class="detail-eyebrow">'
            . ($stage !== '' ? '<span class="badge">' . esc_html($stage) . '</span> ' : '')
            . ($period !== '' ? '<span>' . esc_html($period) . '</span>' : '')
            . '</p>';
    }
    the_title('<h1>', '</h1>');
    echo '</header>';
    echo '<div class="prose">';
    the_content();
    echo '</div>';

    $ids = array_values(array_filter(array_map('absint', explode(',', (string) get_post_meta($id, 'product_ids', true)))));
    if ($ids) {
        $rel = new WP_Query(['post_type' => 'hg_product', 'post__in' => $ids, 'post_status' => 'publish', 'posts_per_page' => -1]);
        if ($rel->have_posts()) {
            echo '<section class="product-related"><h2>关联产品</h2><ul class="relation-list">';
            while ($rel->have_posts()) {
                $rel->the_post();
                echo '<li><a href="' . esc_url(get_permalink()) . '">' . esc_html(get_the_title()) . '</a></li>';
            }
            echo '</ul></section>';
            wp_reset_postdata();
        }
    }
    echo '</article>';
}
get_footer();
