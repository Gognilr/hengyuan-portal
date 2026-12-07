<?php
namespace GroupCore;

defined('ABSPATH') || exit;

/**
 * 服务线索链（P05 / T05 / V05 / V06）：
 * 公开表单（询价/投诉/招聘） → 服务端校验 → 真实 IP 限流 → 事务持久化 + 私密卷附件 → 通知任务与重试 → 分权队列与鉴权下载。
 *
 * 关键安全与一致性约束：
 * - 校验、持久化与通知解耦；以 (form_type, idem_key) 建数据库唯一约束；
 * - 字段、私密附件与通知任务整笔一致保存，附件或写库失败回滚且不留半条记录或孤立文件；
 * - 成功回执仅对应数据库已提交的完整记录；
 * - 先校验再限流，限流基于可信代理后的真实客户端 IP；
 * - 防重复提交键（idem_key）与 CSRF 令牌由独立无缓存端点动态签发，不随页面 HTML 缓存；
 * - 私密附件直接写入独立私密卷 /srv/private/leads/（严禁写入公开 uploads 媒体库），按站点与类别鉴权下载并审计留痕；
 * - 岗位到期由服务端时钟判定并拒收；
 * - 通知邮件仅含回执编号、类别与后台入口，不含正文、联系方式或附件内容；失败状态可见且支持重试不重复建线索。
 */
final class Leads
{
    private const VERSION = 1;
    private const ACTION_SUBMIT = 'group_lead_submit';
    private const ACTION_TOKEN = 'group_lead_token';
    private const ACTION_DOWNLOAD = 'group_lead_download';
    private const ACTION_ADMIN_STATUS = 'group_lead_admin_status';
    private const ACTION_ADMIN_RETRY = 'group_lead_admin_retry';
    private const ACTION_ADMIN_DELETE_ATT = 'group_lead_admin_delete_attachment';

    public const MAX_ATTACH = 5 * 1024 * 1024; // 5 MiB，与 Nginx、PHP 三层统一。
    private const CSRF_COOKIE = 'hg_lead_csrf';

    private const FORM_TYPES = [
        'inquiry'     => '询价/留言',
        'complaint'   => '投诉',
        'application' => '招聘投递',
    ];

    private const LEAD_STATUSES = [
        'new'         => '新线索',
        'in_progress' => '处理中',
        'closed'      => '已处理',
    ];

    private const NOTIFY_STATUSES = [
        'pending' => '待发送',
        'sent'    => '已发送',
        'failed'  => '发送失败',
    ];

    private const EXT_MIME_MAP = [
        'pdf'  => ['application/pdf'],
        'jpg'  => ['image/jpeg'],
        'jpeg' => ['image/jpeg'],
        'png'  => ['image/png'],
        'docx' => [
            'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
            'application/zip',
        ],
    ];

    public static function register(): void
    {
        add_action('init', [self::class, 'maybe_upgrade'], 4);
        add_action('phpmailer_init', [self::class, 'configure_mailer']);

        add_action('admin_post_' . self::ACTION_SUBMIT, [self::class, 'handle_submit']);
        add_action('admin_post_nopriv_' . self::ACTION_SUBMIT, [self::class, 'handle_submit']);

        add_action('wp_ajax_' . self::ACTION_TOKEN, [self::class, 'handle_token_endpoint']);
        add_action('wp_ajax_nopriv_' . self::ACTION_TOKEN, [self::class, 'handle_token_endpoint']);

        add_action('admin_post_' . self::ACTION_DOWNLOAD, [self::class, 'handle_download']);
        add_action('admin_post_nopriv_' . self::ACTION_DOWNLOAD, [self::class, 'handle_download']);

        add_action('admin_menu', [self::class, 'register_admin_menu']);
        add_action('admin_post_' . self::ACTION_ADMIN_STATUS, [self::class, 'handle_admin_status']);
        add_action('admin_post_' . self::ACTION_ADMIN_RETRY, [self::class, 'handle_admin_retry']);
        add_action('admin_post_' . self::ACTION_ADMIN_DELETE_ATT, [self::class, 'handle_admin_delete_attachment']);

        if (defined('WP_CLI') && \WP_CLI) {
            \WP_CLI::add_command('group leads', [self::class, 'cli_dispatch']);
        }
    }

    public static function maybe_upgrade(): void
    {
        if ((int) get_option('group_leads_version') !== self::VERSION) {
            self::install();
        }
    }

    public static function leads_table(): string
    {
        global $wpdb;
        return $wpdb->prefix . 'group_leads';
    }

    public static function notifications_table(): string
    {
        global $wpdb;
        return $wpdb->prefix . 'group_lead_notifications';
    }

    public static function site_id(): string
    {
        $env = getenv('SITE_ID');
        if (is_string($env) && $env !== '') {
            return sanitize_key($env);
        }
        return sanitize_key((string) (wp_parse_url(home_url(), PHP_URL_HOST) ?: 'default'));
    }

    public static function private_root(): string
    {
        $env = getenv('GROUP_PRIVATE_DIR');
        $base = (is_string($env) && $env !== '') ? rtrim($env, '/\\') : '/srv/private';
        return $base . '/leads';
    }

    public static function form_url(): string
    {
        return admin_url('admin-post.php');
    }

    public static function token_url(string $form_type = 'inquiry'): string
    {
        return add_query_arg([
            'action'    => self::ACTION_TOKEN,
            'form_type' => self::normalize_form_type($form_type),
        ], admin_url('admin-ajax.php'));
    }

    public static function download_url(string $token): string
    {
        return add_query_arg([
            'action' => self::ACTION_DOWNLOAD,
            'token'  => $token,
        ], admin_url('admin-post.php'));
    }

    public static function normalize_form_type(string $raw): string
    {
        $type = sanitize_key($raw);
        return isset(self::FORM_TYPES[$type]) ? $type : 'inquiry';
    }

