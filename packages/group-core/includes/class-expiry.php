<?php
namespace GroupCore;

defined('ABSPATH') || exit;

/**
 * 时间状态（T05）：带 expiry_date 的内容（岗位、招采）在归档与搜索中自动过期下线，
 * 单篇仍可直达但模板显示「已结束」标记（模板读取 group_is_expired()）。
 */
final class Expiry
{
    public static function register(): void
    {
        add_action('pre_get_posts', static function (\WP_Query $q): void {
            if (is_admin() || !$q->is_main_query()) {
                return;
            }
            $type = $q->get('post_type');
            $types = is_array($type) ? $type : [$type];
            $timed = array_intersect($types, ['hg_job', 'hg_procurement']);
            if ($timed === [] || $q->is_singular()) {
                return;
            }
            $meta = (array) $q->get('meta_query', []);
            $meta[] = [
                'relation' => 'OR',
                ['key' => 'expiry_date', 'compare' => 'NOT EXISTS'],
                ['key' => 'expiry_date', 'value' => current_time('Y-m-d'), 'compare' => '>=', 'type' => 'DATE'],
            ];
            $q->set('meta_query', $meta);
        });
    }
}

function group_is_expired(int $post_id): bool
{
    $expiry = (string) get_post_meta($post_id, 'expiry_date', true);
    return $expiry !== '' && $expiry < current_time('Y-m-d');
}
