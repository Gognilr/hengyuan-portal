<?php
if (home_url() !== 'http://127.0.0.1:18331' || GROUP_CORE_VERSION !== '0.2.0') {
    WP_CLI::error('Use the upgraded P03 hytcl loopback instance.');
}

[$news_id, $revision_id, $editor_id, $reviewer_id] = array_map('intval', $args);
$editor = get_user_by('login', 'p03-editor');
$reviewer = get_user_by('login', 'p03-reviewer');
$handler = get_user_by('login', 'p03-handler');
$lookup = static function (string $type, string $key): WP_Post {
    $posts = get_posts([
        'post_type' => $type, 'post_status' => ['draft', 'pending', 'publish', 'private'],
        'meta_key' => '_p03_fixture', 'meta_value' => $key, 'numberposts' => 2,
    ]);
    if (count($posts) !== 1) {
        WP_CLI::error('Expected a single P03 fixture for ' . $key);
    }
    return $posts[0];
};
$notice = $lookup('hg_disclosure', 'p03-test-notice');
$old_notice = $lookup('hg_disclosure', 'p03-test-old-notice');
$product = $lookup('hg_product', 'p03-test-material');
$lead = $lookup('hg_lead', 'p03-test-lead');
$news = get_post($news_id);

if ($editor->ID !== $editor_id || $reviewer->ID !== $reviewer_id
    || $editor->roles !== ['hg_content_editor'] || $reviewer->roles !== ['hg_dept_publisher']
    || user_can($editor, 'read_post', $lead->ID) || !user_can($handler, 'read_post', $lead->ID)
    || !user_can($editor, 'edit_post', $product->ID)
    || user_can($editor, 'publish_hg_disclosures') || !user_can($reviewer, 'hg_review_hg_disclosure')
    || user_can($reviewer, 'hg_review_hg_procurement')) {
    WP_CLI::error('Account continuity, section grants or read permissions differ from acceptance.');
}
if ($notice->post_status !== 'pending' || $old_notice->post_status !== 'publish'
    || $old_notice->post_content !== 'P03 TEST published notice.'
    || $product->post_status !== 'draft' || $lead->post_status !== 'private'
    || get_post_meta($lead->ID, 'lead_status', true) !== 'in_progress'
    || get_post_meta($notice->ID, 'document_no', true) !== 'P03-TEST-001'
    || $news->post_status !== 'publish' || !str_contains($news->post_content, 'P03 TEST revision one.')) {
    WP_CLI::error('Persisted objects differ from the accepted operations.');
}
$details = get_post_meta($product->ID, GroupCore\Materials::META, true);
if (!in_array($details['grades'][0]['values']['ash'], [0, 0.0], true)
    || !in_array($details['grades'][0]['values']['size']['min'], [0, 0.0], true)
    || $details['grades'][0]['values']['finish'] !== '0' || $details['grades'][1]['values']['ash'] !== null
    || array_key_exists('size', $details['grades'][1]['values'])) {
    WP_CLI::error('Persisted zero and missing values were conflated.');
}
global $wpdb;
$table = $wpdb->prefix . 'group_audit';
foreach ([
    ['status:draft->pending', $notice->ID, $editor_id, ''],
    ['revision:saved', $news_id, $editor_id, null],
    ['revision:restored', $news_id, $editor_id, 'revision_id=' . $revision_id],
    ['lead:status', $lead->ID, $handler->ID, 'in_progress'],
] as [$action, $object_id, $actor, $summary]) {
    $row = $wpdb->get_row($wpdb->prepare(
        "SELECT * FROM {$table} WHERE action = %s AND object_id = %d AND user_id = %d ORDER BY id DESC LIMIT 1",
        $action, $object_id, $actor
    ));
    if (!$row || !$row->created_at_gmt || ($summary !== null && $row->summary !== $summary)
        || ($summary === null && !preg_match('/^revision_id=\d+$/', $row->summary))) {
        WP_CLI::error('Missing or incorrect audit entry: ' . $action);
    }
    echo wp_json_encode($row, JSON_UNESCAPED_UNICODE) . "\n";
}
WP_CLI::success('Persisted actor, section, state, revision, audit and material checks passed.');
