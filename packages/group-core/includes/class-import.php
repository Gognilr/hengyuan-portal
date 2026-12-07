<?php
namespace GroupCore;

defined('ABSPATH') || exit;

/**
 * 测试迁移与幂等导入器（P04 / T08 / docs/08-import.md）。
 *
 * 命令：wp group import <dir_or_jsonl> [--commit] [--source=<alias>] [--timezone=<tz>]
 *                      [--lang=<lang>] [--batch=<id>] [--limit=<n>] [--report=<file>]
 *
 * 核心约束：
 * - 默认 dry-run 预检：严禁任何数据库或媒体写入；
 * - 唯一键：(source, entity_type, source_id, lang) 组合唯一索引；
 * - 变更检测：标题、slug、摘要、正文、发布时间、受管字段、分类、附件、关系与旧路径全部参与规范化摘要；
 * - 受管字段白名单：仅允许写入已登记字段与材料模型字段，传入未登记字段直接拒绝；
 * - 材料字段复用 Materials::validate() 与后台同一校验；
 * - 更新既有条目时保留其发布状态（不降回 draft）；
 * - 本地与来源双改时记录 conflict 并保留本地版本；
 * - 每行错误记录明确原因，任一行失败时整批返回非零退出码。
 */
final class Import
{
    private const VERSION = 1;

    /** 逻辑类型别名 => 内部 CPT 名称 */
    private const TYPE_MAP = [
        'product'           => 'hg_product',
        'hg_product'        => 'hg_product',
        'news'              => 'hg_news',
        'hg_news'           => 'hg_news',
        'application'       => 'hg_application',
        'hg_application'    => 'hg_application',
        'research'          => 'hg_research',
        'hg_research'       => 'hg_research',
        'disclosure'        => 'hg_disclosure',
        'notice'            => 'hg_disclosure',
        'hg_disclosure'     => 'hg_disclosure',
        'procurement'       => 'hg_procurement',
        'hg_procurement'    => 'hg_procurement',
        'responsibility'    => 'hg_responsibility',
        'hg_responsibility' => 'hg_responsibility',
        'job'               => 'hg_job',
        'career'            => 'hg_job',
        'hg_job'            => 'hg_job',
        'unit'              => 'hg_unit',
        'industry'          => 'hg_unit',
        'hg_unit'           => 'hg_unit',
    ];

    /** 允许上传的公开资源扩展名 => MIME */
    private const ALLOWED_MIMES = [
        'png'  => 'image/png',
        'jpg'  => 'image/jpeg',
        'jpeg' => 'image/jpeg',
        'gif'  => 'image/gif',
        'webp' => 'image/webp',
        'pdf'  => 'application/pdf',
    ];

    public static function table(): string
    {
        global $wpdb;
        return $wpdb->prefix . 'group_import_map';
    }

