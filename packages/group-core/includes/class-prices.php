<?php
namespace GroupCore;

defined('ABSPATH') || exit;

/**
 * 人工报价（M08）：
 * - 字段：product_id + grade_key（牌号，可空表示通用）+ quote（精确十进制字符串，缺值留空不置零）
 *   + currency（币种）+ unit（计量单位）+ valid_from/valid_to（左闭右开 [valid_from, valid_to)）+ note；
 * - 约束：同一 product_id + grade_key + currency + unit 的有效区间不得重叠；
 * - 前台仅在 M08 启用时展示：默认展示当前有效报价，过期价格明示「已过期」，历史报价支持展开查看，
 *   始终附「以正式报价单为准」声明。
 */
final class Prices
{
    public const CURRENCIES = [
        'CNY' => 'CNY (¥)',
        'USD' => 'USD ($)',
        'EUR' => 'EUR (€)',
    ];

    private const CURRENCY_SYMBOLS = [
        'CNY' => '¥',
        'USD' => '$',
        'EUR' => '€',
    ];

    public static function register(): void
    {
        add_action('add_meta_boxes_hg_price', static function (): void {
            add_meta_box('hg-price-fields', '人工报价信息', [self::class, 'meta_box'], 'hg_price', 'normal', 'high');
        });
        add_action('save_post_hg_price', [self::class, 'save_meta_box'], 10, 2);
    }

    /**
     * 校验价格数据合法性及区间防重叠（左闭右开 [valid_from, valid_to)）。
     *
     * @param array<string,mixed> $data
     * @param int                 $exclude_post_id 排除自身 ID
     * @param bool                $only_published  仅与已发布/定时报价判重（审核批准时用 true；保存草稿/待审时可传 false）
     * @return array<string,mixed>|\WP_Error
     */
    public static function validate_data(array $data, int $exclude_post_id = 0, bool $only_published = false): array|\WP_Error
    {
        $product_id = absint($data['product_id'] ?? 0);
        if ($product_id <= 0 || get_post_type($product_id) !== 'hg_product') {
            return new \WP_Error('hg_price_product', '请选择有效的关联产品。');
        }

        $grade_key = trim(sanitize_text_field((string) ($data['grade_key'] ?? '')));

        $raw_quote = isset($data['quote']) ? trim((string) $data['quote']) : '';
        if ($raw_quote !== '') {
            if (!preg_match('/^(?:0|[1-9]\d*)(?:\.\d{1,4})?$/', $raw_quote)) {
                return new \WP_Error('hg_price_quote', '报价金额必须为非负十进制数字（最多 4 位小数），留空表示暂缺报价。');
            }
        }

        $currency = strtoupper(trim(sanitize_text_field((string) ($data['currency'] ?? 'CNY'))));
        if ($currency === '') {
            $currency = 'CNY';
        }
        if (!preg_match('/^[A-Z]{3}$/', $currency)) {
            return new \WP_Error('hg_price_currency', '币种必须为 3 位标准货币代码（如 CNY、USD、EUR）。');
        }

        $unit = trim(sanitize_text_field((string) ($data['unit'] ?? '')));
        if ($unit === '') {
            return new \WP_Error('hg_price_unit', '计量单位不能为空（如 吨、kg）。');
        }

        $valid_from = trim(sanitize_text_field((string) ($data['valid_from'] ?? '')));
        $valid_to   = trim(sanitize_text_field((string) ($data['valid_to'] ?? '')));
        if (!self::is_valid_date($valid_from) || !self::is_valid_date($valid_to)) {
            return new \WP_Error('hg_price_date', '有效期起止必须为合法日期（YYYY-MM-DD）。');
        }
        if ($valid_from >= $valid_to) {
            return new \WP_Error('hg_price_range', '有效期必须满足左闭右开区间要求：起始日期早于截止日期（valid_from < valid_to）。');
        }

        $note = trim(sanitize_text_field((string) ($data['note'] ?? '')));

        // 同一产品 + 牌号 + 币种 + 单位的有效期不得重叠（左闭右开判重：fromA < toB && fromB < toA）。
        $statuses = $only_published ? ['publish', 'future'] : ['publish', 'future', 'pending'];
        $existing = get_posts([
            'post_type'      => 'hg_price',
            'post_status'    => $statuses,
            'posts_per_page' => -1,
            'post__not_in'   => $exclude_post_id > 0 ? [$exclude_post_id] : [],
            'meta_query'     => [
                ['key' => 'product_id', 'value' => $product_id, 'type' => 'NUMERIC'],
            ],
            'no_found_rows'  => true,
        ]);

        foreach ($existing as $post) {
            if (get_post_meta($post->ID, '_hg_withdrawn', true) === '1') {
                continue;
            }
            $rec = self::extract_record($post, $only_published);
            if ($rec['grade_key'] !== $grade_key
                || $rec['currency'] !== $currency
                || $rec['unit'] !== $unit) {
                continue;
            }
            if ($rec['valid_from'] === '' || $rec['valid_to'] === '') {
                continue;
            }
            if ($valid_from < $rec['valid_to'] && $rec['valid_from'] < $valid_to) {
                return new \WP_Error(
                    'hg_price_overlap',
                    sprintf(
                        '报价有效期重叠：同一产品/牌号(%s)/币种(%s)/单位(%s)在 [%s, %s) 与已有报价 #%d [%s, %s) 重叠。',
                        $grade_key !== '' ? $grade_key : '通用',
                        $currency,
                        $unit,
                        $valid_from,
                        $valid_to,
                        $post->ID,
                        $rec['valid_from'],
                        $rec['valid_to']
                    )
                );
            }
        }

        return [
            'product_id' => $product_id,
            'grade_key'  => $grade_key,
            'quote'      => $raw_quote,
            'currency'   => $currency,
            'unit'       => $unit,
            'valid_from' => $valid_from,
            'valid_to'   => $valid_to,
            'note'       => $note,
        ];
    }

