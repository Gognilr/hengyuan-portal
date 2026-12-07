<?php
/**
 * P07 公告、审核与人工价格测试夹具（全部虚构数据，幂等可重跑）。
 * 通过 wp eval-file 在独立本地测试容器内运行，输出 JSON 摘要。
 */

use GroupCore\AuditLog;
use GroupCore\Editorial;
use GroupCore\Materials;
use GroupCore\ModuleRegistry;
use GroupCore\Prices;
use GroupCore\Roles;

// 1. 确保角色与审计表升级到最新，并启用 M07/M08/M09 模块以覆盖招采、报价与公示
Roles::install();
AuditLog::install();
$enabled = ModuleRegistry::enabled();
foreach (['M02', 'M03', 'M07', 'M08', 'M09', 'M17'] as $mod) {
    if (!in_array($mod, $enabled, true)) {
        $enabled[] = $mod;
    }
}
update_option('group_enabled_modules', array_values(array_unique($enabled)));
// 重新注册 CPT 与重写规则
\GroupCore\PostTypes::register();
\GroupCore\MetaFields::register();
flush_rewrite_rules(false);

$password = 'p07-fictional-local-password';

$ensure_user = static function (string $login, string $name, string $role, array $sections) use ($password): int {
    $user = get_user_by('login', $login);
    if (!$user) {
        $uid = wp_insert_user([
            'user_login'   => $login,
            'user_pass'    => $password,
            'user_email'   => $login . '@example.invalid',
            'display_name' => $name,
            'role'         => $role,
        ]);
        if (is_wp_error($uid)) {
            throw new RuntimeException('Create user failed: ' . $uid->get_error_message());
        }
        $uid = (int) $uid;
    } else {
        $uid = (int) $user->ID;
        wp_update_user(['ID' => $uid, 'user_pass' => $password, 'display_name' => $name, 'role' => $role]);
    }
    update_user_option($uid, 'group_content_sections', $sections);
    return $uid;
};

$editor_a_id = $ensure_user('p07-editor-a', '编辑甲（测试）', 'hg_content_editor', [
    'hg_news', 'hg_product', 'hg_disclosure', 'hg_procurement', 'hg_price',
]);
$editor_b_id = $ensure_user('p07-editor-b', '编辑乙（测试）', 'hg_content_editor', [
    'hg_news', 'hg_product', 'hg_disclosure', 'hg_procurement', 'hg_price',
]);
$reviewer_id = $ensure_user('p07-reviewer', '审核乙（测试）', 'hg_dept_publisher', [
    'hg_disclosure', 'hg_procurement', 'hg_price',
]);

// 2. 创建两个真实 PDF 附件（不同字节，用于验证快照固化与替换不改动旧版）
$make_pdf_attachment = static function (string $filename, string $marker, int $author_id): array {
    $upload = wp_upload_dir();
    wp_mkdir_p($upload['path']);
    $pdf_bytes = "%PDF-1.4\n1 0 obj << /Type /Catalog >> endobj\n% " . $marker . "\n%%EOF\n";
    $target = trailingslashit($upload['path']) . $filename;
    file_put_contents($target, $pdf_bytes);
    $sha = hash_file('sha256', $target);

    $existing = get_posts([
        'post_type'      => 'attachment',
        'post_status'    => 'inherit',
        'posts_per_page' => 1,
        'meta_key'       => '_p07_marker',
        'meta_value'     => $marker,
    ]);
    if ($existing) {
        $att_id = (int) $existing[0]->ID;
        update_attached_file($att_id, $target);
    } else {
        $att_id = wp_insert_attachment([
            'post_mime_type' => 'application/pdf',
            'post_title'     => $filename,
            'post_status'    => 'inherit',
            'post_author'    => $author_id,
        ], $target);
        update_post_meta($att_id, '_p07_marker', $marker);
    }
    return ['id' => (int) $att_id, 'filename' => $filename, 'sha256' => $sha, 'path' => $target];
};

$att_v1 = $make_pdf_attachment('p07-tender-spec-v1.pdf', 'P07-ATTACHMENT-V1-20261207', $editor_a_id);
$att_v2 = $make_pdf_attachment('p07-tender-spec-v2.pdf', 'P07-ATTACHMENT-V2-20261207', $editor_a_id);
$att_disc = $make_pdf_attachment('p07-disclosure-v1.pdf', 'P07-DISCLOSURE-V1-20261207', $editor_a_id);

