<?php
namespace GroupCore;

defined('ABSPATH') || exit;

/**
 * 受约束的原生区块（03/04：编辑只能改文字、图、链接与已定义选项，不自由排版）。
 * 全部为服务端渲染动态区块：编辑端用 ServerSideRender 预览，数据一律查共享内容类型，
 * 模块未启用时对应区块不注册。
 */
final class Blocks
{
    /**
     * 返回所有受管区块与所属模块的映射，供站点初始化报告检查缺模块章节。
     *
     * @return array<string,string>
     */
    public static function block_module_map(): array
    {
        return [
            'group/company-profile'     => 'M01',
            'group/news-list'           => 'M02',
            'group/journal-shelf'       => 'M02',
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
        ];
    }

    public static function register(): void
    {
        $defs = [
            'group/hero' => [
                'cb' => [self::class, 'hero'],
                'attrs' => [
                    'title'    => ['type' => 'string', 'default' => ''],
                    'subtitle' => ['type' => 'string', 'default' => ''],
                    'ctaText'  => ['type' => 'string', 'default' => ''],
                    'ctaUrl'   => ['type' => 'string', 'default' => ''],
                    'imageId'  => ['type' => 'number', 'default' => 0],
                    'imageUrl' => ['type' => 'string', 'default' => ''],
                    'imageAlt' => ['type' => 'string', 'default' => ''],
                    'caption'  => ['type' => 'string', 'default' => ''],
                ],
            ],
            'group/company-profile' => [
                'cb' => [self::class, 'company_profile'],
                'attrs' => [
                    'heading'     => ['type' => 'string', 'default' => '企业概况'],
                    'intro'       => ['type' => 'string', 'default' => ''],
                    'speechTitle' => ['type' => 'string', 'default' => '领导致辞'],
                    'speech'      => ['type' => 'string', 'default' => ''],
                    'culture'     => ['type' => 'string', 'default' => ''],
                ],
                'module' => 'M01',
            ],
            'group/journal-shelf' => [
                'cb' => [self::class, 'journal_shelf'],
                'attrs' => [
                    'heading' => ['type' => 'string', 'default' => '企业期刊'],
                    'count'   => ['type' => 'number', 'default' => 4],
                ],
                'module' => 'M02',
            ],
            'group/material-index' => [
                'cb' => [self::class, 'material_index'],
                'attrs' => [
                    'heading' => ['type' => 'string', 'default' => '产品与应用'],
                    'count'   => ['type' => 'number', 'default' => 6],
                ],
                'module' => 'M03',
            ],
            'group/value-chain' => [
                'cb' => [self::class, 'value_chain'],
                'attrs' => [
                    'heading' => ['type' => 'string', 'default' => '产业链导览'],
                ],
                'module' => 'M04',
            ],
            'group/tech-feature' => [
                'cb' => [self::class, 'tech_feature'],
                'attrs' => [
                    'heading' => ['type' => 'string', 'default' => '技术与研发'],
                    'count'   => ['type' => 'number', 'default' => 3],
                ],
                'module' => 'M05',
            ],
            'group/product-cats' => [
                'cb' => [self::class, 'product_cats'],
                'attrs' => ['heading' => ['type' => 'string', 'default' => '产品分类']],
                'module' => 'M03',
            ],
            'group/product-list' => [
                'cb' => [self::class, 'product_list'],
                'attrs' => [
                    'heading' => ['type' => 'string', 'default' => '重点产品'],
                    'count'   => ['type' => 'number', 'default' => 6],
                ],
                'module' => 'M03',
            ],
            'group/news-list' => [
                'cb' => [self::class, 'news_list'],
                'attrs' => [
                    'heading' => ['type' => 'string', 'default' => '新闻动态'],
                    'count'   => ['type' => 'number', 'default' => 5],
                ],
                'module' => 'M02',
            ],
            'group/disclosure-list' => [
                'cb' => [self::class, 'disclosure_list'],
                'attrs' => [
                    'heading' => ['type' => 'string', 'default' => '采购与公示'],
                    'count'   => ['type' => 'number', 'default' => 5],
                ],
                'module' => 'M09',
            ],
            'group/units' => [
                'cb' => [self::class, 'units'],
                'attrs' => ['heading' => ['type' => 'string', 'default' => '集团产业']],
                'module' => 'M06',
            ],
            'group/international-news' => [
                'cb' => [self::class, 'international_news'],
                'attrs' => [
                    'heading' => ['type' => 'string', 'default' => '国际动态与海外合作'],
                    'count'   => ['type' => 'number', 'default' => 4],
                ],
                'module' => 'M06',
            ],
            'group/price-box' => [
                'cb' => [self::class, 'price_box'],
                'attrs' => ['productId' => ['type' => 'number', 'default' => 0]],
                'module' => 'M08',
            ],
            'group/price-board' => [
                'cb' => [self::class, 'price_board'],
                'attrs' => [
                    'heading' => ['type' => 'string', 'default' => '当期有效参考报价'],
                    'count'   => ['type' => 'number', 'default' => 8],
                ],
                'module' => 'M08',
            ],
            'group/responsibility-list' => [
                'cb' => [self::class, 'responsibility_list'],
                'attrs' => [
                    'heading' => ['type' => 'string', 'default' => '社会责任'],
                    'count'   => ['type' => 'number', 'default' => 3],
                ],
                'module' => 'M10',
            ],
            'group/job-list' => [
                'cb' => [self::class, 'job_list'],
                'attrs' => [
                    'heading' => ['type' => 'string', 'default' => '人才招聘'],
                    'count'   => ['type' => 'number', 'default' => 4],
                ],
                'module' => 'M12',
            ],
            'group/links' => [
                'cb' => [self::class, 'links'],
                'attrs' => ['heading' => ['type' => 'string', 'default' => '相关链接']],
                'module' => 'M14',
            ],
            'group/lead-form' => [
                'cb' => [self::class, 'lead_form'],
                'attrs' => [
                    'heading'   => ['type' => 'string', 'default' => '在线询价与留言'],
                    'formType'  => ['type' => 'string', 'default' => 'inquiry'],
                    'productId' => ['type' => 'number', 'default' => 0],
                    'jobId'     => ['type' => 'number', 'default' => 0],
                ],
                'module' => 'M11',
            ],
            'group/contact-cta' => [
                'cb' => [self::class, 'contact_cta'],
                'attrs' => [
                    'heading' => ['type' => 'string', 'default' => '技术咨询与样本索取'],
                    'summary' => ['type' => 'string', 'default' => '如需牌号选型建议、技术资料或样品支持，请在线提交咨询。'],
                    'text'    => ['type' => 'string', 'default' => '联系我们'],
                    'url'     => ['type' => 'string', 'default' => '/contact/'],
                ],
                'module' => 'M11',
            ],
        ];

        foreach ($defs as $name => $def) {
            if (!empty($def['module']) && !ModuleRegistry::is_enabled($def['module'])) {
                continue;
            }
            register_block_type($name, [
                'api_version'     => 3,
                'attributes'      => $def['attrs'],
                'render_callback' => $def['cb'],
                'editor_script'   => 'group-blocks-editor',
            ]);
        }
    }

    public static function editor_assets(): void
    {
        wp_register_script(
            'group-blocks-editor',
            plugins_url('assets/blocks.js', GROUP_CORE_DIR . 'group-core.php'),
            ['wp-blocks', 'wp-element', 'wp-server-side-render', 'wp-block-editor'],
            GROUP_CORE_VERSION,
            true
        );
    }