    public static function is_valid_date(string $date): bool
    {
        if (!preg_match('/^(\d{4})-(\d{2})-(\d{2})$/', $date, $m)) {
            return false;
        }
        return checkdate((int) $m[2], (int) $m[3], (int) $m[1]);
    }

    /**
     * 判定指定日期在左闭右开区间 [valid_from, valid_to) 中的状态。
     * 返回：'active' | 'expired' | 'upcoming' | 'invalid'
     */
    public static function range_status(string $valid_from, string $valid_to, ?string $today = null): string
    {
        if (!self::is_valid_date($valid_from) || !self::is_valid_date($valid_to) || $valid_from >= $valid_to) {
            return 'invalid';
        }
        $today = $today ?? current_time('Y-m-d');
        if ($today < $valid_from) {
            return 'upcoming';
        }
        if ($today < $valid_to) {
            return 'active';
        }
        return 'expired';
    }

    /**
     * 从报价文章提取字段（优先已审批快照，兼容导入或未生成快照的已发布记录）。
     *
     * @return array{id:int,title:string,product_id:int,grade_key:string,quote:string,currency:string,unit:string,valid_from:string,valid_to:string,note:string,version:int,approved_at:string}
     */
    public static function extract_record(\WP_Post $post, bool $use_snapshot = true): array
    {
        $meta = [];
        $title = $post->post_title;
        $version = 0;
        $approved_at = '';
        if ($use_snapshot && class_exists(Editorial::class)) {
            $snap = Editorial::get_public_snapshot((int) $post->ID);
            if (is_array($snap)) {
                $meta = is_array($snap['meta'] ?? null) ? $snap['meta'] : [];
                $title = (string) ($snap['title'] ?? $title);
                $version = (int) ($snap['version'] ?? 0);
                $approved_at = (string) ($snap['approved_at'] ?? '');
            }
        }
        $get = static function (string $key) use ($post, $meta): string {
            if (array_key_exists($key, $meta)) {
                return (string) $meta[$key];
            }
            return (string) get_post_meta($post->ID, $key, true);
        };
        $currency = strtoupper(trim($get('currency')));
        return [
            'id'          => (int) $post->ID,
            'title'       => $title,
            'product_id'  => absint($get('product_id')),
            'grade_key'   => trim($get('grade_key')),
            'quote'       => trim($get('quote')),
            'currency'    => $currency !== '' ? $currency : 'CNY',
            'unit'        => trim($get('unit')),
            'valid_from'  => trim($get('valid_from')),
            'valid_to'    => trim($get('valid_to')),
            'note'        => trim($get('note')),
            'version'     => $version,
            'approved_at' => $approved_at,
        ];
    }

