<?php
namespace GroupCore;

defined('ABSPATH') || exit;

/**
 * 旧站导入器（T08/08 导入设计）：WP-CLI 命令 `wp group import <file.jsonl>`。
 *
 * 输入为 JSONL，一行一条：{type, source_id, title, content?, excerpt?, date?,
 *   meta{}, terms{taxonomy:[names]}, lang?, translation_of_source?}
 * 规则：
 * - 默认 dry-run 只出报告；--commit 才写库；
 * - 幂等：按 meta source_id 查已有条目，命中则更新（内容版本 content_version +1），不重复建；
 * - 冲突检测（来源与本地双改）为可后置项：当前策略是「本地已发布且 content 哈希不同则跳过并记 conflict」，
 *   以 meta _group_local_hash 记录上次导入时的正文哈希，本地改过又与来源不一致即冲突，人工处理；
 * - 每行结果记入报告：created/updated/skipped/conflict/error，命令结束输出 JSON 汇总。
 */
final class Import
{
    public static function register(): void
    {
        if (!defined('WP_CLI') || !WP_CLI) {
            return;
        }
        \WP_CLI::add_command('group import', [self::class, 'command']);
    }

    /** @param string[] $args @param array<string,mixed> $assoc */
    public static function command(array $args, array $assoc): void
    {
        $file = $args[0] ?? '';
        if ($file === '' || !is_readable($file)) {
            \WP_CLI::error('文件不可读：' . $file);
        }
        $commit = !empty($assoc['commit']);
        $report = ['created' => 0, 'updated' => 0, 'skipped' => 0, 'conflict' => 0, 'error' => 0, 'rows' => []];
        $lines = file($file, FILE_IGNORE_NEW_LINES | FILE_SKIP_EMPTY_LINES) ?: [];
        foreach ($lines as $i => $line) {
            $row = json_decode($line, true);
            $res = self::import_row(is_array($row) ? $row : [], $commit);
            $report[$res['result']]++;
            $report['rows'][] = ['line' => $i + 1, 'source_id' => $row['source_id'] ?? null] + $res;
        }
        \WP_CLI::log(json_encode($report, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));
        if (!$commit) {
            \WP_CLI::success('dry-run 完成（未写库）。加 --commit 执行导入。');
        } else {
            \WP_CLI::success('导入完成。');
        }
    }

    /** @param array<string,mixed> $row @return array{result:string,post_id?:int,reason?:string} */
    private static function import_row(array $row, bool $commit): array
    {
        $type = (string) ($row['type'] ?? '');
        $sid = (string) ($row['source_id'] ?? '');
        $title = (string) ($row['title'] ?? '');
        if ($type === '' || $sid === '' || $title === '' || !post_type_exists($type)) {
            return ['result' => 'error', 'reason' => 'type/source_id/title 缺失或类型未注册'];
        }
        $existing = get_posts([
            'post_type' => $type, 'post_status' => 'any', 'fields' => 'ids', 'posts_per_page' => 1,
            'meta_key' => 'source_id', 'meta_value' => $sid,
        ]);
        $post_id = $existing ? (int) $existing[0] : 0;
        $content = (string) ($row['content'] ?? '');
        $hash = md5($content);

        if ($post_id > 0) {
            $local_hash = (string) get_post_meta($post_id, '_group_local_hash', true);
            $current_hash = md5((string) get_post_field('post_content', $post_id));
            if ($local_hash !== '' && $current_hash !== $local_hash && $current_hash !== $hash) {
                return ['result' => 'conflict', 'post_id' => $post_id, 'reason' => '本地已修改且与来源不一致，跳过待人工处理'];
            }
            if ($current_hash === $hash) {
                return ['result' => 'skipped', 'post_id' => $post_id, 'reason' => '内容未变化'];
            }
        }

        if (!$commit) {
            return ['result' => $post_id > 0 ? 'updated' : 'created', 'post_id' => $post_id, 'reason' => 'dry-run'];
        }

        $data = [
            'post_type' => $type,
            'post_title' => $title,
            'post_content' => $content,
            'post_excerpt' => (string) ($row['excerpt'] ?? ''),
            'post_status' => 'draft',
        ];
        if (!empty($row['date'])) {
            $data['post_date'] = (string) $row['date'];
        }
        if ($post_id > 0) {
            $data['ID'] = $post_id;
            $post_id = (int) wp_update_post($data, true);
        } else {
            $post_id = (int) wp_insert_post($data, true);
        }
        if ($post_id <= 0) {
            return ['result' => 'error', 'reason' => '写库失败'];
        }
        update_post_meta($post_id, 'source_id', $sid);
        update_post_meta($post_id, '_group_local_hash', $hash);
        $ver = (int) get_post_meta($post_id, 'content_version', true);
        update_post_meta($post_id, 'content_version', $ver + 1);
        foreach ((array) ($row['meta'] ?? []) as $k => $v) {
            update_post_meta($post_id, (string) $k, $v);
        }
        foreach ((array) ($row['terms'] ?? []) as $tax => $names) {
            wp_set_object_terms($post_id, array_map('strval', (array) $names), (string) $tax, false);
        }
        AuditLog::record('import:' . ($existing ? 'update' : 'create'), $type, $post_id, 'source_id=' . $sid);
        return ['result' => $existing ? 'updated' : 'created', 'post_id' => $post_id];
    }
}
