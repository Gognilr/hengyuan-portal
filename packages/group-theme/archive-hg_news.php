<?php
/** 新闻归档（M02）：分类筛选 + 日期列表。 */
defined('ABSPATH') || exit;
get_header();
echo '<h1>新闻</h1>';
if (have_posts()) {
    echo '<ul class="news-list">';
    while (have_posts()) {
        the_post();
        echo '<li><a href="' . esc_url(get_permalink()) . '">' . esc_html(get_the_title()) . '</a>'
            . '<time datetime="' . esc_attr(get_the_date('c')) . '">' . esc_html(get_the_date('Y-m-d')) . '</time>'
            . '<p>' . esc_html(wp_trim_words((string) get_the_excerpt(), 40)) . '</p></li>';
    }
    echo '</ul>';
    the_posts_pagination();
} else {
    echo '<p>暂无新闻。</p>';
}
get_footer();
