<?php
/** 应用与产业链节点详情（M04）：所属产业链/阶段 + 正文 + 关联产品及有效报价。 */
defined('ABSPATH') || exit;
get_header();
while (have_posts()) {
    the_post();
    $id    = get_the_ID();
    $cname = trim((string) get_post_meta($id, 'chain_name', true));
    $stage = trim((string) get_post_meta($id, 'chain_stage', true));
    $order = (int) get_post_meta($id, 'chain_order', true);

    echo '<article class="application-detail">';
    echo '<header class="detail-head">';
    if ($cname !== '') {
        echo '<p class="detail-eyebrow"><span class="badge">' . esc_html($cname) . '</span>'
            . ($stage !== '' ? ' <span>' . esc_html($stage) . '</span>' : '')
            . ($order > 0 ? ' <span>节点 ' . esc_html(sprintf('%02d', $order)) . '</span>' : '')
            . '</p>';
    }
    the_title('<h1>', '</h1>');
    echo '</header>';
    the_post_thumbnail('large');
    echo '<div class="prose">';
    the_content();
    echo '</div>';

    $ids = array_values(array_filter(array_map('absint', explode(',', (string) get_post_meta($id, 'product_ids', true)))));
    if ($ids) {
        $rel = new WP_Query(['post_type' => 'hg_product', 'post__in' => $ids, 'post_status' => 'publish', 'posts_per_page' => -1]);
        if ($rel->have_posts()) {
            $m08_on = class_exists('GroupCore\\ModuleRegistry') && \GroupCore\ModuleRegistry::is_enabled('M08');
            echo '<section class="product-related"><h2>节点关联产品与有效报价</h2><ul class="relation-list">';
            while ($rel->have_posts()) {
                $rel->the_post();
                $pid = get_the_ID();
                $price_part = '';
                if ($m08_on && class_exists('GroupCore\\Prices')) {
                    $cur = \GroupCore\Prices::current($pid);
                    if (is_array($cur)) {
                        $price_part = ' — <span class="chain-node__price">' . esc_html(\GroupCore\Prices::format_quote($cur)) . '</span>';
                    }
                }
                echo '<li><a href="' . esc_url(get_permalink()) . '">' . esc_html(get_the_title()) . '</a>' . $price_part . '</li>';
            }
            echo '</ul></section>';
            wp_reset_postdata();
        }
    }
    echo '</article>';
}
get_footer();
