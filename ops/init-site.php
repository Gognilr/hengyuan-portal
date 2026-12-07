<?php

use Symfony\Component\Yaml\Yaml;

$site_id  = (string) getenv('SITE_ID');
$site_dir = '/srv/sites/' . $site_id;
$site     = Yaml::parseFile($site_dir . '/site.yaml');
$is_fresh = ($args[0] ?? '0') === '1';

if (!is_array($site)) {
    fwrite(STDERR, "[init-site][ERROR] 无法解析 {$site_dir}/site.yaml\n");
    exit(1);
}

$modules_enabled = isset($site['modules_enabled']) && is_array($site['modules_enabled'])
    ? array_values(array_map('strval', $site['modules_enabled']))
    : ['M01', 'M02', 'M09', 'M11', 'M14', 'M16', 'M17'];

// 1. 模块启用集与站点基础设置（首装写入默认值；重复初始化使用 add_option 保留编辑已做调整）。
if ($is_fresh) {
    update_option('group_enabled_modules', $modules_enabled);
    update_option('permalink_structure', '/%postname%/');
    update_option('blog_public', '0');
    if (!empty($site['name'])) {
        update_option('blogname', (string) $site['name']);
    }
    if (isset($site['tagline'])) {
        update_option('blogdescription', (string) $site['tagline']);
    }
    if (class_exists('GroupCore\\PostTypes')) {
        \GroupCore\PostTypes::register();
    }
} else {
    add_option('group_enabled_modules', $modules_enabled);
}

// 2. 消费 site.yaml 中的品牌样式配置（brand → group_brand_config）。
$brand_raw = isset($site['brand']) && is_array($site['brand']) ? $site['brand'] : [];
$brand_cfg = [
    'site'         => $site_id,
    'en_name'      => (string) ($site['en_name'] ?? ($site['name'] ?? $site_id)),
    'en_tagline'   => (string) ($site['en_tagline'] ?? ($site['tagline'] ?? '')),
    'primary'      => (string) ($brand_raw['primary'] ?? '#12543B'),
    'hover'        => (string) ($brand_raw['hover'] ?? '#0B402C'),
    'graphite'     => (string) ($brand_raw['graphite'] ?? '#202825'),
    'background'   => (string) ($brand_raw['background'] ?? '#FFFFFF'),
    'mist'         => (string) ($brand_raw['mist'] ?? '#F1F4F1'),
    'title_font'   => (string) ($brand_raw['title_font'] ?? ''),
    'header_style' => (string) ($brand_raw['header_style'] ?? 'clean'),
    'price_mode'   => (string) ($site['price_mode'] ?? 'manual'),
];
if ($is_fresh) {
    update_option('group_brand_config', $brand_cfg);
} else {
    add_option('group_brand_config', $brand_cfg);
}

// 3. 消费 site.yaml 中的联系方式、备案、版权与外链配置。
$contact = isset($site['contact']) && is_array($site['contact']) ? $site['contact'] : [];
$contact_map = [
    'group_contact_phone'   => (string) ($contact['phone'] ?? ''),
    'group_contact_email'   => (string) ($contact['email'] ?? ''),
    'group_contact_address' => (string) ($contact['address'] ?? ''),
    'group_icp'             => (string) ($contact['icp'] ?? ''),
    'group_copyright'       => (string) ($contact['copyright'] ?? ''),
];
foreach ($contact_map as $opt_key => $opt_val) {
    if ($opt_val === '') {
        continue;
    }
    if ($is_fresh) {
        update_option($opt_key, $opt_val);
    } else {
        add_option($opt_key, $opt_val);
    }
}

