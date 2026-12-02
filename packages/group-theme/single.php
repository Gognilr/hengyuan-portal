<?php
/** 通用单篇兜底。 */
defined('ABSPATH') || exit;
get_header();
while (have_posts()) {
    the_post();
    echo '<article>';
    the_title('<h1>', '</h1>');
    echo '<time datetime="' . esc_attr(get_the_date('c')) . '">' . esc_html(get_the_date('Y-m-d')) . '</time>';
    the_content();
    echo '</article>';
}
get_footer();
