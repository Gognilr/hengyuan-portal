<?php
/** 通用归档兜底：披露/招采/应用/研发/社会责任等类型共用（列表 + 日期 + 分页）。 */
defined('ABSPATH') || exit;
get_header();
echo '<h1>' . esc_html(get_the_archive_title()) . '</h1>';
if (have_posts()) {
    echo '<ul class="news-list">';
    while (have_posts()) {
        the_post();
        $no = (string) get_post_meta(get_the_ID(), 'document_no', true);
        echo '<li><a href="' . esc_url(get_permalink()) . '">' . esc_html(get_the_title()) . '</a>'
            . ($no ? '<span class="doc-no">' . esc_html($no) . '</span>' : '')
            . '<time datetime="' . esc_attr(get_the_date('c')) . '">' . esc_html(get_the_date('Y-m-d')) . '</time></li>';
    }
    echo '</ul>';
    the_posts_pagination();
} else {
    echo '<p>暂无内容。</p>';
}
get_footer();
