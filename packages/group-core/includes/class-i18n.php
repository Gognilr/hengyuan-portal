<?php
namespace GroupCore;

defined('ABSPATH') || exit;

/**
 * 国际化适配层（M15 / P10）：
 * 按 P01 对照结论统一通过 Polylang 管理语言、/en/ 路由、后台语言列与译文关联；
 * 主题、导入器与业务区块均通过本类调用，不直接依赖自研 lang / translation_of 字段。
 */
final class I18n
{
    /** 支持的站点语言元数据 */
    private const LANG_DEFS = [
        'zh' => [
            'name'     => '中文',
            'slug'     => 'zh',
            'locale'   => 'zh_CN',
            'hreflang' => 'zh-CN',
            'rtl'      => 0,
            'order'    => 0,
        ],
        'en' => [
            'name'     => 'English',
            'slug'     => 'en',
            'locale'   => 'en_US',
            'hreflang' => 'en-US',
            'rtl'      => 0,
            'order'    => 1,
        ],
    ];

    /** 需要纳入 Polylang 管理的公开内容类型（私密线索 hg_lead 与报价 hg_price 除外） */
    private const TRANSLATABLE_POST_TYPES = [
        'hg_product',
        'hg_news',
        'hg_application',
        'hg_research',
        'hg_disclosure',
        'hg_procurement',
        'hg_responsibility',
        'hg_job',
        'hg_unit',
    ];

    /** 需要纳入 Polylang 管理的公开分类法（非公开 hg_media_cat 除外） */
    private const TRANSLATABLE_TAXONOMIES = [
        'hg_product_cat',
        'hg_industry',
        'hg_disclosure_cat',
        'hg_news_cat',
    ];

    public static function register(): void
    {
        add_filter('pll_get_post_types', [self::class, 'filter_post_types'], 10, 2);
        add_filter('pll_get_taxonomies', [self::class, 'filter_taxonomies'], 10, 2);
        add_filter('pll_rel_hreflang_attributes', [self::class, 'filter_hreflang_attributes'], 20);
        add_action('wp_head', [self::class, 'render_fallback_archive_hreflang'], 6);
    }

    public static function is_active(): bool
    {
        return ModuleRegistry::is_enabled('M15')
            && function_exists('pll_current_language')
            && function_exists('pll_languages_list');
    }

    public static function normalize_lang(string $lang): string
    {
        $raw = strtolower(trim($lang));
        return match ($raw) {
            'zh', 'zh-cn', 'zh_cn', 'zh-hans' => 'zh',
            'en', 'en-us', 'en_us', 'en-gb'   => 'en',
            default                           => sanitize_key($raw) ?: 'zh',
        };
    }

    public static function default_lang(): string
    {
        if (function_exists('pll_default_language')) {
            $def = (string) pll_default_language('slug');
            if ($def !== '') {
                return self::normalize_lang($def);
            }
        }
        return 'zh';
    }

    public static function current_lang(): string
    {
        if (self::is_active()) {
            $cur = pll_current_language('slug');
            if (is_string($cur) && $cur !== '') {
                return self::normalize_lang($cur);
            }
        }
        $uri = (string) ($_SERVER['REQUEST_URI'] ?? '');
        if ($uri === '/en' || str_starts_with($uri, '/en/')) {
            return 'en';
        }
        return self::default_lang();
    }

    public static function is_en(): bool
    {
        return self::current_lang() === 'en';
    }

    /** 轻量双语文案选择（固定界面文案用）。 */
    public static function t(string $zh, string $en): string
    {
        return self::is_en() ? $en : $zh;
    }

    /** @return string[] */
    public static function languages(): array
    {
        if (self::is_active()) {
            $list = pll_languages_list(['fields' => 'slug']);
            if (is_array($list) && $list !== []) {
                return array_values(array_map([self::class, 'normalize_lang'], $list));
            }
        }
        return ['zh', 'en'];
    }

