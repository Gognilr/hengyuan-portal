<?php
namespace GroupCore;

defined('ABSPATH') || exit;

final class Materials
{
    public const META = '_hg_material_details';

    public static function hook(): void
    {
        add_action('enqueue_block_editor_assets', [self::class, 'editor_assets']);
        add_filter('rest_pre_insert_hg_product', [self::class, 'check_product'], 10, 2);
        add_filter('rest_pre_insert_hg_application', [self::class, 'check_application'], 10, 2);
    }

    public static function register_meta(): void
    {
        if (post_type_exists('hg_product')) {
            register_post_meta('hg_product', self::META, [
                'type' => 'object', 'single' => true, 'revisions_enabled' => true,
                'show_in_rest' => ['schema' => self::schema()],
                'auth_callback' => [MetaFields::class, 'can_edit'],
            ]);
        }
    }

    private static function schema(): array
    {
        $text = ['type' => 'string', 'minLength' => 1];
        $key = ['type' => 'string', 'pattern' => '^[a-zA-Z0-9][a-zA-Z0-9_-]*$'];
        $id = ['type' => 'integer', 'minimum' => 1];
        $number = ['type' => 'number'];
        $object = static fn (array $fields, array $required): array => [
            'type' => 'object', 'properties' => $fields, 'required' => $required, 'additionalProperties' => false,
        ];
        $list = static fn (array $items): array => ['type' => 'array', 'items' => $items];
        $range = $object(['min' => $number, 'max' => $number], ['min', 'max']);

        return $object([
            'family' => $text,
            'language' => $key,
            'research_ids' => $list($id),
            'specs' => $list($object([
                'key' => $key, 'label' => $text, 'unit' => ['type' => 'string'],
                'kind' => ['type' => 'string', 'enum' => ['number', 'range', 'text']],
                'dimension' => $key, 'order' => ['type' => 'integer', 'minimum' => 0],
            ], ['key', 'label', 'unit', 'kind', 'dimension', 'order'])),
            'grades' => $list($object([
                'key' => $key, 'name' => $text,
                'values' => ['type' => 'object', 'additionalProperties' => [
                    'anyOf' => [$text, $number, $range, ['type' => 'null']],
                ]],
            ], ['key', 'name', 'values'])),
            'documents' => $list($object([
                'file_key' => $key, 'version' => $key, 'attachment_id' => $id, 'file_name' => $text,
                'mime' => $text, 'bytes' => ['type' => 'integer', 'minimum' => 0],
                'sha256' => ['type' => 'string', 'pattern' => '^[a-f0-9]{64}$'],
                'language' => $key, 'source' => $text, 'license' => $text,
                'visibility' => ['type' => 'string', 'enum' => ['public']],
            ], ['file_key', 'version', 'attachment_id', 'file_name', 'mime', 'bytes',
                'sha256', 'language', 'source', 'license', 'visibility'])),
        ], []);
    }

    public static function check_product(object $post, \WP_REST_Request $request): object
    {
        $meta = $request->get_param('meta') ?? [];
        if (!isset($meta[self::META])) {
            return $post;
        }
        $check = self::validate($meta[self::META]);
        return is_wp_error($check) ? $check : $post;
    }

