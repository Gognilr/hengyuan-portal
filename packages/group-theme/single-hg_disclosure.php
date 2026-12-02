<?php
/** 披露详情（M09）：文号与日期前置，正文附件为正式文件下载。 */
defined('ABSPATH') || exit;
get_header();
while (have_posts()) {
    the_post();
    $id = get_the_ID();
    echo '<article class="disclosure-detail">';
    the_title('<h1>', '</h1>');
    $rows = ['文号' => 'document_no', '发布日期' => 'publish_date', '生效日期' => 'effective_date', '失效日期' => 'expiry_date'];
    $trs = '';
    foreach ($rows as $label => $key) {
        $v = (string) get_post_meta($id, $key, true);
        if ($v !== '') {
            $trs .= '<tr><th>' . esc_html($label) . '</th><td>' . esc_html($v) . '</td></tr>';
        }
    }
    if ($trs) { echo '<table class="spec-table">' . $trs . '</table>'; }
    the_content();
    $files = get_attached_media('', $id);
    $docs = array_filter($files, static fn ($f) => $f->post_mime_type !== '' && !str_starts_with($f->post_mime_type, 'image/'));
    if ($docs) {
        echo '<section class="product-docs"><h2>正式文件</h2><ul>';
        foreach ($docs as $f) {
            echo '<li><a href="' . esc_url(wp_get_attachment_url($f->ID)) . '">' . esc_html($f->post_title) . '</a></li>';
        }
        echo '</ul></section>';
    }
    echo '</article>';
}
get_footer();