// 3. 创建两款测试产品用于人工价格验证
$ensure_product = static function (string $slug, string $title, string $grade_key, string $grade_name): int {
    $found = get_posts([
        'post_type'      => 'hg_product',
        'name'           => $slug,
        'post_status'    => ['publish', 'draft'],
        'posts_per_page' => 1,
    ]);
    if ($found) {
        $pid = (int) $found[0]->ID;
        wp_update_post(['ID' => $pid, 'post_status' => 'publish', 'post_title' => $title]);
    } else {
        $pid = (int) wp_insert_post([
            'post_type'    => 'hg_product',
            'post_name'    => $slug,
            'post_title'   => $title,
            'post_status'  => 'publish',
            'post_content' => 'P07 虚构测试产品，用于人工价格展示与历史记录验收。',
        ]);
    }
    update_post_meta($pid, '_hg_material_details', [
        'family' => '测试碳材系列',
        'specs'  => [
            ['key' => 'ash', 'label' => '灰分', 'unit' => '%', 'type' => 'number', 'order' => 1],
        ],
        'grades' => [
            ['key' => $grade_key, 'name' => $grade_name, 'values' => ['ash' => 0.25]],
        ],
        'documents' => [],
    ]);
    return $pid;
};

$product_a = $ensure_product('p07-price-product-a', 'P07 测试针状焦 A', 'HC-99', 'HC-99 牌号');
$product_b = $ensure_product('p07-price-product-b', 'P07 测试煅后焦 B', 'HC-88', 'HC-88 牌号');

// 清理之前遗留的 P07 测试公告/招采/报价/新闻
$old_test_posts = get_posts([
    'post_type'      => ['hg_procurement', 'hg_disclosure', 'hg_price', 'hg_news'],
    'post_status'    => ['publish', 'pending', 'draft', 'future', 'trash'],
    'posts_per_page' => -1,
    'meta_key'       => '_p07_fixture',
    'meta_value'     => '1',
    'fields'         => 'ids',
]);
foreach ($old_test_posts as $oid) {
    wp_delete_post((int) $oid, true);
}

$today = current_time('Y-m-d');
$yesterday = gmdate('Y-m-d', strtotime($today . ' -1 day'));
$day_minus_30 = gmdate('Y-m-d', strtotime($today . ' -30 days'));
$day_minus_20 = gmdate('Y-m-d', strtotime($today . ' -20 days'));
$day_plus_15 = gmdate('Y-m-d', strtotime($today . ' +15 days'));
$day_plus_30 = gmdate('Y-m-d', strtotime($today . ' +30 days'));

// 4. 创建一条已过期的招采公告（通过审批快照发布，用于验证归档过滤 + 单篇直达显示「已截止」）
$expired_proc_id = (int) wp_insert_post([
    'post_type'    => 'hg_procurement',
    'post_title'   => 'P07 已截止招采示例公告',
    'post_content' => '本条为 P07 虚构已截止招采，用于验证归档自动下线与单篇已截止徽章。',
    'post_status'  => 'pending',
    'post_author'  => $editor_a_id,
]);
update_post_meta($expired_proc_id, '_p07_fixture', '1');
update_post_meta($expired_proc_id, '_hg_submitted_by', $editor_a_id);
update_post_meta($expired_proc_id, 'document_no', 'HY-ZB-2026-EXP01');
update_post_meta($expired_proc_id, 'issuer', '恒源碳材采购部（虚构）');
update_post_meta($expired_proc_id, 'notice_kind', 'tender');
update_post_meta($expired_proc_id, 'publish_date', $day_minus_20);
update_post_meta($expired_proc_id, 'expiry_date', $yesterday);
$exp_res = Editorial::approve_and_publish($expired_proc_id, $reviewer_id);
if (is_wp_error($exp_res)) {
    throw new RuntimeException('Approve expired procurement failed: ' . $exp_res->get_error_message());
}

// 5. 创建一条普通新闻用于 V07 并发编辑冲突测试
$news_id = (int) wp_insert_post([
    'post_type'    => 'hg_news',
    'post_title'   => 'P07 并发编辑测试新闻（初始版）',
    'post_content' => '初始正文内容。',
    'post_status'  => 'publish',
    'post_author'  => $editor_a_id,
]);
update_post_meta($news_id, '_p07_fixture', '1');
update_post_meta($news_id, '_hg_edit_version', 1);

echo wp_json_encode([
    'password'        => $password,
    'today'           => $today,
    'yesterday'       => $yesterday,
    'day_minus_30'    => $day_minus_30,
    'day_minus_20'    => $day_minus_20,
    'day_plus_15'     => $day_plus_15,
    'day_plus_30'     => $day_plus_30,
    'users'           => [
        'editor_a' => ['id' => $editor_a_id, 'login' => 'p07-editor-a'],
        'editor_b' => ['id' => $editor_b_id, 'login' => 'p07-editor-b'],
        'reviewer' => ['id' => $reviewer_id, 'login' => 'p07-reviewer'],
    ],
    'attachments'     => [
        'v1'   => $att_v1,
        'v2'   => $att_v2,
        'disc' => $att_disc,
    ],
    'products'        => [
        'a' => ['id' => $product_a, 'url' => get_permalink($product_a)],
        'b' => ['id' => $product_b, 'url' => get_permalink($product_b)],
    ],
    'expired_proc'    => ['id' => $expired_proc_id, 'url' => get_permalink($expired_proc_id)],
    'news'            => ['id' => $news_id],
], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT);
