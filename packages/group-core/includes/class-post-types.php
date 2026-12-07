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
    /** 内容类型 => [所属模块, 标签, 是否公开, 菜单图标, 公开路由前缀（见 docs/02）] */
    private const TYPES = [
        'hg_product'        => ['M03', '产品', true, 'dashicons-products', 'products'],
        'hg_news'           => ['M02', '新闻', true, 'dashicons-megaphone', 'news'],
        'hg_application'    => ['M04', '应用案例', true, 'dashicons-portfolio', 'applications'],
        'hg_research'       => ['M05', '研发项目', true, 'dashicons-lightbulb', 'research'],
        'hg_disclosure'     => ['M09', '公示披露', true, 'dashicons-media-document', 'notices'],
        'hg_procurement'    => ['M07', '招采公告', true, 'dashicons-clipboard', 'procurement'],
        'hg_responsibility' => ['M10', '社会责任', true, 'dashicons-heart', 'responsibility'],
        'hg_job'            => ['M12', '招聘岗位', true, 'dashicons-groups', 'careers'],
        'hg_lead'           => ['M11', '服务线索', false, 'dashicons-email-alt', null],
        'hg_price'          => ['M08', '价格报价', false, 'dashicons-tag', null],
        'hg_unit'           => ['M06', '产业单位', true, 'dashicons-building', 'industries'],
    ];

    /** 分类法 => [挂接类型, 标签] */
    private const TAXONOMIES = [
        'hg_product_cat'    => [['hg_product'], '产品分类'],
        'hg_industry'       => [['hg_application', 'hg_product'], '应用行业'],
        'hg_disclosure_cat' => [['hg_disclosure'], '披露分类'],
        'hg_news_cat'       => [['hg_news'], '新闻分类'],
    ];

    public static function names(): array
    {
        return array_keys(self::TYPES);
    }

    public static function public_slug(string $type): ?string
    {
        $definition = self::TYPES[$type] ?? null;
        if ($definition === null || !$definition[2]) {
            return null;
        }
        return $definition[4];
    }

    public static function term_caps(): array
    {
        return array_map(static fn (array $definition): array => $definition[0], self::TAXONOMIES);
    }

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

        foreach (self::TYPES as $type => [$module, $label, $public, $icon, $slug]) {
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
                'supports'     => $type === 'hg_lead'
                    ? ['title']
                    : ['title', 'editor', 'thumbnail', 'excerpt', 'custom-fields', 'revisions'],
                'has_archive'  => $public ? $slug : false,
                'rewrite'      => $public ? ['slug' => $slug, 'with_front' => false] : false,
                'capability_type' => [$type, $type . 's'],
                'capabilities' => Roles::post_caps($type),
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
                'capabilities' => ['assign_terms' => 'assign_' . $tax],
                'rewrite' => ['slug' => str_replace('hg_', '', $tax)],
            ]);
        }
    }

    /**
     * 模块开关变更后同步 CPT 注册状态：已停用模块注销其 CPT，新启用模块立即注册，供随后 flush_rewrite_rules 使用。
     */
    public static function sync_with_modules(): void
    {
        foreach (self::TYPES as $type => [$module, $label, $public, $icon, $slug]) {
            if (!ModuleRegistry::is_enabled($module) && post_type_exists($type)) {
                unregister_post_type($type);
            }
        }
        self::register();
    }
}
