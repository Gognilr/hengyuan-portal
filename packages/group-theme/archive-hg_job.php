<?php
/** 招聘归档（M12）：过期岗位由 group-core 的 Expiry 过滤自动下线。 */
defined('ABSPATH') || exit;
get_header();
echo '<h1>人才招聘</h1>';
if (have_posts()) {
    echo '<ul class="job-list">';
    while (have_posts()) {
        the_post();
        $loc = (string) get_post_meta(get_the_ID(), 'work_location', true);
        $num = (int) get_post_meta(get_the_ID(), 'headcount', true);
        echo '<li><a href="' . esc_url(get_permalink()) . '">' . esc_html(get_the_title()) . '</a>'
            . ($loc ? '<span>' . esc_html($loc) . '</span>' : '')
            . ($num ? '<span>' . $num . ' 人</span>' : '')
            . '<time>' . esc_html(get_the_date('Y-m-d')) . '</time></li>';
    }
    echo '</ul>';
    the_posts_pagination();
} else {
    echo '<p>暂无在招岗位。</p>';
}
get_footer();