    public static function install(): void
    {
        global $wpdb;
        $leads = self::leads_table();
        $notifs = self::notifications_table();
        $charset = $wpdb->get_charset_collate();
        require_once ABSPATH . 'wp-admin/includes/upgrade.php';

        dbDelta("CREATE TABLE {$leads} (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            site_id VARCHAR(32) NOT NULL DEFAULT '',
            form_type VARCHAR(24) NOT NULL,
            idem_key VARCHAR(64) NOT NULL,
            receipt_code VARCHAR(32) NOT NULL,
            lead_status VARCHAR(24) NOT NULL DEFAULT 'new',
            contact_name VARCHAR(80) NOT NULL DEFAULT '',
            contact_info VARCHAR(160) NOT NULL DEFAULT '',
            message TEXT NOT NULL,
            consent_text TEXT NOT NULL,
            source_page VARCHAR(512) NOT NULL DEFAULT '',
            context_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
            attachment_token VARCHAR(64) NOT NULL DEFAULT '',
            attachment_name VARCHAR(255) NOT NULL DEFAULT '',
            attachment_mime VARCHAR(128) NOT NULL DEFAULT '',
            attachment_size BIGINT UNSIGNED NOT NULL DEFAULT 0,
            attachment_sha256 CHAR(64) NOT NULL DEFAULT '',
            attachment_path VARCHAR(255) NOT NULL DEFAULT '',
            attachment_deleted_at DATETIME NULL,
            client_ip_hash CHAR(64) NOT NULL DEFAULT '',
            created_at_gmt DATETIME NOT NULL,
            updated_at_gmt DATETIME NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY uniq_form_idem (form_type, idem_key),
            UNIQUE KEY uniq_receipt (receipt_code),
            KEY idx_site_type_status (site_id, form_type, lead_status),
            KEY idx_attachment_token (attachment_token)
        ) ENGINE=InnoDB {$charset};");

        dbDelta("CREATE TABLE {$notifs} (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            lead_id BIGINT UNSIGNED NOT NULL,
            channel VARCHAR(24) NOT NULL DEFAULT 'email',
            recipient VARCHAR(190) NOT NULL DEFAULT '',
            status VARCHAR(24) NOT NULL DEFAULT 'pending',
            attempts INT UNSIGNED NOT NULL DEFAULT 0,
            last_error TEXT NULL,
            last_attempt_at_gmt DATETIME NULL,
            sent_at_gmt DATETIME NULL,
            created_at_gmt DATETIME NOT NULL,
            updated_at_gmt DATETIME NOT NULL,
            PRIMARY KEY (id),
            UNIQUE KEY uniq_lead_channel (lead_id, channel),
            KEY idx_status (status)
        ) ENGINE=InnoDB {$charset};");

        if ($wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $leads)) === $leads
            && $wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $notifs)) === $notifs) {
            update_option('group_leads_version', self::VERSION);
        }
    }

    /**
     * 配置本地 Mailpit 或环境变量指定的 SMTP 投递。
     */
    public static function configure_mailer(\PHPMailer\PHPMailer\PHPMailer $phpmailer): void
    {
        $opt_host = trim((string) get_option('group_smtp_host', ''));
        $env_host = getenv('SMTP_HOST');
        $host = $opt_host !== '' ? $opt_host : (is_string($env_host) ? trim($env_host) : '');
        if ($host === '') {
            return;
        }
        $opt_port = (int) get_option('group_smtp_port', 0);
        $env_port = (int) (getenv('SMTP_PORT') ?: 1025);
        $port = $opt_port > 0 ? $opt_port : ($env_port > 0 ? $env_port : 1025);

        $phpmailer->isSMTP();
        $phpmailer->Host = $host;
        $phpmailer->Port = $port;
        $phpmailer->SMTPAuth = false;
        $phpmailer->SMTPAutoTLS = false;
        $phpmailer->Timeout = 5;

        $from = getenv('SMTP_FROM');
        if (!is_string($from) || !str_contains($from, '@')) {
            $from = 'noreply@' . (self::site_id() ?: 'portal') . '.local';
        }
        try {
            $phpmailer->setFrom($from, wp_specialchars_decode(get_bloginfo('name'), ENT_QUOTES));
        } catch (\Throwable $e) {
            // 保持默认发件人。
        }
    }

    /**
     * 动态签发防重复提交键（idem_key）与 CSRF 令牌，严格禁止缓存。
     */
    public static function handle_token_endpoint(): void
    {
        self::send_nocache_headers();
        $raw_type = isset($_REQUEST['form_type']) ? sanitize_key(wp_unslash((string) $_REQUEST['form_type'])) : 'inquiry';
        if (!isset(self::FORM_TYPES[$raw_type])) {
            wp_send_json(['ok' => false, 'code' => 'invalid_type', 'message' => '不支持的表单类型。'], 400);
        }

        $cookie_val = isset($_COOKIE[self::CSRF_COOKIE]) ? (string) wp_unslash($_COOKIE[self::CSRF_COOKIE]) : '';
        if (!preg_match('/^[a-f0-9]{32}$/', $cookie_val)) {
            $cookie_val = bin2hex(random_bytes(16));
            $secure = is_ssl();
            setcookie(self::CSRF_COOKIE, $cookie_val, [
                'expires'  => time() + 2 * HOUR_IN_SECONDS,
                'path'     => '/',
                'secure'   => $secure,
                'httponly' => true,
                'samesite' => 'Lax',
            ]);
            $_COOKIE[self::CSRF_COOKIE] = $cookie_val;
        }

        $idem_key = wp_generate_uuid4();
        $form_ts = time();
        $token = self::sign_token($raw_type, $idem_key, $form_ts, $cookie_val);

        wp_send_json([
            'ok'        => true,
            'form_type' => $raw_type,
            'idem_key'  => $idem_key,
            'form_ts'   => $form_ts,
            'token'     => $token,
        ], 200);
    }

    private static function sign_token(string $form_type, string $idem_key, int $form_ts, string $csrf_cookie): string
    {
        $payload = "{$form_type}|{$idem_key}|{$form_ts}|{$csrf_cookie}";
        return hash_hmac('sha256', $payload, wp_salt('nonce'));
    }

    private static function send_nocache_headers(): void
    {
        if (!headers_sent()) {
            header('Cache-Control: no-store, no-cache, must-revalidate, max-age=0, private');
            header('Pragma: no-cache');
            header('Expires: 0');
        }
    }

    /**
     * 公开表单提交入口：先校验 → 幂等快查 → 真实 IP 限流 → 事务落盘 → 异步/即刻通知。
     */
    public static function handle_submit(): void
    {
        self::send_nocache_headers();
        $wants_json = self::wants_json();
        $back = isset($_POST['_wp_http_referer'])
            ? esc_url_raw(wp_unslash((string) $_POST['_wp_http_referer']))
            : home_url('/');

        // 若请求体超过 PHP post_max_size，$_POST 与 $_FILES 均会为空。
        $content_length = isset($_SERVER['CONTENT_LENGTH']) ? (int) $_SERVER['CONTENT_LENGTH'] : 0;
        if (empty($_POST) && empty($_FILES) && $content_length > 0) {
            self::respond_error($back, 'attachment_too_large', '提交内容超过 5 MiB 大小限制。', 413, $wants_json);
        }

        // 1. 校验阶段（在限流、写盘、写库之前执行）。
        $validated = self::validate_submission($_POST, $_FILES, $_COOKIE);
        if (is_wp_error($validated)) {
            $code = (string) $validated->get_error_code();
            $data = (array) $validated->get_error_data();
            $status = (int) ($data['status'] ?? 400);
            self::respond_error($back, $code, $validated->get_error_message(), $status, $wants_json);
        }

        // 2. 幂等快查：已存在的完整记录直接返回首次回执，不计入限流。
        $existing = self::find_by_idem($validated['form_type'], $validated['idem_key']);
        if ($existing !== null) {
            self::respond_success($back, $existing->receipt_code, $existing->form_type, true, $wants_json);
        }

        // 3. 真实客户端 IP 限流检查。
        $client_ip = self::client_ip();
        if (!self::check_rate_limit($client_ip)) {
            self::respond_error($back, 'rate_limited', '提交过于频繁，请稍后再试。', 429, $wants_json);
        }

        // 4. 事务化持久化（私密附件 + 线索主表 + 通知任务整笔一致保存）。
        $persisted = self::persist_lead($validated, $back, $client_ip);
        if (is_wp_error($persisted)) {
            $code = (string) $persisted->get_error_code();
            $data = (array) $persisted->get_error_data();
            $status = (int) ($data['status'] ?? 500);
            self::respond_error($back, $code, $persisted->get_error_message(), $status, $wants_json);
        }

        // 并发冲突命中数据库唯一约束时，返回已有完整记录的回执，不重复发通知。
        if (!empty($persisted['duplicate'])) {
            $row = $persisted['lead'];
            self::respond_success($back, $row->receipt_code, $row->form_type, true, $wants_json);
        }

        $lead_id = (int) $persisted['lead_id'];
        $receipt = (string) $persisted['receipt_code'];
        self::increment_rate_limit($client_ip);

        // 5. 通知阶段（独立于持久化，失败可见且可重试，不影响已提交记录）。
        $notify_ok = self::dispatch_notification($lead_id);

        self::respond_success($back, $receipt, $validated['form_type'], false, $wants_json, $notify_ok);
    }

    /**
     * 表单校验（纯校验，无数据库写入、无文件落盘、无速率计数副作用）。
     *
     * @return array<string,mixed>|\WP_Error
     */
    public static function validate_submission(array $post, array $files, array $cookies): array|\WP_Error
    {
        $raw_type = isset($post['form_type']) ? sanitize_key(wp_unslash((string) $post['form_type'])) : '';
        if ($raw_type === '') {
            $raw_type = !empty($post['job_id']) ? 'application' : 'inquiry';
        }
        if (!isset(self::FORM_TYPES[$raw_type])) {
            return new \WP_Error('invalid_type', '不支持的表单类别。', ['status' => 400]);
        }

        // 蜜罐字段
        if (!empty($post['company_site'])) {
            return new \WP_Error('invalid', '请求校验未通过。', ['status' => 400]);
        }

        // CSRF 与防重复键（均来自非缓存令牌端点）
        $idem_key = isset($post['idem_key']) ? trim(sanitize_text_field(wp_unslash((string) $post['idem_key']))) : '';
        $form_ts = isset($post['form_ts']) ? absint($post['form_ts']) : 0;
        $token = isset($post['_group_lead_token']) ? trim(sanitize_text_field(wp_unslash((string) $post['_group_lead_token']))) : '';
        $csrf_cookie = isset($cookies[self::CSRF_COOKIE]) ? (string) wp_unslash($cookies[self::CSRF_COOKIE]) : '';

        if ($idem_key === '' || strlen($idem_key) > 64 || !preg_match('/^[A-Za-z0-9_-]+$/', $idem_key)) {
            return new \WP_Error('invalid_token', '提交凭证缺失或无效，请刷新页面后重试。', ['status' => 400]);
        }
        if ($form_ts <= 0 || $token === '' || !preg_match('/^[a-f0-9]{32}$/', $csrf_cookie)) {
            return new \WP_Error('invalid_token', '安全令牌缺失或已失效，请刷新页面后重试。', ['status' => 403]);
        }
        $expected = self::sign_token($raw_type, $idem_key, $form_ts, $csrf_cookie);
        if (!hash_equals($expected, $token)) {
            return new \WP_Error('invalid_token', '安全令牌校验失败，请刷新页面后重试。', ['status' => 403]);
        }

        $now = time();
        if ($form_ts > $now + 60 || ($now - $form_ts) > 2 * HOUR_IN_SECONDS) {
            return new \WP_Error('token_expired', '提交凭证已过期，请刷新页面后重试。', ['status' => 400]);
        }

        $min_seconds = (int) apply_filters('group_lead_min_seconds', 3, $raw_type);
        if ($min_seconds > 0 && ($now - $form_ts) < $min_seconds) {
            return new \WP_Error('too_fast', '填写时间过短，请确认内容后重试。', ['status' => 400]);
        }

        $contact_name = isset($post['contact_name']) ? trim(sanitize_text_field(wp_unslash((string) $post['contact_name']))) : '';
        $contact_info = isset($post['contact_info']) ? trim(sanitize_text_field(wp_unslash((string) $post['contact_info']))) : '';
        $message = isset($post['message']) ? trim(sanitize_textarea_field(wp_unslash((string) $post['message']))) : '';
        $consent = !empty($post['consent']);

        if (!$consent) {
            return new \WP_Error('validation', '请先勾选同意告知条款。', ['status' => 400]);
        }
        if (mb_strlen($contact_name) > 40 || mb_strlen($contact_info) > 80 || mb_strlen($message) > 2000) {
            return new \WP_Error('validation', '字段长度超出允许范围。', ['status' => 400]);
        }

        $context_id = 0;
        if ($raw_type === 'inquiry') {
            if ($contact_name === '' || $contact_info === '' || $message === '') {
                return new \WP_Error('validation', '请完整填写姓名、联系方式与咨询内容。', ['status' => 400]);
            }
            $context_id = isset($post['product_id']) ? absint($post['product_id']) : 0;
            if ($context_id > 0) {
                $product = get_post($context_id);
                if (!$product || $product->post_type !== 'hg_product' || $product->post_status !== 'publish') {
                    return new \WP_Error('validation', '关联产品不存在或未发布。', ['status' => 400]);
                }
            }
        } elseif ($raw_type === 'complaint') {
            if ($message === '') {
                return new \WP_Error('validation', '请填写投诉问题说明。', ['status' => 400]);
            }
            if ($contact_name === '') {
                $contact_name = '匿名投诉';
            }
        } elseif ($raw_type === 'application') {
            if ($contact_name === '' || $contact_info === '') {
                return new \WP_Error('validation', '请填写称呼与联系方式。', ['status' => 400]);
            }
            $context_id = isset($post['job_id']) ? absint($post['job_id']) : 0;
            $job_check = self::validate_open_job($context_id);
            if (is_wp_error($job_check)) {
                return $job_check;
            }
        }

        // 附件校验
        $attachment = self::validate_attachment($files['attachment'] ?? null, $raw_type);
        if (is_wp_error($attachment)) {
            return $attachment;
        }

        return [
            'form_type'    => $raw_type,
            'idem_key'     => $idem_key,
            'contact_name' => $contact_name,
            'contact_info' => $contact_info,
            'message'      => $message,
            'context_id'   => $context_id,
            'consent_text' => (string) get_option('group_consent_text', '我同意贵方为处理本次提交而联系我。'),
            'attachment'   => $attachment,
        ];
    }

    /**
     * 按服务端时钟校验岗位是否处于开放状态。
     */
    public static function validate_open_job(int $job_id): true|\WP_Error
    {
        if ($job_id <= 0) {
            return new \WP_Error('job_invalid', '未指定有效的招聘岗位。', ['status' => 400]);
        }
        $job = get_post($job_id);
        if (!$job || $job->post_type !== 'hg_job' || $job->post_status !== 'publish') {
            return new \WP_Error('job_invalid', '该招聘岗位不存在或未开放。', ['status' => 400]);
        }
        if (self::is_job_expired($job_id)) {
            return new \WP_Error('job_expired', '该岗位已过截止日期，服务端已停止接收投递。', ['status' => 400]);
        }
        return true;
    }

    public static function is_job_expired(int $job_id): bool
    {
        $expiry = trim((string) get_post_meta($job_id, 'expiry_date', true));
        if ($expiry === '') {
            return false;
        }
        // 支持 YYYY-MM-DD（当日 23:59:59 前有效，次日过期）及完整时间串。
        $today = current_time('Y-m-d');
        if (preg_match('/^\d{4}-\d{2}-\d{2}$/', $expiry)) {
            return $expiry < $today;
        }
        $tz = wp_timezone();
        try {
            $exp_dt = new \DateTimeImmutable($expiry, $tz);
            $now_dt = new \DateTimeImmutable('now', $tz);
            return $exp_dt < $now_dt;
        } catch (\Throwable $e) {
            return $expiry < $today;
        }
    }

    /**
     * 校验上传附件：大小、白名单扩展名与真实 MIME。
     *
     * @return array<string,mixed>|null|\WP_Error
     */
    private static function validate_attachment(mixed $file, string $form_type): array|null|\WP_Error
    {
        $required = ($form_type === 'application');
        if (!is_array($file) || !isset($file['error'])) {
            return $required
                ? new \WP_Error('attachment_required', '招聘投递必须上传简历附件。', ['status' => 400])
                : null;
        }

        $err = (int) $file['error'];
        if ($err === UPLOAD_ERR_NO_FILE) {
            return $required
                ? new \WP_Error('attachment_required', '招聘投递必须上传简历附件。', ['status' => 400])
                : null;
        }
        if ($err === UPLOAD_ERR_INI_SIZE || $err === UPLOAD_ERR_FORM_SIZE) {
            return new \WP_Error('attachment_too_large', '附件超过 5 MiB 上限。', ['status' => 413]);
        }
        if ($err !== UPLOAD_ERR_OK) {
            return new \WP_Error('attachment_error', '附件上传未完成，请重试。', ['status' => 400]);
        }

        $tmp = (string) ($file['tmp_name'] ?? '');
        if ($tmp === '' || !is_file($tmp) || (!is_uploaded_file($tmp) && !apply_filters('group_lead_allow_local_tmp_file', false))) {
            return new \WP_Error('attachment_error', '上传临时文件无效。', ['status' => 400]);
        }

        $size = (int) filesize($tmp);
        if ($size <= 0 || $size > self::MAX_ATTACH) {
            return new \WP_Error('attachment_too_large', '附件大小须在 1 字节至 5 MiB 之间。', ['status' => 413]);
        }

        $orig_name = sanitize_file_name((string) ($file['name'] ?? 'attachment'));
        $ext = strtolower((string) pathinfo($orig_name, PATHINFO_EXTENSION));
        $default_exts = $form_type === 'application' ? ['pdf'] : ['pdf', 'jpg', 'jpeg', 'png', 'docx'];
        $allowed_exts = (array) apply_filters('group_lead_allowed_exts', $default_exts, $form_type);
        if ($ext === '' || !in_array($ext, $allowed_exts, true) || !isset(self::EXT_MIME_MAP[$ext])) {
            return new \WP_Error('attachment_type', '不支持的附件格式。', ['status' => 400]);
        }

        $detected_mime = '';
        if (class_exists('\finfo')) {
            $finfo = new \finfo(FILEINFO_MIME_TYPE);
            $detected_mime = (string) $finfo->file($tmp);
        } elseif (function_exists('mime_content_type')) {
            $detected_mime = (string) mime_content_type($tmp);
        }
        if (!in_array($detected_mime, self::EXT_MIME_MAP[$ext], true)) {
            return new \WP_Error('attachment_type', '附件内容与文件格式不匹配。', ['status' => 400]);
        }

        $sha256 = hash_file('sha256', $tmp);
        if (!is_string($sha256) || strlen($sha256) !== 64) {
            return new \WP_Error('attachment_error', '无法校验附件摘要。', ['status' => 500]);
        }

        return [
            'tmp_name' => $tmp,
            'name'     => $orig_name,
            'ext'      => $ext,
            'mime'     => $detected_mime,
            'size'     => $size,
            'sha256'   => $sha256,
        ];
    }

    /**
     * 解析真实客户端 IP：仅当 REMOTE_ADDR 为可信内网/反向代理时采信 X-Forwarded-For / X-Real-IP。
     */
    public static function client_ip(): string
    {
        $remote = trim((string) ($_SERVER['REMOTE_ADDR'] ?? ''));
        if ($remote !== '' && self::is_trusted_proxy($remote)) {
            $xff = trim((string) ($_SERVER['HTTP_X_FORWARDED_FOR'] ?? ''));
            if ($xff !== '') {
                foreach (explode(',', $xff) as $part) {
                    $candidate = trim($part);
                    if (filter_var($candidate, FILTER_VALIDATE_IP)) {
                        return $candidate;
                    }
                }
            }
            $xri = trim((string) ($_SERVER['HTTP_X_REAL_IP'] ?? ''));
            if ($xri !== '' && filter_var($xri, FILTER_VALIDATE_IP)) {
                return $xri;
            }
        }
        return filter_var($remote, FILTER_VALIDATE_IP) ? $remote : '0.0.0.0';
    }

    private static function is_trusted_proxy(string $ip): bool
    {
        if (!filter_var($ip, FILTER_VALIDATE_IP)) {
            return false;
        }
        // 环回地址或 RFC1918 私网（如 Docker Compose 内网 Nginx → PHP-FPM）
        if ($ip === '::1' || str_starts_with($ip, '127.') || str_starts_with($ip, '10.') || str_starts_with($ip, '192.168.')) {
            return true;
        }
        if (preg_match('/^172\.(1[6-9]|2\d|3[0-1])\./', $ip)) {
            return true;
        }
        $extra = getenv('GROUP_TRUSTED_PROXIES');
        if (is_string($extra) && $extra !== '') {
            $list = array_map('trim', explode(',', $extra));
            if (in_array($ip, $list, true)) {
                return true;
            }
        }
        return false;
    }

    private static function rate_limit_key(string $ip): string
    {
        return 'group_lead_rl_' . md5(self::site_id() . '|' . $ip);
    }

    private static function rate_limit_max(): int
    {
        $opt = (int) get_option('group_lead_rate_limit', 10);
        $max = $opt > 0 ? $opt : 10;
        return (int) apply_filters('group_lead_rate_limit', $max);
    }

    private static function check_rate_limit(string $ip): bool
    {
        $count = (int) get_transient(self::rate_limit_key($ip));
        return $count < self::rate_limit_max();
    }

    private static function increment_rate_limit(string $ip): void
    {
        $key = self::rate_limit_key($ip);
        $count = (int) get_transient($key);
        set_transient($key, $count + 1, HOUR_IN_SECONDS);
    }

    public static function find_by_idem(string $form_type, string $idem_key): ?object
    {
        global $wpdb;
        $table = self::leads_table();
        $row = $wpdb->get_row($wpdb->prepare(
            "SELECT * FROM {$table} WHERE form_type = %s AND idem_key = %s LIMIT 1",
            $form_type,
            $idem_key
        ));
        return $row ?: null;
    }

    /**
     * 事务化持久化：写入私密附件 + 线索记录 + 通知任务。
     * 任一步骤失败回滚数据库并清理本次写入的私密文件，不留半条记录。
     *
     * @return array<string,mixed>|\WP_Error
     */
    private static function persist_lead(array $validated, string $source_page, string $client_ip): array|\WP_Error
    {
        global $wpdb;

        $site_id = self::site_id();
        $now_gmt = current_time('mysql', true);
        $receipt_code = 'LD-' . gmdate('Ymd') . '-' . strtoupper(bin2hex(random_bytes(4)));

        $att_token = '';
        $att_name = '';
        $att_mime = '';
        $att_size = 0;
        $att_sha256 = '';
        $att_rel_path = '';
        $written_abs_path = '';

        // 1. 先将私密附件写入独立私密卷 /srv/private/leads/（绝不经过公开 uploads 媒体库）。
        if (!empty($validated['attachment']) && is_array($validated['attachment'])) {
            $att = $validated['attachment'];
            $att_token = bin2hex(random_bytes(16));
            $sub_dir = $site_id . '/' . gmdate('Y') . '/' . gmdate('m');
            $target_dir = self::private_root() . '/' . $sub_dir;

            if (!is_dir($target_dir) && !@mkdir($target_dir, 0750, true) && !is_dir($target_dir)) {
                return new \WP_Error('attachment_storage', '私密存储目录不可写。', ['status' => 500]);
            }

            $att_rel_path = $sub_dir . '/' . $att_token . '.' . $att['ext'];
            $written_abs_path = self::private_root() . '/' . $att_rel_path;

            $moved = is_uploaded_file($att['tmp_name'])
                ? @move_uploaded_file($att['tmp_name'], $written_abs_path)
                : @rename($att['tmp_name'], $written_abs_path);

            if (!$moved || !is_file($written_abs_path)) {
                @unlink($written_abs_path);
                return new \WP_Error('attachment_storage', '私密附件保存失败，请重试。', ['status' => 500]);
            }
            @chmod($written_abs_path, 0640);

            $att_name = $att['name'];
            $att_mime = $att['mime'];
            $att_size = (int) $att['size'];
            $att_sha256 = $att['sha256'];
        }

        $cleanup_file = static function () use (&$written_abs_path): void {
            if ($written_abs_path !== '' && is_file($written_abs_path)) {
                @unlink($written_abs_path);
            }
        };

        // 2. 开启 InnoDB 事务，保证线索记录与通知任务整笔一致提交。
        $leads_table = self::leads_table();
        $notifs_table = self::notifications_table();
        $recipient = self::recipient_for_category($validated['form_type']);

        $prev_suppress = $wpdb->suppress_errors(true);
        $wpdb->query('START TRANSACTION');

        $inserted = $wpdb->insert($leads_table, [
            'site_id'           => $site_id,
            'form_type'         => $validated['form_type'],
            'idem_key'          => $validated['idem_key'],
            'receipt_code'      => $receipt_code,
            'lead_status'       => 'new',
            'contact_name'      => $validated['contact_name'],
            'contact_info'      => $validated['contact_info'],
            'message'           => $validated['message'],
            'consent_text'      => $validated['consent_text'],
            'source_page'       => mb_substr($source_page, 0, 512),
            'context_id'        => (int) $validated['context_id'],
            'attachment_token'  => $att_token,
            'attachment_name'   => $att_name,
            'attachment_mime'   => $att_mime,
            'attachment_size'   => $att_size,
            'attachment_sha256' => $att_sha256,
            'attachment_path'   => $att_rel_path,
            'client_ip_hash'    => hash('sha256', wp_salt('auth') . '|' . $client_ip),
            'created_at_gmt'    => $now_gmt,
            'updated_at_gmt'    => $now_gmt,
        ], [
            '%s', '%s', '%s', '%s', '%s',
            '%s', '%s', '%s', '%s', '%s',
            '%d', '%s', '%s', '%s', '%d',
            '%s', '%s', '%s', '%s', '%s',
        ]);

        if ($inserted === false) {
            $err = (string) $wpdb->last_error;
            $wpdb->query('ROLLBACK');
            $wpdb->suppress_errors($prev_suppress);
            $cleanup_file();

            // 并发重复提交命中 UNIQUE KEY uniq_form_idem (form_type, idem_key)
            if (stripos($err, 'Duplicate') !== false && stripos($err, 'uniq_form_idem') !== false) {
                $existing = self::find_by_idem($validated['form_type'], $validated['idem_key']);
                if ($existing !== null) {
                    return ['duplicate' => true, 'lead' => $existing];
                }
            }
            return new \WP_Error('storage', '线索保存失败，请稍后重试。', ['status' => 500]);
        }

        $lead_id = (int) $wpdb->insert_id;

        // 测试钩子：允许在事务提交前注入故障以验证整笔回滚。
        $pre_commit_err = apply_filters('group_lead_pre_commit', null, $lead_id, $validated);
        if (is_wp_error($pre_commit_err)) {
            $wpdb->query('ROLLBACK');
            $wpdb->suppress_errors($prev_suppress);
            $cleanup_file();
            return $pre_commit_err;
        }

        $notif_inserted = $wpdb->insert($notifs_table, [
            'lead_id'        => $lead_id,
            'channel'        => 'email',
            'recipient'      => $recipient,
            'status'         => 'pending',
            'attempts'       => 0,
            'created_at_gmt' => $now_gmt,
            'updated_at_gmt' => $now_gmt,
        ], ['%d', '%s', '%s', '%s', '%d', '%s', '%s']);

        if ($notif_inserted === false) {
            $wpdb->query('ROLLBACK');
            $wpdb->suppress_errors($prev_suppress);
            $cleanup_file();
            return new \WP_Error('storage', '通知任务创建失败，已整笔回滚。', ['status' => 500]);
        }

        $wpdb->query('COMMIT');
        $wpdb->suppress_errors($prev_suppress);

        AuditLog::record(
            'lead:created',
            'hg_lead',
            $lead_id,
            sprintf('type=%s;receipt=%s;has_attachment=%d', $validated['form_type'], $receipt_code, $att_token !== '' ? 1 : 0)
        );
        do_action('group_lead_stored', $lead_id, $validated['form_type'], $receipt_code);

        return [
            'duplicate'    => false,
            'lead_id'      => $lead_id,
            'receipt_code' => $receipt_code,
        ];
    }

    private static function recipient_for_category(string $form_type): string
    {
        $per_cat = trim((string) get_option('group_notify_email_' . $form_type, ''));
        if ($per_cat !== '' && is_email($per_cat)) {
            return $per_cat;
        }
        $global = trim((string) get_option('group_notify_email', ''));
        if ($global !== '' && is_email($global)) {
            return $global;
        }
        return (string) get_option('admin_email');
    }

    /**
     * 发送或重试通知：仅更新通知任务状态，绝不重复创建线索。
     * 邮件内容仅含回执编号、类别与登录后后台入口，绝不含正文、联系方式或附件内容。
     */
    public static function dispatch_notification(int $lead_id): bool
    {
        global $wpdb;
        $leads = self::leads_table();
        $notifs = self::notifications_table();

        $lead = $wpdb->get_row($wpdb->prepare("SELECT * FROM {$leads} WHERE id = %d LIMIT 1", $lead_id));
        if (!$lead) {
            return false;
        }

        $notif = $wpdb->get_row($wpdb->prepare(
            "SELECT * FROM {$notifs} WHERE lead_id = %d AND channel = 'email' LIMIT 1",
            $lead_id
        ));
        $recipient = ($notif && $notif->recipient !== '') ? (string) $notif->recipient : self::recipient_for_category($lead->form_type);
        $now_gmt = current_time('mysql', true);

        $mail_error = '';
        $error_listener = static function (\WP_Error $err) use (&$mail_error): void {
            $mail_error = $err->get_error_message();
        };
        add_action('wp_mail_failed', $error_listener, 10, 1);

        $cat_label = self::FORM_TYPES[$lead->form_type] ?? $lead->form_type;
        $subject = sprintf('[%s] 新%s线索 %s', wp_specialchars_decode(get_bloginfo('name'), ENT_QUOTES), $cat_label, $lead->receipt_code);
        $admin_link = admin_url('admin.php?page=hg-leads&lead_id=' . $lead_id);
        $local_time = get_date_from_gmt($lead->created_at_gmt, 'Y-m-d H:i:s');
        $body = sprintf(
            "收到一条新的%s线索。\n回执编号：%s\n提交时间：%s\n请登录后台查看与处理：%s\n（为保护私密信息，本邮件不包含正文与联系方式。）",
            $cat_label,
            $lead->receipt_code,
            $local_time,
            $admin_link
        );

        $sent = (bool) wp_mail($recipient, $subject, $body);
        remove_action('wp_mail_failed', $error_listener, 10);

        $attempts = $notif ? ((int) $notif->attempts + 1) : 1;
        $update = [
            'recipient'           => $recipient,
            'status'              => $sent ? 'sent' : 'failed',
            'attempts'            => $attempts,
            'last_error'          => $sent ? null : ($mail_error !== '' ? mb_substr($mail_error, 0, 500) : 'wp_mail returned false'),
            'last_attempt_at_gmt' => $now_gmt,
            'updated_at_gmt'      => $now_gmt,
        ];
        if ($sent) {
            $update['sent_at_gmt'] = $now_gmt;
        }

        if ($notif) {
            $wpdb->update($notifs, $update, ['id' => (int) $notif->id]);
        } else {
            $update['lead_id'] = $lead_id;
            $update['channel'] = 'email';
            $update['created_at_gmt'] = $now_gmt;
            $wpdb->insert($notifs, $update);
        }

        if ($sent) {
            AuditLog::record('lead:notify_sent', 'hg_lead', $lead_id, 'receipt=' . $lead->receipt_code . ';attempts=' . $attempts);
        } else {
            do_action('group_lead_notify_failed', $lead_id, $update['last_error']);
            AuditLog::record('lead:notify_failed', 'hg_lead', $lead_id, 'receipt=' . $lead->receipt_code . ';attempts=' . $attempts);
        }
        return $sent;
    }

    /**
     * 私密附件鉴权下载入口：按站点与类别校验权限，任何越权或匿名请求均返回 403 并审计留痕。
     */
    public static function handle_download(): void
    {
        self::send_nocache_headers();
        $token = isset($_GET['token']) ? sanitize_text_field(wp_unslash((string) $_GET['token'])) : '';
        if (!preg_match('/^[a-f0-9]{32}$/', $token)) {
            AuditLog::record('lead:attachment_denied', 'hg_lead', 0, 'reason=invalid_token');
            wp_die('无效的附件访问凭证。', '禁止访问', ['response' => 403]);
        }

        global $wpdb;
        $table = self::leads_table();
        $lead = $wpdb->get_row($wpdb->prepare(
            "SELECT * FROM {$table} WHERE attachment_token = %s LIMIT 1",
            $token
        ));

        $lead_id = $lead ? (int) $lead->id : 0;
        if (!is_user_logged_in()) {
            AuditLog::record('lead:attachment_denied', 'hg_lead', $lead_id, 'reason=anonymous;token=' . substr($token, 0, 12));
            wp_die('需要登录后才能访问私密附件。', '禁止访问', ['response' => 403]);
        }

        if (!$lead || $lead->site_id !== self::site_id()) {
            AuditLog::record('lead:attachment_denied', 'hg_lead', $lead_id, 'reason=site_or_not_found;token=' . substr($token, 0, 12));
            wp_die('无权访问该私密附件。', '禁止访问', ['response' => 403]);
        }

        if (!Roles::can_handle_lead_category(get_current_user_id(), (string) $lead->form_type)) {
            AuditLog::record(
                'lead:attachment_denied',
                'hg_lead',
                $lead_id,
                sprintf('reason=forbidden;type=%s;receipt=%s', $lead->form_type, $lead->receipt_code)
            );
            wp_die('当前账号无权读取该类别的私密附件。', '禁止访问', ['response' => 403]);
        }

        if ($lead->attachment_deleted_at !== null || $lead->attachment_path === '') {
            AuditLog::record('lead:attachment_missing', 'hg_lead', $lead_id, 'reason=deleted;receipt=' . $lead->receipt_code);
            wp_die('该私密附件已被清理。', '未找到', ['response' => 404]);
        }

        $root = realpath(self::private_root());
        $full = realpath(self::private_root() . '/' . ltrim((string) $lead->attachment_path, '/'));
        if ($root === false || $full === false || !str_starts_with($full, $root . DIRECTORY_SEPARATOR) || !is_file($full)) {
            AuditLog::record('lead:attachment_missing', 'hg_lead', $lead_id, 'reason=missing_file;receipt=' . $lead->receipt_code);
            wp_die('私密附件文件不存在。', '未找到', ['response' => 404]);
        }

        AuditLog::record(
            'lead:attachment_downloaded',
            'hg_lead',
            $lead_id,
            sprintf('type=%s;receipt=%s', $lead->form_type, $lead->receipt_code)
        );

        $filename = basename((string) ($lead->attachment_name ?: ('attachment.' . pathinfo($full, PATHINFO_EXTENSION))));
        header('Content-Type: ' . ($lead->attachment_mime ?: 'application/octet-stream'));
        header('Content-Disposition: attachment; filename="' . str_replace(['"', "\r", "\n"], '', $filename) . '"');
        header('Content-Length: ' . (string) filesize($full));
        header('X-Content-Type-Options: nosniff');
        readfile($full);
        exit;
    }

    /**
     * 清理私密附件（按保留天数或指定线索 ID），清理后无法继续下载并审计留痕。
     */
    public static function cleanup_attachments(int $older_than_days = 0, int $lead_id = 0): int
    {
        global $wpdb;
        $table = self::leads_table();
        $site_id = self::site_id();

        if ($lead_id > 0) {
            $rows = $wpdb->get_results($wpdb->prepare(
                "SELECT * FROM {$table} WHERE id = %d AND site_id = %s AND attachment_path <> '' AND attachment_deleted_at IS NULL",
                $lead_id,
                $site_id
            ));
        } else {
            $cutoff = gmdate('Y-m-d H:i:s', time() - max(0, $older_than_days) * DAY_IN_SECONDS);
            $rows = $wpdb->get_results($wpdb->prepare(
                "SELECT * FROM {$table} WHERE site_id = %s AND attachment_path <> '' AND attachment_deleted_at IS NULL AND created_at_gmt <= %s",
                $site_id,
                $cutoff
            ));
        }

        $deleted = 0;
        $now_gmt = current_time('mysql', true);
        foreach ($rows as $row) {
            $full = self::private_root() . '/' . ltrim((string) $row->attachment_path, '/');
            if (is_file($full)) {
                @unlink($full);
            }
            $wpdb->update($table, [
                'attachment_deleted_at' => $now_gmt,
                'updated_at_gmt'        => $now_gmt,
            ], ['id' => (int) $row->id]);
            AuditLog::record(
                'lead:attachment_deleted',
                'hg_lead',
                (int) $row->id,
                sprintf('type=%s;receipt=%s', $row->form_type, $row->receipt_code)
            );
            $deleted++;
        }
        return $deleted;
    }

    // ---------- 后台分权线索队列 ----------

    public static function register_admin_menu(): void
    {
        $user = wp_get_current_user();
        if (!$user || !$user->ID) {
            return;
        }
        if (!current_user_can('manage_options') && !current_user_can('read_private_hg_leads')) {
            return;
        }
        if (Roles::user_lead_categories($user) === [] && !current_user_can('manage_options')) {
            return;
        }
        $hook = add_menu_page(
            '线索队列',
            '线索队列',
            'read_private_hg_leads',
            'hg-leads',
            [self::class, 'render_admin_page'],
            'dashicons-email-alt',
            27
        );
        if (is_string($hook) && $hook !== '') {
            add_action('load-' . $hook, [self::class, 'guard_admin_page']);
        }
    }

    /**
     * 在 admin-header.php 输出前执行服务端类别鉴权，确保越权访问返回真实 HTTP 403 并审计留痕。
     */
    public static function guard_admin_page(): void
    {
        $user = wp_get_current_user();
        $allowed_cats = Roles::user_lead_categories($user);
        if (!current_user_can('manage_options') && (!current_user_can('read_private_hg_leads') || $allowed_cats === [])) {
            AuditLog::record('lead:queue_denied', 'hg_lead', 0, 'reason=no_category');
            wp_die('无权访问线索队列。', '禁止访问', ['response' => 403]);
        }

        $lead_id = isset($_GET['lead_id']) ? absint($_GET['lead_id']) : 0;
        if ($lead_id > 0) {
            global $wpdb;
            $lead = $wpdb->get_row($wpdb->prepare(
                "SELECT id, form_type FROM " . self::leads_table() . " WHERE id = %d AND site_id = %s LIMIT 1",
                $lead_id,
                self::site_id()
            ));
            if (!$lead || !in_array($lead->form_type, $allowed_cats, true)) {
                AuditLog::record('lead:read_denied', 'hg_lead', $lead_id, 'reason=forbidden');
                wp_die('无权查看该线索。', '禁止访问', ['response' => 403]);
            }
        }
    }

    public static function render_admin_page(): void
    {
        $user = wp_get_current_user();
        $allowed_cats = Roles::user_lead_categories($user);
        if (!current_user_can('manage_options') && (!current_user_can('read_private_hg_leads') || $allowed_cats === [])) {
            AuditLog::record('lead:queue_denied', 'hg_lead', 0, 'reason=no_category');
            wp_die('无权访问线索队列。', '禁止访问', ['response' => 403]);
        }

        $lead_id = isset($_GET['lead_id']) ? absint($_GET['lead_id']) : 0;
        if ($lead_id > 0) {
            self::render_admin_detail($lead_id, $allowed_cats);
            return;
        }

        global $wpdb;
        $leads = self::leads_table();
        $notifs = self::notifications_table();
        $site_id = self::site_id();

        $filter_type = isset($_GET['form_type']) ? sanitize_key(wp_unslash((string) $_GET['form_type'])) : '';
        $cats = ($filter_type !== '' && in_array($filter_type, $allowed_cats, true)) ? [$filter_type] : $allowed_cats;
        $placeholders = implode(',', array_fill(0, count($cats), '%s'));
        $params = array_merge([$site_id], $cats);

        $rows = $wpdb->get_results($wpdb->prepare(
            "SELECT l.*, n.status AS notify_status, n.attempts AS notify_attempts, n.last_error AS notify_error
             FROM {$leads} l
             LEFT JOIN {$notifs} n ON n.lead_id = l.id AND n.channel = 'email'
             WHERE l.site_id = %s AND l.form_type IN ({$placeholders})
             ORDER BY l.id DESC LIMIT 100",
            ...$params
        ));

        echo '<div class="wrap"><h1>线索队列</h1>';
        echo '<p>当前授权类别：' . esc_html(implode('、', array_map(static fn (string $c): string => self::FORM_TYPES[$c] ?? $c, $allowed_cats))) . '</p>';
        echo '<table class="widefat striped"><thead><tr>';
        foreach (['回执编号', '类别', '联系人', '处理状态', '通知状态', '附件', '提交时间', '操作'] as $th) {
            echo '<th>' . esc_html($th) . '</th>';
        }
        echo '</tr></thead><tbody>';
        if (!$rows) {
            echo '<tr><td colspan="8">暂无线索记录。</td></tr>';
        }
        foreach ($rows as $row) {
            $detail_url = admin_url('admin.php?page=hg-leads&lead_id=' . (int) $row->id);
            $att_text = '无';
            if ($row->attachment_token !== '') {
                $att_text = $row->attachment_deleted_at !== null ? '已清理' : esc_html($row->attachment_name);
            }
            $n_label = self::NOTIFY_STATUSES[$row->notify_status ?? 'pending'] ?? ($row->notify_status ?? 'pending');
            printf(
                '<tr><td><a href="%s">%s</a></td><td>%s</td><td>%s</td><td>%s</td><td>%s（%d次）</td><td>%s</td><td>%s</td><td><a href="%s">查看</a></td></tr>',
                esc_url($detail_url),
                esc_html($row->receipt_code),
                esc_html(self::FORM_TYPES[$row->form_type] ?? $row->form_type),
                esc_html($row->contact_name),
                esc_html(self::LEAD_STATUSES[$row->lead_status] ?? $row->lead_status),
                esc_html($n_label),
                (int) ($row->notify_attempts ?? 0),
                $att_text,
                esc_html(get_date_from_gmt($row->created_at_gmt, 'Y-m-d H:i')),
                esc_url($detail_url)
            );
        }
        echo '</tbody></table></div>';
    }

    private static function render_admin_detail(int $lead_id, array $allowed_cats): void
    {
        global $wpdb;
        $leads = self::leads_table();
        $notifs = self::notifications_table();

        $lead = $wpdb->get_row($wpdb->prepare(
            "SELECT l.*, n.status AS notify_status, n.attempts AS notify_attempts, n.last_error AS notify_error, n.recipient AS notify_recipient
             FROM {$leads} l
             LEFT JOIN {$notifs} n ON n.lead_id = l.id AND n.channel = 'email'
             WHERE l.id = %d AND l.site_id = %s LIMIT 1",
            $lead_id,
            self::site_id()
        ));

        if (!$lead || !in_array($lead->form_type, $allowed_cats, true)) {
            AuditLog::record('lead:read_denied', 'hg_lead', $lead_id, 'reason=forbidden');
            wp_die('无权查看该线索。', '禁止访问', ['response' => 403]);
        }

        echo '<div class="wrap"><h1>线索详情：' . esc_html($lead->receipt_code) . '</h1>';
        echo '<p><a href="' . esc_url(admin_url('admin.php?page=hg-leads')) . '">← 返回线索队列</a></p>';
        echo '<table class="form-table">';
        echo '<tr><th>类别</th><td>' . esc_html(self::FORM_TYPES[$lead->form_type] ?? $lead->form_type) . '</td></tr>';
        echo '<tr><th>提交时间</th><td>' . esc_html(get_date_from_gmt($lead->created_at_gmt, 'Y-m-d H:i:s')) . '</td></tr>';
        echo '<tr><th>联系人</th><td>' . esc_html($lead->contact_name) . '</td></tr>';
        echo '<tr><th>联系方式</th><td>' . esc_html($lead->contact_info ?: '（匿名未填写）') . '</td></tr>';
        echo '<tr><th>内容</th><td>' . nl2br(esc_html($lead->message)) . '</td></tr>';
        if ((int) $lead->context_id > 0) {
            echo '<tr><th>关联条目</th><td>#' . (int) $lead->context_id . ' ' . esc_html(get_the_title((int) $lead->context_id)) . '</td></tr>';
        }
        if ($lead->attachment_token !== '') {
            echo '<tr><th>私密附件</th><td>';
            if ($lead->attachment_deleted_at !== null) {
                echo '已于 ' . esc_html(get_date_from_gmt($lead->attachment_deleted_at, 'Y-m-d H:i:s')) . ' 清理';
            } else {
                printf(
                    '<a class="button" href="%s">下载私密附件（%s，%d 字节）</a>',
                    esc_url(self::download_url($lead->attachment_token)),
                    esc_html($lead->attachment_name),
                    (int) $lead->attachment_size
                );
                echo ' <form method="post" action="' . esc_url(admin_url('admin-post.php')) . '" style="display:inline">';
                echo '<input type="hidden" name="action" value="' . esc_attr(self::ACTION_ADMIN_DELETE_ATT) . '">';
                echo '<input type="hidden" name="lead_id" value="' . (int) $lead->id . '">';
                wp_nonce_field(self::ACTION_ADMIN_DELETE_ATT . '_' . $lead->id, '_wpnonce');
                echo '<button type="submit" class="button">清理附件</button></form>';
            }
            echo '</td></tr>';
        }

        $n_status = (string) ($lead->notify_status ?? 'pending');
        echo '<tr><th>通知状态</th><td>'
            . esc_html(self::NOTIFY_STATUSES[$n_status] ?? $n_status)
            . '（已尝试 ' . (int) ($lead->notify_attempts ?? 0) . ' 次，收件人：' . esc_html((string) ($lead->notify_recipient ?? '')) . '）';
        if (!empty($lead->notify_error)) {
            echo '<br><code>' . esc_html((string) $lead->notify_error) . '</code>';
        }
        echo ' <form method="post" action="' . esc_url(admin_url('admin-post.php')) . '" style="display:inline;margin-left:8px">';
        echo '<input type="hidden" name="action" value="' . esc_attr(self::ACTION_ADMIN_RETRY) . '">';
        echo '<input type="hidden" name="lead_id" value="' . (int) $lead->id . '">';
        wp_nonce_field(self::ACTION_ADMIN_RETRY . '_' . $lead->id, '_wpnonce');
        echo '<button type="submit" class="button">重试通知</button></form>';
        echo '</td></tr>';
        echo '</table>';

        echo '<form method="post" action="' . esc_url(admin_url('admin-post.php')) . '">';
        echo '<input type="hidden" name="action" value="' . esc_attr(self::ACTION_ADMIN_STATUS) . '">';
        echo '<input type="hidden" name="lead_id" value="' . (int) $lead->id . '">';
        wp_nonce_field(self::ACTION_ADMIN_STATUS . '_' . $lead->id, '_wpnonce');
        echo '<label for="hg-lead-status">处理状态：</label> <select id="hg-lead-status" name="lead_status">';
        foreach (self::LEAD_STATUSES as $k => $lbl) {
            printf('<option value="%s"%s>%s</option>', esc_attr($k), selected($lead->lead_status, $k, false), esc_html($lbl));
        }
        echo '</select> <button type="submit" class="button button-primary">保存状态</button></form></div>';
    }

    public static function handle_admin_status(): void
    {
        $lead_id = isset($_POST['lead_id']) ? absint($_POST['lead_id']) : 0;
        $lead = self::load_authorized_lead($lead_id, self::ACTION_ADMIN_STATUS);
        $next = isset($_POST['lead_status']) ? sanitize_key(wp_unslash((string) $_POST['lead_status'])) : '';
        if (isset(self::LEAD_STATUSES[$next]) && $next !== $lead->lead_status) {
            global $wpdb;
            $wpdb->update(self::leads_table(), [
                'lead_status'    => $next,
                'updated_at_gmt' => current_time('mysql', true),
            ], ['id' => $lead_id]);
            AuditLog::record('lead:status', 'hg_lead', $lead_id, $next);
        }
        wp_safe_redirect(admin_url('admin.php?page=hg-leads&lead_id=' . $lead_id . '&updated=1'));
        exit;
    }

    public static function handle_admin_retry(): void
    {
        $lead_id = isset($_POST['lead_id']) ? absint($_POST['lead_id']) : 0;
        self::load_authorized_lead($lead_id, self::ACTION_ADMIN_RETRY);
        $ok = self::dispatch_notification($lead_id);
        wp_safe_redirect(admin_url('admin.php?page=hg-leads&lead_id=' . $lead_id . '&retried=' . ($ok ? '1' : '0')));
        exit;
    }

    public static function handle_admin_delete_attachment(): void
    {
        $lead_id = isset($_POST['lead_id']) ? absint($_POST['lead_id']) : 0;
        self::load_authorized_lead($lead_id, self::ACTION_ADMIN_DELETE_ATT);
        self::cleanup_attachments(0, $lead_id);
        wp_safe_redirect(admin_url('admin.php?page=hg-leads&lead_id=' . $lead_id . '&att_deleted=1'));
        exit;
    }

    private static function load_authorized_lead(int $lead_id, string $action): object
    {
        if ($lead_id <= 0 || !is_user_logged_in()) {
            wp_die('无权操作。', '禁止访问', ['response' => 403]);
        }
        check_admin_referer($action . '_' . $lead_id);
        global $wpdb;
        $lead = $wpdb->get_row($wpdb->prepare(
            "SELECT * FROM " . self::leads_table() . " WHERE id = %d AND site_id = %s LIMIT 1",
            $lead_id,
            self::site_id()
        ));
        if (!$lead || !Roles::can_handle_lead_category(get_current_user_id(), (string) $lead->form_type)) {
            AuditLog::record('lead:action_denied', 'hg_lead', $lead_id, 'action=' . $action);
            wp_die('无权操作该类别线索。', '禁止访问', ['response' => 403]);
        }
        return $lead;
    }

    // ---------- WP-CLI 管理与演练入口 ----------

    public static function cli_dispatch(array $args, array $assoc_args): void
    {
        $sub = $args[0] ?? 'list';
        global $wpdb;
        $leads = self::leads_table();
        $notifs = self::notifications_table();

        if ($sub === 'list') {
            $rows = $wpdb->get_results($wpdb->prepare(
                "SELECT l.id, l.site_id, l.form_type, l.receipt_code, l.idem_key, l.lead_status, l.context_id,
                        l.attachment_token, l.attachment_name, l.attachment_size, l.attachment_sha256,
                        l.attachment_path, l.attachment_deleted_at, l.created_at_gmt,
                        n.status AS notify_status, n.attempts AS notify_attempts, n.last_error AS notify_error
                 FROM {$leads} l
                 LEFT JOIN {$notifs} n ON n.lead_id = l.id AND n.channel = 'email'
                 WHERE l.site_id = %s ORDER BY l.id ASC",
                self::site_id()
            ));
            \WP_CLI::line(wp_json_encode($rows, JSON_UNESCAPED_UNICODE));
            return;
        }

        if ($sub === 'retry-notify') {
            $id = isset($args[1]) ? absint($args[1]) : 0;
            if ($id <= 0) {
                \WP_CLI::error('请提供有效的线索 ID。');
            }
            $ok = self::dispatch_notification($id);
            \WP_CLI::line(wp_json_encode(['lead_id' => $id, 'sent' => $ok]));
            if (!$ok) {
                \WP_CLI::halt(1);
            }
            return;
        }

        if ($sub === 'cleanup') {
            $days = isset($assoc_args['days']) ? (int) $assoc_args['days'] : 0;
            $id = isset($assoc_args['id']) ? absint($assoc_args['id']) : 0;
            $deleted = self::cleanup_attachments($days, $id);
            \WP_CLI::line(wp_json_encode(['deleted' => $deleted]));
            return;
        }

        \WP_CLI::error('未知子命令：' . $sub . '（支持 list / retry-notify / cleanup）');
    }

    // ---------- 响应辅助 ----------

    private static function wants_json(): bool
    {
        $accept = strtolower((string) ($_SERVER['HTTP_ACCEPT'] ?? ''));
        $xhr = strtolower((string) ($_SERVER['HTTP_X_REQUESTED_WITH'] ?? ''));
        return str_contains($accept, 'application/json') || $xhr === 'xmlhttprequest';
    }

    private static function respond_success(
        string $back,
        string $receipt_code,
        string $form_type,
        bool $duplicate,
        bool $wants_json,
        bool $notify_ok = true
    ): void {
        if ($wants_json) {
            wp_send_json([
                'ok'           => true,
                'receipt_code' => $receipt_code,
                'form_type'    => $form_type,
                'duplicate'    => $duplicate,
                'notify_ok'    => $notify_ok,
            ], 200);
        }
        $url = add_query_arg([
            'lead'    => 'ok',
            'receipt' => $receipt_code,
            'type'    => $form_type,
        ], remove_query_arg(['lead', 'receipt', 'type'], $back));
        wp_safe_redirect($url);
        exit;
    }

    private static function respond_error(
        string $back,
        string $code,
        string $message,
        int $status,
        bool $wants_json
    ): void {
        if ($wants_json) {
            wp_send_json([
                'ok'      => false,
                'code'    => $code,
                'message' => $message,
            ], $status);
        }
        $url = add_query_arg('lead', $code, remove_query_arg(['lead', 'receipt', 'type'], $back));
        wp_safe_redirect($url);
        exit;
    }
}