    public static function install(): void
    {
        global $wpdb;
        $table = self::table();
        $charset = $wpdb->get_charset_collate();
        require_once ABSPATH . 'wp-admin/includes/upgrade.php';
        dbDelta("CREATE TABLE {$table} (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            source VARCHAR(64) NOT NULL,
            entity_type VARCHAR(64) NOT NULL,
            source_id VARCHAR(191) NOT NULL,
            lang VARCHAR(16) NOT NULL,
            post_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
            content_hash CHAR(64) NOT NULL DEFAULT '',
            local_hash CHAR(64) NOT NULL DEFAULT '',
            old_url VARCHAR(512) NOT NULL DEFAULT '',
            old_path VARCHAR(255) NOT NULL DEFAULT '',
            translation_group VARCHAR(191) NOT NULL DEFAULT '',
            batch_id VARCHAR(64) NOT NULL DEFAULT '',
            state VARCHAR(32) NOT NULL DEFAULT 'pending',
            last_error TEXT NULL,
            updated_at_gmt DATETIME NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY uniq_source_entity (source, entity_type, source_id, lang),
            KEY post_idx (post_id),
            KEY old_path_idx (old_path),
            KEY trans_group_idx (source, entity_type, translation_group)
        ) {$charset};");
        if ($wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $table)) === $table) {
            update_option('group_import_map_version', self::VERSION);
        }
    }

    public static function register(): void
    {
        add_action('init', static function (): void {
            if (!defined('WP_CLI') && (int) get_option('group_import_map_version') !== self::VERSION) {
                self::install();
            }
        }, 4);

        add_action('template_redirect', [self::class, 'redirect_old_path'], 1);

        if (defined('WP_CLI') && WP_CLI) {
            \WP_CLI::add_command('group import', [self::class, 'command']);
        }
    }

    /** 公开旧路径 301 重定向到本站新公开地址（仅已发布内容生效）。 */
    public static function redirect_old_path(): void
    {
        if (is_admin() || wp_doing_ajax() || (defined('REST_REQUEST') && REST_REQUEST)) {
            return;
        }
        $req_uri = (string) ($_SERVER['REQUEST_URI'] ?? '');
        $path = self::normalize_old_path($req_uri);
        if ($path === '' || $path === '/') {
            return;
        }
        if (!self::table_exists()) {
            return;
        }
        global $wpdb;
        $table = self::table();
        $post_id = (int) $wpdb->get_var($wpdb->prepare(
            "SELECT post_id FROM {$table} WHERE old_path = %s AND post_id > 0 ORDER BY id DESC LIMIT 1",
            $path
        ));
        if ($post_id <= 0 || get_post_status($post_id) !== 'publish') {
            return;
        }
        $target = get_permalink($post_id);
        if (!$target) {
            return;
        }
        wp_redirect($target, 301, 'GroupCore-Import');
        exit;
    }

    /** @param string[] $args @param array<string,mixed> $assoc */
    public static function command(array $args, array $assoc): void
    {
        $input = (string) ($args[0] ?? '');
        if ($input === '') {
            \WP_CLI::error('请提供导出目录或 JSONL 文件路径。');
        }

        $commit = !empty($assoc['commit']);
        $limit = isset($assoc['limit']) ? max(0, (int) $assoc['limit']) : 0;
        $report_file = isset($assoc['report']) ? (string) $assoc['report'] : '';

        $loaded = self::load_package($input, $assoc);
        if (is_wp_error($loaded)) {
            \WP_CLI::error($loaded->get_error_message());
        }

        if ($commit && (int) get_option('group_import_map_version') !== self::VERSION) {
            self::install();
        }

        $batch_id = (string) ($assoc['batch'] ?? ('imp-' . gmdate('Ymd-His') . '-' . substr(md5(uniqid('', true)), 0, 6)));
        $report = self::execute($loaded, $commit, $batch_id, $limit);

        $json = json_encode($report, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES);
        if ($report_file !== '') {
            file_put_contents($report_file, $json . "\n");
        }
        fwrite(STDOUT, $json . "\n");

        if ($report['counts']['error'] > 0) {
            \WP_CLI::error(
                sprintf(
                    '导入批次 %s 存在 %d 条错误（mode=%s），请核对报告原因。',
                    $batch_id,
                    $report['counts']['error'],
                    $commit ? 'commit' : 'dry-run'
                )
            );
        }
        \WP_CLI::success(
            sprintf(
                '导入批次 %s 完成（mode=%s）：created=%d updated=%d skipped=%d conflict=%d error=0',
                $batch_id,
                $commit ? 'commit' : 'dry-run',
                $report['counts']['created'],
                $report['counts']['updated'],
                $report['counts']['skipped'],
                $report['counts']['conflict']
            )
        );
    }

    /**
     * 加载导出目录或 JSONL 文件及 manifest.json。
     *
     * @param array<string,mixed> $assoc
     * @return array<string,mixed>|\WP_Error
     */
    private static function load_package(string $input, array $assoc): array|\WP_Error
    {
        $real = realpath($input);
        if ($real === false) {
            return new \WP_Error('import_not_found', '输入路径不存在：' . $input);
        }

        if (is_dir($real)) {
            $base_dir = $real;
            $manifest_path = $base_dir . DIRECTORY_SEPARATOR . 'manifest.json';
            $manifest = [];
            if (is_file($manifest_path)) {
                $raw = file_get_contents($manifest_path);
                $decoded = json_decode((string) $raw, true);
                if (!is_array($decoded)) {
                    return new \WP_Error('import_bad_manifest', 'manifest.json 不是合法 JSON 对象。');
                }
                $manifest = $decoded;
            }
            $records_rel = (string) ($manifest['files']['records'] ?? 'records.jsonl');
            $records_path = self::resolve_safe_path($base_dir, $records_rel);
            if (is_wp_error($records_path) || !is_file($records_path)) {
                return new \WP_Error('import_no_records', '找不到 records.jsonl：' . $records_rel);
            }
        } else {
            if (!is_readable($real)) {
                return new \WP_Error('import_unreadable', '文件不可读：' . $input);
            }
            $base_dir = dirname($real);
            $records_path = $real;
            $manifest = [];
            $manifest_path = $base_dir . DIRECTORY_SEPARATOR . 'manifest.json';
            if (is_file($manifest_path)) {
                $decoded = json_decode((string) file_get_contents($manifest_path), true);
                if (is_array($decoded)) {
                    $manifest = $decoded;
                }
            }
        }

        $source = trim((string) ($assoc['source'] ?? ($manifest['source'] ?? 'default')));
        if ($source === '' || !preg_match('/^[a-zA-Z0-9._-]{1,64}$/', $source)) {
            return new \WP_Error('import_bad_source', '来源别名不合法：' . $source);
        }

        $timezone = trim((string) ($assoc['timezone'] ?? ($manifest['timezone'] ?? 'Asia/Shanghai')));
        try {
            new \DateTimeZone($timezone);
        } catch (\Throwable) {
            return new \WP_Error('import_bad_tz', '来源时区不合法：' . $timezone);
        }

        $default_lang = trim((string) ($assoc['lang'] ?? ($manifest['default_lang'] ?? 'zh')));
        if (!preg_match('/^[a-zA-Z0-9_-]{2,16}$/', $default_lang)) {
            return new \WP_Error('import_bad_lang', '默认语言不合法：' . $default_lang);
        }

        return [
            'base_dir'     => $base_dir,
            'records_path' => $records_path,
            'manifest'     => $manifest,
            'source'       => $source,
            'timezone'     => $timezone,
            'default_lang' => $default_lang,
        ];
    }

    /**
     * 核心执行管线：解析 → 预检 → 第一遍实体与资源写入 → 第二遍关系与译文解析 → 汇总报告。
     *
     * @param array<string,mixed> $pkg
     * @return array<string,mixed>
     */
    private static function execute(array $pkg, bool $commit, string $batch_id, int $limit): array
    {
        $report = [
            'batch_id'           => $batch_id,
            'mode'               => $commit ? 'commit' : 'dry-run',
            'source'             => $pkg['source'],
            'timezone'           => $pkg['timezone'],
            'schema_version'     => (string) ($pkg['manifest']['schema_version'] ?? '1.0'),
            'counts'             => ['created' => 0, 'updated' => 0, 'skipped' => 0, 'conflict' => 0, 'error' => 0],
            'entity_counts'      => [],
            'assets'             => ['created' => 0, 'reused' => 0, 'verified' => []],
            'missing_assets'     => [],
            'dangling_relations' => [],
            'translations'       => [],
            'url_mappings'       => [],
            'warnings'           => [],
            'rows'               => [],
        ];

        $raw_lines = file($pkg['records_path'], FILE_IGNORE_NEW_LINES);
        if ($raw_lines === false) {
            $report['counts']['error']++;
            $report['rows'][] = ['line' => 0, 'result' => 'error', 'reason' => '无法读取 records.jsonl'];
            return $report;
        }

        $seen_keys = [];
        $parsed_records = [];
        $processed = 0;

        foreach ($raw_lines as $idx => $raw_line) {
            $line_no = $idx + 1;
            $trimmed = trim($raw_line);
            if ($trimmed === '') {
                continue;
            }
            if ($limit > 0 && $processed >= $limit) {
                break;
            }
            $processed++;

            $row = json_decode($trimmed, true);
            if (!is_array($row)) {
                $report['counts']['error']++;
                $report['rows'][] = ['line' => $line_no, 'result' => 'error', 'reason' => 'JSON 解析失败'];
                continue;
            }

            $normalized = self::normalize_and_validate_row($row, $line_no, $pkg, $seen_keys);
            if (!empty($normalized['warnings'])) {
                foreach ($normalized['warnings'] as $w) {
                    $report['warnings'][] = ['line' => $line_no, 'key' => $normalized['key_label'] ?? '', 'message' => $w];
                }
            }
            if (!empty($normalized['missing_assets'])) {
                foreach ($normalized['missing_assets'] as $miss) {
                    $report['missing_assets'][] = $miss;
                }
            }

            if ($normalized['fatal_error'] !== null) {
                $report['counts']['error']++;
                $report['rows'][] = [
                    'line'      => $line_no,
                    'source'    => $pkg['source'],
                    'type'      => $normalized['post_type'] ?? (string) ($row['type'] ?? ''),
                    'source_id' => (string) ($row['source_id'] ?? ''),
                    'lang'      => (string) ($normalized['lang'] ?? ($row['lang'] ?? '')),
                    'result'    => 'error',
                    'reason'    => $normalized['fatal_error'],
                ];
                continue;
            }

            $parsed_records[] = $normalized;
        }

        // 第一遍：写入或预检每条实体与资源
        $batch_index = []; // composite_key => ['post_id' => int, 'record' => array]
        foreach ($parsed_records as $rec) {
            $res = self::process_entity($rec, $commit, $batch_id, $report);
            $result_type = $res['result'];
            $report['counts'][$result_type]++;
            $ptype = $rec['post_type'];
            if (!isset($report['entity_counts'][$ptype])) {
                $report['entity_counts'][$ptype] = ['created' => 0, 'updated' => 0, 'skipped' => 0, 'conflict' => 0, 'error' => 0];
            }
            $report['entity_counts'][$ptype][$result_type]++;

            $row_entry = [
                'line'      => $rec['line'],
                'source'    => $rec['source'],
                'type'      => $ptype,
                'source_id' => $rec['source_id'],
                'lang'      => $rec['lang'],
                'result'    => $result_type,
                'post_id'   => $res['post_id'] ?? 0,
                'status'    => $res['status'] ?? '',
                'reason'    => $res['reason'] ?? '',
            ];
            if (!empty($res['warnings'])) {
                $row_entry['warnings'] = $res['warnings'];
            }
            $report['rows'][] = $row_entry;

            if (!empty($res['post_id'])) {
                $batch_index[$rec['composite_key']] = [
                    'post_id' => (int) $res['post_id'],
                    'record'  => $rec,
                    'result'  => $result_type,
                ];
                if ($rec['old_url'] !== '') {
                    $report['url_mappings'][] = [
                        'source'    => $rec['source'],
                        'type'      => $ptype,
                        'source_id' => $rec['source_id'],
                        'lang'      => $rec['lang'],
                        'post_id'   => (int) $res['post_id'],
                        'old_url'   => $rec['old_url'],
                        'old_path'  => $rec['old_path'],
                        'new_url'   => $commit ? (string) get_permalink((int) $res['post_id']) : self::preview_permalink($ptype, $rec['slug']),
                    ];
                }
            } elseif (!$commit && $rec['old_url'] !== '') {
                $report['url_mappings'][] = [
                    'source'    => $rec['source'],
                    'type'      => $ptype,
                    'source_id' => $rec['source_id'],
                    'lang'      => $rec['lang'],
                    'post_id'   => 0,
                    'old_url'   => $rec['old_url'],
                    'old_path'  => $rec['old_path'],
                    'new_url'   => self::preview_permalink($ptype, $rec['slug']),
                ];
            }
        }

        // 第二遍：解析关联关系与译文组
        self::resolve_relations_and_translations($parsed_records, $batch_index, $commit, $report);

        return $report;
    }

    /**
     * 规范化并校验单行输入，不执行任何写库操作。
     *
     * @param array<string,mixed> $row
     * @param array<string,mixed> $pkg
     * @param array<string,int>   $seen_keys
     * @return array<string,mixed>
     */
    private static function normalize_and_validate_row(array $row, int $line_no, array $pkg, array &$seen_keys): array
    {
        $source = $pkg['source'];
        $raw_type = trim((string) ($row['type'] ?? ''));
        $post_type = self::TYPE_MAP[$raw_type] ?? '';
        $source_id = trim((string) ($row['source_id'] ?? ''));
        $lang = trim((string) ($row['lang'] ?? $pkg['default_lang']));
        $title = trim((string) ($row['title'] ?? ''));
        $raw_slug = trim((string) ($row['slug'] ?? ''));
        $slug = $raw_slug !== '' ? sanitize_title($raw_slug) : '';

        $base = [
            'line'           => $line_no,
            'source'         => $source,
            'post_type'      => $post_type,
            'source_id'      => $source_id,
            'lang'           => $lang,
            'key_label'      => "{$source}:{$post_type}:{$source_id}:{$lang}",
            'fatal_error'    => null,
            'warnings'       => [],
            'missing_assets' => [],
        ];

        if ($post_type === '' || !post_type_exists($post_type)) {
            $base['fatal_error'] = '未知或未启用的内容类型：' . $raw_type;
            return $base;
        }
        if ($source_id === '' || strlen($source_id) > 191) {
            $base['fatal_error'] = 'source_id 缺失或超过 191 字符';
            return $base;
        }
        if ($lang === '' || !preg_match('/^[a-zA-Z0-9_-]{2,16}$/', $lang)) {
            $base['fatal_error'] = 'lang 缺失或不合法：' . $lang;
            return $base;
        }
        if ($title === '') {
            $base['fatal_error'] = 'title 不能为空';
            return $base;
        }
        if ($slug === '') {
            $base['fatal_error'] = 'slug 不能为空';
            return $base;
        }

        $composite_key = "{$source}\0{$post_type}\0{$source_id}\0{$lang}";
        if (isset($seen_keys[$composite_key])) {
            $base['fatal_error'] = sprintf('批次内重复来源键（首次出现在第 %d 行）', $seen_keys[$composite_key]);
            return $base;
        }
        $seen_keys[$composite_key] = $line_no;

        // 状态规范化
        $raw_status = strtolower(trim((string) ($row['status'] ?? 'draft')));
        $status = match ($raw_status) {
            'published', 'publish' => 'publish',
            'draft', ''            => 'draft',
            'pending'              => 'pending',
            default                => '',
        };
        if ($status === '') {
            $base['fatal_error'] = '不支持的发布状态：' . $raw_status;
            return $base;
        }

        // 日期与时区规范化
        $raw_date = trim((string) ($row['published_at'] ?? ($row['date'] ?? '')));
        $date_local = '';
        $date_gmt = '';
        if ($raw_date !== '') {
            $parsed_date = self::parse_datetime($raw_date, $pkg['timezone']);
            if (is_wp_error($parsed_date)) {
                $base['fatal_error'] = $parsed_date->get_error_message();
                return $base;
            }
            $date_local = $parsed_date['local'];
            $date_gmt = $parsed_date['gmt'];
            if ($parsed_date['assumed_tz']) {
                $base['warnings'][] = sprintf('published_at 缺少时区偏移，已按来源时区 %s 解释', $pkg['timezone']);
            }
        }

        // 正文清洗
        $raw_body = (string) ($row['body_html'] ?? ($row['content'] ?? ''));
        $body_html = wp_kses_post($raw_body);

        // 字段校验（严格白名单）
        $raw_fields = [];
        if (isset($row['fields'])) {
            if (!is_array($row['fields'])) {
                $base['fatal_error'] = 'fields 必须是对象';
                return $base;
            }
            $raw_fields = $row['fields'];
        }
        if (isset($row['meta'])) {
            if (!is_array($row['meta'])) {
                $base['fatal_error'] = 'meta 必须是对象';
                return $base;
            }
            $raw_fields = array_merge($raw_fields, $row['meta']);
        }

        $validated_fields = self::validate_fields($post_type, $raw_fields, $lang);
        if (is_wp_error($validated_fields)) {
            $base['fatal_error'] = $validated_fields->get_error_message();
            return $base;
        }

        $excerpt = trim((string) ($row['excerpt'] ?? ($validated_fields['summary'] ?? '')));

        // 分类法校验
        $terms = [];
        if (isset($row['terms'])) {
            if (!is_array($row['terms'])) {
                $base['fatal_error'] = 'terms 必须是对象';
                return $base;
            }
            $allowed_taxes = get_object_taxonomies($post_type);
            foreach ($row['terms'] as $tax => $names) {
                $tax = (string) $tax;
                if (!in_array($tax, $allowed_taxes, true)) {
                    $base['fatal_error'] = sprintf('未挂接到 %s 的分类法：%s', $post_type, $tax);
                    return $base;
                }
                if (!is_array($names)) {
                    $base['fatal_error'] = sprintf('分类 %s 的值必须是字符串数组', $tax);
                    return $base;
                }
                $clean_names = array_values(array_unique(array_filter(array_map(
                    static fn ($v): string => sanitize_text_field((string) $v),
                    $names
                ), static fn (string $s): bool => $s !== '')));
                sort($clean_names);
                $terms[$tax] = $clean_names;
            }
            ksort($terms);
        }

        // 资源与正文内嵌图校验
        $raw_assets = [];
        if (isset($row['assets'])) {
            if (!is_array($row['assets'])) {
                $base['fatal_error'] = 'assets 必须是数组';
                return $base;
            }
            $raw_assets = $row['assets'];
        }

        $assets_check = self::validate_assets($raw_assets, $body_html, $pkg['base_dir'], $lang, $base['key_label'], $line_no);
        if (is_wp_error($assets_check)) {
            $base['fatal_error'] = $assets_check->get_error_message();
            return $base;
        }
        $base['missing_assets'] = $assets_check['missing'];

        // 关系校验
        $relations = [];
        if (isset($row['relations'])) {
            if (!is_array($row['relations'])) {
                $base['fatal_error'] = 'relations 必须是数组';
                return $base;
            }
            foreach ($row['relations'] as $rel) {
                if (!is_array($rel)) {
                    $base['fatal_error'] = 'relations 条目必须是对象';
                    return $base;
                }
                $rel_type = self::TYPE_MAP[trim((string) ($rel['type'] ?? ''))] ?? '';
                $rel_sid = trim((string) ($rel['source_id'] ?? ''));
                $rel_lang = trim((string) ($rel['lang'] ?? $lang));
                $rel_source = trim((string) ($rel['source'] ?? $source));
                if ($rel_type === '' || $rel_sid === '') {
                    $base['fatal_error'] = 'relations 条目缺少合法的 type 或 source_id';
                    return $base;
                }
                $relations[] = [
                    'source'    => $rel_source,
                    'type'      => $rel_type,
                    'source_id' => $rel_sid,
                    'lang'      => $rel_lang,
                ];
            }
            usort($relations, static fn (array $a, array $b): int => strcmp(
                $a['source'] . ':' . $a['type'] . ':' . $a['source_id'] . ':' . $a['lang'],
                $b['source'] . ':' . $b['type'] . ':' . $b['source_id'] . ':' . $b['lang']
            ));
        }

        $old_url = trim((string) ($row['old_url'] ?? ''));
        $old_path = $old_url !== '' ? self::normalize_old_path($old_url) : '';
        $translation_group = trim((string) ($row['translation_group'] ?? ''));

        $record = array_merge($base, [
            'composite_key'     => $composite_key,
            'title'             => $title,
            'slug'              => $slug,
            'status'            => $status,
            'date_local'        => $date_local,
            'date_gmt'          => $date_gmt,
            'body_html'         => $body_html,
            'excerpt'           => $excerpt,
            'scalar_meta'       => $validated_fields['scalar_meta'],
            'material_details'  => $validated_fields['material_details'],
            'terms'             => $terms,
            'assets'            => $assets_check['valid'],
            'relations'         => $relations,
            'old_url'           => $old_url,
            'old_path'          => $old_path,
            'translation_group' => $translation_group,
        ]);

        // 预检阶段也调用 Materials::validate 校验产品材料结构（不含尚未上传的新文档附件 ID）
        if ($post_type === 'hg_product' && $record['material_details'] !== null) {
            $pre_details = $record['material_details'];
            unset($pre_details['documents']);
            $mat_check = Materials::validate($pre_details);
            if (is_wp_error($mat_check)) {
                $record['fatal_error'] = '材料字段校验失败：' . $mat_check->get_error_message();
                return $record;
            }
        }

        $record['source_hash'] = self::compute_source_hash($record);
        return $record;
    }

    /**
     * 校验受管字段白名单与类型。
     *
     * @param array<string,mixed> $raw_fields
     * @return array{scalar_meta:array<string,mixed>,material_details:?array<string,mixed>,summary:?string}|\WP_Error
     */
    private static function validate_fields(string $post_type, array $raw_fields, string $lang): array|\WP_Error
    {
        $managed = MetaFields::managed_fields($post_type);
        $seo_allowed = ['seo_title' => ['type' => 'string'], 'seo_description' => ['type' => 'string']];
        $material_keys = $post_type === 'hg_product'
            ? ['family', 'language', 'specs', 'grades', 'documents', 'research_ids', 'material_details']
            : [];

        $scalar_meta = [];
        $material_details = null;
        $summary = null;

        foreach ($raw_fields as $key => $val) {
            $key = (string) $key;
            if ($key === 'summary') {
                if (!is_string($val)) {
                    return new \WP_Error('import_bad_field', '字段 summary 必须是字符串');
                }
                $summary = sanitize_text_field($val);
                continue;
            }
            if ($post_type === 'hg_product' && in_array($key, $material_keys, true)) {
                if ($material_details === null) {
                    $material_details = [];
                }
                if ($key === 'material_details') {
                    if (!is_array($val)) {
                        return new \WP_Error('import_bad_field', 'material_details 必须是对象');
                    }
                    $material_details = array_merge($material_details, $val);
                } else {
                    $material_details[$key] = $val;
                }
                continue;
            }

            $def = $managed[$key] ?? ($seo_allowed[$key] ?? null);
            if ($def === null) {
                return new \WP_Error('import_unregistered_field', '未登记的受管字段：' . $key);
            }

            if ($def['type'] === 'integer') {
                if (!is_int($val) && !(is_string($val) && preg_match('/^\d+$/', $val))) {
                    return new \WP_Error('import_bad_field_type', sprintf('字段 %s 必须是整数', $key));
                }
                $scalar_meta[$key] = (int) $val;
            } else {
                if (!is_scalar($val) || is_bool($val)) {
                    return new \WP_Error('import_bad_field_type', sprintf('字段 %s 必须是字符串', $key));
                }
                $scalar_meta[$key] = sanitize_text_field((string) $val);
            }
        }

        if ($material_details !== null && !isset($material_details['language'])) {
            $material_details['language'] = $lang;
        }
        ksort($scalar_meta);

        return [
            'scalar_meta'      => $scalar_meta,
            'material_details' => $material_details,
            'summary'          => $summary,
        ];
    }

    /**
     * 校验显式资源列表与正文内嵌相对图片路径，计算字节哈希。
     *
     * @param array<int,mixed> $raw_assets
     * @return array{valid:array<int,array<string,mixed>>,missing:array<int,array<string,mixed>>}|\WP_Error
     */
    private static function validate_assets(
        array $raw_assets,
        string $body_html,
        string $base_dir,
        string $lang,
        string $key_label,
        int $line_no
    ): array|\WP_Error {
        $items = [];
        $seen_paths = [];

        foreach ($raw_assets as $idx => $asset) {
            if (!is_array($asset)) {
                return new \WP_Error('import_bad_asset', 'assets 条目必须是对象');
            }
            $rel = trim((string) ($asset['path'] ?? ''));
            $role = trim((string) ($asset['role'] ?? 'attachment'));
            if ($rel === '') {
                return new \WP_Error('import_bad_asset', sprintf('assets[%d] 缺少 path', $idx));
            }
            if (!in_array($role, ['cover', 'inline', 'document', 'attachment'], true)) {
                return new \WP_Error('import_bad_asset', sprintf('assets[%d] 不支持的 role：%s', $idx, $role));
            }
            $visibility = trim((string) ($asset['visibility'] ?? 'public'));
            if ($visibility !== 'public') {
                return new \WP_Error('import_bad_asset', sprintf('assets[%d] 公开导入不支持 visibility=%s', $idx, $visibility));
            }
            $items[] = $asset + ['path' => $rel, 'role' => $role, 'visibility' => 'public'];
            $seen_paths[$rel] = true;
        }

        // 扫描正文内嵌相对路径图片
        if ($body_html !== '' && preg_match_all('/<img\b[^>]*\bsrc\s*=\s*["\']([^"\']+)["\']/i', $body_html, $matches)) {
            foreach ($matches[1] as $src) {
                $src = trim($src);
                if ($src === '' || preg_match('#^(https?:|data:|/|//)#i', $src)) {
                    continue;
                }
                if (!isset($seen_paths[$src])) {
                    $items[] = ['path' => $src, 'role' => 'inline', 'visibility' => 'public'];
                    $seen_paths[$src] = true;
                }
            }
        }

        $valid = [];
        $missing = [];
        foreach ($items as $item) {
            $rel = (string) $item['path'];
            $resolved = self::resolve_safe_path($base_dir, $rel);
            if (is_wp_error($resolved)) {
                return $resolved;
            }
            if (!is_file($resolved) || !is_readable($resolved)) {
                $missing[] = [
                    'line'   => $line_no,
                    'key'    => $key_label,
                    'field'  => 'assets:' . $item['role'],
                    'path'   => $rel,
                    'reason' => '资源文件不存在或不可读',
                ];
                continue;
            }
            $ext = strtolower(pathinfo($resolved, PATHINFO_EXTENSION));
            if (!isset(self::ALLOWED_MIMES[$ext])) {
                return new \WP_Error('import_bad_asset_mime', '不支持的资源文件类型：' . $rel);
            }
            $actual_sha = hash_file('sha256', $resolved);
            if (!empty($item['sha256']) && strtolower((string) $item['sha256']) !== $actual_sha) {
                return new \WP_Error('import_asset_hash_mismatch', sprintf('资源哈希不匹配：%s', $rel));
            }
            $valid[] = [
                'path'       => $rel,
                'real_path'  => $resolved,
                'role'       => (string) $item['role'],
                'mime'       => self::ALLOWED_MIMES[$ext],
                'bytes'      => (int) filesize($resolved),
                'sha256'     => $actual_sha,
                'file_key'   => sanitize_key((string) ($item['file_key'] ?? pathinfo($resolved, PATHINFO_FILENAME))),
                'version'    => (string) ($item['version'] ?? 'v1'),
                'language'   => (string) ($item['language'] ?? $lang),
                'source'     => (string) ($item['source'] ?? '测试导入样本'),
                'license'    => (string) ($item['license'] ?? 'internal-test'),
                'visibility' => 'public',
            ];
        }

        return ['valid' => $valid, 'missing' => $missing];
    }

    /**
     * 处理单条记录（预检或写入）。
     *
     * @param array<string,mixed> $rec
     * @param array<string,mixed> $report
     * @return array<string,mixed>
     */
    private static function process_entity(array $rec, bool $commit, string $batch_id, array &$report): array
    {
        $map = self::find_map($rec['source'], $rec['post_type'], $rec['source_id'], $rec['lang']);
        $post_id = ($map && (int) $map->post_id > 0 && get_post((int) $map->post_id)) ? (int) $map->post_id : 0;
        $has_missing_assets = !empty($rec['missing_assets']);

        // 缺失附件处理
        if ($has_missing_assets) {
            $missing_paths = implode(', ', array_column($rec['missing_assets'], 'path'));
            if (!$commit) {
                return [
                    'result'  => 'error',
                    'post_id' => $post_id,
                    'status'  => $post_id > 0 ? (string) get_post_status($post_id) : 'draft',
                    'reason'  => '缺失附件：' . $missing_paths,
                ];
            }
            // 若是新建条目，落为 draft 并标记 incomplete_assets，待补回文件后重跑在同一 post_id 上关联
            if ($post_id === 0) {
                $draft_rec = $rec;
                $draft_rec['status'] = 'draft';
                $write_res = self::write_entity($draft_rec, 0, $batch_id, 'incomplete_assets', '缺失附件：' . $missing_paths, $report);
                if (is_wp_error($write_res)) {
                    return ['result' => 'error', 'post_id' => 0, 'reason' => $write_res->get_error_message()];
                }
                return [
                    'result'  => 'error',
                    'post_id' => $write_res['post_id'],
                    'status'  => 'draft',
                    'reason'  => '缺失附件（已保留草稿待补齐）：' . $missing_paths,
                ];
            }
            // 既有条目缺附件：不破坏已有发布状态和附件，记录错误返回非零退出码
            self::upsert_map($rec, $post_id, $batch_id, 'incomplete_assets', '缺失附件：' . $missing_paths, (string) ($map->content_hash ?? ''), (string) ($map->local_hash ?? ''));
            return [
                'result'  => 'error',
                'post_id' => $post_id,
                'status'  => (string) get_post_status($post_id),
                'reason'  => '缺失附件（已保留原条目未覆盖）：' . $missing_paths,
            ];
        }

        // 幂等与双改冲突判定
        if ($post_id > 0 && $map !== null && $map->state === 'completed') {
            if ($map->content_hash === $rec['source_hash']) {
                return [
                    'result'  => 'skipped',
                    'post_id' => $post_id,
                    'status'  => (string) get_post_status($post_id),
                    'reason'  => '规范化摘要未变化',
                ];
            }
            $current_local_hash = self::compute_local_hash($post_id, $rec['post_type']);
            if ($map->local_hash !== '' && $current_local_hash !== $map->local_hash) {
                return [
                    'result'  => 'conflict',
                    'post_id' => $post_id,
                    'status'  => (string) get_post_status($post_id),
                    'reason'  => '本地与来源同时修改，已保留本地当前版本',
                ];
            }
        }

        $action = $post_id > 0 ? 'updated' : 'created';
        if (!$commit) {
            return [
                'result'  => $action,
                'post_id' => $post_id,
                'status'  => $post_id > 0 ? (string) get_post_status($post_id) : $rec['status'],
                'reason'  => 'dry-run',
            ];
        }

        $write_res = self::write_entity($rec, $post_id, $batch_id, 'completed', '', $report);
        if (is_wp_error($write_res)) {
            if ($post_id > 0) {
                self::upsert_map($rec, $post_id, $batch_id, 'failed', $write_res->get_error_message(), (string) ($map->content_hash ?? ''), (string) ($map->local_hash ?? ''));
            }
            return [
                'result'  => 'error',
                'post_id' => $post_id,
                'status'  => $post_id > 0 ? (string) get_post_status($post_id) : '',
                'reason'  => $write_res->get_error_message(),
            ];
        }

        return [
            'result'  => $action,
            'post_id' => $write_res['post_id'],
            'status'  => $write_res['status'],
            'reason'  => $action === 'created' ? '新建完成' : '更新完成（保留原发布状态）',
        ];
    }

    /**
     * 实际写入单条实体、受管字段、分类、公开附件与映射记录。
     *
     * @param array<string,mixed> $rec
     * @param array<string,mixed> $report
     * @return array{post_id:int,status:string}|\WP_Error
     */
    private static function write_entity(
        array $rec,
        int $existing_post_id,
        string $batch_id,
        string $final_state,
        string $last_error,
        array &$report
    ): array|\WP_Error {
        $pre = apply_filters('group_import_pre_write_post', true, $rec, $existing_post_id);
        if (is_wp_error($pre)) {
            return $pre;
        }
        if ($pre === false) {
            return new \WP_Error('import_write_blocked', '写库被拦截或失败');
        }

        // 先处理资源（以便正文内嵌图替换与产品资料列表组装）
        $body_html = $rec['body_html'];
        $cover_attachment_id = 0;
        $doc_entries = [];
        foreach ($rec['assets'] as $asset) {
            $att = self::ensure_public_attachment($asset, $existing_post_id, $report);
            if (is_wp_error($att)) {
                return $att;
            }
            $att_id = $att['attachment_id'];
            if ($asset['role'] === 'cover' && $cover_attachment_id === 0) {
                $cover_attachment_id = $att_id;
            }
            if ($asset['role'] === 'inline') {
                $url = (string) wp_get_attachment_url($att_id);
                if ($url !== '') {
                    $body_html = str_replace($asset['path'], $url, $body_html);
                }
            }
            if ($asset['role'] === 'document') {
                $att_file = (string) get_attached_file($att_id);
                $doc_entries[] = [
                    'file_key'      => $asset['file_key'],
                    'version'       => $asset['version'],
                    'attachment_id' => $att_id,
                    'file_name'     => wp_basename($att_file),
                    'mime'          => (string) get_post_mime_type($att_id),
                    'bytes'         => (int) filesize($att_file),
                    'sha256'        => hash_file('sha256', $att_file),
                    'language'      => $asset['language'],
                    'source'        => $asset['source'],
                    'license'       => $asset['license'],
                    'visibility'    => 'public',
                ];
            }
        }

        // 若是产品且有材料字段或文档，完整调用 Materials::validate()
        $material_details = $rec['material_details'];
        if ($rec['post_type'] === 'hg_product' && ($material_details !== null || $doc_entries !== [])) {
            $details = $material_details ?? ['language' => $rec['lang']];
            if ($doc_entries !== []) {
                $details['documents'] = $doc_entries;
            }
            $valid = Materials::validate($details);
            if (is_wp_error($valid)) {
                return new \WP_Error('import_material_invalid', '材料字段校验失败：' . $valid->get_error_message());
            }
            $material_details = $details;
        }

        // 保留既有条目的发布状态
        $target_status = $existing_post_id > 0
            ? (string) get_post_status($existing_post_id)
            : $rec['status'];

        $post_data = [
            'post_type'    => $rec['post_type'],
            'post_title'   => $rec['title'],
            'post_name'    => $rec['slug'],
            'post_content' => $body_html,
            'post_excerpt' => $rec['excerpt'],
            'post_status'  => $target_status,
        ];
        if ($rec['date_local'] !== '' && $rec['date_gmt'] !== '') {
            $post_data['post_date'] = $rec['date_local'];
            $post_data['post_date_gmt'] = $rec['date_gmt'];
            $post_data['edit_date'] = true;
        }

        if ($existing_post_id > 0) {
            $post_data['ID'] = $existing_post_id;
            $result_id = wp_update_post(wp_slash($post_data), true);
        } else {
            $result_id = wp_insert_post(wp_slash($post_data), true);
        }

        if (is_wp_error($result_id) || (int) $result_id <= 0) {
            $msg = is_wp_error($result_id) ? $result_id->get_error_message() : '写库返回无效 ID';
            return new \WP_Error('import_db_write_failed', '写库失败：' . $msg);
        }
        $post_id = (int) $result_id;

        // 写入 pending 映射（若后续中断，重跑可命中同一 post_id 并继续完成）
        self::upsert_map($rec, $post_id, $batch_id, 'pending', '', '', '');

        // 允许测试钩子在落盘后、完成前模拟进程中断
        do_action('group_import_after_post_written', $post_id, $rec, $batch_id);

        // 写入系统追踪与受管元数据
        update_post_meta($post_id, 'source_id', $rec['source_id']);
        update_post_meta($post_id, 'lang', $rec['lang']);
        $ver = (int) get_post_meta($post_id, 'content_version', true);
        update_post_meta($post_id, 'content_version', $ver + 1);

        // 清理已移除的受管字段并写入最新受管字段
        foreach (array_keys(MetaFields::managed_fields($rec['post_type'])) as $managed_key) {
            if (array_key_exists($managed_key, $rec['scalar_meta'])) {
                update_post_meta($post_id, $managed_key, $rec['scalar_meta'][$managed_key]);
            } elseif ($existing_post_id > 0 && $managed_key !== 'product_ids') {
                delete_post_meta($post_id, $managed_key);
            }
        }
        foreach (['seo_title', 'seo_description'] as $seo_key) {
            if (array_key_exists($seo_key, $rec['scalar_meta'])) {
                update_post_meta($post_id, $seo_key, $rec['scalar_meta'][$seo_key]);
            }
        }
        if ($rec['post_type'] === 'hg_product' && $material_details !== null) {
            update_post_meta($post_id, Materials::META, $material_details);
        }

        // 写入分类
        foreach ($rec['terms'] as $tax => $names) {
            wp_set_object_terms($post_id, $names, $tax, false);
        }

        // 绑定封面
        if ($cover_attachment_id > 0) {
            set_post_thumbnail($post_id, $cover_attachment_id);
        }

        // 计算最新本地状态摘要并标记最终映射状态
        $local_hash = self::compute_local_hash($post_id, $rec['post_type']);
        $stored_source_hash = $final_state === 'completed' ? $rec['source_hash'] : '';
        self::upsert_map($rec, $post_id, $batch_id, $final_state, $last_error, $stored_source_hash, $local_hash);

        AuditLog::record(
            'import:' . ($existing_post_id > 0 ? 'update' : 'create'),
            $rec['post_type'],
            $post_id,
            sprintf('batch=%s source=%s source_id=%s lang=%s state=%s', $batch_id, $rec['source'], $rec['source_id'], $rec['lang'], $final_state)
        );

        return ['post_id' => $post_id, 'status' => (string) get_post_status($post_id)];
    }

    /**
     * 按 SHA-256 去重复用或导入公开媒体附件（绝不复用私密/线索附件）。
     *
     * @param array<string,mixed> $asset
     * @param array<string,mixed> $report
     * @return array{attachment_id:int,reused:bool}|\WP_Error
     */
    private static function ensure_public_attachment(array $asset, int $parent_post_id, array &$report): array|\WP_Error
    {
        $sha = $asset['sha256'];
        $existing_ids = get_posts([
            'post_type'      => 'attachment',
            'post_status'    => 'inherit',
            'posts_per_page' => 5,
            'fields'         => 'ids',
            'meta_query'     => [
                ['key' => '_hg_asset_sha256', 'value' => $sha],
                ['key' => '_hg_asset_visibility', 'value' => 'public'],
            ],
        ]);

        foreach ($existing_ids as $cand_id) {
            $cand_id = (int) $cand_id;
            $att = get_post($cand_id);
            $file = get_attached_file($cand_id);
            if ($att && (!$att->post_parent || get_post_type($att->post_parent) !== 'hg_lead')
                && $file && is_readable($file) && hash_file('sha256', $file) === $sha) {
                $report['assets']['reused']++;
                $report['assets']['verified'][$asset['path']] = [
                    'attachment_id' => $cand_id,
                    'sha256'        => $sha,
                    'bytes'         => $asset['bytes'],
                    'reused'        => true,
                ];
                return ['attachment_id' => $cand_id, 'reused' => true];
            }
        }

        $bytes = file_get_contents($asset['real_path']);
        if ($bytes === false) {
            return new \WP_Error('import_asset_read_fail', '无法读取资源文件：' . $asset['path']);
        }
        $upload = wp_upload_bits(wp_basename($asset['real_path']), null, $bytes);
        if (!empty($upload['error'])) {
            return new \WP_Error('import_asset_upload_fail', '媒体写入失败：' . (string) $upload['error']);
        }

        $att_id = wp_insert_attachment([
            'post_mime_type' => $asset['mime'],
            'post_title'     => pathinfo($asset['real_path'], PATHINFO_FILENAME),
            'post_content'   => '',
            'post_status'    => 'inherit',
        ], $upload['file'], $parent_post_id, true);

        if (is_wp_error($att_id) || (int) $att_id <= 0) {
            $msg = is_wp_error($att_id) ? $att_id->get_error_message() : '附件建档失败';
            return new \WP_Error('import_asset_db_fail', $msg);
        }
        $att_id = (int) $att_id;

        require_once ABSPATH . 'wp-admin/includes/image.php';
        $meta = wp_generate_attachment_metadata($att_id, $upload['file']);
        if (is_array($meta)) {
            wp_update_attachment_metadata($att_id, $meta);
        }
        update_post_meta($att_id, '_hg_asset_sha256', $sha);
        update_post_meta($att_id, '_hg_asset_visibility', 'public');

        $report['assets']['created']++;
        $report['assets']['verified'][$asset['path']] = [
            'attachment_id' => $att_id,
            'sha256'        => $sha,
            'bytes'         => $asset['bytes'],
            'reused'        => false,
        ];
        return ['attachment_id' => $att_id, 'reused' => false];
    }

    /**
     * 第二遍：解析实体间关系（应用↔产品、产品→研发等）和译文组配对。
     *
     * @param array<int,array<string,mixed>> $records
     * @param array<string,array<string,mixed>> $batch_index
     * @param array<string,mixed> $report
     */
    private static function resolve_relations_and_translations(
        array $records,
        array $batch_index,
        bool $commit,
        array &$report
    ): void {
        $app_products = [];     // app_post_id => int[]
        $product_research = []; // product_post_id => int[]
        $affected_posts = [];   // post_id => post_type

        foreach ($records as $rec) {
            $self_entry = $batch_index[$rec['composite_key']] ?? null;
            $self_id = $self_entry ? (int) $self_entry['post_id'] : 0;

            foreach ($rec['relations'] as $rel) {
                $target_key = "{$rel['source']}\0{$rel['type']}\0{$rel['source_id']}\0{$rel['lang']}";
                $target_id = 0;
                if (isset($batch_index[$target_key])) {
                    $target_id = (int) $batch_index[$target_key]['post_id'];
                } else {
                    $tmap = self::find_map($rel['source'], $rel['type'], $rel['source_id'], $rel['lang']);
                    if ($tmap && (int) $tmap->post_id > 0 && get_post((int) $tmap->post_id)) {
                        $target_id = (int) $tmap->post_id;
                    }
                }

                if ($target_id <= 0) {
                    $report['dangling_relations'][] = [
                        'from'   => $rec['key_label'],
                        'target' => "{$rel['source']}:{$rel['type']}:{$rel['source_id']}:{$rel['lang']}",
                        'reason' => '目标实体尚未导入',
                    ];
                    continue;
                }

                if (!$commit || $self_id <= 0) {
                    continue;
                }
                // 冲突跳过时不改写本地关系
                if (($self_entry['result'] ?? '') === 'conflict') {
                    continue;
                }

                if ($rec['post_type'] === 'hg_product' && $rel['type'] === 'hg_application') {
                    $app_products[$target_id][] = $self_id;
                    $affected_posts[$target_id] = 'hg_application';
                } elseif ($rec['post_type'] === 'hg_application' && $rel['type'] === 'hg_product') {
                    $app_products[$self_id][] = $target_id;
                    $affected_posts[$self_id] = 'hg_application';
                } elseif ($rec['post_type'] === 'hg_product' && $rel['type'] === 'hg_research') {
                    $product_research[$self_id][] = $target_id;
                    $affected_posts[$self_id] = 'hg_product';
                }
            }
        }

        if ($commit) {
            foreach ($app_products as $app_id => $pids) {
                $existing_raw = (string) get_post_meta($app_id, 'product_ids', true);
                $existing = $existing_raw !== '' ? array_map('intval', array_filter(explode(',', $existing_raw), 'ctype_digit')) : [];
                $merged = array_values(array_unique(array_merge($existing, $pids)));
                sort($merged);
                update_post_meta($app_id, 'product_ids', implode(',', $merged));
            }
            foreach ($product_research as $prod_id => $rids) {
                $details = get_post_meta($prod_id, Materials::META, true);
                if (!is_array($details)) {
                    $details = [];
                }
                $existing = array_map('intval', (array) ($details['research_ids'] ?? []));
                $merged = array_values(array_unique(array_merge($existing, $rids)));
                sort($merged);
                $details['research_ids'] = $merged;
                if (Materials::validate($details) === true) {
                    update_post_meta($prod_id, Materials::META, $details);
                }
            }
            // 同步更新受关系写入影响条目的 local_hash
            foreach ($affected_posts as $pid => $ptype) {
                self::refresh_local_hash_by_post($pid, $ptype);
            }
        }

        // 解析 translation_group 译文配对
        $groups = [];
        foreach ($records as $rec) {
            if ($rec['translation_group'] === '') {
                continue;
            }
            $gkey = "{$rec['source']}\0{$rec['post_type']}\0{$rec['translation_group']}";
            $groups[$gkey] = [
                'source'            => $rec['source'],
                'post_type'         => $rec['post_type'],
                'translation_group' => $rec['translation_group'],
            ];
        }

        if ($commit && self::table_exists()) {
            global $wpdb;
            $table = self::table();
            foreach ($groups as $g) {
                $rows = $wpdb->get_results($wpdb->prepare(
                    "SELECT lang, post_id FROM {$table} WHERE source = %s AND entity_type = %s AND translation_group = %s AND post_id > 0",
                    $g['source'],
                    $g['post_type'],
                    $g['translation_group']
                ));
                $by_lang = [];
                foreach ($rows as $r) {
                    if (get_post((int) $r->post_id)) {
                        $by_lang[(string) $r->lang] = (int) $r->post_id;
                    }
                }
                if (count($by_lang) >= 2) {
                    $primary_id = $by_lang['zh'] ?? reset($by_lang);
                    foreach ($by_lang as $lang_code => $pid) {
                        if ($pid !== $primary_id) {
                            update_post_meta($pid, 'translation_of', $primary_id);
                        }
                    }
                    $report['translations'][] = [
                        'source'            => $g['source'],
                        'type'              => $g['post_type'],
                        'translation_group' => $g['translation_group'],
                        'posts'             => $by_lang,
                    ];
                }
            }
        }
    }

    /** @return array{local:string,gmt:string,assumed_tz:bool}|\WP_Error */
    private static function parse_datetime(string $raw, string $source_tz): array|\WP_Error
    {
        $has_tz = (bool) preg_match('/(Z|[+-]\d{2}:?\d{2})$/i', $raw);
        try {
            $dt = $has_tz
                ? new \DateTimeImmutable($raw)
                : new \DateTimeImmutable($raw, new \DateTimeZone($source_tz));
        } catch (\Throwable) {
            return new \WP_Error('import_bad_date', '非法日期时间格式：' . $raw);
        }

        $gmt = $dt->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d H:i:s');
        $local = $dt->setTimezone(wp_timezone())->format('Y-m-d H:i:s');
        return ['local' => $local, 'gmt' => $gmt, 'assumed_tz' => !$has_tz];
    }

    /** 防止路径穿越，确保目标路径位于输入目录内。 */
    private static function resolve_safe_path(string $base_dir, string $relative): string|\WP_Error
    {
        if (str_contains($relative, "\0") || preg_match('#^([a-zA-Z]:[/\\\\]|[/\\\\])#', $relative)) {
            return new \WP_Error('import_unsafe_path', '资源路径必须为输入目录内的相对路径：' . $relative);
        }
        $normalized_base = rtrim(str_replace('\\', '/', $base_dir), '/');
        $parts = explode('/', str_replace('\\', '/', $relative));
        $stack = [];
        foreach ($parts as $part) {
            if ($part === '' || $part === '.') {
                continue;
            }
            if ($part === '..') {
                return new \WP_Error('import_unsafe_path', '资源路径禁止包含上级目录跳转（..）：' . $relative);
            }
            $stack[] = $part;
        }
        $joined = $normalized_base . '/' . implode('/', $stack);
        if (file_exists($joined)) {
            $real = realpath($joined);
            if ($real === false) {
                return new \WP_Error('import_unsafe_path', '资源路径无法解析：' . $relative);
            }
            $real_norm = str_replace('\\', '/', $real);
            if (!str_starts_with($real_norm, $normalized_base . '/')) {
                return new \WP_Error('import_unsafe_path', '资源路径越界（符号链接指向输入目录外）：' . $relative);
            }
            return $real;
        }
        return $joined;
    }

    private static function normalize_old_path(string $url_or_path): string
    {
        $path = (string) (wp_parse_url($url_or_path, PHP_URL_PATH) ?? '');
        $path = '/' . trim($path, '/');
        return $path === '/' ? '' : $path;
    }

    private static function preview_permalink(string $post_type, string $slug): string
    {
        $prefix = PostTypes::public_slug($post_type);
        if ($prefix === null) {
            return home_url('/' . $slug . '/');
        }
        return home_url('/' . $prefix . '/' . $slug . '/');
    }

    /** @param array<string,mixed> $rec */
    private static function compute_source_hash(array $rec): string
    {
        $asset_sig = array_map(static fn (array $a): array => [
            'path'       => $a['path'],
            'role'       => $a['role'],
            'sha256'     => $a['sha256'],
            'file_key'   => $a['file_key'],
            'version'    => $a['version'],
            'language'   => $a['language'],
            'source'     => $a['source'],
            'license'    => $a['license'],
            'visibility' => $a['visibility'],
        ], $rec['assets']);

        $payload = [
            'title'             => $rec['title'],
            'slug'              => $rec['slug'],
            'excerpt'           => $rec['excerpt'],
            'body_html'         => $rec['body_html'],
            'date_gmt'          => $rec['date_gmt'],
            'scalar_meta'       => $rec['scalar_meta'],
            'material_details'  => $rec['material_details'],
            'terms'             => $rec['terms'],
            'assets'            => $asset_sig,
            'relations'         => $rec['relations'],
            'translation_group' => $rec['translation_group'],
            'old_path'          => $rec['old_path'],
        ];
        return hash('sha256', (string) json_encode(self::canonicalize($payload), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    }

    private static function compute_local_hash(int $post_id, string $post_type): string
    {
        $post = get_post($post_id);
        if (!$post) {
            return '';
        }
        $meta_snapshot = [];
        foreach (array_keys(MetaFields::managed_fields($post_type)) as $k) {
            $v = get_post_meta($post_id, $k, true);
            if ($v !== '' && $v !== false) {
                $meta_snapshot[$k] = $v;
            }
        }
        foreach (['seo_title', 'seo_description'] as $k) {
            $v = get_post_meta($post_id, $k, true);
            if ($v !== '' && $v !== false) {
                $meta_snapshot[$k] = $v;
            }
        }
        if ($post_type === 'hg_product') {
            $details = get_post_meta($post_id, Materials::META, true);
            if (is_array($details)) {
                $meta_snapshot[Materials::META] = $details;
            }
        }
        $terms_snapshot = [];
        foreach (get_object_taxonomies($post_type) as $tax) {
            $names = wp_get_object_terms($post_id, $tax, ['fields' => 'names']);
            if (is_array($names) && $names !== []) {
                sort($names);
                $terms_snapshot[$tax] = array_values($names);
            }
        }
        $payload = [
            'title'     => $post->post_title,
            'content'   => $post->post_content,
            'excerpt'   => $post->post_excerpt,
            'name'      => $post->post_name,
            'date_gmt'  => $post->post_date_gmt,
            'thumb'     => (int) get_post_thumbnail_id($post_id),
            'meta'      => $meta_snapshot,
            'terms'     => $terms_snapshot,
        ];
        return hash('sha256', (string) json_encode(self::canonicalize($payload), JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));
    }

    private static function canonicalize(mixed $value): mixed
    {
        if (!is_array($value)) {
            return $value;
        }
        if (array_is_list($value)) {
            return array_map([self::class, 'canonicalize'], $value);
        }
        ksort($value);
        foreach ($value as $k => $v) {
            $value[$k] = self::canonicalize($v);
        }
        return $value;
    }

    private static function table_exists(): bool
    {
        global $wpdb;
        $table = self::table();
        return $wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $table)) === $table;
    }

    private static function find_map(string $source, string $post_type, string $source_id, string $lang): ?object
    {
        if (!self::table_exists()) {
            return null;
        }
        global $wpdb;
        $table = self::table();
        $row = $wpdb->get_row($wpdb->prepare(
            "SELECT * FROM {$table} WHERE source = %s AND entity_type = %s AND source_id = %s AND lang = %s LIMIT 1",
            $source,
            $post_type,
            $source_id,
            $lang
        ));
        return is_object($row) ? $row : null;
    }

    /** @param array<string,mixed> $rec */
    private static function upsert_map(
        array $rec,
        int $post_id,
        string $batch_id,
        string $state,
        string $last_error,
        string $content_hash,
        string $local_hash
    ): void {
        global $wpdb;
        $table = self::table();
        $now = current_time('mysql', true);
        $existing = self::find_map($rec['source'], $rec['post_type'], $rec['source_id'], $rec['lang']);
        $data = [
            'post_id'           => $post_id,
            'content_hash'      => $content_hash,
            'local_hash'        => $local_hash,
            'old_url'           => $rec['old_url'],
            'old_path'          => $rec['old_path'],
            'translation_group' => $rec['translation_group'],
            'batch_id'          => $batch_id,
            'state'             => $state,
            'last_error'        => $last_error,
            'updated_at_gmt'    => $now,
        ];
        if ($existing) {
            $wpdb->update($table, $data, ['id' => (int) $existing->id]);
        } else {
            $wpdb->insert($table, array_merge([
                'source'      => $rec['source'],
                'entity_type' => $rec['post_type'],
                'source_id'   => $rec['source_id'],
                'lang'        => $rec['lang'],
            ], $data));
        }
    }

    private static function refresh_local_hash_by_post(int $post_id, string $post_type): void
    {
        if (!self::table_exists()) {
            return;
        }
        global $wpdb;
        $table = self::table();
        $local_hash = self::compute_local_hash($post_id, $post_type);
        $wpdb->update($table, ['local_hash' => $local_hash], ['post_id' => $post_id]);
    }
}