    // ---------- 渲染 ----------

    /**
     * 首屏区块（03/04 碳材首页：左侧真实 HTML 标题/副标题/主按钮，右侧材料断面特写；无图时保持稳定石墨占位框）。
     */
    public static function hero(array $a): string
    {
        $title = trim((string) ($a['title'] ?? ''));
        if ($title === '') {
            $title = get_bloginfo('name');
        }
        $sub = trim((string) ($a['subtitle'] ?? ''));
        $cta_text = trim((string) ($a['ctaText'] ?? ''));
        $cta_url = trim((string) ($a['ctaUrl'] ?? ''));
        $image_id = (int) ($a['imageId'] ?? 0);
        $image_url = trim((string) ($a['imageUrl'] ?? ''));
        $image_alt = trim((string) ($a['imageAlt'] ?? ''));
        $caption = trim((string) ($a['caption'] ?? ''));

        // 若未在区块属性指定主图，尝试回退到首页特色图。
        if ($image_id === 0 && $image_url === '' && is_front_page()) {
            $front_id = (int) get_option('page_on_front', 0);
            if ($front_id > 0 && has_post_thumbnail($front_id)) {
                $image_id = (int) get_post_thumbnail_id($front_id);
            }
        }

        $media_html = '';
        if ($image_id > 0) {
            $img = wp_get_attachment_image($image_id, 'large', false, [
                'class'         => 'group-hero__img',
                'fetchpriority' => 'high',
                'decoding'      => 'async',
                'alt'           => $image_alt !== '' ? $image_alt : $title,
            ]);
            if ($img !== '') {
                $media_html = '<div class="group-hero__media">' . $img
                    . ($caption !== '' ? '<p class="group-hero__caption">' . esc_html($caption) . '</p>' : '')
                    . '</div>';
            }
        } elseif ($image_url !== '') {
            $media_html = '<div class="group-hero__media">'
                . '<img class="group-hero__img" src="' . esc_url($image_url) . '" alt="' . esc_attr($image_alt !== '' ? $image_alt : $title) . '" width="960" height="540" fetchpriority="high" decoding="async">'
                . ($caption !== '' ? '<p class="group-hero__caption">' . esc_html($caption) . '</p>' : '')
                . '</div>';
        }

        if ($media_html === '') {
            $media_html = '<div class="group-hero__media group-hero__media--empty" role="region" aria-label="材料视觉区">'
                . '<div class="group-hero__placeholder">'
                . '<span class="group-hero__placeholder-code">MATERIAL SPECIMEN</span>'
                . '<span class="group-hero__placeholder-label">' . esc_html($caption !== '' ? $caption : '材料特写影像位') . '</span>'
                . '</div></div>';
        }

        $cta = '';
        if ($cta_text !== '' && $cta_url !== '') {
            $href = str_starts_with($cta_url, 'http') ? $cta_url : home_url($cta_url);
            $cta = '<div class="group-hero__actions"><a class="btn-primary group-hero__cta" href="' . esc_url($href) . '">' . esc_html($cta_text) . '</a></div>';
        }

        return '<section class="group-hero" aria-label="首页主视觉">'
            . '<div class="group-hero__grid">'
            . '<div class="group-hero__copy">'
            . '<h1 class="group-hero__title">' . esc_html($title) . '</h1>'
            . ($sub !== '' ? '<p class="group-hero__sub">' . esc_html($sub) . '</p>' : '')
            . $cta
            . '</div>'
            . $media_html
            . '</div></section>';
    }

    /**
     * 碳材首页双入口索引（03/04/boards.html：按材料 / 按应用切换，无 JS 通过 ?tab= 切换，有 JS 平滑切换）。
     */
    public static function material_index(array $a): string
    {
        $heading = trim((string) ($a['heading'] ?? '产品与应用'));
        $count = max(1, min(12, (int) ($a['count'] ?? 6)));
        $active_tab = isset($_GET['tab']) && sanitize_key((string) $_GET['tab']) === 'application' ? 'application' : 'material';

        $prod_args = [
            'post_type'        => 'hg_product',
            'post_status'      => 'publish',
            'posts_per_page'   => $count,
            'orderby'          => ['menu_order' => 'ASC', 'ID' => 'ASC'],
            'suppress_filters' => false,
        ];
        if (I18n::is_active()) {
            $prod_args['lang'] = I18n::current_lang();
        }
        $products = get_posts($prod_args);

        $app_args = [
            'post_type'        => 'hg_application',
            'post_status'      => 'publish',
            'posts_per_page'   => $count,
            'orderby'          => ['menu_order' => 'ASC', 'ID' => 'ASC'],
            'suppress_filters' => false,
        ];
        if (I18n::is_active()) {
            $app_args['lang'] = I18n::current_lang();
        }
        $applications = post_type_exists('hg_application') ? get_posts($app_args) : [];

        $material_rows = '';
        foreach ($products as $post) {
            $material_rows .= self::render_material_row($post);
        }
        if ($material_rows === '') {
            $material_rows = '<p class="empty-state">暂未发布材料条目。</p>';
        } else {
            $material_rows = '<ul class="material-list">' . $material_rows . '</ul>';
        }

        $app_rows = '';
        foreach ($applications as $app) {
            $pids = Materials::get_application_product_ids($app->ID);
            $inds = wp_get_post_terms($app->ID, 'hg_industry', ['fields' => 'names']);
            $ind_text = (!is_wp_error($inds) && $inds) ? implode(' · ', $inds) : '行业应用';
            $finder_url = home_url('/products/?view=application&app=' . $app->ID);
            $excerpt = trim(wp_strip_all_tags($app->post_excerpt !== '' ? $app->post_excerpt : $app->post_content));
            if ($excerpt !== '') {
                $excerpt = wp_html_excerpt($excerpt, 72, '…');
            }
            $app_rows .= '<li class="material-row material-row--app">'
                . '<a class="material-row__link" href="' . esc_url($finder_url) . '">'
                . '<div class="material-row__main">'
                . '<span class="material-row__title">' . esc_html($app->post_title) . '</span>'
                . '<span class="material-row__meta">' . esc_html($ind_text) . ' · 关联材料 ' . count($pids) . ' 种</span>'
                . ($excerpt !== '' ? '<span class="material-row__desc">' . esc_html($excerpt) . '</span>' : '')
                . '</div>'
                . '<span class="material-row__cta" aria-hidden="true">按用途找材料 →</span>'
                . '</a></li>';
        }
        if ($app_rows === '') {
            $app_rows = '<p class="empty-state">暂未发布应用领域。</p>';
        } else {
            $app_rows = '<ul class="material-list">' . $app_rows . '</ul>';
        }

        $mat_url = I18n::home_url('/?tab=material#material-index');
        $app_url = I18n::home_url('/?tab=application#material-index');

        return '<section id="material-index" class="home-section material-index js-tab-group">'
            . '<div class="section-head">'
            . '<h2>' . esc_html($heading) . '</h2>'
            . '<a class="section-head__more" href="' . esc_url(I18n::home_url('/products/')) . '">' . esc_html(I18n::t('查看全部材料 →', 'Browse all materials →')) . '</a>'
            . '</div>'
            . '<div class="dim-tabs" role="tablist" aria-label="' . esc_attr(I18n::t('索引维度', 'Index dimensions')) . '">'
            . '<a class="dim-tab' . ($active_tab === 'material' ? ' is-active' : '') . '" role="tab"'
            . ' aria-selected="' . ($active_tab === 'material' ? 'true' : 'false') . '" aria-controls="panel-material"'
            . ' id="tab-material" data-tab="material" href="' . esc_url($mat_url) . '">' . esc_html(I18n::t('按材料', 'By Material')) . '</a>'
            . '<a class="dim-tab' . ($active_tab === 'application' ? ' is-active' : '') . '" role="tab"'
            . ' aria-selected="' . ($active_tab === 'application' ? 'true' : 'false') . '" aria-controls="panel-application"'
            . ' id="tab-application" data-tab="application" href="' . esc_url($app_url) . '">' . esc_html(I18n::t('按应用', 'By Application')) . '</a>'
            . '</div>'
            . '<div id="panel-material" class="tab-panel' . ($active_tab === 'material' ? ' is-active' : '') . '" role="tabpanel" aria-labelledby="tab-material"'
            . ($active_tab !== 'material' ? ' hidden' : '') . '>'
            . $material_rows
            . '</div>'
            . '<div id="panel-application" class="tab-panel' . ($active_tab === 'application' ? ' is-active' : '') . '" role="tabpanel" aria-labelledby="tab-application"'
            . ($active_tab !== 'application' ? ' hidden' : '') . '>'
            . $app_rows
            . '</div>'
            . '</section>';
    }

