<?php
/** 新闻媒体详情（M02）：普通新闻、海外动态、视频、期刊 PDF 翻页预览与下载。 */
defined('ABSPATH') || exit;
get_header();
while (have_posts()) {
    the_post();
    $id          = get_the_ID();
    $media_kind  = trim((string) get_post_meta($id, 'media_kind', true));
    $issue_no    = trim((string) get_post_meta($id, 'issue_no', true));
    $pdf_id      = absint(get_post_meta($id, 'pdf_attachment_id', true));
    $pdf_url     = $pdf_id > 0 ? (string) wp_get_attachment_url($pdf_id) : '';
    $video_url   = trim((string) get_post_meta($id, 'video_url', true));
    $ext_url     = trim((string) get_post_meta($id, 'external_url', true));

    echo '<article class="news-detail" data-media-kind="' . esc_attr($media_kind !== '' ? $media_kind : 'news') . '">';
    echo '<header class="detail-head">';
    if ($issue_no !== '') {
        echo '<p class="detail-eyebrow"><span class="badge">' . esc_html($issue_no) . '</span></p>';
    }
    the_title('<h1>', '</h1>');
    echo '<p class="detail-meta"><time datetime="' . esc_attr(get_the_date('c')) . '">' . esc_html(get_the_date('Y-m-d')) . '</time></p>';
    echo '</header>';

    if ($video_url !== '') {
        echo '<section class="news-video"><video controls preload="metadata" src="' . esc_url($video_url) . '">您的浏览器不支持视频播放，请<a href="' . esc_url($video_url) . '">下载视频</a>。</video></section>';
    }

    echo '<div class="prose">';
    the_content();
    echo '</div>';

    if ($pdf_url !== '') {
        echo '<section id="journal-reader" class="journal-reader js-pdf-viewer" data-pdf-url="' . esc_url($pdf_url) . '">'
            . '<div class="journal-reader__toolbar">'
            . '<h2>PDF 在线预览</h2>'
            . '<div class="journal-reader__controls">'
            . '<button type="button" class="btn-secondary js-pdf-prev">上一页</button>'
            . '<span class="journal-reader__page">第 <strong class="js-pdf-page-num">1</strong> 页</span>'
            . '<button type="button" class="btn-secondary js-pdf-next">下一页</button>'
            . '<a class="btn-primary" href="' . esc_url($pdf_url) . '" download>下载完整 PDF</a>'
            . '</div></div>'
            . '<div class="journal-reader__frame">'
            . '<iframe class="js-pdf-iframe" title="' . esc_attr(get_the_title() . ' PDF 预览') . '" src="' . esc_url($pdf_url . '#page=1') . '" loading="lazy"></iframe>'
            . '</div>'
            . '<p class="journal-reader__fallback">若浏览器未启用内置 PDF 预览，可直接<a href="' . esc_url($pdf_url) . '" download>点击此处下载 PDF 文件</a>。</p>'
            . '</section>';
    }

    if ($ext_url !== '') {
        echo '<p class="news-ext-link"><a class="btn-secondary" href="' . esc_url($ext_url) . '" rel="noopener" target="_blank">访问相关外部来源 ↗</a></p>';
    }

    echo '</article>';
    the_post_navigation();
}
get_footer();
