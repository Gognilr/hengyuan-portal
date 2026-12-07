<?php

use Symfony\Component\Yaml\Yaml;

$site_id = (string) getenv('SITE_ID');
$site_dir = '/srv/sites/' . $site_id;
$site = Yaml::parseFile($site_dir . '/site.yaml');

// 首装按 site.yaml 写入默认模块集；重复初始化用 add_option 保留编辑已做调整（含空列表）。
if ($args[0] === '1') {
    update_option('group_enabled_modules', $site['modules_enabled']);
    update_option('permalink_structure', '/%postname%/');
    update_option('blog_public', '0');
    if (class_exists('GroupCore\\PostTypes')) {
        \GroupCore\PostTypes::register();
    }
} else {
    add_option('group_enabled_modules', $site['modules_enabled']);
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
$contact_id = 0;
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
        $contact_id = (int) $cid;
        update_post_meta($contact_id, '_wp_page_template', 'page-contact.php');
    }
} else {
    $contact_id = (int) $contact_page->ID;
    if (get_post_meta($contact_id, '_wp_page_template', true) === '') {
        update_post_meta($contact_id, '_wp_page_template', 'page-contact.php');
    }
}

// 3. 当 M15 启用且 Polylang 可用时，幂等初始化中/英文语言与基础双语页面配对。
$enabled_modules = get_option('group_enabled_modules', []);
if (is_array($enabled_modules) && in_array('M15', $enabled_modules, true) && class_exists('GroupCore\\I18n')) {
    $langs = isset($site['languages']) && is_array($site['languages']) ? $site['languages'] : ['zh', 'en'];
    \GroupCore\I18n::ensure_default_languages($langs);

    $front_id = (int) get_option('page_on_front', 0);
    if ($front_id > 0 && get_post($front_id)) {
        \GroupCore\I18n::set_post_lang($front_id, 'zh');
        if (\GroupCore\I18n::get_translation($front_id, 'en') === null) {
            $en_home = get_page_by_path('home-en', OBJECT, 'page');
            if (!$en_home || $en_home->post_status === 'trash') {
                $en_home_blocks = implode("\n\n", [
                    '<!-- wp:group/hero {"title":"Hengyuan Carbon Materials","subtitle":"Industrial carbon materials with clear specifications, multi-grade comparisons, and technical documentation.","ctaText":"Browse Materials","ctaUrl":"/en/products/"} /-->',
                    '<!-- wp:group/material-index {"heading":"Materials & Applications","count":6} /-->',
                    '<!-- wp:group/contact-cta {"heading":"Technical Inquiry & Samples","summary":"Contact our engineering team for grade selection, technical data sheets, or sample support.","text":"Contact Us","url":"/en/contact/"} /-->',
                ]);
                $en_home_id = wp_insert_post([
                    'post_type'    => 'page',
                    'post_status'  => 'publish',
                    'post_name'    => 'home-en',
                    'post_title'   => 'Home',
                    'post_content' => $en_home_blocks,
                ], true);
            } else {
                $en_home_id = (int) $en_home->ID;
            }
            if (!is_wp_error($en_home_id) && (int) $en_home_id > 0) {
                \GroupCore\I18n::save_translations(['zh' => $front_id, 'en' => (int) $en_home_id]);
            }
        }
    }

    if ($contact_id > 0 && get_post($contact_id)) {
        \GroupCore\I18n::set_post_lang($contact_id, 'zh');
        if (\GroupCore\I18n::get_translation($contact_id, 'en') === null) {
            $en_contact = get_page_by_path('contact-en', OBJECT, 'page');
            if (!$en_contact || $en_contact->post_status === 'trash') {
                $en_contact_id = wp_insert_post([
                    'post_type'    => 'page',
                    'post_status'  => 'publish',
                    'post_name'    => 'contact-en',
                    'post_title'   => 'Contact Us',
                    'post_content' => '',
                ], true);
            } else {
                $en_contact_id = (int) $en_contact->ID;
            }
            if (!is_wp_error($en_contact_id) && (int) $en_contact_id > 0) {
                update_post_meta((int) $en_contact_id, '_wp_page_template', 'page-contact.php');
                \GroupCore\I18n::save_translations(['zh' => $contact_id, 'en' => (int) $en_contact_id]);
            }
        }
    }
}
