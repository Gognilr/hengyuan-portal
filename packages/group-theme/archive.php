<?php
/** 通用归档兜底：披露/招采/应用/研发/社会责任等类型共用（编号 + 截止状态 + 日期 + 分页）。 */
defined('ABSPATH') || exit;
get_header();
echo '<section class="archive-section">';
echo '<h1>' . esc_html(get_the_archive_title()) . '</h1>';
if (have_posts()) {
    echo '<ul class="news-list notice-list">';
    while (have_posts()) {
        the_post();
        $id = (int) get_the_ID();
        $type = (string) get_post_type($id);
        $snap = (in_array($type, \GroupCore\Roles::IMPORTANT, true) && class_exists('GroupCore\\Editorial'))
            ? \GroupCore\Editorial::get_public_snapshot($id)
            : null;
        $title = is_array($snap) && !empty($snap['title']) ? (string) $snap['title'] : get_the_title();
        $no = is_array($snap) && isset($snap['meta']['document_no'])
            ? (string) $snap['meta']['document_no']
            : (string) get_post_meta($id, 'document_no', true);
        $expiry = is_array($snap) && isset($snap['meta']['expiry_date'])
            ? (string) $snap['meta']['expiry_date']
            : (string) get_post_meta($id, 'expiry_date', true);
        $is_expired = function_exists('GroupCore\\group_is_expired') ? \GroupCore\group_is_expired($id) : false;

        echo '<li data-post-id="' . $id . '">'
            . '<a href="' . esc_url(get_permalink()) . '">' . esc_html($title) . '</a>'
            . ($no !== '' ? '<span class="doc-no">' . esc_html($no) . '</span>' : '')
            . ($is_expired ? '<span class="notice-badge notice-badge--expired">已截止</span>' : '')
            . ($expiry !== '' ? '<span class="notice-expiry">截止：' . esc_html($expiry) . '</span>' : '')
            . '<time datetime="' . esc_attr(get_the_date('c')) . '">' . esc_html(get_the_date('Y-m-d')) . '</time></li>';
    }
    echo '</ul>';
    the_posts_pagination();
} else {
    echo '<p>暂无内容。</p>';
}
echo '</section>';
get_footer();