    /**
     * 获取产品所有已发布（未撤回）报价记录，按 valid_from 倒序排列，并附状态标签。
     *
     * @return array<int,array<string,mixed>>
     */
    public static function all_for_product(int $product_id, ?string $today = null): array
    {
        $today = $today ?? current_time('Y-m-d');
        $posts = get_posts([
            'post_type'      => 'hg_price',
            'post_status'    => 'publish',
            'posts_per_page' => -1,
            'meta_query'     => [
                ['key' => 'product_id', 'value' => $product_id, 'type' => 'NUMERIC'],
            ],
            'no_found_rows'  => true,
        ]);

        $records = [];
        foreach ($posts as $post) {
            if (get_post_meta($post->ID, '_hg_withdrawn', true) === '1') {
                continue;
            }
            $rec = self::extract_record($post, true);
            $rec['status'] = self::range_status($rec['valid_from'], $rec['valid_to'], $today);
            $records[] = $rec;
        }

        usort($records, static function (array $a, array $b): int {
            $cmp = strcmp($b['valid_from'], $a['valid_from']);
            return $cmp !== 0 ? $cmp : ($b['id'] <=> $a['id']);
        });

        return $records;
    }

    /**
     * 返回产品当前生效的报价列表（可能按不同牌号/币种/单位存在多条）。
     *
     * @return array<int,array<string,mixed>>
     */
    public static function active_for_product(int $product_id, ?string $today = null): array
    {
        return array_values(array_filter(
            self::all_for_product($product_id, $today),
            static fn (array $r): bool => $r['status'] === 'active'
        ));
    }

    /** 兼容旧调用：返回最新一条当前有效报价。 */
    public static function current(int $product_id, ?string $today = null): ?array
    {
        $active = self::active_for_product($product_id, $today);
        return $active[0] ?? null;
    }

    /**
     * 汇总当前站点全部生效的人工报价（排除过期、未生效、已撤回或关联产品未发布的记录）。
     *
     * @return array<int,array<string,mixed>>
     */
    public static function active_board(int $limit = 12, ?string $today = null): array
    {
        if (!ModuleRegistry::is_enabled('M08')) {
            return [];
        }
        $today = $today ?? current_time('Y-m-d');
        $posts = get_posts([
            'post_type'      => 'hg_price',
            'post_status'    => 'publish',
            'posts_per_page' => -1,
            'no_found_rows'  => true,
        ]);
        $out = [];
        foreach ($posts as $post) {
            if (get_post_meta($post->ID, '_hg_withdrawn', true) === '1') {
                continue;
            }
            $rec = self::extract_record($post, true);
            $rec['status'] = self::range_status($rec['valid_from'], $rec['valid_to'], $today);
            if ($rec['status'] !== 'active') {
                continue;
            }
            $pid = (int) ($rec['product_id'] ?? 0);
            $prod = $pid > 0 ? get_post($pid) : null;
            if (!$prod || $prod->post_type !== 'hg_product' || $prod->post_status !== 'publish') {
                continue;
            }
            $rec['product_title'] = get_the_title($prod);
            $rec['product_url']   = (string) get_permalink($prod);
            $rec['formatted']     = self::format_quote($rec);
            $out[] = $rec;
        }
        usort($out, static function (array $a, array $b): int {
            $cmp = strcmp($b['valid_from'], $a['valid_from']);
            return $cmp !== 0 ? $cmp : ($b['id'] <=> $a['id']);
        });
        return array_slice($out, 0, max(1, $limit));
    }

    /**
     * 格式化报价显示：严格区分缺值（''）与有效数值（含 '0' / '0.00'），绝不把缺值替换为 0。
     */
    public static function format_quote(array $rec): string
    {
        $quote = trim((string) ($rec['quote'] ?? ''));
        if ($quote === '') {
            return '暂无报价（询价确认）';
        }
        $currency = strtoupper((string) ($rec['currency'] ?? 'CNY'));
        $symbol = self::CURRENCY_SYMBOLS[$currency] ?? ($currency . ' ');
        $unit = trim((string) ($rec['unit'] ?? ''));
        return $symbol . $quote . ' ' . $currency . ($unit !== '' ? ' / ' . $unit : '');
    }

    public static function status_label(string $status): string
    {
        return match ($status) {
            'active'   => '当前有效',
            'expired'  => '已过期',
            'upcoming' => '待生效',
            default    => '日期无效',
        };
    }

