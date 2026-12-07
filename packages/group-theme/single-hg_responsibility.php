<?php
/** 社会责任详情（M10）：正文 + 独立维护的报告附件（report_attachment_id 及挂载的非图片附件）。 */
defined('ABSPATH') || exit;
get_header();
while (have_posts()) {
    the_post();
    $id        = get_the_ID();
    $topic     = trim((string) get_post_meta($id, 'topic_type', true));
    $year      = trim((string) get_post_meta($id, 'report_year', true));
    $report_id = absint(get_post_meta($id, 'report_attachment_id', true));

    echo '<article class="responsibility-detail">';
    echo '<header class="detail-head">';
    if ($topic !== '' || $year !== '') {
        echo '<p class="detail-eyebrow">'
            . ($topic !== '' ? '<span class="badge">' . esc_html($topic) . '</span> ' : '')
            . ($year !== '' ? '<span>' . esc_html($year) . '</span>' : '')
            . '</p>';
    }
    the_title('<h1>', '</h1>');
    echo '</header>';
    echo '<div class="prose">';
    the_content();
    echo '</div>';

    $docs = [];
    if ($report_id > 0) {
        $rep = get_post($report_id);
        if ($rep && $rep->post_type === 'attachment') {
            $docs[$rep->ID] = $rep;
        }
    }
    foreach (get_attached_media('', $id) as $f) {
        if ($f->post_mime_type !== '' && !str_starts_with($f->post_mime_type, 'image/')) {
            $docs[$f->ID] = $f;
        }
    }

    if ($docs !== []) {
        echo '<section class="product-docs"><h2>报告与公开资料</h2><ul class="doc-list">';
        foreach ($docs as $f) {
            $url  = (string) wp_get_attachment_url($f->ID);
            $path = get_attached_file($f->ID);
            $size = ($path && is_file($path)) ? size_format((int) filesize($path), 1) : '';
            echo '<li class="doc-row"><div class="doc-row__info"><strong class="doc-row__title">' . esc_html($f->post_title) . '</strong>'
                . ($size !== '' ? '<span class="doc-row__meta">' . esc_html($size) . '</span>' : '')
                . '</div><a class="doc-row__action" href="' . esc_url($url) . '" download>下载报告</a></li>';
        }
        echo '</ul></section>';
    }
    echo '</article>';
}
get_footer();
