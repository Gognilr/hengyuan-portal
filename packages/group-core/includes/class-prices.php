<?php
namespace GroupCore;

defined('ABSPATH') || exit;

/**
 * 人工报价（M08，已定方案）：报价是 hg_price 记录（产品 + 报价 + 单位 + 有效期），
 * 同一产品多条记录即历史；当前报价 = 今天落在有效期内、valid_from 最新的一条。
 * 前台只在 M08 启用时显示（瑞来），且永远带「以正式报价为准」说明，不做实时行情。
 */
final class Prices
{
    /** @return array{quote:string,unit:string,valid_from:string,valid_to:string,note:string}|null */
    public static function current(int $product_id): ?array
    {
        $today = current_time('Y-m-d');
        $q = new \WP_Query([
            'post_type' => 'hg_price',
            'post_status' => 'publish',
            'posts_per_page' => -1,
            'meta_query' => [
                ['key' => 'product_id', 'value' => $product_id, 'type' => 'NUMERIC'],
                ['key' => 'valid_from', 'value' => $today, 'compare' => '<=', 'type' => 'DATE'],
                ['key' => 'valid_to', 'value' => $today, 'compare' => '>=', 'type' => 'DATE'],
            ],
            'orderby' => 'meta_value',
            'meta_key' => 'valid_from',
            'order' => 'DESC',
        ]);
        if (!$q->have_posts()) {
            return null;
        }
        $id = (int) $q->posts[0]->ID;
        return [
            'quote' => (string) get_post_meta($id, 'quote', true),
            'unit' => (string) get_post_meta($id, 'unit', true),
            'valid_from' => (string) get_post_meta($id, 'valid_from', true),
            'valid_to' => (string) get_post_meta($id, 'valid_to', true),
            'note' => (string) get_post_meta($id, 'note', true),
        ];
    }

    public static function box_html(int $product_id): string
    {
        if (!ModuleRegistry::is_enabled('M08')) {
            return '';
        }
        $p = self::current($product_id);
        if ($p === null || $p['quote'] === '') {
            return '<section class="price-box"><h2>价格</h2><p>暂无公开报价，请<a href="'
                . esc_url(home_url('/contact/?product=' . $product_id)) . '">联系销售</a>获取正式报价。</p></section>';
        }
        return '<section class="price-box"><h2>参考报价</h2>'
            . '<p class="price-box__quote">' . esc_html($p['quote'])
            . ($p['unit'] ? '<span class="price-box__unit"> / ' . esc_html($p['unit']) . '</span>' : '') . '</p>'
            . '<p class="price-box__valid">有效期：' . esc_html($p['valid_from']) . ' 至 ' . esc_html($p['valid_to']) . '</p>'
            . ($p['note'] ? '<p class="price-box__note">' . esc_html($p['note']) . '</p>' : '')
            . '<p class="price-box__disclaimer">人工报价，仅供参考，以正式报价单为准。</p></section>';
    }
}