    /**
     * 渲染单条材料行（统一复用于首页索引与产品列表，完全基于 P03 材料模型）。
     */
    public static function render_material_row(\WP_Post $post, string $return_relative = ''): string
    {
        $details = Materials::get_details($post->ID);
        $apps = Materials::get_product_applications($post->ID);
        $specs = Materials::summary_specs($post->ID, 2, $details);

        $href = get_permalink($post->ID);
        if ($return_relative !== '') {
            $href = add_query_arg('from', rawurlencode($return_relative), $href);
        }

        $meta_parts = [];
        if ($apps !== []) {
            $app_names = array_map(static fn ($a) => $a->post_title, array_slice($apps, 0, 2));
            $meta_parts[] = '用途：' . implode('、', $app_names);
        } elseif ($details['family'] !== '') {
            $meta_parts[] = $details['family'];
        }
        foreach ($specs as $sp) {
            $meta_parts[] = $sp['label'] . ' ' . $sp['value'];
        }
        $grade_count = count($details['grades']);
        if ($grade_count > 0) {
            $meta_parts[] = $grade_count . ' 个牌号';
        }
        $doc_count = count($details['documents']);
        if ($doc_count > 0) {
            $meta_parts[] = '技术资料 ' . $doc_count . ' 份';
        }

        $thumb = '';
        if (has_post_thumbnail($post->ID)) {
            $thumb = '<span class="material-row__thumb">'
                . get_the_post_thumbnail($post->ID, 'medium', ['loading' => 'lazy', 'decoding' => 'async'])
                . '</span>';
        } else {
            $thumb = '<span class="material-row__thumb material-row__thumb--empty" aria-hidden="true">'
                . '<span>' . esc_html($details['family'] !== '' ? $details['family'] : '样本待补') . '</span>'
                . '</span>';
        }

        return '<li class="material-row">'
            . '<a class="material-row__link" href="' . esc_url($href) . '">'
            . '<div class="material-row__main">'
            . '<span class="material-row__title">' . esc_html($post->post_title) . '</span>'
            . ($meta_parts !== [] ? '<span class="material-row__meta">' . esc_html(implode(' · ', $meta_parts)) . '</span>' : '')
            . '</div>'
            . $thumb
            . '</a></li>';
    }

    /**
     * 技术专题区块（03/04：石墨暗色底，无研发条目时略过该节）。
     */
    public static function tech_feature(array $a): string
    {
        if (!post_type_exists('hg_research')) {
            return '';
        }
        $heading = trim((string) ($a['heading'] ?? '技术与研发'));
        $count = max(1, min(6, (int) ($a['count'] ?? 3)));
        $items = get_posts(array_filter([
            'post_type'        => 'hg_research',
            'post_status'      => 'publish',
            'posts_per_page'   => $count,
            'orderby'          => ['menu_order' => 'ASC', 'ID' => 'ASC'],
            'suppress_filters' => false,
            'lang'             => I18n::is_active() ? I18n::current_lang() : null,
        ], static fn ($v) => $v !== null));
        if ($items === []) {
            return '';
        }
        $cards = '';
        foreach ($items as $idx => $post) {
            $stage = trim((string) get_post_meta($post->ID, 'stage', true));
            $period = trim((string) get_post_meta($post->ID, 'period', true));
            $meta = implode(' · ', array_filter([$stage, $period]));
            $excerpt = trim(wp_strip_all_tags($post->post_excerpt !== '' ? $post->post_excerpt : $post->post_content));
            if ($excerpt !== '') {
                $excerpt = wp_html_excerpt($excerpt, 90, '…');
            }
            $num = str_pad((string) ($idx + 1), 2, '0', STR_PAD_LEFT);
            $cards .= '<li class="tech-frame">'
                . '<a class="tech-frame__link" href="' . esc_url(get_permalink($post->ID)) . '">'
                . '<span class="tech-frame__num">' . $num . '</span>'
                . '<strong class="tech-frame__title">' . esc_html($post->post_title) . '</strong>'
                . ($meta !== '' ? '<span class="tech-frame__meta">' . esc_html($meta) . '</span>' : '')
                . ($excerpt !== '' ? '<p class="tech-frame__desc">' . esc_html($excerpt) . '</p>' : '')
                . '</a></li>';
        }
        return '<section class="home-section tech-feature">'
            . '<div class="tech-feature__inner">'
            . '<div class="section-head section-head--dark">'
            . '<h2>' . esc_html($heading) . '</h2>'
            . '<a class="section-head__more" href="' . esc_url(home_url('/research/')) . '">查看研发专题 →</a>'
            . '</div>'
            . '<ol class="tech-feature__grid">' . $cards . '</ol>'
            . '</div></section>';
    }

    public static function product_cats(array $a): string
    {
        $terms = get_terms(['taxonomy' => 'hg_product_cat', 'hide_empty' => false]);
        if (is_wp_error($terms) || $terms === []) {
            return '';
        }
        $items = '';
        foreach ($terms as $t) {
            $url = home_url('/products/?cat[]=' . rawurlencode($t->slug));
            $items .= '<li><a href="' . esc_url($url) . '">' . esc_html($t->name) . '</a></li>';
        }
        return '<section class="home-section group-cats"><h2>' . esc_html($a['heading']) . '</h2><ul class="cat-pills">' . $items . '</ul></section>';
    }

    public static function product_list(array $a): string
    {
        $posts = get_posts(array_filter([
            'post_type'        => 'hg_product',
            'post_status'      => 'publish',
            'posts_per_page'   => max(1, (int) ($a['count'] ?? 6)),
            'orderby'          => ['menu_order' => 'ASC', 'ID' => 'ASC'],
            'suppress_filters' => false,
            'lang'             => I18n::is_active() ? I18n::current_lang() : null,
        ], static fn ($v) => $v !== null));
        if ($posts === []) {
            return '';
        }
        $rows = '';
        foreach ($posts as $post) {
            $rows .= self::render_material_row($post);
        }
        return '<section class="home-section group-products">'
            . '<div class="section-head"><h2>' . esc_html($a['heading']) . '</h2>'
            . '<a class="section-head__more" href="' . esc_url(home_url('/products/')) . '">查看全部 →</a></div>'
            . '<ul class="material-list">' . $rows . '</ul></section>';
    }