    /** 返回指定语言下的站内路径（默认语言无前缀，英文带 /en/ 前缀，避免静态首页 slug 混入子路径）。 */
    public static function home_url(string $path = '/', ?string $lang = null): string
    {
        $target = $lang !== null ? self::normalize_lang($lang) : self::current_lang();
        $clean_path = '/' . ltrim($path, '/');
        if ($clean_path === '/en') {
            $clean_path = '/';
        } elseif (str_starts_with($clean_path, '/en/')) {
            $clean_path = substr($clean_path, 3);
        }

        $root = rtrim((string) get_option('home'), '/');
        if ($root === '') {
            $root = rtrim(home_url('/'), '/');
        }

        if ($target !== self::default_lang()) {
            return $clean_path === '/'
                ? $root . '/' . $target . '/'
                : $root . '/' . $target . $clean_path;
        }
        return $clean_path === '/' ? $root . '/' : $root . $clean_path;
    }

    public static function get_post_lang(int $post_id): string
    {
        if ($post_id > 0 && function_exists('pll_get_post_language')) {
            $lang = pll_get_post_language($post_id, 'slug');
            if (is_string($lang) && $lang !== '') {
                return self::normalize_lang($lang);
            }
        }
        return self::default_lang();
    }

    public static function set_post_lang(int $post_id, string $lang): bool
    {
        if ($post_id <= 0 || !function_exists('pll_set_post_language')) {
            return false;
        }
        $slug = self::normalize_lang($lang);
        if (function_exists('pll_languages_list')) {
            $registered = pll_languages_list(['fields' => 'slug']);
            if (is_array($registered) && !in_array($slug, $registered, true)) {
                return false;
            }
        }
        pll_set_post_language($post_id, $slug);
        return true;
    }

    /**
     * 通过 Polylang 保存一组译文关联（例如 ['zh' => 10, 'en' => 11]）。
     *
     * @param array<string,int> $lang_to_post_id
     */
    public static function save_translations(array $lang_to_post_id): bool
    {
        if (!function_exists('pll_save_post_translations')) {
            return false;
        }
        $normalized = [];
        foreach ($lang_to_post_id as $lang => $pid) {
            $pid = (int) $pid;
            if ($pid <= 0) {
                continue;
            }
            $slug = self::normalize_lang((string) $lang);
            self::set_post_lang($pid, $slug);
            $normalized[$slug] = $pid;
        }
        if (count($normalized) < 2) {
            return false;
        }
        pll_save_post_translations($normalized);
        return true;
    }

    /** 返回某文章在目标语言下已发布且未撤回的译文 ID；缺译返回 null。 */
    public static function get_translation(int $post_id, string $target_lang): ?int
    {
        if ($post_id <= 0 || !function_exists('pll_get_post')) {
            return null;
        }
        $target = self::normalize_lang($target_lang);
        $tid = (int) pll_get_post($post_id, $target);
        if ($tid <= 0 || $tid === $post_id) {
            return null;
        }
        if (get_post_status($tid) !== 'publish') {
            return null;
        }
        if (class_exists(Editorial::class) && Editorial::is_withdrawn($tid)) {
            return null;
        }
        return $tid;
    }

    /**
     * 返回某文章所有已发布且未撤回的译文映射 [lang => post_id]。
     *
     * @return array<string,int>
     */
    public static function get_translations(int $post_id): array
    {
        if ($post_id <= 0 || !function_exists('pll_get_post_translations')) {
            return [];
        }
        $raw = pll_get_post_translations($post_id);
        if (!is_array($raw)) {
            return [];
        }
        $out = [];
        foreach ($raw as $lang => $tid) {
            $tid = (int) $tid;
            if ($tid <= 0 || get_post_status($tid) !== 'publish') {
                continue;
            }
            if (class_exists(Editorial::class) && Editorial::is_withdrawn($tid)) {
                continue;
            }
            $out[self::normalize_lang((string) $lang)] = $tid;
        }
        return $out;
    }

