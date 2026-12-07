<?php
namespace GroupCore;

defined('ABSPATH') || exit;

/**
 * 时间状态与定时上下架（P07 · V04/V07）：
 * - 定时发布：扫描到期 _hg_scheduled_snapshot 原子切换为公开快照；普通 future 文章到期及时发布；
 * - 过期下线：带 expiry_date 的岗位与招采在归档与搜索中自动排除已截止项（保留无截止日期项），
 *   单篇仍可直达并显示「已截止/已过期」徽章；
 * - 撤回排除：标记 _hg_withdrawn=1 的重要内容从归档与搜索中排除。
 */
final class Expiry
{
    private static bool $processed = false;

    public static function register(): void
    {
        add_action('hg_scheduled_publish_event', static function (int $post_id): void {
            Editorial::activate_scheduled_snapshot($post_id);
        });

        add_action('init', [self::class, 'process_due_schedules'], 25);

        add_action('pre_get_posts', static function (\WP_Query $q): void {
            if (is_admin() || !$q->is_main_query() || $q->is_singular()) {
                return;
            }
            $type = $q->get('post_type');
            $types = is_array($type) ? $type : ($type ? [$type] : []);

            $meta = (array) $q->get('meta_query', []);

            // 所有前台列表/搜索排除已撤回内容
            if ($q->is_search() || array_intersect($types, Roles::IMPORTANT) !== []) {
                $meta[] = [
                    'relation' => 'OR',
                    ['key' => '_hg_withdrawn', 'compare' => 'NOT EXISTS'],
                    ['key' => '_hg_withdrawn', 'value' => '1', 'compare' => '!='],
                ];
            }

            // 岗位与招采归档默认过滤已截止条目（兼容未填或空字符串 expiry_date）
            $timed = array_intersect($types, ['hg_job', 'hg_procurement']);
            if ($timed !== []) {
                $meta[] = [
                    'relation' => 'OR',
                    ['key' => 'expiry_date', 'compare' => 'NOT EXISTS'],
                    ['key' => 'expiry_date', 'value' => '', 'compare' => '='],
                    ['key' => 'expiry_date', 'value' => current_time('Y-m-d'), 'compare' => '>=', 'type' => 'DATE'],
                ];
            }

            if ($meta !== []) {
                $q->set('meta_query', $meta);
            }
        });
    }

    /**
     * 基于服务端 UTC 时钟处理到期的定时发布快照与普通定时文章。
     */
    public static function process_due_schedules(): void
    {
        if (self::$processed) {
            return;
        }
        self::$processed = true;

        $now_gmt = current_time('mysql', true);

        // 1. 重要内容定时发布快照
        $scheduled_ids = get_posts([
            'post_type'      => Roles::IMPORTANT,
            'post_status'    => ['publish', 'future', 'pending', 'draft'],
            'fields'         => 'ids',
            'posts_per_page' => 20,
            'meta_key'       => '_hg_scheduled_snapshot',
            'no_found_rows'  => true,
        ]);
        foreach ($scheduled_ids as $pid) {
            Editorial::activate_scheduled_snapshot((int) $pid);
        }

        // 2. 普通定时文章（非重要内容，防止无系统 cron 时滞留 future）
        $future_ids = get_posts([
            'post_type'      => array_values(array_diff(PostTypes::names(), array_merge(Roles::IMPORTANT, ['hg_lead']))),
            'post_status'    => 'future',
            'fields'         => 'ids',
            'posts_per_page' => 20,
            'date_query'     => [
                ['column' => 'post_date_gmt', 'before' => $now_gmt, 'inclusive' => true],
            ],
            'no_found_rows'  => true,
        ]);
        foreach ($future_ids as $fid) {
            wp_publish_post((int) $fid);
        }
    }
}

function group_is_expired(int $post_id): bool
{
    $expiry = '';
    if (class_exists(Editorial::class)) {
        $snap = Editorial::get_public_snapshot($post_id);
        if (is_array($snap) && isset($snap['meta']['expiry_date'])) {
            $expiry = (string) $snap['meta']['expiry_date'];
        }
    }
    if ($expiry === '') {
        $expiry = (string) get_post_meta($post_id, 'expiry_date', true);
    }
    return $expiry !== '' && $expiry < current_time('Y-m-d');
}

function group_is_withdrawn(int $post_id): bool
{
    return get_post_meta($post_id, '_hg_withdrawn', true) === '1';
}
