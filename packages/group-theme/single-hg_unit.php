<?php
/** 集团产业单位详情（M06）：保留完整公司关系与介绍，目标外链不可用时亦可独立阅读。 */
defined('ABSPATH') || exit;
get_header();
while (have_posts()) {
    the_post();
    $id       = get_the_ID();
    $url      = trim((string) get_post_meta($id, 'url', true));
    $relation = trim((string) get_post_meta($id, 'relation_type', true));
    $parent   = trim((string) get_post_meta($id, 'parent_unit', true));
    $region   = trim((string) get_post_meta($id, 'region', true));
    $scope    = trim((string) get_post_meta($id, 'business_scope', true));
    $note     = trim((string) get_post_meta($id, 'status_note', true));

    echo '<article class="unit-detail">';
    echo '<header class="detail-head">';
    if ($relation !== '') {
        echo '<p class="detail-eyebrow"><span class="badge">' . esc_html($relation) . '</span></p>';
    }
    the_title('<h1>', '</h1>');
    $meta_parts = array_filter([
        $parent !== '' ? '所属母体：' . $parent : '',
        $region !== '' ? '所在地区：' . $region : '',
    ]);
    if ($meta_parts !== []) {
        echo '<p class="detail-meta">' . esc_html(implode(' · ', $meta_parts)) . '</p>';
    }
    echo '</header>';

    if ($scope !== '') {
        echo '<p class="unit-detail__scope"><strong>主营范围：</strong>' . esc_html($scope) . '</p>';
    }
    if ($note !== '') {
        echo '<p class="unit-detail__note" role="note">' . esc_html($note) . '</p>';
    }
    if ($url !== '') {
        echo '<p class="unit-detail__cta"><a class="btn-primary" href="' . esc_url($url) . '" rel="noopener">访问该成员企业网站 →</a></p>';
    }

    echo '<div class="prose">';
    the_content();
    echo '</div>';
    echo '<p><a class="btn-secondary" href="' . esc_url(get_post_type_archive_link('hg_unit')) . '">← 返回集团产业列表</a></p>';
    echo '</article>';
}
get_footer();