    public static function box_html(int $product_id, ?string $today = null): string
    {
        if (!ModuleRegistry::is_enabled('M08')) {
            return '';
        }
        $today = $today ?? current_time('Y-m-d');
        $all = self::all_for_product($product_id, $today);
        if ($all === []) {
            return '<section class="price-box" data-price-state="empty"><h2>参考报价</h2>'
                . '<p class="price-box__empty">暂无公开报价，请<a href="'
                . esc_url(home_url('/contact/?product=' . $product_id)) . '">联系销售</a>获取正式报价。</p>'
                . '<p class="price-box__disclaimer">人工报价，仅供参考，以正式报价单为准。</p></section>';
        }

        $active  = array_values(array_filter($all, static fn (array $r): bool => $r['status'] === 'active'));
        $expired = array_values(array_filter($all, static fn (array $r): bool => $r['status'] === 'expired'));

        $html = '<section class="price-box" data-price-today="' . esc_attr($today) . '"><h2>参考报价</h2>';

        if ($active !== []) {
            $html .= '<div class="price-box__active-list">';
            foreach ($active as $rec) {
                $is_missing = ($rec['quote'] === '');
                $html .= '<div class="price-card price-card--active' . ($is_missing ? ' price-card--missing' : '') . '" data-price-id="' . (int) $rec['id'] . '" data-grade="' . esc_attr($rec['grade_key']) . '">';
                $html .= '<div class="price-card__head">';
                $html .= '<span class="price-badge price-badge--active">当前有效</span>';
                if ($rec['grade_key'] !== '') {
                    $html .= '<span class="price-card__grade">牌号：' . esc_html($rec['grade_key']) . '</span>';
                }
                $html .= '</div>';
                $html .= '<p class="price-box__quote">' . esc_html(self::format_quote($rec)) . '</p>';
                $html .= '<p class="price-box__valid">有效期：' . esc_html($rec['valid_from']) . ' 至 ' . esc_html($rec['valid_to']) . '（不含截止日）</p>';
                if ($rec['note'] !== '') {
                    $html .= '<p class="price-box__note">' . esc_html($rec['note']) . '</p>';
                }
                $html .= '</div>';
            }
            $html .= '</div>';
        } elseif ($expired !== []) {
            $latest = $expired[0];
            $html .= '<div class="price-card price-card--expired" data-price-id="' . (int) $latest['id'] . '">';
            $html .= '<div class="price-card__head">';
            $html .= '<span class="price-badge price-badge--expired">已过期</span>';
            if ($latest['grade_key'] !== '') {
                $html .= '<span class="price-card__grade">牌号：' . esc_html($latest['grade_key']) . '</span>';
            }
            $html .= '</div>';
            $html .= '<p class="price-box__quote">' . esc_html(self::format_quote($latest)) . '</p>';
            $html .= '<p class="price-box__valid">原有效期：' . esc_html($latest['valid_from']) . ' 至 ' . esc_html($latest['valid_to']) . '（已过有效期，请<a href="' . esc_url(home_url('/contact/?product=' . $product_id)) . '">联系销售</a>确认最新价格）</p>';
            if ($latest['note'] !== '') {
                $html .= '<p class="price-box__note">' . esc_html($latest['note']) . '</p>';
            }
            $html .= '</div>';
        } else {
            $html .= '<p class="price-box__empty">当前暂无生效报价（已有待生效报价见下方历史记录），请<a href="'
                . esc_url(home_url('/contact/?product=' . $product_id)) . '">联系销售</a>获取正式报价。</p>';
        }

        // 历史报价记录（含当前、已过期与待生效，原生 details 无 JS 可展开）
        $html .= '<details class="price-history"><summary>查看全部报价记录（共 ' . count($all) . ' 条）</summary>';
        $html .= '<div class="spec-table-wrap"><table class="spec-table price-history__table"><thead><tr>'
            . '<th>状态</th><th>牌号</th><th>报价</th><th>有效期（左闭右开）</th><th>备注</th>'
            . '</tr></thead><tbody>';
        foreach ($all as $rec) {
            $html .= '<tr data-price-status="' . esc_attr($rec['status']) . '" data-price-id="' . (int) $rec['id'] . '">'
                . '<td><span class="price-badge price-badge--' . esc_attr($rec['status']) . '">' . esc_html(self::status_label($rec['status'])) . '</span></td>'
                . '<td>' . esc_html($rec['grade_key'] !== '' ? $rec['grade_key'] : '通用') . '</td>'
                . '<td>' . esc_html(self::format_quote($rec)) . '</td>'
                . '<td>[' . esc_html($rec['valid_from']) . ', ' . esc_html($rec['valid_to']) . ')</td>'
                . '<td>' . esc_html($rec['note'] !== '' ? $rec['note'] : '—') . '</td>'
                . '</tr>';
        }
        $html .= '</tbody></table></div></details>';

        $html .= '<p class="price-box__disclaimer">人工报价，仅供参考，以正式报价单为准。</p></section>';
        return $html;
    }

