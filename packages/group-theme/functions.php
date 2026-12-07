<?php
/**
 * 集团共享主题引导：只做支持声明、菜单、品牌变量层与脚本加载。
 * 业务逻辑一律在 group-core 插件，主题停用不丢内容与功能。
 */
defined('ABSPATH') || exit;

add_action('after_setup_theme', static function (): void {
    add_theme_support('title-tag');
    add_theme_support('post-thumbnails');
    add_theme_support('responsive-embeds');
    add_theme_support('html5', ['search-form', 'gallery', 'caption', 'style', 'script']);
    register_nav_menus([
        'primary' => '主导航',
        'footer'  => '页脚导航',
        'utility' => '顶部工具（语言/搜索/联系）',
    ]);
});

/**
 * 读取站点配置注入的品牌参数（由 ops/init-site.php 从 sites/<site>/site.yaml 写入）。
 *
 * @return array<string,string>
 */
function group_theme_brand_config(): array
{
    $cfg = get_option('group_brand_config', []);
    return is_array($cfg) ? $cfg : [];
}

/**
 * 校验十六进制颜色字符串，防止非法 CSS 注入。
 */
function group_theme_safe_hex(string $color, string $fallback): string
{
    $c = trim($color);
    return preg_match('/^#[0-9A-Fa-f]{6}$/', $c) ? $c : $fallback;
}

/**
 * 返回经过当前站点启用模块过滤的导航项列表。
 *
 * @return array<int,array{label:string,url:string,module:string}>
 */
function group_theme_nav_items(string $slot = 'primary'): array
{
    $i18n_ready = class_exists('GroupCore\\I18n');
    $is_en = $i18n_ready && \GroupCore\I18n::is_en();
    $lurl = static fn (string $path): string => str_starts_with($path, 'http')
        ? $path
        : ($i18n_ready ? \GroupCore\I18n::home_url($path) : home_url($path));
    $mod_on = static fn (string $mod): bool => $mod === '' || !class_exists('GroupCore\\ModuleRegistry') || \GroupCore\ModuleRegistry::is_enabled($mod);

    $saved = get_option('group_site_navigation', null);
    $raw = is_array($saved) && isset($saved[$slot]) && is_array($saved[$slot]) ? $saved[$slot] : [];

    if ($raw === []) {
        $raw = [
            ['label' => '产品与应用', 'en_label' => 'Materials', 'url' => '/products/', 'module' => 'M03'],
            ['label' => '集团产业', 'en_label' => 'Industries', 'url' => '/industries/', 'module' => 'M06'],
            ['label' => '技术与研发', 'en_label' => 'Research', 'url' => '/research/', 'module' => 'M05'],
            ['label' => '新闻动态', 'en_label' => 'News', 'url' => '/news/', 'module' => 'M02'],
            ['label' => '采购与公示', 'en_label' => 'Notices', 'url' => '/notices/', 'module' => 'M09'],
            ['label' => '社会责任', 'en_label' => 'Responsibility', 'url' => '/responsibility/', 'module' => 'M10'],
            ['label' => '资料下载', 'en_label' => 'Downloads', 'url' => '/downloads/', 'module' => 'M14'],
            ['label' => '人才招聘', 'en_label' => 'Careers', 'url' => '/careers/', 'module' => 'M12'],
            ['label' => '联系我们', 'en_label' => 'Contact', 'url' => '/contact/', 'module' => 'M11'],
        ];
    }

    $items = [];
    foreach ($raw as $entry) {
        if (!is_array($entry) || empty($entry['url'])) {
            continue;
        }
        $module = (string) ($entry['module'] ?? '');
        if (!$mod_on($module)) {
            continue;
        }
        $label = $is_en && !empty($entry['en_label'])
            ? (string) $entry['en_label']
            : (string) ($entry['label'] ?? '');
        if ($label === '') {
            continue;
        }
        $items[] = [
            'label'  => $label,
            'url'    => $lurl((string) $entry['url']),
            'module' => $module,
        ];
    }
    return $items;
}

add_filter('body_class', static function (array $classes): array {
    $brand = group_theme_brand_config();
    $style = sanitize_html_class((string) ($brand['header_style'] ?? 'clean'));
    if ($style !== '') {
        $classes[] = 'site-brand--' . $style;
    }
    $site = sanitize_html_class((string) ($brand['site'] ?? ''));
    if ($site !== '') {
        $classes[] = 'site-id--' . $site;
    }
    return $classes;
});

add_action('wp_enqueue_scripts', static function (): void {
    $ver = '0.8.0';
    wp_enqueue_style('group-tokens', get_theme_file_uri('assets/tokens.css'), [], $ver);
    wp_enqueue_style('group-theme', get_stylesheet_uri(), ['group-tokens'], $ver);
    wp_enqueue_style('group-site', get_theme_file_uri('assets/site.css'), ['group-theme'], $ver);
    wp_enqueue_script('group-site-js', get_theme_file_uri('assets/site.js'), [], $ver, true);

    // 全景脚本与样式仅在全景页且 M13 启用时按需加载（docs/05-modules.md & V11）。
    if (
        is_page_template('page-panorama.php')
        && (!class_exists('GroupCore\\ModuleRegistry') || \GroupCore\ModuleRegistry::is_enabled('M13'))
    ) {
        wp_enqueue_style('group-panorama', get_theme_file_uri('assets/panorama.css'), ['group-site'], $ver);
        wp_enqueue_script('group-panorama-js', get_theme_file_uri('assets/panorama.js'), [], $ver, true);
    }

    // 将 sites/<site>/site.yaml 的品牌配色与展示字体注入 :root 变量层，实现同版制品按站换肤。
    $brand = group_theme_brand_config();
    if ($brand !== []) {
        $primary   = group_theme_safe_hex((string) ($brand['primary'] ?? ''), '#12543B');
        $hover     = group_theme_safe_hex((string) ($brand['hover'] ?? ''), '#0B402C');
        $graphite  = group_theme_safe_hex((string) ($brand['graphite'] ?? ''), '#202825');
        $paper     = group_theme_safe_hex((string) ($brand['background'] ?? ''), '#FFFFFF');
        $mist      = group_theme_safe_hex((string) ($brand['mist'] ?? ''), '#F1F4F1');
        $css_vars  = [
            "--brand: {$primary};",
            "--brand-deep: {$hover};",
            "--graphite: {$graphite};",
            "--paper: {$paper};",
            "--mist: {$mist};",
        ];
        $title_font = trim((string) ($brand['title_font'] ?? ''));
        if ($title_font !== '' && !preg_match('/[;{}<>]/', $title_font)) {
            $css_vars[] = "--font-display: {$title_font};";
        }
        wp_add_inline_style('group-tokens', ':root{' . implode('', $css_vars) . '}');
    }
}, 5);

// 停用模块后对应独立模板页面路由立即返回 404，防止停用后继续暴露（docs/05-modules.md & V11）。
add_action('template_redirect', static function (): void {
    if (!is_page() || !class_exists('GroupCore\\ModuleRegistry')) {
        return;
    }
    $tpl_module_map = [
        'page-downloads.php' => 'M14',
        'page-panorama.php'  => 'M13',
        'page-contact.php'   => 'M11',
    ];
    $tpl = (string) get_page_template_slug(get_queried_object_id());
    $req_mod = $tpl_module_map[$tpl] ?? null;
    if ($req_mod !== null && !\GroupCore\ModuleRegistry::is_enabled($req_mod)) {
        global $wp_query;
        $wp_query->set_404();
        status_header(404);
        nocache_headers();
    }
});
