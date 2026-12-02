<?php
/**
 * Template Name: 资料下载
 * 资料下载页（M14）：聚合媒体分类 hg_media_cat 下的附件，按分类分组。
 */
defined('ABSPATH') || exit;
get_header();
while (have_posts()) {
    the_post();
    the_title('<h1>', '</h1>');
    the_content();
    $terms = get_terms(['taxonomy' => 'hg_media_cat', 'hide_empty' => true]);
    if (!is_wp_error($terms)) {
        foreach ($terms as $t) {
            $files = get_posts([
                'post_type' => 'attachment', 'post_status' => 'inherit', 'posts_per_page' => -1,
                'tax_query' => [['taxonomy' => 'hg_media_cat', 'field' => 'term_id', 'terms' => [$t->term_id]]],
            ]);
            if (!$files) {
                continue;
            }
            echo '<section class="downloads-group"><h2>' . esc_html($t->name) . '</h2><ul>';
            foreach ($files as $f) {
                echo '<li><a href="' . esc_url(wp_get_attachment_url($f->ID)) . '">' . esc_html($f->post_title) . '</a></li>';
            }
            echo '</ul></section>';
        }
    }
}
get_footer();
