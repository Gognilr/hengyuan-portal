<?php
// Seed fictional objects after upgrading the two test sites in place.
if (home_url() !== 'http://127.0.0.1:18331' || GROUP_CORE_VERSION !== '0.2.0') {
    WP_CLI::error('Use the upgraded P03 hytcl loopback instance.');
}

function p03_post(string $type, string $slug, string $status, int $author, string $body = ''): int
{
    $existing = get_posts([
        'post_type' => $type, 'post_status' => ['draft', 'pending', 'publish', 'private'],
        'meta_key' => '_p03_fixture', 'meta_value' => $slug,
        'fields' => 'ids', 'numberposts' => 1,
    ]);
    $id = wp_insert_post([
        'ID' => $existing[0] ?? 0, 'post_type' => $type, 'post_status' => $status,
        'post_name' => $slug, 'post_title' => strtoupper($slug), 'post_author' => $author, 'post_content' => $body,
    ], true);
    if (is_wp_error($id)) {
        WP_CLI::error($id->get_error_message());
    }
    update_post_meta($id, '_p03_fixture', $slug);
    return $id;
}

$editor = get_user_by('login', 'p03-editor');
$reviewer = get_user_by('login', 'p03-reviewer');
if (!$editor || !$reviewer || (int) get_option('group_roles_version') !== 1
    || $editor->roles !== ['hg_content_editor'] || $reviewer->roles !== ['hg_dept_publisher']
    || user_can($editor, 'edit_posts') || user_can($reviewer, 'publish_posts')
    || !user_can($editor, 'publish_hg_newss') || !user_can($reviewer, 'hg_review_hg_disclosure')) {
    WP_CLI::error('Existing accounts did not gain the expected P03 capabilities.');
}
$admin = get_user_by('login', 'p01-local-admin');
$handler = get_user_by('login', 'p03-handler');
if (!$handler) {
    $handler_id = wp_insert_user([
        'user_login' => 'p03-handler', 'user_pass' => 'p03-fictional-local-password',
        'user_email' => 'p03-handler@example.test', 'role' => 'hg_lead_handler',
    ]);
    $handler = is_wp_error($handler_id) ? $handler_id : get_userdata($handler_id);
}
if (!$handler instanceof WP_User || !user_can($handler, 'edit_hg_leads')) {
    WP_CLI::error('Could not create the fictional handler.');
}
update_user_option($editor->ID, 'group_content_sections', ['hg_news', 'hg_product', 'hg_application', 'hg_disclosure']);
update_user_option($reviewer->ID, 'group_content_sections', ['hg_disclosure']);
update_option('timezone_string', 'Asia/Shanghai');

$product = p03_post('hg_product', 'p03-test-material', 'draft', $editor->ID);
$public = p03_post('hg_product', 'p03-test-public-material', 'publish', $admin->ID);
$app = p03_post('hg_application', 'p03-test-application', 'draft', $editor->ID);
$research = p03_post('hg_research', 'p03-test-research', 'publish', $admin->ID);
$lead = p03_post('hg_lead', 'p03-test-lead', 'private', $editor->ID);
update_post_meta($lead, 'contact_name', 'P03 TEST Person');
update_post_meta($lead, 'contact_info', 'p03-fictional-contact@example.test');
update_post_meta($lead, 'message', 'P03 TEST consultation');
update_post_meta($lead, 'lead_status', 'new');

$procurement = p03_post('hg_procurement', 'p03-test-procurement', 'pending', $editor->ID, 'P03 TEST excluded notice.');
$notice = p03_post('hg_disclosure', 'p03-test-notice', 'draft', $editor->ID, 'P03 TEST notice body.');
$old_notice = p03_post('hg_disclosure', 'p03-test-old-notice', 'publish', $admin->ID, 'P03 TEST published notice.');

$attachment = get_page_by_path('p03-test-datasheet', OBJECT, 'attachment');
if (!$attachment) {
    $pdf = "%PDF-1.4\n";
    $offsets = [0];
    $objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 144 144] /Contents 4 0 R >>',
        "<< /Length 0 >>\nstream\nendstream",
    ];
    foreach ($objects as $i => $object) {
        $number = $i + 1;
        $offsets[] = strlen($pdf);
        $pdf .= "$number 0 obj\n$object\nendobj\n";
    }
    $xref = strlen($pdf);
    $pdf .= "xref\n0 5\n0000000000 65535 f \n";
    foreach (array_slice($offsets, 1) as $offset) {
        $pdf .= sprintf("%010d 00000 n \n", $offset);
    }
    $pdf .= "trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n$xref\n%%EOF\n";
    $upload = wp_upload_bits('p03-test-datasheet.pdf', null, $pdf);
    if ($upload['error']) {
        WP_CLI::error($upload['error']);
    }
    $id = wp_insert_attachment([
        'post_name' => 'p03-test-datasheet', 'post_title' => 'P03 TEST datasheet',
        'post_mime_type' => 'application/pdf', 'post_author' => $editor->ID,
    ], $upload['file'], $product, true);
    if (is_wp_error($id)) {
        WP_CLI::error($id->get_error_message());
    }
    $attachment = get_post($id);
}
$file = get_attached_file($attachment->ID);
$material = [
    'family' => 'TEST carbon', 'language' => 'zh', 'research_ids' => [$research],
    'specs' => [
        ['key' => 'ash', 'label' => 'TEST ash', 'unit' => '%', 'kind' => 'number', 'dimension' => 'ratio', 'order' => 0],
        ['key' => 'size', 'label' => 'TEST size', 'unit' => 'mm', 'kind' => 'range', 'dimension' => 'length', 'order' => 1],
        ['key' => 'finish', 'label' => 'TEST finish', 'unit' => '', 'kind' => 'text', 'dimension' => 'surface', 'order' => 2],
    ],
    'grades' => [
        ['key' => 'TEST-ZERO', 'name' => 'TEST ZERO', 'values' => ['ash' => 0, 'size' => ['min' => 0, 'max' => 2], 'finish' => '0']],
        ['key' => 'TEST-MISSING', 'name' => 'TEST MISSING', 'values' => ['ash' => null]],
    ],
    'documents' => [[
        'file_key' => 'test-data-sheet', 'version' => 'v1', 'attachment_id' => $attachment->ID,
        'file_name' => wp_basename($file), 'mime' => 'application/pdf', 'bytes' => filesize($file),
        'sha256' => hash_file('sha256', $file), 'language' => 'zh', 'source' => 'P03 fixture',
        'license' => 'TEST only', 'visibility' => 'public',
    ]],
];
echo wp_json_encode([
    'origin' => home_url(), 'other' => 'http://127.0.0.1:18332', 'editorId' => $editor->ID,
    'reviewerId' => $reviewer->ID, 'handlerId' => $handler->ID, 'product' => $product,
    'application' => $app, 'lead' => $lead, 'research' => $research, 'publicProduct' => $public,
    'notice' => $notice, 'procurement' => $procurement, 'oldNotice' => $old_notice,
    'material' => $material, 'fileUrl' => wp_get_attachment_url($attachment->ID),
], JSON_UNESCAPED_SLASHES | JSON_UNESCAPED_UNICODE) . "\n";