    /**
     * 为当前请求构造语言切换器上下文（支持有译文直达、缺译回退到目标语言目录/首页并附缺译提示参数）。
     *
     * @return array{
     *   current_lang: string,
     *   target_lang: string,
     *   label: string,
     *   has_translation: bool,
     *   url: string,
     *   fallback_type: string,
     *   source_post_id: int
     * }
     */
    public static function switch_context(): array
    {
        $cur = self::current_lang();
        $target = $cur === 'zh' ? 'en' : 'zh';
        $label = $target === 'en' ? 'EN' : '中文';

        $ctx = [
            'current_lang'    => $cur,
            'target_lang'     => $target,
            'label'           => $label,
            'has_translation' => true,
            'url'             => self::home_url('/', $target),
            'fallback_type'   => 'none',
            'source_post_id'  => 0,
        ];

        if (is_front_page() || is_home()) {
            $ctx['url'] = self::home_url('/', $target);
            return $ctx;
        }

        if (is_search()) {
            $q = get_search_query(false);
            $ctx['url'] = add_query_arg('s', $q, self::home_url('/', $target));
            return $ctx;
        }

        if (is_singular()) {
            $post_id = (int) get_queried_object_id();
            $ctx['source_post_id'] = $post_id;
            $tid = self::get_translation($post_id, $target);
            if ($tid !== null) {
                $ctx['has_translation'] = true;
                $ctx['url'] = (string) get_permalink($tid);
                return $ctx;
            }

            // 缺译：引导至目标语言对应目录（若无归档则落到目标语言首页），并携带缺译上下文参数。
            $ptype = (string) get_post_type($post_id);
            $slug = PostTypes::public_slug($ptype);
            if ($slug !== null) {
                $base = self::home_url('/' . $slug . '/', $target);
                $ctx['fallback_type'] = 'archive';
            } else {
                $base = self::home_url('/', $target);
                $ctx['fallback_type'] = 'home';
            }
            $ctx['has_translation'] = false;
            $ctx['url'] = add_query_arg([
                'untranslated' => $post_id,
                'from_lang'    => $cur,
            ], $base);
            return $ctx;
        }

        if (is_post_type_archive()) {
            $ptype = get_query_var('post_type');
            if (is_array($ptype)) {
                $ptype = reset($ptype);
            }
            $slug = PostTypes::public_slug((string) $ptype);
            if ($slug !== null) {
                $ctx['url'] = self::home_url('/' . $slug . '/', $target);
            }
            return $ctx;
        }

        if (is_tax()) {
            $term = get_queried_object();
            if ($term instanceof \WP_Term) {
                if (function_exists('pll_get_term')) {
                    $t_term_id = (int) pll_get_term($term->term_id, $target);
                    if ($t_term_id > 0) {
                        $link = get_term_link($t_term_id, $term->taxonomy);
                        if (!is_wp_error($link)) {
                            $ctx['url'] = (string) $link;
                            return $ctx;
                        }
                    }
                }
                $tax_obj = get_taxonomy($term->taxonomy);
                $ptypes = $tax_obj && is_array($tax_obj->object_type) ? $tax_obj->object_type : [];
                $first_slug = $ptypes ? PostTypes::public_slug((string) $ptypes[0]) : null;
                $base = $first_slug !== null ? self::home_url('/' . $first_slug . '/', $target) : self::home_url('/', $target);
                $ctx['has_translation'] = false;
                $ctx['fallback_type'] = $first_slug !== null ? 'archive' : 'home';
                $ctx['url'] = add_query_arg([
                    'untranslated_term' => $term->term_id,
                    'from_lang'         => $cur,
                ], $base);
            }
            return $ctx;
        }

        return $ctx;
    }