    public static function validate(array $details): true|\WP_Error
    {
        $schema_check = rest_validate_value_from_schema($details, self::schema(), self::META);
        if (is_wp_error($schema_check)) {
            return $schema_check;
        }
        $specs = array_column($details['specs'] ?? [], 'kind', 'key');
        $grades = $details['grades'] ?? [];
        if (count($specs) !== count($details['specs'] ?? [])
            || count(array_unique(array_column($grades, 'key'))) !== count($grades)) {
            return self::invalid('指标键和牌号键在同一材料内必须唯一。');
        }
        foreach ($grades as $grade) {
            foreach ($grade['values'] as $key => $value) {
                if (!isset($specs[$key]) || !self::valid_value($specs[$key], $value)) {
                    return self::invalid('牌号指标必须使用字典中的定义和值类型。');
                }
            }
        }
        foreach ($details['research_ids'] ?? [] as $id) {
            if (!self::readable_reference((int) $id, 'hg_research')) {
                return self::invalid('研发关联必须引用本站研发条目。');
            }
        }
        $versions = [];
        foreach ($details['documents'] ?? [] as $doc) {
            $key = $doc['file_key'] . ':' . $doc['version'] . ':' . $doc['language'];
            $attachment = get_post($doc['attachment_id']);
            $file = get_attached_file($doc['attachment_id']);
            if (isset($versions[$key]) || $attachment?->post_type !== 'attachment'
                || ($attachment->post_parent && get_post_type($attachment->post_parent) === 'hg_lead')
                || !$file || !is_readable($file) || wp_basename($file) !== $doc['file_name']
                || get_post_mime_type($attachment) !== $doc['mime']
                || filesize($file) !== $doc['bytes'] || hash_file('sha256', $file) !== $doc['sha256']) {
                return self::invalid('资料版本必须唯一，并与本站公开媒体的文件信息及摘要一致。');
            }
            $versions[$key] = true;
        }
        return true;
    }

    private static function valid_value(string $kind, mixed $value): bool
    {
        return $value === null || match ($kind) {
            'number' => is_int($value) || is_float($value),
            'range' => is_array($value) && $value['min'] <= $value['max'],
            'text' => is_string($value),
        };
    }

    public static function check_application(object $post, \WP_REST_Request $request): object
    {
        $meta = $request->get_param('meta') ?? [];
        if (!isset($meta['product_ids']) || $meta['product_ids'] === '') {
            return $post;
        }
        $ids = array_map('trim', explode(',', $meta['product_ids']));
        foreach ($ids as $id) {
            if (!ctype_digit($id) || !self::readable_reference((int) $id, 'hg_product')) {
                return self::invalid('应用关联必须引用本站产品 ID。');
            }
        }
        $meta['product_ids'] = implode(',', array_unique(array_map('intval', $ids)));
        $request->set_param('meta', $meta);
        return $post;
    }

    private static function readable_reference(int $id, string $type): bool
    {
        if ($id < 1) {
            return false;
        }
        $post = get_post($id);
        return $post?->post_type === $type
            && ($post->post_status === 'publish' || !get_current_user_id() || current_user_can('read_post', $id));
    }

    private static function invalid(string $message): \WP_Error
    {
        return new \WP_Error('hg_invalid_material', $message, ['status' => 400]);
    }

    public static function editor_assets(): void
    {
        if (!in_array(get_current_screen()?->post_type, ['hg_product', 'hg_application'], true)) {
            return;
        }
        wp_enqueue_script('hg-material-editor', plugins_url('assets/material-editor.js', GROUP_CORE_DIR . 'group-core.php'),
            ['wp-components', 'wp-data', 'wp-editor', 'wp-element', 'wp-plugins'], GROUP_CORE_VERSION, true);
    }

