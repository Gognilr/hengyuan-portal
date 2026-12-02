<?php
/**
 * 产品详情（T04/04 产品页规格）：参数表前置、无价格（价格走 M08/人工报价）、
 * 资料下载取本条目附件、相关产品同分类、咨询入口带产品参数跳联系页（M11 表单在 T05）。
 */
defined('ABSPATH') || exit;
get_header();
while (have_posts()) {
    the_post();
    $id = get_the_ID();
    echo '<article class="product-detail">';
    the_title('<h1>', '</h1>');
    the_post_thumbnail('large');

    $rows = [
        'CAS' => 'cas', '纯度/规格' => 'purity', '包装' => 'packaging', '起订量' => 'moq',
        '产地' => 'origin', '执行标准' => 'standards', '危险类别' => 'hazard_class', '别名' => 'aliases',
    ];
    $trs = '';
    foreach ($rows as $label => $key) {
        $v = (string) get_post_meta($id, $key, true);
        if ($v !== '') {
            $trs .= '<tr><th>' . esc_html($label) . '</th><td>' . esc_html($v) . '</td></tr>';
        }
    }
    if ($trs) {
        echo '<table class="spec-table">' . $trs . '</table>';
    }

    if (class_exists('GroupCore\\Prices')) {
        echo \GroupCore\Prices::box_html($id);
    }

    echo '<div class="product-body">';
    the_content();
    echo '</div>';

    $files = get_attached_media('', $id);
    $docs = array_filter($files, static fn ($f) => $f->post_mime_type !== '' && !str_starts_with($f->post_mime_type, 'image/'));
    if ($docs) {
        echo '<section class="product-docs"><h2>资料下载</h2><ul>';
        foreach ($docs as $f) {
            echo '<li><a href="' . esc_url(wp_get_attachment_url($f->ID)) . '">' . esc_html($f->post_title) . '</a></li>';
        }
        echo '</ul></section>';
    }

    $cats = wp_get_post_terms($id, 'hg_product_cat', ['fields' => 'ids']);
    if ($cats && !is_wp_error($cats)) {
        $rel = new WP_Query([
            'post_type' => 'hg_product', 'posts_per_page' => 4,
            'post__not_in' => [$id], 'post_status' => 'publish',
            'tax_query' => [['taxonomy' => 'hg_product_cat', 'field' => 'term_id', 'terms' => $cats]],
        ]);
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

    echo '<p class="product-inquiry"><a href="' . esc_url(home_url('/contact/?product=' . $id)) . '">咨询该产品</a></p>';
    echo '</article>';
}
get_footer();