    /**
     * 生成访客可见的缺译提示数据（覆盖缺译落地页与当前缺译详情页）。
     *
     * @return array<string,mixed>|null
     */
    public static function missing_translation_notice(): ?array
    {
        if (!self::is_active()) {
            return null;
        }

        // 1. 访客从缺译页面点击语言切换后落到目标语言目录或首页
        $untranslated_id = isset($_GET['untranslated']) ? absint($_GET['untranslated']) : 0;
        if ($untranslated_id > 0) {
            $src = get_post($untranslated_id);
            if ($src && $src->post_status === 'publish'
                && (!class_exists(Editorial::class) || !Editorial::is_withdrawn($untranslated_id))
                && $src->post_type !== 'hg_lead'
                && $src->post_type !== 'hg_price'
            ) {
                $cur = self::current_lang();
                $src_lang = self::get_post_lang($untranslated_id);
                $src_url = (string) get_permalink($untranslated_id);
                $slug = PostTypes::public_slug($src->post_type);
                $catalog_url = $slug !== null ? self::home_url('/' . $slug . '/', $cur) : self::home_url('/', $cur);
                $src_lang_name = $src_lang === 'en' ? 'English' : '中文';
                $msg = $cur === 'en'
                    ? sprintf('"%s" is not yet available in English. You can return to the original %s page or continue browsing the English catalog.', $src->post_title, $src_lang_name)
                    : sprintf('「%s」暂无中文译文，您可以返回%s原页，或继续浏览当前中文目录。', $src->post_title, $src_lang_name);

                return [
                    'mode'         => 'redirected',
                    'source_id'    => $untranslated_id,
                    'source_title' => $src->post_title,
                    'source_url'   => $src_url,
                    'source_lang'  => $src_lang,
                    'catalog_url'  => $catalog_url,
                    'message'      => $msg,
                    'back_label'   => $cur === 'en' ? 'View original version' : '返回源语言原页',
                    'dir_label'    => $cur === 'en' ? 'Browse English catalog' : '浏览当前语言目录',
                ];
            }
        }

        // 2. 当前详情页在对方语言缺译，页内给出明确提示与去向链接
        if (is_singular()) {
            $ctx = self::switch_context();
            if (!$ctx['has_translation']) {
                $cur = $ctx['current_lang'];
                $msg = $cur === 'en'
                    ? 'A Chinese translation is not yet available for this page.'
                    : '当前内容暂无英文译文，点击切换可前往英文目录或首页。';
                return [
                    'mode'        => 'current_missing',
                    'target_lang' => $ctx['target_lang'],
                    'target_url'  => $ctx['url'],
                    'message'     => $msg,
                    'dir_label'   => $cur === 'en' ? 'Go to Chinese catalog' : '前往英文目录',
                ];
            }
        }

        return null;
    }

    /**
     * Polylang 过滤器：注册受管公开 CPT 为可翻译类型。
     *
     * @param array<string,string> $post_types
     * @return array<string,string>
     */
    public static function filter_post_types(array $post_types, bool $is_settings): array
    {
        if (!ModuleRegistry::is_enabled('M15')) {
            return $post_types;
        }
        foreach (self::TRANSLATABLE_POST_TYPES as $pt) {
            if (post_type_exists($pt)) {
                $post_types[$pt] = $pt;
            }
        }
        unset($post_types['hg_lead'], $post_types['hg_price']);
        return $post_types;
    }

    /**
     * Polylang 过滤器：注册公开分类法为可翻译分类法。
     *
     * @param array<string,string> $taxonomies
     * @return array<string,string>
     */
    public static function filter_taxonomies(array $taxonomies, bool $is_settings): array
    {
        if (!ModuleRegistry::is_enabled('M15')) {
            return $taxonomies;
        }
        foreach (self::TRANSLATABLE_TAXONOMIES as $tax) {
            if (taxonomy_exists($tax)) {
                $taxonomies[$tax] = $tax;
            }
        }
        unset($taxonomies['hg_media_cat']);
        return $taxonomies;
    }

    /**
     * Polylang hreflang 过滤器：
     * - 有译文配对（≥2 种语言）时，规范输出双向 hreflang 并补充 x-default（指向默认语言 zh）；
     * - 缺译详情页（仅 1 种语言）不输出单边 alternate，避免误导搜索引擎。
     *
     * @param array<string,string> $hreflangs
     * @return array<string,string>
     */
    public static function filter_hreflang_attributes(array $hreflangs): array
    {
        if (!self::is_active() || is_search() || is_404()) {
            return [];
        }

        // 清理空值与自带 x-default，重新规范计算
        $clean = [];
        foreach ($hreflangs as $code => $url) {
            if ($code === 'x-default' || !is_string($url) || $url === '') {
                continue;
            }
            $clean[$code] = $url;
        }

        if (is_singular()) {
            $post_id = (int) get_queried_object_id();
            $translations = self::get_translations($post_id);
            if (count($translations) < 2) {
                return [];
            }
            $clean = [];
            foreach ($translations as $slug => $tid) {
                $hreflang_code = self::LANG_DEFS[$slug]['hreflang'] ?? $slug;
                $clean[$hreflang_code] = (string) get_permalink($tid);
            }
            $def_slug = self::default_lang();
            $def_code = self::LANG_DEFS[$def_slug]['hreflang'] ?? $def_slug;
            $clean['x-default'] = $clean[$def_code] ?? reset($clean);
            return $clean;
        }

        if (count($clean) >= 2) {
            $def_slug = self::default_lang();
            $def_code = self::LANG_DEFS[$def_slug]['hreflang'] ?? $def_slug;
            $x_default = $clean[$def_code] ?? ($clean[$def_slug] ?? reset($clean));
            $clean['x-default'] = $x_default;
            return $clean;
        }

        return [];
    }