    public static function news_list(array $a): string
    {
        return self::post_list('hg_news', (int) ($a['count'] ?? 5), (string) $a['heading'], 'home-section group-news', '/news/');
    }

    public static function disclosure_list(array $a): string
    {
        $q = new \WP_Query([
            'post_type'      => 'hg_disclosure',
            'posts_per_page' => (int) ($a['count'] ?? 5),
            'post_status'    => 'publish',
            'orderby'        => 'date',
            'order'          => 'DESC',
        ]);
        if (!$q->have_posts()) {
            return '';
        }
        $items = '';
        while ($q->have_posts()) {
            $q->the_post();
            $no = trim((string) get_post_meta(get_the_ID(), 'document_no', true));
            $items .= '<li class="notice-row">'
                . '<time class="notice-row__date" datetime="' . esc_attr(get_the_date('c')) . '">' . esc_html(get_the_date('Y-m-d')) . '</time>'
                . '<a class="notice-row__title" href="' . esc_url(get_permalink()) . '">' . esc_html(get_the_title()) . '</a>'
                . ($no !== '' ? '<span class="doc-no">' . esc_html($no) . '</span>' : '')
                . '</li>';
        }
        wp_reset_postdata();
        return '<section class="home-section group-disclosures">'
            . '<div class="section-head"><h2>' . esc_html($a['heading']) . '</h2>'
            . '<a class="section-head__more" href="' . esc_url(I18n::home_url('/notices/')) . '">' . esc_html(I18n::t('全部公示 →', 'All notices →')) . '</a></div>'
            . '<ul class="notice-list">' . $items . '</ul></section>';
    }

    /**
     * 企业形象与概况（M01）：简介、致辞、文化、发展时间轴、带单位关键指标（无动画静态可读）、荣誉证书放大与伙伴标识。
     * 数据优先取站点选项 group_company_profile（JSON），区块属性作为兜底。
     */
    public static function company_profile(array $a): string
    {
        $saved_raw = get_option('group_company_profile', '');
        $saved = is_array($saved_raw) ? $saved_raw : (is_string($saved_raw) && $saved_raw !== '' ? json_decode($saved_raw, true) : []);
        if (!is_array($saved)) {
            $saved = [];
        }

        $heading      = trim((string) ($a['heading'] ?? ($saved['heading'] ?? '企业概况')));
        $intro        = trim((string) ($a['intro'] ?? ($saved['intro'] ?? '')));
        $speech_title = trim((string) ($a['speechTitle'] ?? ($saved['speech_title'] ?? '领导致辞')));
        $speech       = trim((string) ($a['speech'] ?? ($saved['speech'] ?? '')));
        $culture      = trim((string) ($a['culture'] ?? ($saved['culture'] ?? '')));

        $metrics = is_array($saved['metrics'] ?? null) ? $saved['metrics'] : [
            ['value' => '3', 'unit' => '大板块', 'label' => '核心产业集群'],
            ['value' => '100', 'unit' => '%', 'label' => '批次可追溯检测'],
            ['value' => '24', 'unit' => '小时', 'label' => '技术支持响应'],
        ];
        $timeline = is_array($saved['timeline'] ?? null) ? $saved['timeline'] : [
            ['year' => '2016', 'event' => '确立油系碳材料与精细化工协同研发方向'],
            ['year' => '2021', 'event' => '完成多条工业新材料产线升级与质量体系认证'],
            ['year' => '2026', 'event' => '上线集团多站统一信息与技术资料服务平台'],
        ];
        $honors = is_array($saved['honors'] ?? null) ? $saved['honors'] : [
            ['title' => '质量管理体系认证证书（示例）', 'code' => 'ISO-9001-DEMO', 'image' => ''],
            ['title' => '绿色工厂示范单位荣誉（示例）', 'code' => 'GREEN-2026-DEMO', 'image' => ''],
        ];
        $partners = is_array($saved['partners'] ?? null) ? $saved['partners'] : [
            '华北能源研究院（示例）',
            '鲁北新材料实验室（示例）',
            '渤海工业物流协作网（示例）',
        ];

        $h = '<section class="home-section group-company-profile">';
        $h .= '<div class="section-head"><h2>' . esc_html($heading) . '</h2></div>';
        if ($intro !== '') {
            $h .= '<p class="company-profile__intro">' . esc_html($intro) . '</p>';
        }

        // 带单位关键指标：纯文本数字，不依赖 JS 动画即可完整读取（05 M01）。
        if ($metrics !== []) {
            $h .= '<dl class="metric-grid" aria-label="关键指标">';
            foreach ($metrics as $m) {
                $val   = (string) ($m['value'] ?? '');
                $unit  = (string) ($m['unit'] ?? '');
                $label = (string) ($m['label'] ?? '');
                if ($val === '' || $label === '') {
                    continue;
                }
                $h .= '<div class="metric-card"><dt class="metric-card__label">' . esc_html($label) . '</dt>'
                    . '<dd class="metric-card__val"><span class="metric-card__num">' . esc_html($val) . '</span>'
                    . ($unit !== '' ? '<span class="metric-card__unit">' . esc_html($unit) . '</span>' : '')
                    . '</dd></div>';
            }
            $h .= '</dl>';
        }

        if ($speech !== '' || $culture !== '') {
            $h .= '<div class="company-profile__columns">';
            if ($speech !== '') {
                $h .= '<blockquote class="company-speech"><h3>' . esc_html($speech_title) . '</h3><p>' . esc_html($speech) . '</p></blockquote>';
            }
            if ($culture !== '') {
                $h .= '<div class="company-culture"><h3>企业文化</h3><p>' . esc_html($culture) . '</p></div>';
            }
            $h .= '</div>';
        }

        if ($timeline !== []) {
            $h .= '<div class="company-timeline"><h3>发展历程</h3><ol class="timeline-list">';
            foreach ($timeline as $t) {
                $yr = (string) ($t['year'] ?? '');
                $ev = (string) ($t['event'] ?? '');
                if ($yr === '' && $ev === '') {
                    continue;
                }
                $h .= '<li class="timeline-item"><strong class="timeline-item__year">' . esc_html($yr) . '</strong>'
                    . '<span class="timeline-item__event">' . esc_html($ev) . '</span></li>';
            }
            $h .= '</ol></div>';
        }

        if ($honors !== []) {
            $h .= '<div class="company-honors"><h3>荣誉与资质证书</h3><ul class="honor-grid">';
            foreach ($honors as $idx => $ho) {
                $htitle = (string) ($ho['title'] ?? '');
                $hcode  = (string) ($ho['code'] ?? '');
                $himg   = (string) ($ho['image'] ?? '');
                if ($htitle === '') {
                    continue;
                }
                $dialog_id = 'honor-modal-' . $idx;
                $h .= '<li class="honor-card">'
                    . '<div class="honor-card__body">'
                    . '<strong class="honor-card__title">' . esc_html($htitle) . '</strong>'
                    . ($hcode !== '' ? '<span class="honor-card__code">' . esc_html($hcode) . '</span>' : '')
                    . '</div>'
                    . '<button type="button" class="btn-secondary honor-card__zoom js-cert-zoom"'
                    . ' data-cert-title="' . esc_attr($htitle) . '"'
                    . ' data-cert-code="' . esc_attr($hcode) . '"'
                    . ' data-cert-image="' . esc_url($himg) . '"'
                    . ' aria-haspopup="dialog" aria-controls="' . esc_attr($dialog_id) . '">放大查看</button>'
                    . '</li>';
            }
            $h .= '</ul>'
                . '<dialog class="cert-lightbox js-cert-lightbox" aria-label="荣誉证书放大预览">'
                . '<div class="cert-lightbox__inner">'
                . '<div class="cert-lightbox__head"><strong class="js-cert-lightbox-title"></strong>'
                . '<button type="button" class="btn-secondary js-cert-lightbox-close">关闭</button></div>'
                . '<div class="cert-lightbox__stage js-cert-lightbox-stage"></div>'
                . '<p class="cert-lightbox__meta js-cert-lightbox-code"></p>'
                . '</div></dialog></div>';
        }

        if ($partners !== []) {
            $h .= '<div class="company-partners"><h3>合作伙伴与协作机构</h3><ul class="partner-strip">';
            foreach ($partners as $p) {
                $pname = is_array($p) ? (string) ($p['name'] ?? '') : (string) $p;
                if ($pname !== '') {
                    $h .= '<li class="partner-badge">' . esc_html($pname) . '</li>';
                }
            }
            $h .= '</ul></div>';
        }

        return $h . '</section>';
    }