    public static function meta_box(\WP_Post $post): void
    {
        wp_nonce_field('hg_price_meta_' . $post->ID, 'hg_price_meta_nonce');
        $product_id = absint(get_post_meta($post->ID, 'product_id', true));
        $grade_key  = (string) get_post_meta($post->ID, 'grade_key', true);
        $quote      = (string) get_post_meta($post->ID, 'quote', true);
        $currency   = (string) get_post_meta($post->ID, 'currency', true) ?: 'CNY';
        $unit       = (string) get_post_meta($post->ID, 'unit', true);
        $valid_from = (string) get_post_meta($post->ID, 'valid_from', true);
        $valid_to   = (string) get_post_meta($post->ID, 'valid_to', true);
        $note       = (string) get_post_meta($post->ID, 'note', true);

        $products = get_posts([
            'post_type'      => 'hg_product',
            'post_status'    => ['publish', 'draft', 'pending'],
            'posts_per_page' => 200,
            'orderby'        => 'title',
            'order'          => 'ASC',
        ]);

        echo '<table class="form-table"><tbody>';
        echo '<tr><th><label for="hg-price-product">关联产品</label></th><td><select id="hg-price-product" name="hg_price[product_id]" required>';
        echo '<option value="">请选择产品</option>';
        foreach ($products as $p) {
            printf('<option value="%d"%s>%s (#%d)</option>', $p->ID, selected($product_id, $p->ID, false), esc_html($p->post_title), $p->ID);
        }
        echo '</select></td></tr>';
        printf('<tr><th><label for="hg-price-grade">牌号（可选）</label></th><td><input id="hg-price-grade" type="text" name="hg_price[grade_key]" value="%s" class="regular-text" placeholder="如 HC-99，留空表示产品通用"></td></tr>', esc_attr($grade_key));
        printf('<tr><th><label for="hg-price-quote">报价金额（十进制）</label></th><td><input id="hg-price-quote" type="text" name="hg_price[quote]" value="%s" class="regular-text" placeholder="如 18500.00，留空表示缺值不置零"></td></tr>', esc_attr($quote));
        echo '<tr><th><label for="hg-price-currency">币种</label></th><td><select id="hg-price-currency" name="hg_price[currency]">';
        foreach (self::CURRENCIES as $code => $label) {
            printf('<option value="%s"%s>%s</option>', esc_attr($code), selected($currency, $code, false), esc_html($label));
        }
        echo '</select></td></tr>';
        printf('<tr><th><label for="hg-price-unit">计量单位</label></th><td><input id="hg-price-unit" type="text" name="hg_price[unit]" value="%s" class="regular-text" placeholder="如 吨、kg" required></td></tr>', esc_attr($unit));
        printf('<tr><th><label for="hg-price-from">有效期起（含）</label></th><td><input id="hg-price-from" type="date" name="hg_price[valid_from]" value="%s" required></td></tr>', esc_attr($valid_from));
        printf('<tr><th><label for="hg-price-to">有效期止（不含，左闭右开）</label></th><td><input id="hg-price-to" type="date" name="hg_price[valid_to]" value="%s" required></td></tr>', esc_attr($valid_to));
        printf('<tr><th><label for="hg-price-note">备注说明</label></th><td><input id="hg-price-note" type="text" name="hg_price[note]" value="%s" class="large-text"></td></tr>', esc_attr($note));
        echo '</tbody></table>';
    }

    public static function save_meta_box(int $post_id, \WP_Post $post): void
    {
        if (defined('DOING_AUTOSAVE') && DOING_AUTOSAVE) {
            return;
        }
        if (!isset($_POST['hg_price_meta_nonce'], $_POST['hg_price'])
            || !is_array($_POST['hg_price'])
            || !wp_verify_nonce(sanitize_text_field(wp_unslash($_POST['hg_price_meta_nonce'])), 'hg_price_meta_' . $post_id)
            || !current_user_can('edit_post', $post_id)) {
            return;
        }

        $input = wp_unslash($_POST['hg_price']);
        $validated = self::validate_data($input, $post_id, false);
        if (is_wp_error($validated)) {
            set_transient('hg_editorial_notice_' . get_current_user_id(), [
                'type'    => 'error',
                'message' => $validated->get_error_message(),
            ], 120);
            return;
        }

        foreach ($validated as $key => $val) {
            update_post_meta($post_id, $key, $val);
        }
    }
}