    /**
     * 读取并规范化单个产品的材料模型数据（牌号、规格、资料版本、研发关联）。
     *
     * @return array{
     *   family: string,
     *   language: string,
     *   research_ids: int[],
     *   specs: array<int,array<string,mixed>>,
     *   grades: array<int,array<string,mixed>>,
     *   documents: array<int,array<string,mixed>>
     * }
     */
    public static function get_details(int $post_id): array
    {
        $raw = get_post_meta($post_id, self::META, true);
        if (!is_array($raw)) {
            $raw = [];
        }

        $specs = [];
        foreach ((array) ($raw['specs'] ?? []) as $spec) {
            if (!is_array($spec) || empty($spec['key']) || empty($spec['label'])) {
                continue;
            }
            $specs[] = [
                'key'       => (string) $spec['key'],
                'label'     => (string) $spec['label'],
                'unit'      => (string) ($spec['unit'] ?? ''),
                'kind'      => (string) ($spec['kind'] ?? 'text'),
                'dimension' => (string) ($spec['dimension'] ?? 'general'),
                'order'     => (int) ($spec['order'] ?? 0),
            ];
        }
        usort($specs, static function (array $a, array $b): int {
            $cmp = $a['order'] <=> $b['order'];
            return $cmp !== 0 ? $cmp : strcmp($a['key'], $b['key']);
        });

        $grades = [];
        foreach ((array) ($raw['grades'] ?? []) as $grade) {
            if (!is_array($grade) || empty($grade['key']) || empty($grade['name'])) {
                continue;
            }
            $values = is_array($grade['values'] ?? null) ? $grade['values'] : [];
            $grades[] = [
                'key'    => (string) $grade['key'],
                'name'   => (string) $grade['name'],
                'values' => $values,
            ];
        }

        $documents = [];
        foreach ((array) ($raw['documents'] ?? []) as $doc) {
            if (!is_array($doc) || empty($doc['file_key'])) {
                continue;
            }
            $att_id = (int) ($doc['attachment_id'] ?? 0);
            $att = $att_id > 0 ? get_post($att_id) : null;
            $file_path = $att_id > 0 ? (string) get_attached_file($att_id) : '';
            $is_private_lead = $att && $att->post_parent && get_post_type($att->post_parent) === 'hg_lead';
            $available = $att && $att->post_type === 'attachment' && !$is_private_lead
                && $file_path !== '' && is_readable($file_path);
            $url = $available ? (string) wp_get_attachment_url($att_id) : '';
            $bytes = isset($doc['bytes']) ? (int) $doc['bytes'] : ($available ? (int) filesize($file_path) : 0);
            $title = $att && $att->post_title !== '' ? $att->post_title : (string) ($doc['file_name'] ?? $doc['file_key']);

            $documents[] = [
                'file_key'       => (string) $doc['file_key'],
                'title'          => $title,
                'version'        => (string) ($doc['version'] ?? 'v1'),
                'attachment_id'  => $att_id,
                'file_name'      => (string) ($doc['file_name'] ?? ''),
                'mime'           => (string) ($doc['mime'] ?? ''),
                'mime_label'     => self::mime_label((string) ($doc['mime'] ?? ''), (string) ($doc['file_name'] ?? '')),
                'bytes'          => $bytes,
                'size_label'     => self::format_bytes($bytes),
                'sha256'         => (string) ($doc['sha256'] ?? ''),
                'language'       => (string) ($doc['language'] ?? 'zh'),
                'language_label' => self::language_label((string) ($doc['language'] ?? 'zh')),
                'source'         => (string) ($doc['source'] ?? ''),
                'license'        => (string) ($doc['license'] ?? ''),
                'visibility'     => (string) ($doc['visibility'] ?? 'public'),
                'available'      => $available,
                'url'            => $url,
            ];
        }

        $research_ids = array_values(array_unique(array_filter(
            array_map('intval', (array) ($raw['research_ids'] ?? [])),
            static fn (int $id): bool => $id > 0
        )));

        return [
            'family'       => (string) ($raw['family'] ?? ''),
            'language'     => (string) ($raw['language'] ?? 'zh'),
            'research_ids' => $research_ids,
            'specs'        => $specs,
            'grades'       => $grades,
            'documents'    => $documents,
        ];
    }

    /**
     * 格式化数值，严格保留 0 为 "0"。
     */
    public static function format_number(int|float $value): string
    {
        if ((float) $value == 0.0) {
            return '0';
        }
        if (is_int($value) || floor((float) $value) == (float) $value) {
            return (string) (int) $value;
        }
        return rtrim(rtrim(sprintf('%.6F', (float) $value), '0'), '.');
    }

