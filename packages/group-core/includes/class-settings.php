<?php
namespace GroupCore;

defined('ABSPATH') || exit;

/**
 * 集团设置页（T02）：一个入口管四组站点级配置，全部走 Settings API 存储为选项。
 * - 模块开关：group_enabled_modules（停用有依赖时给警告，硬拦截为可后置项）；
 * - 线索：通知邮箱、同意文本；
 * - 联系：电话/邮箱/地址；
 * - 站点：备案号、版权、对方语言首页、相关链接（JSON）。
 * 只有 manage_options 可见；部门发布人无权进入（07 权限矩阵）。
 */
final class Settings
{
    public static function register(): void
    {
        add_action('admin_menu', static function (): void {
            add_menu_page('集团设置', '集团设置', 'manage_options', 'group-settings', [self::class, 'render'], 'dashicons-admin-settings', 65);
        });
        add_action('admin_init', static function (): void {
            register_setting('group_settings', 'group_enabled_modules', [
                'type' => 'array',
                'sanitize_callback' => static fn ($v): array => array_values(array_map('sanitize_text_field', (array) $v)),
            ]);
            foreach (['group_notify_email', 'group_notify_email_inquiry', 'group_notify_email_complaint',
                      'group_notify_email_application', 'group_consent_text', 'group_contact_phone', 'group_contact_email',
                      'group_contact_address', 'group_icp', 'group_copyright', 'group_friend_links'] as $opt) {
                register_setting('group_settings', $opt, [
                    'type' => 'string',
                    'sanitize_callback' => str_starts_with($opt, 'group_notify_email') || $opt === 'group_contact_email'
                        ? 'sanitize_email' : 'sanitize_textarea_field',
                ]);
            }
        });
        add_action('update_option_group_enabled_modules', static function (): void {
            if (method_exists(PostTypes::class, 'sync_with_modules')) {
                PostTypes::sync_with_modules();
            } else {
                PostTypes::register();
            }
            flush_rewrite_rules(false);
        }, 20, 0);
    }

    public static function render(): void
    {
        if (!current_user_can('manage_options')) {
            wp_die('无权访问');
        }
        $enabled = ModuleRegistry::enabled();
        echo '<div class="wrap"><h1>集团设置</h1><form method="post" action="options.php">';
        settings_fields('group_settings');

        echo '<h2>模块开关</h2><table class="form-table">';
        foreach (ModuleRegistry::definitions() as $def) {
            $id = (string) $def['id'];
            $deps = ModuleRegistry::dependents_of($id);
            $warn = ($deps && in_array($id, $enabled, true))
                ? ' <span style="color:#A62B1F">（被 ' . esc_html(implode('、', $deps)) . ' 依赖，停用前请注意）</span>' : '';
            echo '<tr><th>' . esc_html($id . ' ' . ($def['name'] ?? '')) . '</th><td>'
                . '<label><input type="checkbox" name="group_enabled_modules[]" value="' . esc_attr($id) . '"'
                . checked(in_array($id, $enabled, true), true, false) . '> 启用</label>' . $warn . '</td></tr>';
        }
        echo '</table>';

        self::text_row('线索默认通知邮箱', 'group_notify_email');
        self::text_row('询价通知邮箱（留空用默认）', 'group_notify_email_inquiry');
        self::text_row('投诉通知邮箱（留空用默认）', 'group_notify_email_complaint');
        self::text_row('招聘通知邮箱（留空用默认）', 'group_notify_email_application');
        self::text_row('线索同意文本', 'group_consent_text', true);
        self::text_row('联系电话', 'group_contact_phone');
        self::text_row('联系邮箱', 'group_contact_email');
        self::text_row('联系地址', 'group_contact_address', true);
        self::text_row('备案号', 'group_icp');
        self::text_row('版权文字', 'group_copyright', true);
        self::text_row('相关链接 JSON（[{name,url}]）', 'group_friend_links', true);

        submit_button();
        echo '</form></div>';
    }

    private static function text_row(string $label, string $option, bool $area = false): void
    {
        $v = (string) get_option($option, '');
        echo '<h2 style="margin-top:1.5em">' . '' . '</h2><table class="form-table"><tr><th>' . esc_html($label) . '</th><td>';
        if ($area) {
            echo '<textarea name="' . esc_attr($option) . '" rows="3" class="large-text">' . esc_textarea($v) . '</textarea>';
        } else {
            echo '<input type="text" name="' . esc_attr($option) . '" value="' . esc_attr($v) . '" class="regular-text">';
        }
        echo '</td></tr></table>';
    }
}
