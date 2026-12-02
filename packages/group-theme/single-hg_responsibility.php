<?php
/** 社会责任详情（M10）：正文 + 报告类附件下载。 */
defined('ABSPATH') || exit;
get_header();
while (have_posts()) {
    the_post();
    $id = get_the_ID();
    echo '<article class="responsibility-detail">';
    the_title('<h1>', '</h1>');
    the_content();
    $files = get_attached_media('', $id);
    $docs = array_filter($files, static fn ($f) => $f->post_mime_type !== '' && !str_starts_with($f->post_mime_type, 'image/'));
    if ($docs) {
        echo '<section class="product-docs"><h2>报告与资料</h2><ul>';
        foreach ($docs as $f) {
            echo '<li><a href="' . esc_url(wp_get_attachment_url($f->ID)) . '">' . esc_html($f->post_title) . '</a></li>';
        }
        echo '</ul></section>';
    }
    echo '</article>';
}
get_footer();