    /**
     * 媒体期刊架（M02）：展示期刊条目，支持站内 PDF 翻页预览与直接下载。
     */
    public static function journal_shelf(array $a): string
    {
        $q = new \WP_Query([
            'post_type'      => 'hg_news',
            'post_status'    => 'publish',
            'posts_per_page' => max(1, (int) ($a['count'] ?? 4)),
            'meta_query'     => [
                ['key' => 'media_kind', 'value' => 'journal'],
            ],
            'orderby'        => 'date',
            'order'          => 'DESC',
        ]);
        if (!$q->have_posts()) {
            return '';
        }
        $cards = '';
        while ($q->have_posts()) {
            $q->the_post();
            $id      = get_the_ID();
            $issue   = trim((string) get_post_meta($id, 'issue_no', true));
            $pdf_id  = absint(get_post_meta($id, 'pdf_attachment_id', true));
            $pdf_url = $pdf_id > 0 ? (string) wp_get_attachment_url($pdf_id) : '';
            $cards .= '<li class="journal-card">'
                . '<div class="journal-card__meta">'
                . ($issue !== '' ? '<span class="badge">' . esc_html($issue) . '</span>' : '')
                . '<time datetime="' . esc_attr(get_the_date('c')) . '">' . esc_html(get_the_date('Y-m-d')) . '</time>'
                . '</div>'
                . '<h3 class="journal-card__title"><a href="' . esc_url(get_permalink()) . '">' . esc_html(get_the_title()) . '</a></h3>'
                . '<p class="journal-card__excerpt">' . esc_html(wp_trim_words((string) get_the_excerpt(), 28)) . '</p>'
                . '<div class="journal-card__actions">'
                . '<a class="btn-primary" href="' . esc_url(get_permalink()) . '#journal-reader">在线预览期刊</a>'
                . ($pdf_url !== '' ? '<a class="btn-secondary" href="' . esc_url($pdf_url) . '" download>下载 PDF</a>' : '')
                . '</div></li>';
        }
        wp_reset_postdata();

        return '<section class="home-section group-journals">'
            . '<div class="section-head"><h2>' . esc_html((string) ($a['heading'] ?? '企业期刊')) . '</h2>'
            . '<a class="section-head__more" href="' . esc_url(I18n::home_url('/news/')) . '">' . esc_html(I18n::t('全部新闻媒体 →', 'All media →')) . '</a></div>'
            . '<ul class="journal-grid">' . $cards . '</ul></section>';
    }

    /**
     * 产业链导览（M04）：按 chain_name 分组、chain_order 升序展示有序节点；
     * 每个节点关联多个产品，并在 M08 启用时展示当前有效报价入口（满足瑞来双产业链直达产品与价格）。
     */
    public static function value_chain(array $a): string
    {
        $q = new \WP_Query([
            'post_type'      => 'hg_application',
            'post_status'    => 'publish',
            'posts_per_page' => -1,
            'meta_query'     => [
                ['key' => 'chain_name', 'compare' => 'EXISTS'],
            ],
            'orderby'        => 'meta_value_num',
            'meta_key'       => 'chain_order',
            'order'          => 'ASC',
        ]);
        if (!$q->have_posts()) {
            return '';
        }

        $chains = [];
        while ($q->have_posts()) {
            $q->the_post();
            $id    = get_the_ID();
            $cname = trim((string) get_post_meta($id, 'chain_name', true));
            if ($cname === '') {
                continue;
            }
            $chains[$cname][] = [
                'id'          => $id,
                'title'       => get_the_title(),
                'url'         => get_permalink(),
                'excerpt'     => wp_trim_words((string) get_the_excerpt(), 24),
                'order'       => (int) get_post_meta($id, 'chain_order', true),
                'stage'       => trim((string) get_post_meta($id, 'chain_stage', true)),
                'product_ids' => array_values(array_filter(array_map('absint', explode(',', (string) get_post_meta($id, 'product_ids', true))))),
            ];
        }
        wp_reset_postdata();

        if ($chains === []) {
            return '';
        }

        $m08_on = ModuleRegistry::is_enabled('M08');
        $html = '<section class="home-section group-value-chain">';
        $html .= '<div class="section-head"><h2>' . esc_html((string) ($a['heading'] ?? '产业链导览')) . '</h2>'
            . '<a class="section-head__more" href="' . esc_url(I18n::home_url('/applications/')) . '">' . esc_html(I18n::t('全部应用与链条 →', 'All value chains →')) . '</a></div>';

        foreach ($chains as $cname => $nodes) {
            usort($nodes, static fn (array $x, array $y): int => $x['order'] <=> $y['order']);
            $html .= '<div class="chain-group" data-chain="' . esc_attr($cname) . '">'
                . '<h3 class="chain-group__title">' . esc_html($cname) . '</h3>'
                . '<ol class="chain-track">';
            foreach ($nodes as $idx => $node) {
                $step_no = $node['order'] > 0 ? $node['order'] : ($idx + 1);
                $html .= '<li class="chain-node">'
                    . '<div class="chain-node__head">'
                    . '<span class="chain-node__step">' . esc_html(sprintf('%02d', $step_no)) . '</span>'
                    . ($node['stage'] !== '' ? '<span class="chain-node__stage">' . esc_html($node['stage']) . '</span>' : '')
                    . '</div>'
                    . '<h4 class="chain-node__title"><a href="' . esc_url($node['url']) . '">' . esc_html($node['title']) . '</a></h4>';
                if ($node['excerpt'] !== '') {
                    $html .= '<p class="chain-node__summary">' . esc_html($node['excerpt']) . '</p>';
                }
                if ($node['product_ids'] !== []) {
                    $html .= '<ul class="chain-node__products">';
                    foreach ($node['product_ids'] as $pid) {
                        $prod = get_post($pid);
                        if (!$prod || $prod->post_type !== 'hg_product' || $prod->post_status !== 'publish') {
                            continue;
                        }
                        $price_tag = '';
                        if ($m08_on && class_exists(Prices::class)) {
                            $cur = Prices::current($pid);
                            if (is_array($cur)) {
                                $price_tag = ' <span class="chain-node__price">' . esc_html(Prices::format_quote($cur)) . '</span>';
                            }
                        }
                        $html .= '<li><a href="' . esc_url((string) get_permalink($prod)) . '">' . esc_html(get_the_title($prod)) . '</a>' . $price_tag . '</li>';
                    }
                    $html .= '</ul>';
                }
                $html .= '</li>';
            }
            $html .= '</ol></div>';
        }

        return $html . '</section>';
    }

