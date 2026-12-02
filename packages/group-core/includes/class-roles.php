<?php
namespace GroupCore;

defined('ABSPATH') || exit;

/**
 * 角色与权限（07：系统管理员 / 内容编辑 / 部门发布人 / 只读巡检）。
 * 映射原则：部门发布人只能管理本部门内容类型、不能改站点设置与模块开关；
 * 只读巡检供 MainWP 克制接入与人工抽查使用，无任何写能力。
 */
final class Roles
{
    public static function install(): void
    {
        $editor_caps = get_role('editor')?->capabilities ?? [];
        $base = array_merge(['read' => true, 'upload_files' => true], $editor_caps);

        add_role('hg_content_editor', '内容编辑', $base);

        $publisher = $base;
        // 部门发布人：可发布与下线，但不能删除他人内容、不能管理选项。
        unset($publisher['delete_others_posts'], $publisher['delete_others_pages'], $publisher['manage_options']);
        $publisher['publish_posts'] = true;
        add_role('hg_dept_publisher', '部门发布人', $publisher);

        add_role('hg_inspector', '只读巡检', ['read' => true]);
    }

    public static function uninstall(): void
    {
        remove_role('hg_content_editor');
        remove_role('hg_dept_publisher');
        remove_role('hg_inspector');
    }
}
