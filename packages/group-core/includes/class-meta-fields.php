<?php
namespace GroupCore;

defined('ABSPATH') || exit;

/**
 * 结构化字段登记（06 的关键字段子集；完整字段随 T03–T05 各卡补齐）。
 * 原则：价格与联系方式类字段不进公开 REST；线索字段全部私有。
 */
final class MetaFields
{
    /** @var array<string,array<string,array<string,mixed>>> 类型 => 字段 => 参数 */
    private const FIELDS = [
        'hg_product' => [
            'cas'          => ['type' => 'string'],
            'purity'       => ['type' => 'string'],
            'packaging'    => ['type' => 'string'],
            'moq'          => ['type' => 'string'],
            'origin'       => ['type' => 'string'],
            'standards'    => ['type' => 'string'],
            'hazard_class' => ['type' => 'string'],
            'aliases'      => ['type' => 'string'],
            'source_id'    => ['type' => 'string'],
            'content_version' => ['type' => 'integer'],
        ],
        'hg_disclosure' => [
            'document_no'       => ['type' => 'string'],
            'issuer'            => ['type' => 'string'],
            'publish_date'      => ['type' => 'string'],
            'effective_date'    => ['type' => 'string'],
            'expiry_date'       => ['type' => 'string'],
            'notice_kind'       => ['type' => 'string'],
            'related_notice_id' => ['type' => 'integer'],
            'attachment_ids'    => ['type' => 'string'],
            'source_id'         => ['type' => 'string'],
        ],
        'hg_job' => [
            'work_location' => ['type' => 'string'],
            'headcount'     => ['type' => 'integer'],
            'expiry_date'   => ['type' => 'string'],
            'source_id'     => ['type' => 'string'],
        ],
        'hg_unit' => [
            'url'            => ['type' => 'string'],
            'region'         => ['type' => 'string'],
            'relation_type'  => ['type' => 'string'],
            'parent_unit'    => ['type' => 'string'],
            'business_scope' => ['type' => 'string'],
            'status_note'    => ['type' => 'string'],
            'source_id'      => ['type' => 'string'],
        ],
        'hg_application' => [
            'product_ids'   => ['type' => 'string'],
            'chain_name'    => ['type' => 'string'],
            'chain_order'   => ['type' => 'integer'],
            'chain_stage'   => ['type' => 'string'],
            'source_id'     => ['type' => 'string'],
        ],
        'hg_research' => [
            'stage'         => ['type' => 'string'],
            'period'        => ['type' => 'string'],
            'product_ids'   => ['type' => 'string'],
            'process_order' => ['type' => 'integer'],
            'source_id'     => ['type' => 'string'],
        ],
        'hg_news' => [
            'media_kind'        => ['type' => 'string'],
            'issue_no'          => ['type' => 'string'],
            'pdf_attachment_id' => ['type' => 'integer'],
            'video_url'         => ['type' => 'string'],
            'external_url'      => ['type' => 'string'],
            'source_id'         => ['type' => 'string'],
        ],
        'hg_responsibility' => [
            'topic_type'           => ['type' => 'string'],
            'report_year'          => ['type' => 'string'],
            'report_attachment_id' => ['type' => 'integer'],
            'source_id'            => ['type' => 'string'],
        ],
        'hg_price' => [
            // 人工报价（M08）：产品 + 牌号 + 十进制金额 + 币种 + 单位 + 左闭右开有效期 [valid_from, valid_to)；历史由多条 hg_price 记录构成。
            'product_id'    => ['type' => 'integer'],
            'grade_key'     => ['type' => 'string'],
            'quote'         => ['type' => 'string'],
            'currency'      => ['type' => 'string'],
            'unit'          => ['type' => 'string'],
            'valid_from'    => ['type' => 'string'],
            'valid_to'      => ['type' => 'string'],
            'note'          => ['type' => 'string'],
        ],
        'hg_procurement' => [
            'document_no'       => ['type' => 'string'],
            'issuer'            => ['type' => 'string'],
            'publish_date'      => ['type' => 'string'],
            'expiry_date'       => ['type' => 'string'],
            'notice_kind'       => ['type' => 'string'],
            'related_notice_id' => ['type' => 'integer'],
            'attachment_ids'    => ['type' => 'string'],
            'source_id'         => ['type' => 'string'],
        ],
        'hg_lead' => [
            // 线索私密字段：show_in_rest=false，加密存储与保留期策略在 T05 落地。
            'contact_name'  => ['type' => 'string', 'private' => true],
            'contact_info'  => ['type' => 'string', 'private' => true],
            'lead_status'   => ['type' => 'string', 'private' => true],
            'source_page'   => ['type' => 'string', 'private' => true],
            'message'       => ['type' => 'string', 'private' => true],
            'idem_key'      => ['type' => 'string', 'private' => true],
            'consent_text'  => ['type' => 'string', 'private' => true],
            'product_id'    => ['type' => 'integer', 'private' => true],
            'job_id'        => ['type' => 'integer', 'private' => true],
            'attachment_id' => ['type' => 'integer', 'private' => true],
        ],
    ];

    public static function register(): void
    {
        // 全景页字段（M13）：挂在 page 上；停用 M13 时数据保留在数据库，重新启用后立即恢复。
        register_post_meta('page', 'panorama_image', [
            'type' => 'string', 'single' => true, 'show_in_rest' => true,
            'sanitize_callback' => 'sanitize_text_field',
            'auth_callback' => [self::class, 'can_edit'],
        ]);
        register_post_meta('page', 'panorama_scenes', [
            'type' => 'string', 'single' => true, 'show_in_rest' => true,
            'sanitize_callback' => [Panorama::class, 'sanitize_scenes_meta'],
            'auth_callback' => [self::class, 'can_edit'],
        ]);
        register_post_meta('page', 'panorama_floorplan', [
            'type' => 'string', 'single' => true, 'show_in_rest' => true,
            'sanitize_callback' => 'sanitize_text_field',
            'auth_callback' => [self::class, 'can_edit'],
        ]);

        foreach (self::FIELDS as $type => $fields) {
            if (!post_type_exists($type)) {
                continue;
            }
            foreach ($fields as $key => $args) {
                register_post_meta($type, $key, [
                    'type' => $args['type'],
                    'single' => true,
                    'show_in_rest' => empty($args['private']) && $type !== 'hg_price',
                    'revisions_enabled' => post_type_supports($type, 'revisions'),
                    'sanitize_callback' => $args['type'] === 'integer' ? 'absint' : 'sanitize_text_field',
                    'auth_callback' => $type === 'hg_lead'
                        ? static fn (): bool => current_user_can('manage_options')
                        : [self::class, 'can_edit'],
                ]);
            }
        }
    }

    /**
     * 返回指定内容类型已登记的公开受管字段定义（不含私密字段与系统内部字段）。
     *
     * @return array<string,array<string,mixed>>
     */
    public static function managed_fields(string $type): array
    {
        $fields = self::FIELDS[$type] ?? [];
        $result = [];
        foreach ($fields as $key => $args) {
            if (!empty($args['private']) || in_array($key, ['source_id', 'content_version'], true)) {
                continue;
            }
            $result[$key] = $args;
        }
        return $result;
    }

    public static function can_edit(bool $allowed, string $key, int $post_id, int $user_id): bool
    {
        return user_can($user_id, 'edit_post', $post_id);
    }
}