    /**
     * 格式化牌号指标值：严格区分 0（有效值）与 null/缺失（暂无数据）。
     *
     * @return array{display: string, is_missing: bool, is_zero: bool}
     */
    public static function format_value(array $spec, mixed $value, bool $include_unit = true): array
    {
        if ($value === null) {
            return ['display' => '暂无数据', 'is_missing' => true, 'is_zero' => false];
        }
        $kind = (string) ($spec['kind'] ?? 'text');
        $unit = trim((string) ($spec['unit'] ?? ''));
        $unit_suffix = ($include_unit && $unit !== '') ? ($unit === '%' ? '%' : ' ' . $unit) : '';

        if ($kind === 'number') {
            if (!is_int($value) && !is_float($value) && !is_numeric($value)) {
                return ['display' => '暂无数据', 'is_missing' => true, 'is_zero' => false];
            }
            $num = (float) $value;
            $is_zero = ($num == 0.0);
            return [
                'display'    => self::format_number($num) . $unit_suffix,
                'is_missing' => false,
                'is_zero'    => $is_zero,
            ];
        }

        if ($kind === 'range') {
            if (!is_array($value) || !isset($value['min'], $value['max'])) {
                return ['display' => '暂无数据', 'is_missing' => true, 'is_zero' => false];
            }
            $min = (float) $value['min'];
            $max = (float) $value['max'];
            $is_zero = ($min == 0.0 || $max == 0.0);
            return [
                'display'    => self::format_number($min) . '–' . self::format_number($max) . $unit_suffix,
                'is_missing' => false,
                'is_zero'    => $is_zero,
            ];
        }

        $str = is_scalar($value) ? trim((string) $value) : '';
        if ($str === '') {
            return ['display' => '暂无数据', 'is_missing' => true, 'is_zero' => false];
        }
        return [
            'display'    => $str . $unit_suffix,
            'is_missing' => false,
            'is_zero'    => ($str === '0'),
        ];
    }

    /**
     * 获取与某产品关联的已发布应用条目（按稳定 ID 排序）。
     *
     * @return \WP_Post[]
     */
    public static function get_product_applications(int $product_id): array
    {
        if (!post_type_exists('hg_application')) {
            return [];
        }
        $app_args = [
            'post_type'        => 'hg_application',
            'post_status'      => 'publish',
            'posts_per_page'   => -1,
            'orderby'          => ['menu_order' => 'ASC', 'ID' => 'ASC'],
            'suppress_filters' => false,
        ];
        if (I18n::is_active()) {
            $app_args['lang'] = I18n::get_post_lang($product_id);
        }
        $apps = get_posts($app_args);
        $matched = [];
        foreach ($apps as $app) {
            $raw = (string) get_post_meta($app->ID, 'product_ids', true);
            if ($raw === '') {
                continue;
            }
            $ids = array_map('intval', array_filter(array_map('trim', explode(',', $raw)), 'ctype_digit'));
            if (in_array($product_id, $ids, true)) {
                $matched[] = $app;
            }
        }
        return $matched;
    }

    /**
     * 获取某应用关联的已发布产品 ID 列表。
     *
     * @return int[]
     */
    public static function get_application_product_ids(int $app_id): array
    {
        $raw = (string) get_post_meta($app_id, 'product_ids', true);
        if ($raw === '') {
            return [];
        }
        return array_values(array_unique(array_map(
            'intval',
            array_filter(array_map('trim', explode(',', $raw)), 'ctype_digit')
        )));
    }

    /**
     * 获取产品关联的已发布研发专题。
     *
     * @return \WP_Post[]
     */
    public static function get_product_research(int $product_id, ?array $details = null): array
    {
        if (!post_type_exists('hg_research')) {
            return [];
        }
        $details = $details ?? self::get_details($product_id);
        if (empty($details['research_ids'])) {
            return [];
        }
        return get_posts([
            'post_type'      => 'hg_research',
            'post_status'    => 'publish',
            'post__in'       => $details['research_ids'],
            'posts_per_page' => count($details['research_ids']),
            'orderby'        => 'post__in',
        ]);
    }

