<?php
/** 集团产业与公司关系归档（M06）：展示各成员企业关系、区域、介绍与子站入口。 */
defined('ABSPATH') || exit;
get_header();
echo '<section class="archive-page">';
echo '<header class="archive-head"><h1>集团产业与成员企业</h1>'
    . '<p class="archive-lead">展示集团旗下各产业板块、成员企业股权/业务关系及本地分站入口；当分站外部目标暂不可达时，仍可查阅本站完整企业介绍。</p></header>';
if (have_posts()) {
    echo '<ul class="unit-grid">';
    while (have_posts()) {
        the_post();
        $id       = get_the_ID();
        $url      = trim((string) get_post_meta($id, 'url', true));
        $relation = trim((string) get_post_meta($id, 'relation_type', true));
        $parent   = trim((string) get_post_meta($id, 'parent_unit', true));
        $region   = trim((string) get_post_meta($id, 'region', true));
        $scope    = trim((string) get_post_meta($id, 'business_scope', true));
        $note     = trim((string) get_post_meta($id, 'status_note', true));

        echo '<li class="unit-card">'
            . '<div class="unit-card__meta">'
            . ($relation !== '' ? '<span class="badge">' . esc_html($relation) . '</span>' : '')
            . ($parent !== '' ? '<span class="unit-card__parent">隶属：' . esc_html($parent) . '</span>' : '')
            . ($region !== '' ? '<span class="unit-card__region">' . esc_html($region) . '</span>' : '')
            . '</div>'
            . '<h2 class="unit-card__name"><a href="' . esc_url(get_permalink()) . '">' . esc_html(get_the_title()) . '</a></h2>'
            . '<p class="unit-card__summary">' . esc_html($scope !== '' ? $scope : wp_trim_words((string) get_the_excerpt(), 36)) . '</p>'
            . ($note !== '' ? '<p class="unit-card__note">' . esc_html($note) . '</p>' : '')
            . '<div class="unit-card__actions">'
            . '<a class="btn-secondary" href="' . esc_url(get_permalink()) . '">查看公司介绍</a>'
            . ($url !== '' ? '<a class="btn-primary unit-card__visit" href="' . esc_url($url) . '" rel="noopener">进入站点 →</a>' : '')
            . '</div></li>';
    }
    echo '</ul>';
    the_posts_pagination();
} else {
    echo '<p class="empty-state">暂无产业单位记录。</p>';
}
echo '</section>';
get_footer();
