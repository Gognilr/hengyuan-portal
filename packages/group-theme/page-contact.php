<?php
/**
 * Template Name: 联系我们
 * 联系页（M11）：联系方式来自站点配置（group_contact_* 选项），下方为线索表单区块。
 */
defined('ABSPATH') || exit;
get_header();
while (have_posts()) {
    the_post();
    the_title('<h1>', '</h1>');
    $rows = [
        '电话' => 'group_contact_phone', '邮箱' => 'group_contact_email', '地址' => 'group_contact_address',
    ];
    $trs = '';
    foreach ($rows as $label => $key) {
        $v = (string) get_option($key, '');
        if ($v !== '') {
            $trs .= '<tr><th>' . esc_html($label) . '</th><td>' . esc_html($v) . '</td></tr>';
        }
    }
    if ($trs) {
        echo '<table class="spec-table contact-table">' . $trs . '</table>';
    }
    $product = isset($_GET['product']) ? absint($_GET['product']) : 0;
    $req_type = isset($_GET['type']) ? sanitize_key(wp_unslash((string) $_GET['type'])) : 'inquiry';
    $form_type = in_array($req_type, ['inquiry', 'complaint'], true) ? $req_type : 'inquiry';
    if (trim((string) get_the_content()) !== '') {
        the_content();
    } else {
        $attrs = ['formType' => $form_type];
        if ($product) {
            $attrs['productId'] = $product;
        }
        echo do_blocks('<!-- wp:group/lead-form ' . wp_json_encode($attrs) . ' /-->');
    }
}
get_footer();
