<?php
namespace GroupCore;

defined('ABSPATH') || exit;

/**
 * 服务线索链（M11/T05）：公开表单 → 校验 → 私密存储 → 通知 → 审计。
 *
 * 安全与治理（06/07/09 的硬要求）：
 * - 蜜罐 + 最短填写时长 + 同 IP 频率限制（transient），无障碍替代路径为页脚电话/邮箱；
 * - 幂等：表单带一次性 key，重复提交返回首次结果，不产生第二条；
 * - 同意勾选必选，同意文本随线索存档；
 * - 线索存为 private 状态的 hg_lead，联系方式只存 post meta（不进正文、不进 REST）；
 * - 附件单文件、白名单类型、≤5MB，挂在线索条目下（媒体库中非公开附件）；
 * - 通知邮件只含线索编号与后台链接，不含联系方式明文。
 * 可后置项：加密存储与 outbox（评审修订记录第 3 条）——当前为明文 meta + 同步发信，
 * 字段与钩子已预留（group_lead_stored / group_lead_notify_failed）。
 */
final class Leads
{
    private const ACTION = 'group_lead_submit';
    private const MAX_ATTACH = 5 * 1024 * 1024;
    private const ATTACH_EXTS = ['pdf', 'jpg', 'jpeg', 'png', 'docx'];

    public static function register(): void
    {
        add_action('admin_post_' . self::ACTION, [self::class, 'handle']);
        add_action('admin_post_nopriv_' . self::ACTION, [self::class, 'handle']);
    }

    public static function form_url(): string
    {
        return admin_url('admin-post.php');
    }

    public static function handle(): void
    {
        $back = isset($_POST['_wp_http_referer']) ? esc_url_raw(wp_unslash($_POST['_wp_http_referer'])) : home_url('/');

        if (!isset($_POST['_group_lead_nonce']) || !wp_verify_nonce(sanitize_text_field(wp_unslash($_POST['_group_lead_nonce'])), self::ACTION)) {
            self::fail($back, 'invalid');
        }
        // 蜜罐：真人不会填这个字段。
        if (!empty($_POST['company_site'])) {
            self::fail($back, 'invalid');
        }
        // 最短填写时长 3 秒（表单渲染时间戳签名在隐藏字段里）。
        $ts = isset($_POST['form_ts']) ? absint($_POST['form_ts']) : 0;
        if ($ts === 0 || time() - $ts < 3) {
            self::fail($back, 'too_fast');
        }
        // 频率限制：同 IP 每小时至多 5 次。
        $ip_key = 'group_lead_rl_' . md5((string) ($_SERVER['REMOTE_ADDR'] ?? ''));
        $count = (int) get_transient($ip_key);
        if ($count >= 5) {
            self::fail($back, 'rate_limited');
        }
        set_transient($ip_key, $count + 1, HOUR_IN_SECONDS);

        $name = isset($_POST['contact_name']) ? sanitize_text_field(wp_unslash($_POST['contact_name'])) : '';
        $contact = isset($_POST['contact_info']) ? sanitize_text_field(wp_unslash($_POST['contact_info'])) : '';
        $message = isset($_POST['message']) ? sanitize_textarea_field(wp_unslash($_POST['message'])) : '';
        $consent = !empty($_POST['consent']);
        $idem = isset($_POST['idem_key']) ? sanitize_text_field(wp_unslash($_POST['idem_key'])) : '';

        if ($name === '' || mb_strlen($name) > 40 || $contact === '' || mb_strlen($contact) > 80
            || $message === '' || mb_strlen($message) > 2000 || !$consent || $idem === '') {
            self::fail($back, 'validation');
        }

        // 幂等：同 key 已存则直接返回成功。
        $existing = get_posts([
            'post_type' => 'hg_lead', 'post_status' => 'private',
            'meta_key' => 'idem_key', 'meta_value' => $idem, 'fields' => 'ids', 'posts_per_page' => 1,
        ]);
        if ($existing) {
            wp_safe_redirect(add_query_arg('lead', 'ok', $back));
            exit;
        }

        $lead_id = wp_insert_post([
            'post_type' => 'hg_lead',
            'post_status' => 'private',
            'post_title' => sprintf('线索 %s · %s', current_time('Y-m-d H:i'), $name),
        ], true);
        if (is_wp_error($lead_id)) {
            self::fail($back, 'storage');
        }

        $product_id = isset($_POST['product_id']) ? absint($_POST['product_id']) : 0;
        $job_id = isset($_POST['job_id']) ? absint($_POST['job_id']) : 0;
        update_post_meta($lead_id, 'contact_name', $name);
        update_post_meta($lead_id, 'contact_info', $contact);
        update_post_meta($lead_id, 'message', $message);
        update_post_meta($lead_id, 'lead_status', 'new');
        update_post_meta($lead_id, 'idem_key', $idem);
        update_post_meta($lead_id, 'consent_text', (string) get_option('group_consent_text', ''));
        update_post_meta($lead_id, 'source_page', $back);
        if ($product_id) {
            update_post_meta($lead_id, 'product_id', $product_id);
        }
        if ($job_id) {
            update_post_meta($lead_id, 'job_id', $job_id);
        }

        // 附件（可选，单文件白名单）。
        if (!empty($_FILES['attachment']) && is_array($_FILES['attachment']) && (int) ($_FILES['attachment']['error'] ?? UPLOAD_ERR_NO_FILE) === UPLOAD_ERR_OK) {
            if ((int) $_FILES['attachment']['size'] > self::MAX_ATTACH) {
                self::fail($back, 'attachment');
            }
            $ext = strtolower(pathinfo((string) $_FILES['attachment']['name'], PATHINFO_EXTENSION));
            if (!in_array($ext, self::ATTACH_EXTS, true)) {
                self::fail($back, 'attachment');
            }
            require_once ABSPATH . 'wp-admin/includes/file.php';
            require_once ABSPATH . 'wp-admin/includes/media.php';
            require_once ABSPATH . 'wp-admin/includes/image.php';
            $att_id = media_handle_upload('attachment', $lead_id);
            if (is_wp_error($att_id)) {
                self::fail($back, 'attachment');
            }
            update_post_meta($lead_id, 'attachment_id', (int) $att_id);
        }

        AuditLog::record('lead:created', 'hg_lead', (int) $lead_id, '来源 ' . $back);
        do_action('group_lead_stored', $lead_id);

        // 通知：只发编号与后台链接，不带联系方式明文。
        $notify = (string) get_option('group_notify_email', get_option('admin_email'));
        $sent = wp_mail(
            $notify,
            sprintf('[%s] 新服务线索 #%d', get_bloginfo('name'), $lead_id),
            sprintf("收到一条新线索（编号 %d）。\n请在后台查看处理：%s", $lead_id, admin_url('post.php?post=' . $lead_id . '&action=edit'))
        );
        if (!$sent) {
            do_action('group_lead_notify_failed', $lead_id);
            AuditLog::record('lead:notify_failed', 'hg_lead', (int) $lead_id, '');
        }

        wp_safe_redirect(add_query_arg('lead', 'ok', $back));
        exit;
    }

    private static function fail(string $back, string $code): void
    {
        wp_safe_redirect(add_query_arg('lead', $code, $back));
        exit;
    }
}
