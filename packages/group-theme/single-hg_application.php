<?php
/** 应用详情（M04）：所属行业 + 正文 + 关联产品（product_ids 逗号分隔）。 */
defined('ABSPATH') || exit;
get_header();
while (have_posts()) {
    the_post();
    $id = get_the_ID();
    echo '<article class="application-detail">';
    the_title('<h1>', '</h1>');
    the_post_thumbnail('large');
    the_content();
    $ids = array_filter(array_map('absint', explode(',', (string) get_post_meta($id, 'product_ids', true))));
    if ($ids) {
        $rel = new WP_Query(['post_type' => 'hg_product', 'post__in' => $ids, 'post_status' => 'publish', 'posts_per_page' => -1]);
        if ($rel->have_posts()) {
            echo '<section class="product-related"><h2>相关产品</h2><ul>';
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
