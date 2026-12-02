<?php
namespace GroupCore;

defined('ABSPATH') || exit;

/**
 * 共享内容类型与分类（06 内容设计的代码落点）。
 * 内容类型仅在其所属模块启用时注册；字段细节见 class-meta-fields.php 与 06。
 * 全部类型默认关闭公开 REST 暴露面之外的写入，线索（lead）完全非公开。
 */
final class PostTypes
{
    /** 内容类型 => [所属模块, 标签, 是否公开, 菜单图标] */
    private const TYPES = [
        'hg_product'      => ['M03', '产品', true, 'dashicons-products'],
        'hg_news'         => ['M02', '新闻', true, 'dashicons-megaphone'],
        'hg_application'  => ['M04', '应用案例', true, 'dashicons-portfolio'],
        'hg_research'     => ['M05', '研发项目', true, 'dashicons-lightbulb'],
        'hg_disclosure'   => ['M09', '公示披露', true, 'dashicons-media-document'],
        'hg_procurement'  => ['M07', '招采公告', true, 'dashicons-clipboard'],
        'hg_responsibility' => ['M10', '社会责任', true, 'dashicons-heart'],
        'hg_job'          => ['M12', '招聘岗位', true, 'dashicons-groups'],
        'hg_lead'         => ['M11', '服务线索', false, 'dashicons-email-alt'],
        'hg_price'        => ['M08', '价格报价', false, 'dashicons-tag'],
        'hg_unit'         => ['M06', '产业单位', true, 'dashicons-building'],
    ];

    /** 分类法 => [挂接类型, 标签] */
    private const TAXONOMIES = [
        'hg_product_cat'    => [['hg_product'], '产品分类'],
        'hg_industry'       => [['hg_application', 'hg_product'], '应用行业'],
        'hg_disclosure_cat' => [['hg_disclosure'], '披露分类'],
        'hg_news_cat'       => [['hg_news'], '新闻分类'],
    ];

    public static function register(): void
    {
        // 媒体分类（M14 资料下载）：给附件打分类，下载页按此聚合。
        register_taxonomy('hg_media_cat', ['attachment'], [
            'labels' => ['name' => '媒体分类', 'singular_name' => '媒体分类'],
            'public' => false,
            'show_ui' => true,
            'show_admin_column' => true,
            'hierarchical' => true,
            'show_in_rest' => false,
        ]);

        foreach (self::TYPES as $type => [$module, $label, $public, $icon]) {
            if (!ModuleRegistry::is_enabled($module)) {
                continue;
            }
            register_post_type($type, [
                'labels' => [
                    'name'          => $label,
                    'singular_name' => $label,
                ],
                'public'       => $public,
                // 线索只允许后台处理：不可公开查询、无前端归档、不进站点搜索与 sitemap（06/07）。
                'publicly_queryable' => $public,
                'show_ui'      => true,
                'show_in_rest' => $public,
                'menu_icon'    => $icon,
                'supports'     => ['title', 'editor', 'thumbnail', 'excerpt', 'custom-fields', 'revisions'],
                'has_archive'  => $public,
                'rewrite'      => $public ? ['slug' => str_replace('hg_', '', $type)] : false,
                'capability_type' => [$type, $type . 's'],
                'map_meta_cap' => true,
            ]);
        }

        foreach (self::TAXONOMIES as $tax => [$types, $label]) {
            $active = array_values(array_filter($types, static fn ($t) => post_type_exists($t)));
            if ($active === []) {
                continue;
            }
            register_taxonomy($tax, $active, [
                'labels' => ['name' => $label, 'singular_name' => $label],
                'public' => true,
                'hierarchical' => true,
                'show_in_rest' => true,
                'rewrite' => ['slug' => str_replace('hg_', '', $tax)],
            ]);
        }
    }
}