    /** 集团产业（M06）：公司关系、产业入口、区域与主营范围；目标外链不可用或未填时保留详细介绍页入口。 */
    public static function units(array $a): string
    {
        $q = new \WP_Query([
            'post_type'      => 'hg_unit', 'post_status' => 'publish',
            'posts_per_page' => -1, 'orderby' => 'menu_order title', 'order' => 'ASC',
        ]);
        if (!$q->have_posts()) {
            return '';
        }
        $cards = '';
        while ($q->have_posts()) {
            $q->the_post();
            $id       = get_the_ID();
            $url      = trim((string) get_post_meta($id, 'url', true));
            $relation = trim((string) get_post_meta($id, 'relation_type', true));
            $region   = trim((string) get_post_meta($id, 'region', true));
            $scope    = trim((string) get_post_meta($id, 'business_scope', true));
            $note     = trim((string) get_post_meta($id, 'status_note', true));
            $detail   = get_permalink();

            $cards .= '<li class="unit-card">'
                . get_the_post_thumbnail($id, 'medium')
                . '<div class="unit-card__meta">'
                . ($relation !== '' ? '<span class="badge">' . esc_html($relation) . '</span>' : '')
                . ($region !== '' ? '<span class="unit-card__region">' . esc_html($region) . '</span>' : '')
                . '</div>'
                . '<h3 class="unit-card__name"><a href="' . esc_url($detail) . '">' . esc_html(get_the_title()) . '</a></h3>'
                . '<p class="unit-card__summary">' . esc_html($scope !== '' ? $scope : wp_trim_words((string) get_the_excerpt(), 30)) . '</p>'
                . ($note !== '' ? '<p class="unit-card__note">' . esc_html($note) . '</p>' : '')
                . '<div class="unit-card__actions">'
                . '<a class="btn-secondary" href="' . esc_url($detail) . '">查看公司介绍</a>'
                . ($url !== '' ? '<a class="btn-primary unit-card__visit" href="' . esc_url($url) . '" rel="noopener">进入站点 →</a>' : '')
                . '</div></li>';
        }
        wp_reset_postdata();
        return '<section class="home-section group-units">'
            . '<div class="section-head"><h2>' . esc_html((string) ($a['heading'] ?? '集团产业')) . '</h2>'
            . '<a class="section-head__more" href="' . esc_url(I18n::home_url('/industries/')) . '">' . esc_html(I18n::t('全部产业单位 →', 'All subsidiaries →')) . '</a></div>'
            . '<ul class="unit-grid">' . $cards . '</ul></section>';
    }

    /** 国际动态与海外合作（M06）：聚合 media_kind=overseas 的动态条目，支持外部链接并保留站内说明。 */
    public static function international_news(array $a): string
    {
        $q = new \WP_Query([
            'post_type'      => 'hg_news',
            'post_status'    => 'publish',
            'posts_per_page' => max(1, (int) ($a['count'] ?? 4)),
            'meta_query'     => [
                ['key' => 'media_kind', 'value' => 'overseas'],
            ],
            'orderby'        => 'date',
            'order'          => 'DESC',
        ]);
        if (!$q->have_posts()) {
            return '';
        }
        $items = '';
        while ($q->have_posts()) {
            $q->the_post();
            $id  = get_the_ID();
            $ext = trim((string) get_post_meta($id, 'external_url', true));
            $items .= '<li class="intl-row">'
                . '<time class="notice-row__date" datetime="' . esc_attr(get_the_date('c')) . '">' . esc_html(get_the_date('Y-m-d')) . '</time>'
                . '<a class="notice-row__title" href="' . esc_url(get_permalink()) . '">' . esc_html(get_the_title()) . '</a>'
                . ($ext !== '' ? '<a class="intl-row__ext" href="' . esc_url($ext) . '" rel="noopener" target="_blank">外部链接 ↗</a>' : '')
                . '</li>';
        }
        wp_reset_postdata();
        return '<section class="home-section group-intl">'
            . '<div class="section-head"><h2>' . esc_html((string) ($a['heading'] ?? '国际动态与海外合作')) . '</h2></div>'
            . '<ul class="notice-list">' . $items . '</ul></section>';
    }

    /** 当期有效参考报价总览（M08）：自动排除过期/撤回报价，点击产品直达详情与完整历史。 */
    public static function price_board(array $a): string
    {
        if (!class_exists(Prices::class)) {
            return '';
        }
        $rows = Prices::active_board((int) ($a['count'] ?? 8));
        if ($rows === []) {
            return '';
        }
        $trs = '';
        foreach ($rows as $r) {
            $grade = $r['grade_key'] !== '' ? $r['grade_key'] : '通用';
            $range = $r['valid_from'] . ' 至 ' . $r['valid_to'] . '（不含）';
            $trs .= '<tr>'
                . '<td><a href="' . esc_url((string) $r['product_url']) . '">' . esc_html((string) $r['product_title']) . '</a></td>'
                . '<td>' . esc_html($grade) . '</td>'
                . '<td class="price-board__quote">' . esc_html((string) $r['formatted']) . '</td>'
                . '<td>' . esc_html($range) . '</td>'
                . '</tr>';
        }
        return '<section class="home-section group-price-board">'
            . '<div class="section-head"><h2>' . esc_html((string) ($a['heading'] ?? '当期有效参考报价')) . '</h2>'
            . '<a class="section-head__more" href="' . esc_url(I18n::home_url('/products/')) . '">' . esc_html(I18n::t('全部产品 →', 'All products →')) . '</a></div>'
            . '<div class="spec-table-wrap"><table class="price-board-table"><thead><tr>'
            . '<th scope="col">产品名称</th><th scope="col">牌号</th><th scope="col">参考报价</th><th scope="col">有效期限</th>'
            . '</tr></thead><tbody>' . $trs . '</tbody></table></div>'
            . '<p class="price-board__disclaimer">以上均为当期有效参考价（已过期报价自动移出有效列表），最终成交以正式报价单为准。</p>'
            . '</section>';
    }