    /**
     * 提取材料行上展示的最多 $limit 条有依据的规格摘要（严格保留 0 值，跳过 null）。
     *
     * @return array<int,array{label: string, value: string}>
     */
    public static function summary_specs(int $product_id, int $limit = 2, ?array $details = null): array
    {
        $details = $details ?? self::get_details($product_id);
        $summary = [];
        foreach ($details['specs'] as $spec) {
            $key = $spec['key'];
            foreach ($details['grades'] as $grade) {
                if (!array_key_exists($key, $grade['values'])) {
                    continue;
                }
                $fmt = self::format_value($spec, $grade['values'][$key], true);
                if (!$fmt['is_missing']) {
                    $summary[] = [
                        'label' => $spec['label'],
                        'value' => $fmt['display'],
                    ];
                    break;
                }
            }
            if (count($summary) >= $limit) {
                break;
            }
        }
        return $summary;
    }

    public static function format_bytes(int $bytes): string
    {
        if ($bytes < 1024) {
            return $bytes . ' B';
        }
        if ($bytes < 1024 * 1024) {
            return round($bytes / 1024, 1) . ' KB';
        }
        return round($bytes / (1024 * 1024), 2) . ' MB';
    }

    public static function language_label(string $lang): string
    {
        return match (strtolower(trim($lang))) {
            'zh', 'zh-cn', 'zh_cn' => '中文',
            'en', 'en-us', 'en_us' => 'English',
            default => strtoupper($lang !== '' ? $lang : 'ZH'),
        };
    }

    public static function mime_label(string $mime, string $file_name = ''): string
    {
        if ($mime === 'application/pdf' || str_ends_with(strtolower($file_name), '.pdf')) {
            return 'PDF';
        }
        if (str_contains($mime, 'wordprocessingml') || str_ends_with(strtolower($file_name), '.docx')) {
            return 'DOCX';
        }
        if (str_contains($mime, 'spreadsheet') || str_ends_with(strtolower($file_name), '.xlsx')) {
            return 'XLSX';
        }
        $ext = pathinfo($file_name, PATHINFO_EXTENSION);
        return $ext !== '' ? strtoupper($ext) : '文件';
    }

    /**
     * 校验返回产品查找列表的相对路径，防止开放重定向。
     */
    public static function sanitize_return_url(string $raw): string
    {
        $raw = trim($raw);
        if ($raw === '') {
            return '';
        }
        $parsed = wp_parse_url($raw);
        if (!is_array($parsed) || !empty($parsed['scheme']) || !empty($parsed['host'])) {
            return '';
        }
        $path = (string) ($parsed['path'] ?? '');
        if (!str_starts_with($path, '/products') && !str_starts_with($path, '/en/products')) {
            return '';
        }
        $query = isset($parsed['query']) ? '?' . $parsed['query'] : '';
        return home_url($path . $query);
    }