    /**
     * 兜底：若 Polylang 未对 CPT 归档页输出 hreflang，补齐中英文归档双向 hreflang 与 x-default。
     */
    public static function render_fallback_archive_hreflang(): void
    {
        if (!self::is_active() || !is_post_type_archive() || is_search() || is_404()) {
            return;
        }
        $ptype = get_query_var('post_type');
        if (is_array($ptype)) {
            $ptype = reset($ptype);
        }
        $slug = PostTypes::public_slug((string) $ptype);
        if ($slug === null) {
            return;
        }
        // Polylang 若已通过 frontend_links 输出则跳过（通常 Polylang 对有内容的归档已输出，此处仅在空归档兜底）
        if (function_exists('PLL') && isset(PLL()->links) && method_exists(PLL()->links, 'get_translation_url')) {
            $has_any = false;
            foreach (PLL()->model->get_languages_list() as $lang_obj) {
                if (PLL()->links->get_translation_url($lang_obj)) {
                    $has_any = true;
                    break;
                }
            }
            if ($has_any) {
                return;
            }
        }
        $zh_url = self::home_url('/' . $slug . '/', 'zh');
        $en_url = self::home_url('/' . $slug . '/', 'en');
        echo '<link rel="alternate" hreflang="zh-CN" href="' . esc_url($zh_url) . '" />' . "\n";
        echo '<link rel="alternate" hreflang="en-US" href="' . esc_url($en_url) . '" />' . "\n";
        echo '<link rel="alternate" hreflang="x-default" href="' . esc_url($zh_url) . '" />' . "\n";
    }

    /**
     * 供站点初始化脚本幂等调用：创建默认中/英文语言、配置 URL 规则并注册公开 CPT/分类法。
     *
     * @param string[] $languages
     */
    public static function ensure_default_languages(array $languages = ['zh', 'en']): void
    {
        if (!function_exists('PLL') || !function_exists('pll_languages_list')) {
            return;
        }
        $pll = PLL();
        if (!is_object($pll) || !isset($pll->model)) {
            return;
        }

        $existing = pll_languages_list(['fields' => 'slug']);
        if (!is_array($existing)) {
            $existing = [];
        }

        foreach ($languages as $raw_slug) {
            $slug = self::normalize_lang((string) $raw_slug);
            if (in_array($slug, $existing, true)) {
                continue;
            }
            $def = self::LANG_DEFS[$slug] ?? null;
            if ($def === null) {
                continue;
            }
            $pll->model->add_language([
                'name'       => $def['name'],
                'slug'       => $def['slug'],
                'locale'     => $def['locale'],
                'rtl'        => $def['rtl'],
                'term_group' => $def['order'],
            ]);
            $existing[] = $slug;
        }

        $options = get_option('polylang', []);
        if (!is_array($options)) {
            $options = [];
        }
        $options['default_lang'] = 'zh';
        $options['force_lang'] = 1;
        $options['hide_default'] = 1;
        $options['browser'] = 0;
        $options['rewrite'] = 1;

        $active_pts = array_values(array_filter(self::TRANSLATABLE_POST_TYPES, 'post_type_exists'));
        $active_taxes = array_values(array_filter(self::TRANSLATABLE_TAXONOMIES, 'taxonomy_exists'));
        $options['post_types'] = array_values(array_unique(array_merge((array) ($options['post_types'] ?? []), $active_pts)));
        $options['taxonomies'] = array_values(array_unique(array_merge((array) ($options['taxonomies'] ?? []), $active_taxes)));

        update_option('polylang', $options);
        if (method_exists($pll->model, 'clean_languages_cache')) {
            $pll->model->clean_languages_cache();
        }
    }
}