    /** 社会责任（M10）：环保、公益、可持续发展条目及独立报告 PDF 下载。 */
    public static function responsibility_list(array $a): string
    {
        $q = new \WP_Query([
            'post_type'      => 'hg_responsibility',
            'post_status'    => 'publish',
            'posts_per_page' => max(1, (int) ($a['count'] ?? 3)),
            'orderby'        => 'date',
            'order'          => 'DESC',
        ]);
        if (!$q->have_posts()) {
            return '';
        }
        $cards = '';
        while ($q->have_posts()) {
            $q->the_post();
            $id        = get_the_ID();
            $topic     = trim((string) get_post_meta($id, 'topic_type', true));
            $year      = trim((string) get_post_meta($id, 'report_year', true));
            $report_id = absint(get_post_meta($id, 'report_attachment_id', true));
            $report_url = $report_id > 0 ? (string) wp_get_attachment_url($report_id) : '';
            $cards .= '<li class="csr-card">'
                . '<div class="csr-card__meta">'
                . ($topic !== '' ? '<span class="badge">' . esc_html($topic) . '</span>' : '')
                . ($year !== '' ? '<span>' . esc_html($year) . '</span>' : '')
                . '</div>'
                . '<h3><a href="' . esc_url(get_permalink()) . '">' . esc_html(get_the_title()) . '</a></h3>'
                . '<p>' . esc_html(wp_trim_words((string) get_the_excerpt(), 28)) . '</p>'
                . '<div class="csr-card__actions">'
                . '<a class="btn-secondary" href="' . esc_url(get_permalink()) . '">阅读正文</a>'
                . ($report_url !== '' ? '<a class="btn-primary" href="' . esc_url($report_url) . '" download>下载年度报告</a>' : '')
                . '</div></li>';
        }
        wp_reset_postdata();
        return '<section class="home-section group-csr">'
            . '<div class="section-head"><h2>' . esc_html((string) ($a['heading'] ?? '社会责任')) . '</h2>'
            . '<a class="section-head__more" href="' . esc_url(I18n::home_url('/responsibility/')) . '">' . esc_html(I18n::t('全部社会责任 →', 'All CSR →')) . '</a></div>'
            . '<ul class="csr-grid">' . $cards . '</ul></section>';
    }

    /** 招聘岗位列表（M12）：仅列出未过期在招岗位，点击进入岗位详情与在线投递。 */
    public static function job_list(array $a): string
    {
        $today = current_time('Y-m-d');
        $q = new \WP_Query([
            'post_type'      => 'hg_job',
            'post_status'    => 'publish',
            'posts_per_page' => max(1, (int) ($a['count'] ?? 4)),
            'orderby'        => 'date',
            'order'          => 'DESC',
            'meta_query'     => [
                'relation' => 'OR',
                ['key' => 'expiry_date', 'compare' => 'NOT EXISTS'],
                ['key' => 'expiry_date', 'value' => '', 'compare' => '='],
                ['key' => 'expiry_date', 'value' => $today, 'compare' => '>=', 'type' => 'DATE'],
            ],
        ]);
        if (!$q->have_posts()) {
            return '';
        }
        $items = '';
        while ($q->have_posts()) {
            $q->the_post();
            $id  = get_the_ID();
            $loc = trim((string) get_post_meta($id, 'work_location', true));
            $num = (int) get_post_meta($id, 'headcount', true);
            $exp = trim((string) get_post_meta($id, 'expiry_date', true));
            $items .= '<li class="job-row">'
                . '<a class="job-row__title" href="' . esc_url(get_permalink()) . '">' . esc_html(get_the_title()) . '</a>'
                . '<span class="job-row__meta">'
                . esc_html(implode(' · ', array_filter([
                    $loc,
                    $num > 0 ? $num . ' 人' : '',
                    $exp !== '' ? '截止 ' . $exp : '',
                ])))
                . '</span></li>';
        }
        wp_reset_postdata();
        return '<section class="home-section group-jobs">'
            . '<div class="section-head"><h2>' . esc_html((string) ($a['heading'] ?? '人才招聘')) . '</h2>'
            . '<a class="section-head__more" href="' . esc_url(I18n::home_url('/careers/')) . '">' . esc_html(I18n::t('全部岗位 →', 'All careers →')) . '</a></div>'
            . '<ul class="job-home-list">' . $items . '</ul></section>';
    }

    public static function price_box(array $a): string
    {
        $pid = (int) ($a['productId'] ?? 0);
        if ($pid === 0 && is_singular('hg_product')) {
            $pid = get_the_ID();
        }
        return $pid ? Prices::box_html($pid) : '';
    }

    /** 相关链接（M14）：数据来自站点选项 group_friend_links（JSON 数组 [{name,url}]），模板不硬编码。 */
    public static function links(array $a): string
    {
        $raw = (string) get_option('group_friend_links', '');
        $items = json_decode($raw, true);
        if (!is_array($items) || $items === []) {
            return '';
        }
        $lis = '';
        foreach ($items as $it) {
            if (empty($it['name']) || empty($it['url'])) {
                continue;
            }
            $lis .= '<li><a href="' . esc_url((string) $it['url']) . '" rel="noopener">' . esc_html((string) $it['name']) . '</a></li>';
        }
        return $lis === '' ? '' : '<section class="home-section group-links"><h2>' . esc_html($a['heading']) . '</h2><ul>' . $lis . '</ul></section>';
    }