    /**
     * 服务端产品查找查询引擎（无 JS 独立可用，稳定 ID 次序，支持按材料/按应用双入口与规格筛选）。
     *
     * @param array<string,mixed> $raw_params
     * @return array<string,mixed>
     */
    public static function query_catalog(array $raw_params = []): array
    {
        $view = isset($raw_params['view']) ? sanitize_key((string) $raw_params['view']) : 'material';
        if (!in_array($view, ['material', 'application'], true)) {
            $view = 'material';
        }

        $normalize_slugs = static function (mixed $val): array {
            if (is_array($val)) {
                $arr = $val;
            } elseif (is_string($val) && $val !== '') {
                $arr = explode(',', $val);
            } else {
                $arr = [];
            }
            return array_values(array_unique(array_filter(array_map('sanitize_title', $arr))));
        };

        $cats = $normalize_slugs($raw_params['cat'] ?? []);
        $industries = $normalize_slugs($raw_params['industry'] ?? []);
        $app_id = isset($raw_params['app']) ? absint($raw_params['app']) : 0;
        $spec_key = isset($raw_params['spec_key']) ? preg_replace('/[^a-zA-Z0-9_-]/', '', (string) $raw_params['spec_key']) : '';
        $spec_min_raw = isset($raw_params['spec_min']) ? trim((string) $raw_params['spec_min']) : '';
        $spec_max_raw = isset($raw_params['spec_max']) ? trim((string) $raw_params['spec_max']) : '';
        $spec_min = ($spec_min_raw !== '' && is_numeric($spec_min_raw)) ? (float) $spec_min_raw : null;
        $spec_max = ($spec_max_raw !== '' && is_numeric($spec_max_raw)) ? (float) $spec_max_raw : null;
        $q = isset($raw_params['q']) ? trim(sanitize_text_field((string) $raw_params['q'])) : '';
        $paged = max(1, isset($raw_params['paged']) ? absint($raw_params['paged']) : 1);
        $per_page = max(1, isset($raw_params['per_page']) ? absint($raw_params['per_page']) : 12);

        // 取出全部已发布产品（当前语言范围，稳定排序：menu_order ASC, ID ASC）以构造完整分面与精确规格过滤。
        $prod_args = [
            'post_type'        => 'hg_product',
            'post_status'      => 'publish',
            'posts_per_page'   => -1,
            'orderby'          => ['menu_order' => 'ASC', 'ID' => 'ASC'],
            'suppress_filters' => false,
        ];
        if (I18n::is_active()) {
            $prod_args['lang'] = I18n::current_lang();
        }
        $all_posts = get_posts($prod_args);

        // 应用列表与产品关联映射
        $app_query_args = [
            'post_type'        => 'hg_application',
            'post_status'      => 'publish',
            'posts_per_page'   => -1,
            'orderby'          => ['menu_order' => 'ASC', 'ID' => 'ASC'],
            'suppress_filters' => false,
        ];
        if (I18n::is_active()) {
            $app_query_args['lang'] = I18n::current_lang();
        }
        $all_apps = post_type_exists('hg_application') ? get_posts($app_query_args) : [];

        $apps_by_product = [];
        $app_product_map = [];
        foreach ($all_apps as $app_post) {
            $pids = self::get_application_product_ids($app_post->ID);
            $app_product_map[$app_post->ID] = $pids;
            foreach ($pids as $pid) {
                $apps_by_product[$pid][] = $app_post;
            }
        }

        // 收集所有可用规格分面
        $spec_facets = [];
        $enriched = [];
        foreach ($all_posts as $post) {
            $details = self::get_details($post->ID);
            foreach ($details['specs'] as $sp) {
                if (!isset($spec_facets[$sp['key']])) {
                    $spec_facets[$sp['key']] = [
                        'key'   => $sp['key'],
                        'label' => $sp['label'],
                        'unit'  => $sp['unit'],
                        'kind'  => $sp['kind'],
                    ];
                }
            }
            $post_cats = wp_get_post_terms($post->ID, 'hg_product_cat');
            $post_inds = wp_get_post_terms($post->ID, 'hg_industry');
            $enriched[] = [
                'post'          => $post,
                'details'       => $details,
                'applications'  => $apps_by_product[$post->ID] ?? [],
                'summary_specs' => self::summary_specs($post->ID, 2, $details),
                'categories'    => is_wp_error($post_cats) ? [] : $post_cats,
                'industries'    => is_wp_error($post_inds) ? [] : $post_inds,
                'doc_count'     => count($details['documents']),
                'grade_names'   => array_map(static fn (array $g): string => $g['name'], $details['grades']),
            ];
        }

        // 执行组合过滤
        $filtered = [];
        foreach ($enriched as $item) {
            $post = $item['post'];
            $details = $item['details'];

            if ($cats !== []) {
                $item_cat_slugs = array_map(static fn ($t) => $t->slug, $item['categories']);
                if (array_intersect($cats, $item_cat_slugs) === []) {
                    continue;
                }
            }

            if ($industries !== []) {
                $item_ind_slugs = array_map(static fn ($t) => $t->slug, $item['industries']);
                // 也检查关联应用所属的行业
                foreach ($item['applications'] as $app_post) {
                    $app_inds = wp_get_post_terms($app_post->ID, 'hg_industry');
                    if (!is_wp_error($app_inds)) {
                        foreach ($app_inds as $t) {
                            $item_ind_slugs[] = $t->slug;
                        }
                    }
                }
                if (array_intersect($industries, array_unique($item_ind_slugs)) === []) {
                    continue;
                }
            }

            if ($app_id > 0) {
                $allowed_pids = $app_product_map[$app_id] ?? [];
                if (!in_array($post->ID, $allowed_pids, true)) {
                    continue;
                }
            }

            if ($q !== '') {
                $haystack = implode(' ', array_merge(
                    [$post->post_title, $post->post_excerpt, wp_strip_all_tags($post->post_content), $details['family']],
                    $item['grade_names']
                ));
                if (mb_stripos($haystack, $q) === false) {
                    continue;
                }
            }

            if ($spec_key !== '' && ($spec_min !== null || $spec_max !== null)) {
                if (!self::matches_numeric_spec($details, $spec_key, $spec_min, $spec_max)) {
                    continue;
                }
            }

            $filtered[] = $item;
        }

        $total = count($filtered);
        $max_pages = max(1, (int) ceil($total / $per_page));
        if ($paged > $max_pages) {
            $paged = $max_pages;
        }
        $paged_items = array_slice($filtered, ($paged - 1) * $per_page, $per_page);

        $base_path = '/products/';
        $build_url = static function (array $overrides) use ($base_path, $view, $cats, $industries, $app_id, $spec_key, $spec_min_raw, $spec_max_raw, $q): string {
            $state = [
                'view'     => $view,
                'cat'      => $cats,
                'industry' => $industries,
                'app'      => $app_id,
                'spec_key' => $spec_key,
                'spec_min' => $spec_min_raw,
                'spec_max' => $spec_max_raw,
                'q'        => $q,
            ];
            foreach ($overrides as $k => $v) {
                $state[$k] = $v;
            }
            $query = [];
            if (($state['view'] ?? 'material') === 'application') {
                $query['view'] = 'application';
            }
            if (!empty($state['cat'])) {
                $query['cat'] = array_values((array) $state['cat']);
            }
            if (!empty($state['industry'])) {
                $query['industry'] = array_values((array) $state['industry']);
            }
            if (!empty($state['app'])) {
                $query['app'] = (int) $state['app'];
            }
            if (!empty($state['spec_key']) && (($state['spec_min'] ?? '') !== '' || ($state['spec_max'] ?? '') !== '')) {
                $query['spec_key'] = $state['spec_key'];
                if (($state['spec_min'] ?? '') !== '') {
                    $query['spec_min'] = $state['spec_min'];
                }
                if (($state['spec_max'] ?? '') !== '') {
                    $query['spec_max'] = $state['spec_max'];
                }
            }
            if (!empty($state['q'])) {
                $query['q'] = $state['q'];
            }
            if (!empty($state['paged']) && (int) $state['paged'] > 1) {
                $query['paged'] = (int) $state['paged'];
            }
            $qs = http_build_query($query);
            return $base_path . ($qs !== '' ? '?' . $qs : '');
        };

        $cat_terms = get_terms(['taxonomy' => 'hg_product_cat', 'hide_empty' => false]);
        $cat_terms = is_wp_error($cat_terms) ? [] : $cat_terms;
        $cat_name_map = [];
        foreach ($cat_terms as $t) {
            $cat_name_map[$t->slug] = $t->name;
        }

        $ind_terms = get_terms(['taxonomy' => 'hg_industry', 'hide_empty' => false]);
        $ind_terms = is_wp_error($ind_terms) ? [] : $ind_terms;
        $ind_name_map = [];
        foreach ($ind_terms as $t) {
            $ind_name_map[$t->slug] = $t->name;
        }

        $app_name_map = [];
        foreach ($all_apps as $a) {
            $app_name_map[$a->ID] = $a->post_title;
        }

        // 构造已选条件 chips（可逐项取消）
        $active_filters = [];
        foreach ($cats as $slug) {
            $remaining = array_values(array_diff($cats, [$slug]));
            $active_filters[] = [
                'label'      => '类别：' . ($cat_name_map[$slug] ?? $slug),
                'remove_url' => home_url($build_url(['cat' => $remaining, 'paged' => 1])),
            ];
        }
        foreach ($industries as $slug) {
            $remaining = array_values(array_diff($industries, [$slug]));
            $active_filters[] = [
                'label'      => '行业：' . ($ind_name_map[$slug] ?? $slug),
                'remove_url' => home_url($build_url(['industry' => $remaining, 'paged' => 1])),
            ];
        }
        if ($app_id > 0) {
            $active_filters[] = [
                'label'      => '应用：' . ($app_name_map[$app_id] ?? ('#' . $app_id)),
                'remove_url' => home_url($build_url(['app' => 0, 'paged' => 1])),
            ];
        }
        if ($spec_key !== '' && ($spec_min !== null || $spec_max !== null)) {
            $sp_label = $spec_facets[$spec_key]['label'] ?? $spec_key;
            $sp_unit = $spec_facets[$spec_key]['unit'] ?? '';
            $range_txt = ($spec_min !== null ? self::format_number($spec_min) : '不限')
                . '–'
                . ($spec_max !== null ? self::format_number($spec_max) : '不限')
                . ($sp_unit !== '' ? ' ' . $sp_unit : '');
            $active_filters[] = [
                'label'      => '规格：' . $sp_label . ' ' . $range_txt,
                'remove_url' => home_url($build_url(['spec_key' => '', 'spec_min' => '', 'spec_max' => '', 'paged' => 1])),
            ];
        }
        if ($q !== '') {
            $active_filters[] = [
                'label'      => '关键词：' . $q,
                'remove_url' => home_url($build_url(['q' => '', 'paged' => 1])),
            ];
        }

        $current_relative = $build_url(['paged' => $paged]);

        return [
            'items'            => $paged_items,
            'total'            => $total,
            'paged'            => $paged,
            'per_page'         => $per_page,
            'max_pages'        => $max_pages,
            'params'           => [
                'view'     => $view,
                'cat'      => $cats,
                'industry' => $industries,
                'app'      => $app_id,
                'spec_key' => $spec_key,
                'spec_min' => $spec_min_raw,
                'spec_max' => $spec_max_raw,
                'q'        => $q,
            ],
            'facets'           => [
                'categories'   => $cat_terms,
                'industries'   => $ind_terms,
                'applications' => $all_apps,
                'app_counts'   => array_map('count', $app_product_map),
                'specs'        => array_values($spec_facets),
            ],
            'active_filters'   => $active_filters,
            'current_relative' => $current_relative,
            'current_url'      => home_url($current_relative),
            'reset_url'        => home_url($view === 'application' ? '/products/?view=application' : '/products/'),
            'build_url'        => $build_url,
        ];
    }

