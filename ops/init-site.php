<?php

use Symfony\Component\Yaml\Yaml;

$site_id = (string) getenv('SITE_ID');
$site_dir = '/srv/sites/' . $site_id;
$site = Yaml::parseFile($site_dir . '/site.yaml');

// add_option preserves an editor's existing choices, including an empty module list.
add_option('group_enabled_modules', $site['modules_enabled']);

if ($args[0] === '1') {
    update_option('permalink_structure', '/%postname%/');
    update_option('blog_public', '0');
}

// 1. 按 sites/<site>/home.json 初始化可编辑静态首页（幂等：已有首页内容时不覆盖）。
$home_json_path = $site_dir . '/home.json';
if (is_readable($home_json_path)) {
    $home_cfg = json_decode((string) file_get_contents($home_json_path), true);
    if (is_array($home_cfg) && !empty($home_cfg['blocks']) && is_array($home_cfg['blocks'])) {
        $markup_parts = [];
        foreach ($home_cfg['blocks'] as $entry) {
            if (empty($entry['block'])) {
                continue;
            }
            $name = (string) $entry['block'];
            $attrs = isset($entry['attrs']) && is_array($entry['attrs']) ? $entry['attrs'] : [];
            if ($attrs !== []) {
                $json = wp_json_encode($attrs, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
                $markup_parts[] = "<!-- wp:{$name} {$json} /-->";
            } else {
                $markup_parts[] = "<!-- wp:{$name} /-->";
            }
        }
        $block_markup = implode("\n\n", $markup_parts);

        $front_id = (int) get_option('page_on_front', 0);
        $front_post = $front_id > 0 ? get_post($front_id) : null;
        if (!$front_post || $front_post->post_status === 'trash') {
            $existing = get_page_by_path('home', OBJECT, 'page');
            if ($existing && $existing->post_status !== 'trash') {
                $front_id = (int) $existing->ID;
                if (trim((string) $existing->post_content) === '') {
                    wp_update_post(['ID' => $front_id, 'post_content' => $block_markup]);
                }
            } else {
                $created = wp_insert_post([
                    'post_type'    => 'page',
                    'post_status'  => 'publish',
                    'post_name'    => 'home',
                    'post_title'   => '首页',
                    'post_content' => $block_markup,
                ], true);
                if (!is_wp_error($created)) {
                    $front_id = (int) $created;
                }
            }
            if ($front_id > 0) {
                update_option('show_on_front', 'page');
                update_option('page_on_front', $front_id);
            }
        }
    }
}

// 2. 确保 /contact/ 联系与询价页面存在（幂等：不覆盖已有内容）。
$contact_page = get_page_by_path('contact', OBJECT, 'page');
if (!$contact_page || $contact_page->post_status === 'trash') {
    $cid = wp_insert_post([
        'post_type'    => 'page',
        'post_status'  => 'publish',
        'post_name'    => 'contact',
        'post_title'   => '联系我们',
        'post_content' => '',
    ], true);
    if (!is_wp_error($cid)) {
        update_post_meta((int) $cid, '_wp_page_template', 'page-contact.php');
    }
} elseif (get_post_meta($contact_page->ID, '_wp_page_template', true) === '') {
    update_post_meta($contact_page->ID, '_wp_page_template', 'page-contact.php');
}
