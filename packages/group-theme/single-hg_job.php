<?php
/** 岗位详情（M12）：过期显示结束标记，应聘入口走线索表单（jobId）。 */
defined('ABSPATH') || exit;
get_header();
while (have_posts()) {
    the_post();
    $id = get_the_ID();
    echo '<article class="job-detail">';
    the_title('<h1>', '</h1>');
    if (function_exists('GroupCore\\group_is_expired') && \GroupCore\group_is_expired($id)) {
        echo '<p class="expired-note">该岗位已结束。</p>';
    }
    $loc = (string) get_post_meta($id, 'work_location', true);
    $num = (int) get_post_meta($id, 'headcount', true);
    $exp = (string) get_post_meta($id, 'expiry_date', true);
    $trs = '';
    if ($loc) { $trs .= '<tr><th>工作地点</th><td>' . esc_html($loc) . '</td></tr>'; }
    if ($num) { $trs .= '<tr><th>招聘人数</th><td>' . $num . '</td></tr>'; }
    if ($exp) { $trs .= '<tr><th>截止日期</th><td>' . esc_html($exp) . '</td></tr>'; }
    if ($trs) { echo '<table class="spec-table">' . $trs . '</table>'; }
    the_content();
    echo do_blocks('<!-- wp:group/lead-form {"heading":"应聘该岗位","formType":"application","jobId":' . $id . '} /-->');
    echo '</article>';
}
get_footer();
