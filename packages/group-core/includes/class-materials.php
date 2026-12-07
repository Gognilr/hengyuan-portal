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
}
