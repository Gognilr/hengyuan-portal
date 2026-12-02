<?php
/** 新闻详情（M02）：标题、日期、正文、图库（正文内媒体）、上下篇。 */
defined('ABSPATH') || exit;
get_header();
while (have_posts()) {
    the_post();
    echo '<article class="news-detail">';
    the_title('<h1>', '</h1>');
    echo '<time datetime="' . esc_attr(get_the_date('c')) . '">' . esc_html(get_the_date('Y-m-d')) . '</time>';
    the_content();
    echo '</article>';
    the_post_navigation();
}
get_footer();
