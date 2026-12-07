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
                    'formType' => ['type' => 'string', 'default' => 'inquiry'],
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
     * 线索表单（M11 / P05）：支持询价（inquiry）、投诉（complaint）、招聘（application）；
     * 防重复提交键（idem_key）与 CSRF 令牌不嵌入页面 HTML，由前端向无缓存端点动态获取。
     */
    public static function lead_form(array $a): string
    {
        $job_id = !empty($a['jobId']) ? (int) $a['jobId'] : 0;
        $product_id = !empty($a['productId']) ? (int) $a['productId'] : 0;
        $raw_type = !empty($a['formType']) ? (string) $a['formType'] : ($job_id > 0 ? 'application' : 'inquiry');
        $form_type = Leads::normalize_form_type($raw_type);

        $heading = (string) ($a['heading'] ?? match ($form_type) {
            'complaint'   => '投诉与建议',
            'application' => '应聘该岗位',
            default       => '在线询价与留言',
        });

        if ($form_type === 'application' && $job_id > 0 && Leads::is_job_expired($job_id)) {
            return '<section class="lead-form"><h2>' . esc_html($heading) . '</h2>'
                . '<p class="lead-form__notice lead-form__notice--err" role="status">该岗位已过截止日期，暂不接受新投递。</p></section>';
        }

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

        $consent = esc_html((string) get_option('group_consent_text', '我同意贵方为处理本次提交而联系我。'));
        $is_complaint = ($form_type === 'complaint');
        $is_app = ($form_type === 'application');
        $accept = $is_app ? '.pdf' : '.pdf,.jpg,.jpeg,.png,.docx';
        $attach_label = $is_app
            ? '简历附件（必填，PDF，≤5 MiB）'
            : '私密附件（可选，pdf/jpg/png/docx，≤5 MiB）';

        $h = '<section class="lead-form" data-form-type="' . esc_attr($form_type) . '"><h2>' . esc_html($heading) . '</h2>' . $notice
            . '<form class="js-group-lead-form" method="post" enctype="multipart/form-data" action="' . esc_url(Leads::form_url()) . '"'
            . ' data-token-url="' . esc_url(Leads::token_url($form_type)) . '">'
            . '<input type="hidden" name="action" value="group_lead_submit">'
            . '<input type="hidden" name="form_type" value="' . esc_attr($form_type) . '">'
            . '<input type="hidden" name="_wp_http_referer" value="' . esc_attr(wp_unslash((string) ($_SERVER['REQUEST_URI'] ?? '/'))) . '">'
            . '<input type="hidden" name="_group_lead_token" value="">'
            . '<input type="hidden" name="idem_key" value="">'
            . '<input type="hidden" name="form_ts" value="">'
            . '<p class="hp" aria-hidden="true"><label>公司网站<input type="text" name="company_site" tabindex="-1" autocomplete="off"></label></p>'
            . '<p><label>' . ($is_complaint ? '称呼（可选，留空为匿名投诉）' : '姓名/称呼（必填）')
            . '<input type="text" name="contact_name"' . ($is_complaint ? '' : ' required') . ' maxlength="40"></label></p>'
            . '<p><label>' . ($is_complaint ? '电话或邮箱（可选）' : '电话或邮箱（必填）')
            . '<input type="text" name="contact_info"' . ($is_complaint ? '' : ' required') . ' maxlength="80"></label></p>'
            . '<p><label>' . ($is_app ? '补充说明（可选）' : ($is_complaint ? '投诉问题说明（必填）' : '咨询内容（必填）'))
            . '<textarea name="message"' . ($is_app ? '' : ' required') . ' maxlength="2000" rows="5"></textarea></label></p>'
            . '<p><label>' . esc_html($attach_label)
            . '<input type="file" name="attachment" accept="' . esc_attr($accept) . '"' . ($is_app ? ' required' : '') . '></label></p>';

        if ($product_id > 0) {
            $h .= '<input type="hidden" name="product_id" value="' . esc_attr((string) $product_id) . '">';
        }
        if ($job_id > 0) {
            $h .= '<input type="hidden" name="job_id" value="' . esc_attr((string) $job_id) . '">';
        }
        $h .= '<p class="consent"><label><input type="checkbox" name="consent" value="1" required> ' . $consent . '</label></p>'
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
