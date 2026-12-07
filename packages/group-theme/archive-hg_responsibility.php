<?php
/** 社会责任归档（M10）：环保、公益、可持续发展条目与独立报告 PDF 下载。 */
defined('ABSPATH') || exit;
get_header();
echo '<section class="archive-page">';
echo '<header class="archive-head"><h1>社会责任与可持续发展</h1>'
    . '<p class="archive-lead">环保治理、社会公益、安全生产与年度可持续发展报告（正文与报告附件独立维护）。</p></header>';
if (have_posts()) {
    echo '<ul class="csr-grid">';
    while (have_posts()) {
        the_post();
        $id        = get_the_ID();
        $topic     = trim((string) get_post_meta($id, 'topic_type', true));
        $year      = trim((string) get_post_meta($id, 'report_year', true));
        $report_id = absint(get_post_meta($id, 'report_attachment_id', true));
        $report_url = $report_id > 0 ? (string) wp_get_attachment_url($report_id) : '';
        echo '<li class="csr-card">'
            . '<div class="csr-card__meta">'
            . ($topic !== '' ? '<span class="badge">' . esc_html($topic) . '</span>' : '')
            . ($year !== '' ? '<span>' . esc_html($year) . '</span>' : '')
            . '</div>'
            . '<h2><a href="' . esc_url(get_permalink()) . '">' . esc_html(get_the_title()) . '</a></h2>'
            . '<p>' . esc_html(wp_trim_words((string) get_the_excerpt(), 36)) . '</p>'
            . '<div class="csr-card__actions">'
            . '<a class="btn-secondary" href="' . esc_url(get_permalink()) . '">阅读正文</a>'
            . ($report_url !== '' ? '<a class="btn-primary" href="' . esc_url($report_url) . '" download>下载报告 PDF</a>' : '')
            . '</div></li>';
    }
    echo '</ul>';
    the_posts_pagination();
} else {
    echo '<p class="empty-state">暂无社会责任条目。</p>';
}
echo '</section>';
get_footer();
