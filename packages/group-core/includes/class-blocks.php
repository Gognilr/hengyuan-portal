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
    public static function register(): void
    {
        $defs = [
            'group/hero' => [
                'cb' => [self::class, 'hero'],
                'attrs' => [
                    'title' => ['type' => 'string', 'default' => ''],
                    'subtitle' => ['type' => 'string', 'default' => ''],
                    'ctaText' => ['type' => 'string', 'default' => ''],
                    'ctaUrl' => ['type' => 'string', 'default' => ''],
                ],
            ],
            'group/product-cats' => [
                'cb' => [self::class, 'product_cats'],
                'attrs' => ['heading' => ['type' => 'string', 'default' => '产品']],
                'module' => 'M03',
            ],
            'group/product-list' => [
                'cb' => [self::class, 'product_list'],
                'attrs' => [
                    'heading' => ['type' => 'string', 'default' => '重点产品'],
                    'count' => ['type' => 'number', 'default' => 6],
                ],
                'module' => 'M03',
            ],
            'group/news-list' => [
                'cb' => [self::class, 'news_list'],
                'attrs' => [
                    'heading' => ['type' => 'string', 'default' => '新闻'],
                    'count' => ['type' => 'number', 'default' => 5],
                ],
                'module' => 'M02',
            ],
            'group/disclosure-list' => [
                'cb' => [self::class, 'disclosure_list'],
                'attrs' => [
                    'heading' => ['type' => 'string', 'default' => '公示披露'],
                    'count' => ['type' => 'number', 'default' => 5],
                ],
                'module' => 'M09',
            ],
            'group/lang-switch' => [
                'cb' => [self::class, 'lang_switch'],
                'attrs' => ['label' => ['type' => 'string', 'default' => 'EN']],
                'module' => 'M15',
            ],
            'group/units' => [
                'cb' => [self::class, 'units'],
                'attrs' => ['heading' => ['type' => 'string', 'default' => '集团产业']],
                'module' => 'M06',
            ],
            'group/price-box' => [
                'cb' => [self::class, 'price_box'],
                'attrs' => ['productId' => ['type' => 'number', 'default' => 0]],
                'module' => 'M08',
            ],
            'group/links' => [
                'cb' => [self::class, 'links'],
                'attrs' => ['heading' => ['type' => 'string', 'default' => '相关链接']],
                'module' => 'M14',
            ],
            'group/lead-form' => [
                'cb' => [self::class, 'lead_form'],
                'attrs' => [
                    'heading' => ['type' => 'string', 'default' => '在线留言'],
                    'productId' => ['type' => 'number', 'default' => 0],
                    'jobId' => ['type' => 'number', 'default' => 0],
                ],
                'module' => 'M11',
            ],
            'group/contact-cta' => [
                'cb' => [self::class, 'contact_cta'],
                'attrs' => [
                    'text' => ['type' => 'string', 'default' => '联系我们'],
                    'url' => ['type' => 'string', 'default' => '/contact/'],
                ],
                'module' => 'M11',
            ],
        ];

        foreach ($defs as $name => $def) {
            if (!empty($def['module']) && !ModuleRegistry::is_enabled($def['module'])) {
                continue;
            }
            register_block_type($name, [
                'api_version' => 3,
                'attributes' => $def['attrs'],
                'render_callback' => $def['cb'],
                'editor_script' => 'group-blocks-editor',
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

    public static function hero(array $a): string
    {
        $title = esc_html($a['title'] ?? '');
        $sub = esc_html($a['subtitle'] ?? '');
        $cta = '';
        if (!empty($a['ctaText']) && !empty($a['ctaUrl'])) {
            $cta = '<a class="group-hero__cta" href="' . esc_url($a['ctaUrl']) . '">' . esc_html($a['ctaText']) . '</a>';
        }
        return '<section class="group-hero"><h1>' . $title . '</h1>'
            . ($sub ? '<p class="group-hero__sub">' . $sub . '</p>' : '') . $cta . '</section>';
    }

    public static function product_cats(array $a): string
    {
        $terms = get_terms(['taxonomy' => 'hg_product_cat', 'hide_empty' => false]);
        if (is_wp_error($terms) || $terms === []) {
            return '';
        }
        $items = '';
        foreach ($terms as $t) {
            $items .= '<li><a href="' . esc_url(get_term_link($t)) . '">' . esc_html($t->name) . '</a></li>';
        }
        return '<section class="group-cats"><h2>' . esc_html($a['heading']) . '</h2><ul>' . $items . '</ul></section>';
    }

    public static function product_list(array $a): string
    {
        return self::post_list('hg_product', (int) ($a['count'] ?? 6), (string) $a['heading'], 'group-products');
    }

    public static function news_list(array $a): string
    {
        return self::post_list('hg_news', (int) ($a['count'] ?? 5), (string) $a['heading'], 'group-news');
    }

    public static function disclosure_list(array $a): string
    {
        $q = new \WP_Query([
            'post_type' => 'hg_disclosure',
            'posts_per_page' => (int) ($a['count'] ?? 5),
            'post_status' => 'publish',
            'orderby' => 'date',
            'order' => 'DESC',
        ]);
        if (!$q->have_posts()) {
            return '';
        }
        $items = '';
        while ($q->have_posts()) {
            $q->the_post();
            $no = esc_html((string) get_post_meta(get_the_ID(), 'document_no', true));
            $items .= '<li><a href="' . esc_url(get_permalink()) . '">' . esc_html(get_the_title()) . '</a>'
                . ($no ? '<span class="doc-no">' . $no . '</span>' : '')
                . '<time datetime="' . esc_attr(get_the_date('c')) . '">' . esc_html(get_the_date('Y-m-d')) . '</time></li>';
        }
        wp_reset_postdata();
        return '<section class="group-disclosures"><h2>' . esc_html($a['heading']) . '</h2><ul>' . $items . '</ul></section>';
    }

    /** 语言切换（M15 输出侧）：当前条目有译文关联时给出跳转，否则回退到对方语言首页（站点选项 group_alt_home）。 */
    public static function lang_switch(array $a): string
    {
        $href = (string) get_option('group_alt_home', '/en/');
        $label = (string) ($a['label'] ?? 'EN');
        if (is_singular()) {
            $other = Seo::counterpart(get_the_ID());
            if ($other) {
                $href = get_permalink($other);
                $lang = (string) get_post_meta($other, 'lang', true);
                $label = $lang === 'zh' ? '中文' : strtoupper($lang ?: 'EN');
            }
        }
        return '<p class="group-lang"><a href="' . esc_url($href) . '">' . esc_html($label) . '</a></p>';
    }

    /** 集团产业（M06）：产业单位卡片，链接优先用条目 url（子站/专题），否则条目页。 */
    public static function units(array $a): string
    {
        $q = new \WP_Query([
            'post_type' => 'hg_unit', 'post_status' => 'publish',
            'posts_per_page' => -1, 'orderby' => 'menu_order title', 'order' => 'ASC',
        ]);
        if (!$q->have_posts()) {
            return '';
        }
        $cards = '';
        while ($q->have_posts()) {
            $q->the_post();
            $url = (string) get_post_meta(get_the_ID(), 'url', true);
            $href = $url !== '' ? $url : get_permalink();
            $cards .= '<li class="unit-card"><a href="' . esc_url($href) . '">'
                . get_the_post_thumbnail(get_the_ID(), 'medium')
                . '<span class="unit-card__name">' . esc_html(get_the_title()) . '</span>'
                . '<span class="unit-card__summary">' . esc_html(wp_trim_words((string) get_the_excerpt(), 30)) . '</span>'
                . '</a></li>';
        }
        wp_reset_postdata();
        return '<section class="group-units"><h2>' . esc_html($a['heading']) . '</h2><ul class="unit-grid">' . $cards . '</ul></section>';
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
        return $lis === '' ? '' : '<section class="group-links"><h2>' . esc_html($a['heading']) . '</h2><ul>' . $lis . '</ul></section>';
    }

    /**
     * 线索表单（M11）：原生表单 + nonce + 蜜罐 + 时间戳 + 幂等 key；
     * 提交处理在 Leads::handle()。状态经 ?lead= 参数回显（ok/invalid/validation/rate_limited/attachment/too_fast）。
     */
    public static function lead_form(array $a): string
    {
        $status = isset($_GET['lead']) ? sanitize_text_field(wp_unslash($_GET['lead'])) : '';
        $notice = '';
        if ($status === 'ok') {
            $notice = '<p class="lead-form__notice lead-form__notice--ok" role="status">已收到，我们会尽快与您联系。</p>';
        } elseif ($status !== '') {
            $notice = '<p class="lead-form__notice lead-form__notice--err" role="alert">提交未成功，请检查填写内容后重试，或通过电话、邮箱联系我们。</p>';
        }
        $consent = esc_html((string) get_option('group_consent_text', '我同意贵方为回复本次咨询而联系我。'));
        $h = '<section class="lead-form"><h2>' . esc_html($a['heading'] ?? '在线留言') . '</h2>' . $notice
            . '<form method="post" enctype="multipart/form-data" action="' . esc_url(Leads::form_url()) . '">'
            . '<input type="hidden" name="action" value="group_lead_submit">'
            . wp_nonce_field('group_lead_submit', '_group_lead_nonce', true, false)
            . '<input type="hidden" name="idem_key" value="' . esc_attr(wp_generate_uuid4()) . '">'
            . '<input type="hidden" name="form_ts" value="' . esc_attr((string) time()) . '">'
            . '<p class="hp" aria-hidden="true"><label>公司网站<input type="text" name="company_site" tabindex="-1" autocomplete="off"></label></p>'
            . '<p><label>姓名（必填）<input type="text" name="contact_name" required maxlength="40"></label></p>'
            . '<p><label>电话或邮箱（必填）<input type="text" name="contact_info" required maxlength="80"></label></p>'
            . '<p><label>留言（必填）<textarea name="message" required maxlength="2000" rows="5"></textarea></label></p>'
            . '<p><label>附件（可选，pdf/jpg/png/docx，≤5MB）<input type="file" name="attachment" accept=".pdf,.jpg,.jpeg,.png,.docx"></label></p>';
        if (!empty($a['productId'])) {
            $h .= '<input type="hidden" name="product_id" value="' . esc_attr((string) (int) $a['productId']) . '">';
        }
        if (!empty($a['jobId'])) {
            $h .= '<input type="hidden" name="job_id" value="' . esc_attr((string) (int) $a['jobId']) . '">';
        }
        $h .= '<p class="consent"><label><input type="checkbox" name="consent" required> ' . $consent . '</label></p>'
            . '<p><button type="submit">提交</button></p></form></section>';
        return $h;
    }

    public static function contact_cta(array $a): string
    {
        return '<p class="group-cta"><a href="' . esc_url($a['url'] ?? '/contact/') . '">'
            . esc_html($a['text'] ?? '联系我们') . '</a></p>';
    }

    private static function post_list(string $type, int $count, string $heading, string $class): string
    {
        $q = new \WP_Query([
            'post_type' => $type,
            'posts_per_page' => max(1, $count),
            'post_status' => 'publish',
            'orderby' => 'date',
            'order' => 'DESC',
        ]);
        if (!$q->have_posts()) {
            return '';
        }
        $items = '';
        while ($q->have_posts()) {
            $q->the_post();
            $items .= '<li><a href="' . esc_url(get_permalink()) . '">' . esc_html(get_the_title()) . '</a>'
                . '<time datetime="' . esc_attr(get_the_date('c')) . '">' . esc_html(get_the_date('Y-m-d')) . '</time></li>';
        }
        wp_reset_postdata();
        return '<section class="' . esc_attr($class) . '"><h2>' . esc_html($heading) . '</h2><ul>' . $items . '</ul></section>';
    }
}