    /**
     * 检查产品任一牌号在指定规格键上是否满足数值区间（严格区分 0 与 null：null 不匹配，0 正常参与比较）。
     */
    private static function matches_numeric_spec(array $details, string $spec_key, ?float $min, ?float $max): bool
    {
        $spec_map = [];
        foreach ($details['specs'] as $sp) {
            $spec_map[$sp['key']] = $sp;
        }
        if (!isset($spec_map[$spec_key])) {
            return false;
        }
        $kind = $spec_map[$spec_key]['kind'];
        foreach ($details['grades'] as $grade) {
            if (!array_key_exists($spec_key, $grade['values'])) {
                continue;
            }
            $val = $grade['values'][$spec_key];
            if ($val === null) {
                continue;
            }
            if ($kind === 'number' && (is_int($val) || is_float($val) || is_numeric($val))) {
                $num = (float) $val;
                if (($min === null || $num >= $min) && ($max === null || $num <= $max)) {
                    return true;
                }
            } elseif ($kind === 'range' && is_array($val) && isset($val['min'], $val['max'])) {
                $v_min = (float) $val['min'];
                $v_max = (float) $val['max'];
                if (($min === null || $v_max >= $min) && ($max === null || $v_min <= $max)) {
                    return true;
                }
            }
        }
        return false;
    }
}
