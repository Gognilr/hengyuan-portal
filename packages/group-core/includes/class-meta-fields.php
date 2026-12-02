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
            'document_no'   => ['type' => 'string'],
            'publish_date'  => ['type' => 'string'],
            'effective_date' => ['type' => 'string'],
            'expiry_date'   => ['type' => 'string'],
            'source_id'     => ['type' => 'string'],
        ],
        'hg_job' => [
            'work_location' => ['type' => 'string'],
            'headcount'     => ['type' => 'integer'],
            'expiry_date'   => ['type' => 'string'],
            'source_id'     => ['type' => 'string'],
        ],
        'hg_unit' => [
            'url'           => ['type' => 'string'],
            'region'        => ['type' => 'string'],
            'source_id'     => ['type' => 'string'],
        ],
        'hg_application' => [
            'product_ids'   => ['type' => 'string'],
            'source_id'     => ['type' => 'string'],
        ],
        'hg_research' => [
            'stage'         => ['type' => 'string'],
            'period'        => ['type' => 'string'],
            'source_id'     => ['type' => 'string'],
        ],
        'hg_price' => [
            // 人工报价（已定）：报价 + 单位 + 有效期；历史由多条 hg_price 记录构成。
            'product_id'    => ['type' => 'integer'],
            'quote'         => ['type' => 'string'],
            'unit'          => ['type' => 'string'],
            'valid_from'    => ['type' => 'string'],
            'valid_to'      => ['type' => 'string'],
            'note'          => ['type' => 'string'],
        ],
        'hg_procurement' => [
            'document_no'   => ['type' => 'string'],
            'publish_date'  => ['type' => 'string'],
            'expiry_date'   => ['type' => 'string'],
            'source_id'     => ['type' => 'string'],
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
        // 全景页字段（M13）：挂在 page 上。
        register_post_meta('page', 'panorama_image', [
            'type' => 'string', 'single' => true, 'show_in_rest' => true,
            'sanitize_callback' => 'sanitize_text_field',
            'auth_callback' => static fn (): bool => current_user_can('edit_posts'),
        ]);

        foreach (self::FIELDS as $type => $fields) {
            if (!post_type_exists($type)) {
                continue;
            }
            foreach ($fields as $key => $args) {
                register_post_meta($type, $key, [
                    'type' => $args['type'],
                    'single' => true,
                    'show_in_rest' => empty($args['private']),
                    'sanitize_callback' => $args['type'] === 'integer' ? 'absint' : 'sanitize_text_field',
                    'auth_callback' => static fn (): bool => current_user_can('edit_posts'),
                ]);
            }
        }
    }
}
