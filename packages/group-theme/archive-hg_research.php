<?php
/** 研发与工艺能力归档（M05）：按 process_order 工艺顺序展示研发专题与关联产品。 */
defined('ABSPATH') || exit;
get_header();
echo '<section class="archive-page">';
echo '<header class="archive-head"><h1>技术与研发</h1>'
    . '<p class="archive-lead">研究院能力、工艺路线、质量检测与技术服务专题，按工艺顺序呈现并关联对应产品。</p></header>';

$q = new WP_Query([
    'post_type'      => 'hg_research',
    'post_status'    => 'publish',
    'posts_per_page' => 24,
    'meta_key'       => 'process_order',
    'orderby'        => ['meta_value_num' => 'ASC', 'date' => 'DESC'],
]);
if (!$q->have_posts()) {
    $q = $GLOBALS['wp_query'];
}

if ($q->have_posts()) {
    echo '<ol class="research-grid">';
    while ($q->have_posts()) {
        $q->the_post();
        $id     = get_the_ID();
        $stage  = trim((string) get_post_meta($id, 'stage', true));
        $period = trim((string) get_post_meta($id, 'period', true));
        echo '<li class="research-card">'
            . '<div class="research-card__meta">'
            . ($stage !== '' ? '<span class="badge">' . esc_html($stage) . '</span>' : '')
            . ($period !== '' ? '<span>' . esc_html($period) . '</span>' : '')
            . '</div>'
            . '<h2><a href="' . esc_url(get_permalink()) . '">' . esc_html(get_the_title()) . '</a></h2>'
            . '<p>' . esc_html(wp_trim_words((string) get_the_excerpt(), 30)) . '</p>'
            . '</li>';
    }
    echo '</ol>';
    wp_reset_postdata();
} else {
    echo '<p class="empty-state">暂无研发专题内容。</p>';
}
echo '</section>';
get_footer();