if (isset($site['friend_links']) && is_array($site['friend_links'])) {
    $links_json = wp_json_encode($site['friend_links'], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
    if ($links_json !== false) {
        if ($is_fresh) {
            update_option('group_friend_links', $links_json);
        } else {
            add_option('group_friend_links', $links_json);
        }
    }
}

// 4. 消费 site.yaml 中的导航配置（navigation.primary / navigation.footer），供主题按当前启用的模块动态过滤渲染。
if (isset($site['navigation']) && is_array($site['navigation'])) {
    $nav_cfg = [
        'primary' => isset($site['navigation']['primary']) && is_array($site['navigation']['primary'])
            ? array_values($site['navigation']['primary']) : [],
        'footer'  => isset($site['navigation']['footer']) && is_array($site['navigation']['footer'])
            ? array_values($site['navigation']['footer']) : [],
    ];
    if ($is_fresh) {
        update_option('group_site_navigation', $nav_cfg);
    } else {
        add_option('group_site_navigation', $nav_cfg);
    }
}

// 辅助：将块定义数组序列化为 Gutenberg 注释标记，并检查模块启用一致性（docs/05-modules.md）。
$active_modules = get_option('group_enabled_modules', $modules_enabled);
if (!is_array($active_modules)) {
    $active_modules = $modules_enabled;
}
$block_module_map = class_exists('GroupCore\\Blocks') && method_exists('GroupCore\\Blocks', 'block_module_map')
    ? \GroupCore\Blocks::block_module_map()
    : [
        'group/material-index'      => 'M03',
        'group/product-cats'        => 'M03',
        'group/product-list'        => 'M03',
        'group/value-chain'         => 'M04',
        'group/tech-feature'        => 'M05',
        'group/units'               => 'M06',
        'group/international-news'  => 'M06',
        'group/price-box'           => 'M08',
        'group/price-board'         => 'M08',
        'group/disclosure-list'     => 'M09',
        'group/responsibility-list' => 'M10',
        'group/lead-form'           => 'M11',
        'group/contact-cta'         => 'M11',
        'group/job-list'            => 'M12',
        'group/links'               => 'M14',
        'group/news-list'           => 'M02',
        'group/journal-shelf'       => 'M02',
        'group/company-profile'     => 'M01',
    ];

$init_warnings = [];
$build_blocks_markup = static function (array $blocks, string $source_label) use ($block_module_map, $active_modules, &$init_warnings): string {
    $parts = [];
    foreach ($blocks as $entry) {
        if (empty($entry['block'])) {
            continue;
        }
        $name  = (string) $entry['block'];
        $attrs = isset($entry['attrs']) && is_array($entry['attrs']) ? $entry['attrs'] : [];
        $req_mod = $block_module_map[$name] ?? null;
        if ($req_mod !== null && !in_array($req_mod, $active_modules, true)) {
            $msg = "[init-site][WARN] {$source_label} 中的章节 {$name} 依赖模块 {$req_mod}，但当前站点未启用该模块（建议启用 {$req_mod} 或移除该章节）。";
            $init_warnings[] = $msg;
            fwrite(STDERR, $msg . "\n");
        }
        if ($attrs !== []) {
            $json = wp_json_encode($attrs, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            $parts[] = "<!-- wp:{$name} {$json} /-->";
        } else {
            $parts[] = "<!-- wp:{$name} /-->";
        }
    }
    return implode("\n\n", $parts);
};

// 5. 按 sites/<site>/home.json 初始化可编辑静态首页（幂等：已有首页内容时不覆盖）。
$home_cfg = null;
$home_json_path = $site_dir . '/home.json';
if (is_readable($home_json_path)) {
    $decoded = json_decode((string) file_get_contents($home_json_path), true);
    if (is_array($decoded)) {
        $home_cfg = $decoded;
    }
}

if (is_array($home_cfg) && !empty($home_cfg['blocks']) && is_array($home_cfg['blocks'])) {
    $block_markup = $build_blocks_markup($home_cfg['blocks'], "{$site_id}/home.json");
    $front_id     = (int) get_option('page_on_front', 0);
    $front_post   = $front_id > 0 ? get_post($front_id) : null;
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

// 6. 按 site.yaml 的 pages 清单幂等创建基础页面（含默认 /contact/）。
$page_specs = isset($site['pages']) && is_array($site['pages']) ? $site['pages'] : [];
$has_contact_spec = false;
foreach ($page_specs as $ps) {
    if (($ps['slug'] ?? '') === 'contact') {
        $has_contact_spec = true;
        break;
    }
}
if (!$has_contact_spec) {
    $page_specs[] = [
        'slug'     => 'contact',
        'title'    => '联系我们',
        'en_title' => 'Contact Us',
        'template' => 'page-contact.php',
        'module'   => 'M11',
    ];
}

$created_pages = [];
foreach ($page_specs as $ps) {
    $slug = sanitize_title((string) ($ps['slug'] ?? ''));
    if ($slug === '') {
        continue;
    }
    $req_mod = (string) ($ps['module'] ?? '');
    if ($req_mod !== '' && !in_array($req_mod, $active_modules, true)) {
        continue;
    }
    $title    = (string) ($ps['title'] ?? $slug);
    $template = (string) ($ps['template'] ?? '');
    $content  = '';
    if (!empty($ps['blocks']) && is_array($ps['blocks'])) {
        $content = $build_blocks_markup($ps['blocks'], "{$site_id}/site.yaml:pages/{$slug}");
    } elseif (!empty($ps['content'])) {
        $content = (string) $ps['content'];
    }

    $page_obj = get_page_by_path($slug, OBJECT, 'page');
    $pid = 0;
    if (!$page_obj || $page_obj->post_status === 'trash') {
        $inserted = wp_insert_post([
            'post_type'    => 'page',
            'post_status'  => 'publish',
            'post_name'    => $slug,
            'post_title'   => $title,
            'post_content' => $content,
        ], true);
        if (!is_wp_error($inserted)) {
            $pid = (int) $inserted;
            if ($template !== '') {
                update_post_meta($pid, '_wp_page_template', $template);
            }
        }
    } else {
        $pid = (int) $page_obj->ID;
        if ($template !== '' && get_post_meta($pid, '_wp_page_template', true) === '') {
            update_post_meta($pid, '_wp_page_template', $template);
        }
    }
    if ($pid > 0) {
        $created_pages[$slug] = [
            'id'       => $pid,
            'en_title' => (string) ($ps['en_title'] ?? $title),
            'template' => $template,
        ];
    }
}

update_option('group_init_report', [
    'site'     => $site_id,
    'warnings' => $init_warnings,
    'time'     => gmdate('c'),
]);

// 7. 当 M15 启用且 Polylang 可用时，幂等初始化中/英文语言与基础双语页面配对。
if (in_array('M15', $active_modules, true) && class_exists('GroupCore\\I18n')) {
    $langs = isset($site['languages']) && is_array($site['languages']) ? $site['languages'] : ['zh', 'en'];
    \GroupCore\I18n::ensure_default_languages($langs);

    $front_id = (int) get_option('page_on_front', 0);
    if ($front_id > 0 && get_post($front_id)) {
        \GroupCore\I18n::set_post_lang($front_id, 'zh');
        if (\GroupCore\I18n::get_translation($front_id, 'en') === null) {
            $en_home = get_page_by_path('home-en', OBJECT, 'page');
            if (!$en_home || $en_home->post_status === 'trash') {
                if (is_array($home_cfg) && !empty($home_cfg['en_blocks']) && is_array($home_cfg['en_blocks'])) {
                    $en_home_blocks = $build_blocks_markup($home_cfg['en_blocks'], "{$site_id}/home.json:en_blocks");
                } else {
                    $en_name = (string) ($site['en_name'] ?? ($site['name'] ?? $site_id));
                    $en_sub  = (string) ($site['en_tagline'] ?? '');
                    $en_home_blocks = $build_blocks_markup([
                        [
                            'block' => 'group/hero',
                            'attrs' => [
                                'title'    => $en_name,
                                'subtitle' => $en_sub,
                                'ctaText'  => 'Contact Us',
                                'ctaUrl'   => '/en/contact/',
                            ],
                        ],
                    ], "{$site_id}/default-en");
                }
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

    foreach ($created_pages as $slug => $info) {
        $zh_id = (int) $info['id'];
        \GroupCore\I18n::set_post_lang($zh_id, 'zh');
        if (\GroupCore\I18n::get_translation($zh_id, 'en') === null) {
            $en_slug = $slug . '-en';
            $en_page = get_page_by_path($en_slug, OBJECT, 'page');
            if (!$en_page || $en_page->post_status === 'trash') {
                $en_id = wp_insert_post([
                    'post_type'    => 'page',
                    'post_status'  => 'publish',
                    'post_name'    => $en_slug,
                    'post_title'   => $info['en_title'],
                    'post_content' => '',
                ], true);
            } else {
                $en_id = (int) $en_page->ID;
            }
            if (!is_wp_error($en_id) && (int) $en_id > 0) {
                if ($info['template'] !== '') {
                    update_post_meta((int) $en_id, '_wp_page_template', $info['template']);
                }
                \GroupCore\I18n::save_translations(['zh' => $zh_id, 'en' => (int) $en_id]);
            }
        }
    }
}