    /**
     * 线索表单（M11 / P05 / P06）：支持询价（inquiry）、投诉（complaint）、招聘（application）；
     * 防重复提交键（idem_key）与 CSRF 令牌不嵌入页面 HTML，由前端向无缓存端点动态获取；
     * 关联产品询价时，服务端校验 product_id 并展示只读产品名称。
     */
    public static function lead_form(array $a): string
    {
        $job_id = !empty($a['jobId']) ? (int) $a['jobId'] : 0;
        $product_id = !empty($a['productId']) ? (int) $a['productId'] : 0;
        if ($product_id === 0 && isset($_GET['product'])) {
            $product_id = absint($_GET['product']);
        }
        $raw_type = !empty($a['formType']) ? (string) $a['formType'] : ($job_id > 0 ? 'application' : 'inquiry');
        $form_type = Leads::normalize_form_type($raw_type);

        $is_en = I18n::is_en();
        $heading = (string) ($a['heading'] ?? match ($form_type) {
            'complaint'   => $is_en ? 'Complaints & Feedback' : '投诉与建议',
            'application' => $is_en ? 'Apply for This Position' : '应聘该岗位',
            default       => $is_en ? 'Online Inquiry & Contact' : '在线询价与留言',
        });

        if ($form_type === 'application' && $job_id > 0 && Leads::is_job_expired($job_id)) {
            return '<section class="lead-form"><h2>' . esc_html($heading) . '</h2>'
                . '<p class="lead-form__notice lead-form__notice--err" role="status">'
                . esc_html($is_en ? 'This position has closed and no longer accepts applications.' : '该岗位已过截止日期，暂不接受新投递。')
                . '</p></section>';
        }

        // 服务端校验关联产品，仅已发布 hg_product 带入只读产品名称与隐藏 ID。
        $verified_product = null;
        if ($form_type === 'inquiry' && $product_id > 0) {
            $p = get_post($product_id);
            if ($p && $p->post_type === 'hg_product' && $p->post_status === 'publish') {
                $verified_product = $p;
            } else {
                $product_id = 0;
            }
        }
        $grade_hint = isset($_GET['grade']) ? sanitize_text_field(wp_unslash((string) $_GET['grade'])) : '';

        wp_enqueue_script(
            'group-lead-form',
            plugins_url('assets/lead-form.js', GROUP_CORE_DIR . 'group-core.php'),
            [],
            GROUP_CORE_VERSION,
            true
        );

        $status = isset($_GET['lead']) ? sanitize_key(wp_unslash((string) $_GET['lead'])) : '';
        $receipt = isset($_GET['receipt']) ? sanitize_text_field(wp_unslash((string) $_GET['receipt'])) : '';
        $notice = '';
        if ($status === 'ok') {
            $receipt_part = $receipt !== '' ? '，回执编号：<code>' . esc_html($receipt) . '</code>' : '';
            $notice = '<p class="lead-form__notice lead-form__notice--ok" role="status">已收到' . $receipt_part . '，我们会按流程尽快处理。</p>';
        } elseif ($status !== '') {
            $err_map = [
                'job_expired'          => '该岗位已过截止日期，无法继续投递。',
                'job_invalid'          => '招聘岗位不存在或尚未开放。',
                'attachment_too_large' => '附件大小超过 5 MiB 上限，请压缩后重试。',
                'attachment_type'      => '附件格式不符合要求，请更换允许的文件类型后重试。',
                'attachment_required'  => '请上传简历附件（PDF，≤5 MiB）。',
                'rate_limited'         => '提交过于频繁，请稍后再试，或通过电话、邮箱联系我们。',
                'too_fast'             => '填写时间过短，请核对内容后重新提交。',
                'invalid_token'        => '安全令牌未就绪或已失效，请刷新页面后重试。',
            ];
            $msg = $err_map[$status] ?? '提交未成功，请检查填写内容后重试，或通过电话、邮箱联系我们。';
            $notice = '<p class="lead-form__notice lead-form__notice--err" role="alert">' . esc_html($msg) . '</p>';
        }

        $consent_default = $is_en
            ? 'I agree to be contacted regarding this submission.'
            : '我同意贵方为处理本次提交而联系我。';
        $consent = esc_html($is_en ? $consent_default : (string) get_option('group_consent_text', $consent_default));
        $is_complaint = ($form_type === 'complaint');
        $is_app = ($form_type === 'application');
        $accept = $is_app ? '.pdf' : '.pdf,.jpg,.jpeg,.png,.docx';
        $attach_label = $is_app
            ? ($is_en ? 'Resume Attachment (required, PDF, ≤5 MiB)' : '简历附件（必填，PDF，≤5 MiB）')
            : ($is_en ? 'Private Attachment (optional, pdf/jpg/png/docx, ≤5 MiB)' : '私密附件（可选，pdf/jpg/png/docx，≤5 MiB）');

        $h = '<section class="lead-form" data-form-type="' . esc_attr($form_type) . '"><h2>' . esc_html($heading) . '</h2>' . $notice
            . '<form class="js-group-lead-form" method="post" enctype="multipart/form-data" action="' . esc_url(Leads::form_url()) . '"'
            . ' data-token-url="' . esc_url(Leads::token_url($form_type)) . '">'
            . '<input type="hidden" name="action" value="group_lead_submit">'
            . '<input type="hidden" name="form_type" value="' . esc_attr($form_type) . '">'
            . '<input type="hidden" name="_wp_http_referer" value="' . esc_attr(wp_unslash((string) ($_SERVER['REQUEST_URI'] ?? '/'))) . '">'
            . '<input type="hidden" name="_group_lead_token" value="">'
            . '<input type="hidden" name="idem_key" value="">'
            . '<input type="hidden" name="form_ts" value="">'
            . '<p class="hp" aria-hidden="true"><label>公司网站<input type="text" name="company_site" tabindex="-1" autocomplete="off"></label></p>';

        if ($verified_product !== null) {
            $product_display = $verified_product->post_title . ($grade_hint !== '' ? ($is_en ? ' (Grade: ' . $grade_hint . ')' : '（牌号：' . $grade_hint . '）') : '');
            $h .= '<p class="lead-form__context"><label>' . esc_html($is_en ? 'Material (read-only)' : '咨询材料（只读）')
                . '<input type="text" name="product_name_readonly" value="' . esc_attr($product_display) . '" readonly aria-readonly="true"></label>'
                . '<input type="hidden" name="product_id" value="' . esc_attr((string) $verified_product->ID) . '"></p>';
        }

        $h .= '<p><label>' . esc_html($is_complaint ? ($is_en ? 'Name (optional for anonymous feedback)' : '称呼（可选，留空为匿名投诉）') : ($is_en ? 'Name (required)' : '姓名/称呼（必填）'))
            . '<input type="text" name="contact_name"' . ($is_complaint ? '' : ' required') . ' maxlength="40"></label></p>'
            . '<p><label>' . esc_html($is_complaint ? ($is_en ? 'Phone or Email (optional)' : '电话或邮箱（可选）') : ($is_en ? 'Phone or Email (required)' : '电话或邮箱（必填）'))
            . '<input type="text" name="contact_info"' . ($is_complaint ? '' : ' required') . ' maxlength="80"></label></p>'
            . '<p><label>' . esc_html($is_app ? ($is_en ? 'Additional Notes (optional)' : '补充说明（可选）') : ($is_complaint ? ($is_en ? 'Details (required)' : '投诉问题说明（必填）') : ($is_en ? 'Inquiry Details (required)' : '咨询内容（必填）')))
            . '<textarea name="message"' . ($is_app ? '' : ' required') . ' maxlength="2000" rows="5"></textarea></label></p>'
            . '<p><label>' . esc_html($attach_label)
            . '<input type="file" name="attachment" accept="' . esc_attr($accept) . '"' . ($is_app ? ' required' : '') . '></label></p>';

        if ($job_id > 0) {
            $h .= '<input type="hidden" name="job_id" value="' . esc_attr((string) $job_id) . '">';
        }
        $h .= '<p class="consent"><label><input type="checkbox" name="consent" value="1" required> ' . $consent . '</label></p>'
            . '<p><button type="submit" class="btn-primary">' . esc_html($is_en ? 'Submit' : '提交') . '</button></p></form></section>';
        return $h;
    }

    public static function contact_cta(array $a): string
    {
        $heading = trim((string) ($a['heading'] ?? '技术咨询与样本索取'));
        $summary = trim((string) ($a['summary'] ?? ''));
        $text = trim((string) ($a['text'] ?? '联系我们'));
        $url = trim((string) ($a['url'] ?? '/contact/'));
        $href = str_starts_with($url, 'http') ? $url : home_url($url);

        return '<section class="home-section group-cta">'
            . '<div class="group-cta__inner">'
            . '<div><h2>' . esc_html($heading) . '</h2>'
            . ($summary !== '' ? '<p class="group-cta__summary">' . esc_html($summary) . '</p>' : '')
            . '</div>'
            . '<a class="btn-primary" href="' . esc_url($href) . '">' . esc_html($text) . '</a>'
            . '</div></section>';
    }

    private static function post_list(string $type, int $count, string $heading, string $class, string $more_path = ''): string
    {
        $q = new \WP_Query([
            'post_type'      => $type,
            'posts_per_page' => max(1, $count),
            'post_status'    => 'publish',
            'orderby'        => 'date',
            'order'          => 'DESC',
        ]);
        if (!$q->have_posts()) {
            return '';
        }
        $items = '';
        while ($q->have_posts()) {
            $q->the_post();
            $items .= '<li class="notice-row">'
                . '<time class="notice-row__date" datetime="' . esc_attr(get_the_date('c')) . '">' . esc_html(get_the_date('Y-m-d')) . '</time>'
                . '<a class="notice-row__title" href="' . esc_url(get_permalink()) . '">' . esc_html(get_the_title()) . '</a>'
                . '</li>';
        }
        wp_reset_postdata();
        $more = $more_path !== '' ? '<a class="section-head__more" href="' . esc_url(home_url($more_path)) . '">查看全部 →</a>' : '';
        return '<section class="' . esc_attr($class) . '">'
            . '<div class="section-head"><h2>' . esc_html($heading) . '</h2>' . $more . '</div>'
            . '<ul class="notice-list">' . $items . '</ul></section>';
    }
}
