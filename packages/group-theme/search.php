<?php
/** 站内搜索结果（M16）：标题与摘要高亮交给浏览器，服务端只给干净列表。 */
defined('ABSPATH') || exit;
get_header();
echo '<h1>搜索：' . esc_html(get_search_query()) . '</h1>';
get_search_form();
if (have_posts()) {
    echo '<ul class="news-list">';
    while (have_posts()) {
        the_post();
        echo '<li><a href="' . esc_url(get_permalink()) . '">' . esc_html(get_the_title()) . '</a>'
            . '<p>' . esc_html(wp_trim_words((string) get_the_excerpt(), 40)) . '</p></li>';
    }
    echo '</ul>';
    the_posts_pagination();
} else {
    echo '<p>没有找到相关内容，请换个关键词试试。</p>';
}
get_footer();
