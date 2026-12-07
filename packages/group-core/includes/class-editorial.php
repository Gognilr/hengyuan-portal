<?php
namespace GroupCore;

defined('ABSPATH') || exit;

/**
 * 编辑工作流、重要内容双人复核、不可变审批快照与并发冲突守卫（P07 · V04/V07）。
 *
 * 规则：
 * 1. 重要内容（hg_disclosure / hg_procurement / hg_price）无 publish_posts 权限不可直接发布，
 *    返回明确无权提示（不再使用 wp_insert_post_empty_content 假装内容为空）。
 * 2. 双人复核：提交人 / 最后修改人禁止自审（服务端返回 403）。
 * 3. 不可变快照：批准时固化标题、正文、受管字段与附件字节副本到 uploads/hg-snapshots/；
 *    已发布记录的修订写入 _hg_pending_draft，新版获批前公众继续读取旧版及旧附件快照。
 * 4. 撤回：文章退为 draft 并标记 _hg_withdrawn=1，同步从列表、搜索、sitemap 与受控附件下载入口移除。
 * 5. 并发冲突：基于 _hg_edit_version 乐观锁拦截旧版本覆写并返回冲突提示。
 */
final class Editorial
{
    private const LEAD_STATUSES = [
        'new' => '新线索', 'in_progress' => '处理中', 'closed' => '已处理',
    ];

    public const NOTICE_KINDS = [
        'hg_disclosure' => [
            'disclosure'   => '信息公示',
            'announcement' => '正式公告',
            'result'       => '公示结果',
        ],
        'hg_procurement' => [
            'tender'        => '招标公告',
            'result'        => '中标/采购结果',
            'clarification' => '澄清/变更公告',
        ],
    ];

    /** 内部原子提交标志，避免审批系统自身写入主文章时被无权守卫误拦截。 */
    private static bool $internal_commit = false;

    /** 本次请求触发并发冲突的文章 ID 集合，防止覆盖 meta。 */
    private static array $conflict_post_ids = [];

    public static function register(): void
    {
        add_action('admin_menu', [self::class, 'review_menu']);
        add_action('admin_notices', [self::class, 'render_admin_notices']);

        // 线索处理
        add_action('add_meta_boxes_hg_lead', static function (): void {
            add_meta_box('hg-lead-handling', '线索处理', [self::class, 'lead_box'], 'hg_lead');
        });
        add_action('save_post_hg_lead', [self::class, 'save_lead']);

        // 公告与招采结构化字段 + 审批状态面板
        add_action('add_meta_boxes', [self::class, 'register_meta_boxes']);
        add_action('save_post', [self::class, 'save_notice_meta_and_version'], 20, 2);
        add_action('edit_form_after_title', [self::class, 'render_edit_version_field']);

        // 列表行操作：已发布重要内容提供「修订新版（待审）」入口
        add_filter('post_row_actions', [self::class, 'add_revise_row_action'], 10, 2);

        // 服务端写保护：去掉 wp_insert_post_empty_content，改为明确无权提示与乐观锁
        add_filter('wp_insert_post_data', [self::class, 'guard_post_data'], 10, 2);
        add_filter('wp_insert_post_data', [self::class, 'preserve_lead'], 10, 2);
        add_action('init', [self::class, 'register_rest_guards'], 20);

        // 后台审签与修订动作处理器
        add_action('admin_post_hg_review_action', [self::class, 'handle_review_action']);
        add_action('admin_post_hg_submit_revision', [self::class, 'handle_submit_revision']);

        // 受控附件快照下载端点
        add_action('template_redirect', [self::class, 'serve_snapshot_file'], 1);

        // 撤回内容从 sitemap 排除
        add_filter('wp_sitemaps_posts_query_args', [self::class, 'exclude_withdrawn_from_sitemap'], 10, 2);
    }

    /** 判断条目是否已撤回（_hg_withdrawn = '1'）。 */
    public static function is_withdrawn(int $post_id): bool
    {
        return $post_id > 0 && (string) get_post_meta($post_id, '_hg_withdrawn', true) === '1';
    }

    public static function register_rest_guards(): void
    {
        foreach (PostTypes::names() as $type) {
            if (!post_type_exists($type) || $type === 'hg_lead') {
                continue;
            }
            add_filter("rest_pre_insert_{$type}", [self::class, 'guard_rest_insert'], 10, 2);
        }
    }

    /**
     * REST API 写入守卫：明确返回 403 无权发布/自审错误，以及 409 并发编辑冲突。
     *
     * @param \stdClass|\WP_Error $prepared_post
     * @return \stdClass|\WP_Error
     */
    public static function guard_rest_insert($prepared_post, \WP_REST_Request $request)
    {
        if (is_wp_error($prepared_post)) {
            return $prepared_post;
        }
        $type = (string) ($prepared_post->post_type ?? '');
        $post_id = (int) ($prepared_post->ID ?? 0);
        $uid = get_current_user_id();

        // 1. 并发编辑冲突检测（支持 meta._hg_edit_version 或 header/param hg_edit_version / hg_base_modified_gmt）
        if ($post_id > 0) {
            $current_ver = self::get_edit_version($post_id);
            $req_ver = $request->get_param('hg_edit_version');
            if ($req_ver === null) {
                $meta = $request->get_param('meta');
                if (is_array($meta) && isset($meta['_hg_edit_version'])) {
                    $req_ver = $meta['_hg_edit_version'];
                }
            }
            if ($req_ver !== null && (int) $req_ver < $current_ver) {
                return new \WP_Error(
                    'hg_edit_conflict',
                    sprintf('编辑冲突：当前内容已更新至第 %d 版，您基于第 %d 版编辑，请刷新查看最新版本后再保存。', $current_ver, (int) $req_ver),
                    ['status' => 409, 'current_version' => $current_ver]
                );
            }
            $base_mod = $request->get_param('hg_base_modified_gmt');
            if (is_string($base_mod) && $base_mod !== '') {
                $stored = get_post($post_id);
                if ($stored && $stored->post_modified_gmt > $base_mod) {
                    return new \WP_Error(
                        'hg_edit_conflict',
                        '编辑冲突：该内容已被其他账号更新，请刷新查看最新版本后再保存。',
                        ['status' => 409, 'server_modified_gmt' => $stored->post_modified_gmt]
                    );
                }
            }
        }

        // 2. 重要内容发布权限与禁止自审守卫
        if ($uid > 0 && in_array($type, Roles::IMPORTANT, true)) {
            $next_status = (string) ($prepared_post->post_status ?? '');
            if (in_array($next_status, ['publish', 'future', 'private'], true)) {
                if (!current_user_can(Roles::post_caps($type)['publish_posts'])) {
                    return new \WP_Error(
                        'hg_publish_forbidden',
                        '无权直接发布重要内容，请提交审核由审核人员批准发布。',
                        ['status' => 403]
                    );
                }
                if ($post_id > 0) {
                    $submitter = self::get_submitter_id($post_id);
                    if ($submitter > 0 && $submitter === $uid) {
                        return new \WP_Error(
                            'hg_self_review_forbidden',
                            '禁止自审：提交人或最后修改人不能批准自己提交的重要内容。',
                            ['status' => 403]
                        );
                    }
                }
            }
        }

        return $prepared_post;
    }

    /**
     * 服务端写入守卫（经典编辑器/表单）：
     * - 重要内容无权直接发布时降级为 pending 并给明确中文提示；
     * - 并发编辑冲突时阻止覆写对方修改并给冲突提示。
     */
    public static function guard_post_data(array $data, array $postarr): array
    {
        if (self::$internal_commit) {
            return $data;
        }
        $type = (string) ($data['post_type'] ?? '');
        $uid = get_current_user_id();
        if ($uid <= 0 || !in_array($type, PostTypes::names(), true) || $type === 'hg_lead') {
            return $data;
        }
        if (($data['post_status'] ?? '') === 'auto-draft' || (defined('DOING_AUTOSAVE') && DOING_AUTOSAVE)) {
            return $data;
        }

        $post_id = (int) ($postarr['ID'] ?? 0);

        // 1. 乐观锁并发冲突检测
        if ($post_id > 0 && isset($_POST['hg_edit_version'])) {
            $submitted_ver = (int) $_POST['hg_edit_version'];
            $current_ver = self::get_edit_version($post_id);
            if ($submitted_ver < $current_ver) {
                self::$conflict_post_ids[$post_id] = true;
                $stored = get_post($post_id);
                if ($stored) {
                    $last_editor_id = (int) get_post_meta($post_id, '_hg_last_editor', true);
                    $editor_user = $last_editor_id > 0 ? get_userdata($last_editor_id) : null;
                    $editor_name = $editor_user ? $editor_user->display_name : '其他账号';
                    self::flash_notice(
                        $uid,
                        'error',
                        sprintf(
                            '编辑冲突：该内容已由「%s」于 %s 更新至第 %d 版，您的第 %d 版修改未覆盖对方内容，请刷新页面查看最新版本后再合并保存。',
                            $editor_name,
                            $stored->post_modified,
                            $current_ver,
                            $submitted_ver
                        )
                    );
                    AuditLog::record('edit:conflict', $type, $post_id, sprintf('submitted_v=%d current_v=%d', $submitted_ver, $current_ver));
                    foreach (['post_title', 'post_content', 'post_excerpt', 'post_status', 'post_name', 'post_date', 'post_date_gmt'] as $k) {
                        $data[$k] = wp_slash($stored->$k);
                    }
                    return $data;
                }
            }
        }

        // 2. 重要内容发布权限与自审守卫
        if (in_array($type, Roles::IMPORTANT, true)) {
            $status = (string) ($data['post_status'] ?? '');
            if (in_array($status, ['publish', 'future', 'private'], true)) {
                if (!current_user_can(Roles::post_caps($type)['publish_posts'])) {
                    $data['post_status'] = 'pending';
                    self::flash_notice($uid, 'error', '无权直接发布重要内容，已自动保存为「待审」状态，请由审核人员批准发布。');
                } elseif ($post_id > 0) {
                    $submitter = self::get_submitter_id($post_id);
                    $stored = get_post($post_id);
                    if ($stored && $stored->post_status === 'pending' && $submitter > 0 && $submitter === $uid) {
                        $data['post_status'] = 'pending';
                        self::flash_notice($uid, 'error', '禁止自审：提交人或最后修改人不能批准自己提交的重要内容。');
                    }
                }
            }
        }

        return $data;
    }

    public static function render_edit_version_field(\WP_Post $post): void
    {
        if (!in_array($post->post_type, PostTypes::names(), true) || $post->post_type === 'hg_lead') {
            return;
        }
        $ver = self::get_edit_version((int) $post->ID);
        printf('<input type="hidden" name="hg_edit_version" value="%d">', $ver);
    }

    public static function register_meta_boxes(): void
    {
        foreach (['hg_disclosure', 'hg_procurement'] as $type) {
            if (!post_type_exists($type)) {
                continue;
            }
            add_meta_box('hg-notice-meta', '公告 / 招采信息与正式附件', [self::class, 'notice_meta_box'], $type, 'normal', 'high');
        }
        foreach (Roles::IMPORTANT as $type) {
            if (!post_type_exists($type)) {
                continue;
            }
            add_meta_box('hg-approval-status', '审批状态与版本快照', [self::class, 'approval_status_box'], $type, 'side', 'high');
        }
    }

    public static function notice_meta_box(\WP_Post $post): void
    {
        wp_nonce_field('hg_notice_meta_' . $post->ID, 'hg_notice_meta_nonce');
        $type = $post->post_type;
        $doc_no = (string) get_post_meta($post->ID, 'document_no', true);
        $issuer = (string) get_post_meta($post->ID, 'issuer', true);
        $kind = (string) get_post_meta($post->ID, 'notice_kind', true);
        $pub_date = (string) get_post_meta($post->ID, 'publish_date', true);
        $eff_date = (string) get_post_meta($post->ID, 'effective_date', true);
        $exp_date = (string) get_post_meta($post->ID, 'expiry_date', true);
        $rel_id = absint(get_post_meta($post->ID, 'related_notice_id', true));
        $att_ids = (string) get_post_meta($post->ID, 'attachment_ids', true);

        $reject_reason = (string) get_post_meta($post->ID, '_hg_reject_reason', true);
        if ($reject_reason !== '') {
            printf(
                '<div class="notice notice-error inline"><p><strong>上次审核退回原因：</strong>%s</p></div>',
                esc_html($reject_reason)
            );
        }

        $candidates = get_posts([
            'post_type'      => $type,
            'post_status'    => ['publish', 'pending', 'draft'],
            'posts_per_page' => 100,
            'post__not_in'   => [$post->ID],
            'orderby'        => 'ID',
            'order'          => 'DESC',
        ]);

        echo '<table class="form-table"><tbody>';
        printf('<tr><th><label for="hg-doc-no">公告/招采编号</label></th><td><input id="hg-doc-no" type="text" name="hg_notice[document_no]" value="%s" class="regular-text" placeholder="如 HY-ZB-2026-001"></td></tr>', esc_attr($doc_no));
        printf('<tr><th><label for="hg-issuer">发布/采购主体</label></th><td><input id="hg-issuer" type="text" name="hg_notice[issuer]" value="%s" class="regular-text"></td></tr>', esc_attr($issuer));
        echo '<tr><th><label for="hg-notice-kind">公告类型</label></th><td><select id="hg-notice-kind" name="hg_notice[notice_kind]">';
        foreach (self::NOTICE_KINDS[$type] ?? [] as $k => $label) {
            printf('<option value="%s"%s>%s</option>', esc_attr($k), selected($kind, $k, false), esc_html($label));
        }
        echo '</select></td></tr>';
        printf('<tr><th><label for="hg-pub-date">发布日期</label></th><td><input id="hg-pub-date" type="date" name="hg_notice[publish_date]" value="%s"></td></tr>', esc_attr($pub_date));
        if ($type === 'hg_disclosure') {
            printf('<tr><th><label for="hg-eff-date">生效日期</label></th><td><input id="hg-eff-date" type="date" name="hg_notice[effective_date]" value="%s"></td></tr>', esc_attr($eff_date));
        }
        printf('<tr><th><label for="hg-exp-date">截止/失效日期</label></th><td><input id="hg-exp-date" type="date" name="hg_notice[expiry_date]" value="%s"></td></tr>', esc_attr($exp_date));
        echo '<tr><th><label for="hg-rel-notice">关联原公告（用于公告/结果互链）</label></th><td><select id="hg-rel-notice" name="hg_notice[related_notice_id]">';
        echo '<option value="0">无关联</option>';
        foreach ($candidates as $cand) {
            $cno = (string) get_post_meta($cand->ID, 'document_no', true);
            printf(
                '<option value="%d"%s>%s%s (#%d)</option>',
                $cand->ID,
                selected($rel_id, $cand->ID, false),
                $cno !== '' ? '[' . esc_html($cno) . '] ' : '',
                esc_html($cand->post_title),
                $cand->ID
            );
        }
        echo '</select></td></tr>';
        printf('<tr><th><label for="hg-att-ids">正式附件 ID（逗号分隔）</label></th><td><input id="hg-att-ids" type="text" name="hg_notice[attachment_ids]" value="%s" class="regular-text" placeholder="如 12,15"><p class="description">审批通过时将按字节固化为不可变快照，后续替换附件不影响旧版本。</p></td></tr>', esc_attr($att_ids));
        echo '</tbody></table>';
    }

    public static function approval_status_box(\WP_Post $post): void
    {
        $snap = get_post_meta($post->ID, '_hg_approved_snapshot', true);
        $pending = get_post_meta($post->ID, '_hg_pending_draft', true);
        $scheduled = get_post_meta($post->ID, '_hg_scheduled_snapshot', true);
        $withdrawn = get_post_meta($post->ID, '_hg_withdrawn', true) === '1';

        if ($withdrawn) {
            echo '<p><strong style="color:#962C26">状态：已撤回</strong></p>';
            $reason = (string) get_post_meta($post->ID, '_hg_withdrawn_reason', true);
            if ($reason !== '') {
                echo '<p>撤回原因：' . esc_html($reason) . '</p>';
            }
        } elseif (is_array($snap) && !empty($snap['version'])) {
            printf('<p><strong>当前公开快照：</strong>v%d（%s）</p>', (int) $snap['version'], esc_html((string) ($snap['approved_at'] ?? '')));
        } else {
            echo '<p>尚未审批发布（无公开快照）。</p>';
        }

        if (is_array($scheduled) && !empty($scheduled['publish_at_gmt'])) {
            printf('<p><strong>待定时发布：</strong>v%d · 计划时间 %s (UTC)</p>', (int) ($scheduled['version'] ?? 0), esc_html((string) $scheduled['publish_at_gmt']));
        }
        if (is_array($pending) && get_post_meta($post->ID, '_hg_pending_review', true) === '1') {
            echo '<p><strong>修订状态：</strong>存在新版待审核（获批前公众继续读取旧版）</p>';
        }
        printf('<p>编辑版本号：v%d</p>', self::get_edit_version((int) $post->ID));
    }

    public static function save_notice_meta_and_version(int $post_id, \WP_Post $post): void
    {
        if (self::$internal_commit || (defined('DOING_AUTOSAVE') && DOING_AUTOSAVE) || wp_is_post_revision($post_id)) {
            return;
        }
        if (!in_array($post->post_type, PostTypes::names(), true) || $post->post_type === 'hg_lead') {
            return;
        }
        if (!empty(self::$conflict_post_ids[$post_id])) {
            return;
        }

        $uid = get_current_user_id();
        if ($uid > 0) {
            $next_ver = self::get_edit_version($post_id) + 1;
            update_post_meta($post_id, '_hg_edit_version', $next_ver);
            update_post_meta($post_id, '_hg_last_editor', $uid);
            if (in_array($post->post_type, Roles::IMPORTANT, true) && in_array($post->post_status, ['draft', 'pending'], true)) {
                update_post_meta($post_id, '_hg_submitted_by', $uid);
                update_post_meta($post_id, '_hg_submitted_at', current_time('mysql', true));
                if ($post->post_status === 'pending') {
                    delete_post_meta($post_id, '_hg_reject_reason');
                }
            }
        }

        if (in_array($post->post_type, ['hg_disclosure', 'hg_procurement'], true)
            && isset($_POST['hg_notice_meta_nonce'], $_POST['hg_notice'])
            && is_array($_POST['hg_notice'])
            && wp_verify_nonce(sanitize_text_field(wp_unslash($_POST['hg_notice_meta_nonce'])), 'hg_notice_meta_' . $post_id)
            && current_user_can('edit_post', $post_id)) {
            $raw = wp_unslash($_POST['hg_notice']);
            foreach (['document_no', 'issuer', 'notice_kind', 'publish_date', 'effective_date', 'expiry_date'] as $key) {
                if (array_key_exists($key, $raw)) {
                    update_post_meta($post_id, $key, sanitize_text_field((string) $raw[$key]));
                }
            }
            if (array_key_exists('related_notice_id', $raw)) {
                update_post_meta($post_id, 'related_notice_id', absint($raw['related_notice_id']));
            }
            if (array_key_exists('attachment_ids', $raw)) {
                $ids = self::parse_id_list((string) $raw['attachment_ids']);
                update_post_meta($post_id, 'attachment_ids', implode(',', $ids));
            }
        }
    }

    public static function add_revise_row_action(array $actions, \WP_Post $post): array
    {
        if (!in_array($post->post_type, Roles::IMPORTANT, true) || $post->post_status !== 'publish') {
            return $actions;
        }
        if (Roles::can_revise_published(get_current_user_id(), (int) $post->ID)) {
            $url = admin_url('admin.php?page=hg-revise&post=' . $post->ID);
            $actions['hg_revise'] = '<a href="' . esc_url($url) . '">修订新版（待审）</a>';
        }
        return $actions;
    }

    public static function review_menu(): void
    {
        if (self::review_types()) {
            add_menu_page('待审内容', '待审内容', 'hg_review_queue', 'hg-review',
                [self::class, 'review_page'], 'dashicons-visibility', 26);
        }
        // 隐藏子菜单：供有编辑权限的账号修订已发布重要内容
        add_submenu_page(null, '修订已发布内容（待审）', '修订新版', 'read', 'hg-revise', [self::class, 'revise_page']);
    }

    private static function review_types(): array
    {
        return array_values(array_filter(Roles::IMPORTANT, static fn (string $type): bool =>
            post_type_exists($type) && current_user_can('hg_review_' . $type)));
    }

    public static function render_admin_notices(): void
    {
        $uid = get_current_user_id();
        if ($uid <= 0) {
            return;
        }
        $flash = get_transient('hg_editorial_notice_' . $uid);
        if (is_array($flash) && !empty($flash['message'])) {
            delete_transient('hg_editorial_notice_' . $uid);
            $cls = ($flash['type'] ?? 'info') === 'error' ? 'notice-error' : 'notice-success';
            printf('<div class="notice %s is-dismissible hg-editorial-notice"><p>%s</p></div>', esc_attr($cls), esc_html((string) $flash['message']));
        }
    }

    private static function flash_notice(int $uid, string $type, string $message): void
    {
        set_transient('hg_editorial_notice_' . $uid, ['type' => $type, 'message' => $message], 120);
    }

    /**
     * 修订新版工作台（针对已发布的重要内容，编辑提交新版待审而不改动已公开旧版）。
     */
    public static function revise_page(): void
    {
        $post_id = absint($_GET['post'] ?? 0);
        $post = $post_id > 0 ? get_post($post_id) : null;
        if (!$post || !in_array($post->post_type, Roles::IMPORTANT, true)) {
            wp_die('目标重要内容不存在。', '', ['response' => 404]);
        }
        if (!Roles::can_revise_published(get_current_user_id(), $post_id)) {
            wp_die('无权修订该重要内容。', '', ['response' => 403]);
        }

        $snap = self::get_public_snapshot($post_id);
        $pending = get_post_meta($post_id, '_hg_pending_draft', true);
        $is_pending = is_array($pending) && get_post_meta($post_id, '_hg_pending_review', true) === '1';
        $source = is_array($pending) ? $pending : [
            'title'          => $snap['title'] ?? $post->post_title,
            'content'        => $snap['content'] ?? $post->post_content,
            'meta'           => $snap['meta'] ?? self::collect_post_meta($post_id, $post->post_type),
            'attachment_ids' => self::collect_attachment_ids($post_id),
        ];
        $meta = is_array($source['meta'] ?? null) ? $source['meta'] : [];
        $att_ids = is_array($source['attachment_ids'] ?? null) ? $source['attachment_ids'] : [];
        $edit_ver = self::get_edit_version($post_id);
        $reject_reason = (string) get_post_meta($post_id, '_hg_reject_reason', true);

        echo '<div class="wrap"><h1>修订已发布重要内容（提交待审）</h1>';
        echo '<p>当前编辑对象：<strong>#' . (int) $post_id . ' ' . esc_html($post->post_title) . '</strong>';
        if (is_array($snap) && !empty($snap['version'])) {
            echo ' · 当前公开生效快照：<code>v' . (int) $snap['version'] . '</code>（新版获批前公众将继续读取此旧版及旧附件）';
        }
        echo '</p>';

        if ($reject_reason !== '') {
            printf('<div class="notice notice-error inline"><p><strong>审核退回原因：</strong>%s</p></div>', esc_html($reject_reason));
        }
        if ($is_pending) {
            echo '<div class="notice notice-info inline"><p>当前已有待审修订版，可继续修改并重新提交审核。</p></div>';
        }

        echo '<form method="post" action="' . esc_url(admin_url('admin-post.php')) . '" enctype="multipart/form-data">';
        wp_nonce_field('hg_submit_revision_' . $post_id, 'hg_revision_nonce');
        echo '<input type="hidden" name="action" value="hg_submit_revision">';
        echo '<input type="hidden" name="post_id" value="' . (int) $post_id . '">';
        echo '<input type="hidden" name="hg_edit_version" value="' . (int) $edit_ver . '">';

        echo '<table class="form-table"><tbody>';
        printf('<tr><th><label for="rev-title">标题</label></th><td><input id="rev-title" name="rev_title" type="text" class="large-text" value="%s" required></td></tr>', esc_attr((string) ($source['title'] ?? '')));
        printf('<tr><th><label for="rev-content">正文内容</label></th><td><textarea id="rev-content" name="rev_content" rows="8" class="large-text">%s</textarea></td></tr>', esc_textarea((string) ($source['content'] ?? '')));

        if (in_array($post->post_type, ['hg_disclosure', 'hg_procurement'], true)) {
            printf('<tr><th><label for="rev-doc-no">公告/招采编号</label></th><td><input id="rev-doc-no" name="rev_meta[document_no]" type="text" class="regular-text" value="%s"></td></tr>', esc_attr((string) ($meta['document_no'] ?? '')));
            printf('<tr><th><label for="rev-issuer">发布/采购主体</label></th><td><input id="rev-issuer" name="rev_meta[issuer]" type="text" class="regular-text" value="%s"></td></tr>', esc_attr((string) ($meta['issuer'] ?? '')));
            printf('<tr><th><label for="rev-exp-date">截止/失效日期</label></th><td><input id="rev-exp-date" name="rev_meta[expiry_date]" type="date" value="%s"></td></tr>', esc_attr((string) ($meta['expiry_date'] ?? '')));
            printf('<tr><th><label for="rev-rel-id">关联原公告 ID</label></th><td><input id="rev-rel-id" name="rev_meta[related_notice_id]" type="number" min="0" value="%d"></td></tr>', absint($meta['related_notice_id'] ?? 0));
            printf('<tr><th><label for="rev-att-ids">新版附件 ID（逗号分隔）</label></th><td><input id="rev-att-ids" name="rev_attachment_ids" type="text" class="regular-text" value="%s"></td></tr>', esc_attr(implode(',', array_map('intval', $att_ids))));
            echo '<tr><th><label for="rev-new-file">上传并替换为新附件（可选）</label></th><td><input id="rev-new-file" name="hg_new_attachment" type="file"><p class="description">上传后将仅绑定到新版待审快照，已公开旧版附件快照保持原样。</p></td></tr>';
        } elseif ($post->post_type === 'hg_price') {
            printf('<tr><th><label for="rev-pid">关联产品 ID</label></th><td><input id="rev-pid" name="rev_meta[product_id]" type="number" value="%d" required></td></tr>', absint($meta['product_id'] ?? 0));
            printf('<tr><th><label for="rev-grade">牌号</label></th><td><input id="rev-grade" name="rev_meta[grade_key]" type="text" value="%s"></td></tr>', esc_attr((string) ($meta['grade_key'] ?? '')));
            printf('<tr><th><label for="rev-quote">报价金额（十进制）</label></th><td><input id="rev-quote" name="rev_meta[quote]" type="text" value="%s"></td></tr>', esc_attr((string) ($meta['quote'] ?? '')));
            printf('<tr><th><label for="rev-cur">币种</label></th><td><input id="rev-cur" name="rev_meta[currency]" type="text" value="%s"></td></tr>', esc_attr((string) ($meta['currency'] ?? 'CNY')));
            printf('<tr><th><label for="rev-unit">计量单位</label></th><td><input id="rev-unit" name="rev_meta[unit]" type="text" value="%s" required></td></tr>', esc_attr((string) ($meta['unit'] ?? '')));
            printf('<tr><th><label for="rev-from">有效期起（含）</label></th><td><input id="rev-from" name="rev_meta[valid_from]" type="date" value="%s" required></td></tr>', esc_attr((string) ($meta['valid_from'] ?? '')));
            printf('<tr><th><label for="rev-to">有效期止（不含）</label></th><td><input id="rev-to" name="rev_meta[valid_to]" type="date" value="%s" required></td></tr>', esc_attr((string) ($meta['valid_to'] ?? '')));
            printf('<tr><th><label for="rev-note">备注</label></th><td><input id="rev-note" name="rev_meta[note]" type="text" class="large-text" value="%s"></td></tr>', esc_attr((string) ($meta['note'] ?? '')));
        }
        echo '</tbody></table>';
        submit_button('提交新版审核（不影响已公开旧版）', 'primary', 'submit', true);
        echo '</form></div>';
    }

    public static function handle_submit_revision(): void
    {
        $post_id = absint($_POST['post_id'] ?? 0);
        if ($post_id <= 0 || !wp_verify_nonce(sanitize_text_field(wp_unslash($_POST['hg_revision_nonce'] ?? '')), 'hg_submit_revision_' . $post_id)) {
            wp_die('无效的修订请求或安全令牌已过期。', '', ['response' => 403]);
        }
        $uid = get_current_user_id();
        if (!Roles::can_revise_published($uid, $post_id)) {
            wp_die('无权提交该内容的修订版本。', '', ['response' => 403]);
        }

        $post = get_post($post_id);
        $submitted_ver = (int) ($_POST['hg_edit_version'] ?? 0);
        $current_ver = self::get_edit_version($post_id);
        $redirect = admin_url('admin.php?page=hg-revise&post=' . $post_id);

        if ($submitted_ver > 0 && $submitted_ver < $current_ver) {
            self::flash_notice($uid, 'error', sprintf('编辑冲突：当前内容已更新至第 %d 版，您基于第 %d 版提交的修订未覆盖最新内容，请刷新后重新提交。', $current_ver, $submitted_ver));
            AuditLog::record('edit:conflict', $post->post_type, $post_id, sprintf('revise submitted_v=%d current_v=%d', $submitted_ver, $current_ver));
            wp_safe_redirect($redirect);
            exit;
        }

        $title = sanitize_text_field(wp_unslash((string) ($_POST['rev_title'] ?? $post->post_title)));
        $content = wp_kses_post(wp_unslash((string) ($_POST['rev_content'] ?? $post->post_content)));
        $raw_meta = isset($_POST['rev_meta']) && is_array($_POST['rev_meta']) ? wp_unslash($_POST['rev_meta']) : [];
        $meta = self::collect_post_meta($post_id, $post->post_type);
        foreach ($raw_meta as $k => $v) {
            $meta[sanitize_key((string) $k)] = sanitize_text_field((string) $v);
        }

        if ($post->post_type === 'hg_price') {
            $validated = Prices::validate_data($meta, $post_id, false);
            if (is_wp_error($validated)) {
                self::flash_notice($uid, 'error', $validated->get_error_message());
                wp_safe_redirect($redirect);
                exit;
            }
            $meta = $validated;
        }

        $att_ids = self::parse_id_list(sanitize_text_field(wp_unslash((string) ($_POST['rev_attachment_ids'] ?? ''))));
        if (!empty($_FILES['hg_new_attachment']['name'])) {
            require_once ABSPATH . 'wp-admin/includes/file.php';
            require_once ABSPATH . 'wp-admin/includes/media.php';
            require_once ABSPATH . 'wp-admin/includes/image.php';
            $uploaded_id = media_handle_upload('hg_new_attachment', 0);
            if (is_wp_error($uploaded_id)) {
                self::flash_notice($uid, 'error', '新附件上传失败：' . $uploaded_id->get_error_message());
                wp_safe_redirect($redirect);
                exit;
            }
            $att_ids = [(int) $uploaded_id];
        }

        $res = self::submit_revision($post_id, $uid, [
            'title'          => $title,
            'content'        => $content,
            'excerpt'        => $post->post_excerpt,
            'meta'           => $meta,
            'attachment_ids' => $att_ids,
        ]);

        if (is_wp_error($res)) {
            self::flash_notice($uid, 'error', $res->get_error_message());
        } else {
            self::flash_notice($uid, 'success', '新版修订已提交审核；在审核人员批准前，公众将继续读取已批准的旧版本及旧附件。');
        }
        wp_safe_redirect($redirect);
        exit;
    }

    /**
     * 为已发布重要内容提交新版待审草稿（不改动已审批公开快照）。
     *
     * @param array{title?:string,content?:string,excerpt?:string,meta?:array<string,mixed>,attachment_ids?:int[]} $payload
     * @return array<string,mixed>|\WP_Error
     */
    public static function submit_revision(int $post_id, int $user_id, array $payload): array|\WP_Error
    {
        $post = get_post($post_id);
        if (!$post || !in_array($post->post_type, Roles::IMPORTANT, true)) {
            return new \WP_Error('hg_invalid_post', '无效的重要内容。', ['status' => 404]);
        }
        if (!Roles::can_revise_published($user_id, $post_id)) {
            return new \WP_Error('hg_revise_forbidden', '无权修订该重要内容。', ['status' => 403]);
        }

        $meta = is_array($payload['meta'] ?? null) ? $payload['meta'] : self::collect_post_meta($post_id, $post->post_type);
        if ($post->post_type === 'hg_price') {
            $validated = Prices::validate_data($meta, $post_id, false);
            if (is_wp_error($validated)) {
                return $validated;
            }
            $meta = $validated;
        }

        $snap = self::get_public_snapshot($post_id);
        $draft = [
            'title'          => (string) ($payload['title'] ?? $post->post_title),
            'content'        => (string) ($payload['content'] ?? $post->post_content),
            'excerpt'        => (string) ($payload['excerpt'] ?? $post->post_excerpt),
            'meta'           => $meta,
            'attachment_ids' => array_values(array_unique(array_filter(array_map('absint', (array) ($payload['attachment_ids'] ?? []))))),
            'submitted_by'   => $user_id,
            'submitted_at'   => current_time('mysql', true),
            'base_version'   => (int) ($snap['version'] ?? 0),
        ];

        update_post_meta($post_id, '_hg_pending_draft', $draft);
        update_post_meta($post_id, '_hg_pending_review', '1');
        update_post_meta($post_id, '_hg_submitted_by', $user_id);
        update_post_meta($post_id, '_hg_submitted_at', $draft['submitted_at']);
        delete_post_meta($post_id, '_hg_reject_reason');
        update_post_meta($post_id, '_hg_edit_version', self::get_edit_version($post_id) + 1);
        update_post_meta($post_id, '_hg_last_editor', $user_id);

        AuditLog::record('review:revision_submitted', $post->post_type, $post_id, 'base_v=' . $draft['base_version']);
        return $draft;
    }

    /**
     * 待审队列管理页：支持批准立即发布、批准定时发布、退回（附原因），以及已发布重要内容撤回与版本追溯。
     */
    public static function review_page(): void
    {
        $types = self::review_types();
        if (!$types || !current_user_can('hg_review_queue')) {
            wp_die('无权查看待审内容。', '', ['response' => 403]);
        }

        $uid = get_current_user_id();
        $pending_posts = get_posts([
            'post_type'      => $types,
            'post_status'    => 'pending',
            'posts_per_page' => 50,
            'orderby'        => ['modified' => 'DESC', 'ID' => 'DESC'],
        ]);
        $revision_posts = get_posts([
            'post_type'      => $types,
            'post_status'    => 'publish',
            'posts_per_page' => 50,
            'meta_key'       => '_hg_pending_review',
            'meta_value'     => '1',
            'orderby'        => ['modified' => 'DESC', 'ID' => 'DESC'],
        ]);

        $queue = [];
        foreach (array_merge($revision_posts, $pending_posts) as $p) {
            $queue[$p->ID] = $p;
        }

        echo '<div class="wrap"><h1>待审内容</h1>';
        if (!$queue) {
            echo '<p>暂无待审内容。</p>';
        }

        foreach ($queue as $post) {
            $is_revision = ($post->post_status === 'publish' && get_post_meta($post->ID, '_hg_pending_review', true) === '1');
            $draft = $is_revision ? get_post_meta($post->ID, '_hg_pending_draft', true) : null;
            $title = is_array($draft) ? (string) ($draft['title'] ?? $post->post_title) : $post->post_title;
            $content = is_array($draft) ? (string) ($draft['content'] ?? $post->post_content) : $post->post_content;
            $meta = is_array($draft) && is_array($draft['meta'] ?? null)
                ? $draft['meta']
                : self::collect_post_meta((int) $post->ID, $post->post_type);
            $att_ids = is_array($draft) && is_array($draft['attachment_ids'] ?? null)
                ? $draft['attachment_ids']
                : self::collect_attachment_ids((int) $post->ID);
            $submitter_id = self::get_submitter_id((int) $post->ID);
            $submitter = $submitter_id > 0 ? get_userdata($submitter_id) : null;
            $is_self = ($submitter_id > 0 && $submitter_id === $uid);
            $type_label = get_post_type_object($post->post_type)?->labels->name ?? $post->post_type;

            echo '<article class="card hg-review-item" data-post-id="' . (int) $post->ID . '" style="max-width:960px;margin:16px 0;padding:16px;">';
            printf(
                '<h2>%s <span style="font-size:13px;font-weight:normal;color:#47534D;">[%s · #%d · %s]</span></h2>',
                esc_html($title),
                esc_html($type_label),
                (int) $post->ID,
                $is_revision ? '已发布修订版待审' : '首次发布待审'
            );
            printf(
                '<p>提交人：%s（#%d） · 更新时间：%s</p>',
                esc_html($submitter ? $submitter->display_name : '未知'),
                $submitter_id,
                esc_html(get_the_modified_date('Y-m-d H:i', $post))
            );
            if (!empty($meta['document_no']) || !empty($meta['expiry_date'])) {
                printf(
                    '<p><strong>编号：</strong>%s · <strong>截止日期：</strong>%s</p>',
                    esc_html((string) ($meta['document_no'] ?? '—')),
                    esc_html((string) ($meta['expiry_date'] ?? '—'))
                );
            }
            if ($post->post_type === 'hg_price') {
                printf(
                    '<p><strong>报价摘要：</strong>产品 #%d · 牌号 %s · 金额 %s %s / %s · 有效期 [%s, %s)</p>',
                    absint($meta['product_id'] ?? 0),
                    esc_html((string) (($meta['grade_key'] ?? '') !== '' ? $meta['grade_key'] : '通用')),
                    esc_html((string) (($meta['quote'] ?? '') !== '' ? $meta['quote'] : '缺值(询价)')),
                    esc_html((string) ($meta['currency'] ?? 'CNY')),
                    esc_html((string) ($meta['unit'] ?? '')),
                    esc_html((string) ($meta['valid_from'] ?? '')),
                    esc_html((string) ($meta['valid_to'] ?? ''))
                );
            }
            echo '<div style="background:#F1F4F1;padding:10px 12px;margin:8px 0;">' . wp_kses_post(wpautop($content)) . '</div>';
            if ($att_ids !== []) {
                echo '<p><strong>待批附件：</strong>';
                $labels = [];
                foreach ($att_ids as $aid) {
                    $file = get_attached_file($aid);
                    $labels[] = sprintf('#%d %s', $aid, $file ? basename($file) : get_the_title($aid));
                }
                echo esc_html(implode('、', $labels)) . '</p>';
            }

            if ($is_self) {
                echo '<p class="hg-self-review-warning" style="color:#962C26;font-weight:600;">禁止自审：您是本条内容的提交人/最后修改人，按双人复核规则需由其他审核人员批准。</p>';
            }

            echo '<form method="post" action="' . esc_url(admin_url('admin-post.php')) . '" style="margin-top:12px;">';
            wp_nonce_field('hg_review_action_' . $post->ID, 'hg_review_nonce');
            echo '<input type="hidden" name="action" value="hg_review_action">';
            echo '<input type="hidden" name="post_id" value="' . (int) $post->ID . '">';

            echo '<div style="display:flex;gap:12px;flex-wrap:wrap;align-items:center;margin-bottom:10px;">';
            printf(
                '<button type="submit" name="decision" value="approve" class="button button-primary"%s>批准并立即发布</button>',
                $is_self ? ' disabled aria-disabled="true"' : ''
            );
            echo '<label>定时发布（Asia/Shanghai）：<input type="text" name="scheduled_at" placeholder="YYYY-MM-DD HH:MM" style="width:170px;"></label>';
            printf(
                '<button type="submit" name="decision" value="schedule" class="button"%s>批准并定时发布</button>',
                $is_self ? ' disabled aria-disabled="true"' : ''
            );
            echo '</div>';

            echo '<div style="display:flex;gap:8px;align-items:center;flex-wrap:wrap;">';
            echo '<input type="text" name="reject_reason" placeholder="填写退回原因（退回必填）" class="regular-text">';
            echo '<button type="submit" name="decision" value="reject" class="button button-secondary">退回修改</button>';
            echo '</div>';
            echo '</form></article>';
        }

        // 已发布重要内容管理（支持撤回与查看当前快照版本）
        $published = get_posts([
            'post_type'      => $types,
            'post_status'    => ['publish', 'future'],
            'posts_per_page' => 30,
            'orderby'        => 'ID',
            'order'          => 'DESC',
        ]);
        echo '<hr style="margin:28px 0 18px;"><h2>已发布 / 待定时重要内容管理</h2>';
        if (!$published) {
            echo '<p>暂无已发布重要内容。</p>';
        } else {
            echo '<table class="widefat striped"><thead><tr><th>ID</th><th>类型</th><th>标题</th><th>状态 / 快照版本</th><th>撤回操作</th></tr></thead><tbody>';
            foreach ($published as $p) {
                $snap = get_post_meta($p->ID, '_hg_approved_snapshot', true);
                $sched = get_post_meta($p->ID, '_hg_scheduled_snapshot', true);
                $ver_txt = is_array($snap) && !empty($snap['version']) ? '公开 v' . (int) $snap['version'] : '无快照';
                if (is_array($sched) && !empty($sched['publish_at_gmt'])) {
                    $ver_txt .= ' · 定时 v' . (int) ($sched['version'] ?? 0) . ' @ ' . (string) $sched['publish_at_gmt'] . ' UTC';
                }
                echo '<tr data-published-id="' . (int) $p->ID . '">';
                echo '<td>#' . (int) $p->ID . '</td>';
                echo '<td>' . esc_html(get_post_type_object($p->post_type)?->labels->name ?? $p->post_type) . '</td>';
                echo '<td>' . esc_html($p->post_title) . '</td>';
                echo '<td>' . esc_html($p->post_status . ' · ' . $ver_txt) . '</td>';
                echo '<td><form method="post" action="' . esc_url(admin_url('admin-post.php')) . '" style="display:flex;gap:6px;align-items:center;">';
                wp_nonce_field('hg_review_action_' . $p->ID, 'hg_review_nonce');
                echo '<input type="hidden" name="action" value="hg_review_action">';
                echo '<input type="hidden" name="post_id" value="' . (int) $p->ID . '">';
                echo '<input type="text" name="withdraw_reason" placeholder="撤回原因" style="width:180px;">';
                echo '<button type="submit" name="decision" value="withdraw" class="button">撤回公开</button>';
                echo '</form></td></tr>';
            }
            echo '</tbody></table>';
        }
        echo '</div>';
    }

    public static function handle_review_action(): void
    {
        $post_id = absint($_POST['post_id'] ?? 0);
        $decision = sanitize_key((string) ($_POST['decision'] ?? ''));
        if ($post_id <= 0 || !wp_verify_nonce(sanitize_text_field(wp_unslash($_POST['hg_review_nonce'] ?? '')), 'hg_review_action_' . $post_id)) {
            wp_die('无效的审核请求或安全令牌已过期。', '', ['response' => 403]);
        }
        $post = get_post($post_id);
        if (!$post || !in_array($post->post_type, Roles::IMPORTANT, true)) {
            wp_die('目标内容不存在或不属于审核范围。', '', ['response' => 404]);
        }
        if (!current_user_can('hg_review_queue') || !current_user_can('hg_review_' . $post->post_type)) {
            wp_die('无权执行该重要内容的审核操作。', '', ['response' => 403]);
        }

        $uid = get_current_user_id();
        $redirect = admin_url('admin.php?page=hg-review');

        if ($decision === 'approve') {
            $res = self::approve_and_publish($post_id, $uid);
            if (is_wp_error($res)) {
                $status = (int) (($res->get_error_data()['status'] ?? 0));
                if ($status === 403) {
                    wp_die(esc_html($res->get_error_message()), '', ['response' => 403]);
                }
                self::flash_notice($uid, 'error', $res->get_error_message());
            } else {
                self::flash_notice($uid, 'success', sprintf('已批准 #%d 并切换为公开版本 v%d。', $post_id, (int) $res['version']));
            }
        } elseif ($decision === 'schedule') {
            $raw_time = trim(sanitize_text_field(wp_unslash((string) ($_POST['scheduled_at'] ?? ''))));
            $gmt = self::parse_local_datetime_to_gmt($raw_time);
            if ($gmt === null) {
                self::flash_notice($uid, 'error', '定时发布时间格式无效，请使用 YYYY-MM-DD HH:MM（Asia/Shanghai）。');
                wp_safe_redirect($redirect);
                exit;
            }
            $res = self::approve_and_schedule($post_id, $uid, $gmt);
            if (is_wp_error($res)) {
                $status = (int) (($res->get_error_data()['status'] ?? 0));
                if ($status === 403) {
                    wp_die(esc_html($res->get_error_message()), '', ['response' => 403]);
                }
                self::flash_notice($uid, 'error', $res->get_error_message());
            } else {
                self::flash_notice($uid, 'success', sprintf('已批准 #%d 为定时版本 v%d，将于 %s (UTC) 自动切换发布。', $post_id, (int) $res['version'], $gmt));
            }
        } elseif ($decision === 'reject') {
            $reason = trim(sanitize_text_field(wp_unslash((string) ($_POST['reject_reason'] ?? ''))));
            $res = self::reject_post($post_id, $uid, $reason);
            if (is_wp_error($res)) {
                self::flash_notice($uid, 'error', $res->get_error_message());
            } else {
                self::flash_notice($uid, 'success', sprintf('已退回 #%d，退回原因已记录并通知编辑。', $post_id));
            }
        } elseif ($decision === 'withdraw') {
            $reason = trim(sanitize_text_field(wp_unslash((string) ($_POST['withdraw_reason'] ?? ''))));
            $res = self::withdraw_post($post_id, $uid, $reason);
            if (is_wp_error($res)) {
                self::flash_notice($uid, 'error', $res->get_error_message());
            } else {
                self::flash_notice($uid, 'success', sprintf('已撤回 #%d，已同步从公开入口、列表、索引与附件下载中移除。', $post_id));
            }
        } else {
            self::flash_notice($uid, 'error', '未知的审核操作。');
        }

        wp_safe_redirect($redirect);
        exit;
    }

    /**
     * 批准并立即发布重要内容（构建不可变快照与附件字节副本并原子切换公开版本）。
     *
     * @return array<string,mixed>|\WP_Error
     */
    public static function approve_and_publish(int $post_id, int $reviewer_id): array|\WP_Error
    {
        $prepared = self::prepare_approval_snapshot($post_id, $reviewer_id);
        if (is_wp_error($prepared)) {
            return $prepared;
        }
        $snapshot = $prepared['snapshot'];
        $post = $prepared['post'];

        self::commit_snapshot_as_public($post, $snapshot);
        delete_post_meta($post_id, '_hg_pending_draft');
        delete_post_meta($post_id, '_hg_pending_review');
        delete_post_meta($post_id, '_hg_scheduled_snapshot');
        delete_post_meta($post_id, '_hg_reject_reason');
        delete_post_meta($post_id, '_hg_withdrawn');
        delete_post_meta($post_id, '_hg_withdrawn_reason');

        AuditLog::record(
            'review:approved',
            $post->post_type,
            $post_id,
            sprintf('v=%d reviewer=%d attachments=%d', (int) $snapshot['version'], $reviewer_id, count($snapshot['attachments']))
        );
        return $snapshot;
    }

    /**
     * 批准并定时发布重要内容（绑定不可变快照，到期后原子切换为公开版本）。
     *
     * @return array<string,mixed>|\WP_Error
     */
    public static function approve_and_schedule(int $post_id, int $reviewer_id, string $publish_at_gmt): array|\WP_Error
    {
        $ts = strtotime($publish_at_gmt . ' UTC');
        if ($ts === false) {
            return new \WP_Error('hg_schedule_invalid', '无效的定时发布时间。', ['status' => 400]);
        }

        $prepared = self::prepare_approval_snapshot($post_id, $reviewer_id);
        if (is_wp_error($prepared)) {
            return $prepared;
        }
        $snapshot = $prepared['snapshot'];
        $snapshot['publish_at_gmt'] = gmdate('Y-m-d H:i:s', $ts);
        $post = $prepared['post'];

        update_post_meta($post_id, '_hg_scheduled_snapshot', $snapshot);
        delete_post_meta($post_id, '_hg_pending_draft');
        delete_post_meta($post_id, '_hg_pending_review');
        delete_post_meta($post_id, '_hg_reject_reason');

        // 首次发布的定时内容：把文章状态设为 future；已发布内容的定时改版保持原 publish 与旧快照继续展示。
        if ($post->post_status !== 'publish') {
            self::$internal_commit = true;
            try {
                wp_update_post([
                    'ID'            => $post_id,
                    'post_status'   => 'future',
                    'post_date_gmt' => $snapshot['publish_at_gmt'],
                    'post_date'     => get_date_from_gmt($snapshot['publish_at_gmt']),
                    'edit_date'     => true,
                ]);
            } finally {
                self::$internal_commit = false;
            }
        }

        wp_schedule_single_event($ts, 'hg_scheduled_publish_event', [$post_id]);
        AuditLog::record(
            'review:scheduled',
            $post->post_type,
            $post_id,
            sprintf('v=%d reviewer=%d publish_at_gmt=%s', (int) $snapshot['version'], $reviewer_id, $snapshot['publish_at_gmt'])
        );
        return $snapshot;
    }

    /**
     * 到期激活已批准的定时发布快照（由 Expiry 定时扫描或 WP Cron 触发）。
     */
    public static function activate_scheduled_snapshot(int $post_id): bool
    {
        $post = get_post($post_id);
        if (!$post || !in_array($post->post_type, Roles::IMPORTANT, true)) {
            return false;
        }
        if (get_post_meta($post_id, '_hg_withdrawn', true) === '1') {
            delete_post_meta($post_id, '_hg_scheduled_snapshot');
            return false;
        }
        $sched = get_post_meta($post_id, '_hg_scheduled_snapshot', true);
        if (!is_array($sched) || empty($sched['publish_at_gmt'])) {
            return false;
        }
        $now_gmt = current_time('mysql', true);
        if ((string) $sched['publish_at_gmt'] > $now_gmt) {
            return false;
        }

        self::commit_snapshot_as_public($post, $sched);
        delete_post_meta($post_id, '_hg_scheduled_snapshot');
        delete_post_meta($post_id, '_hg_withdrawn');

        AuditLog::record(
            'schedule:published',
            $post->post_type,
            $post_id,
            sprintf('v=%d publish_at_gmt=%s', (int) ($sched['version'] ?? 0), (string) $sched['publish_at_gmt'])
        );
        return true;
    }

    /**
     * 退回修改（必须附带退回原因并记入审计）。
     *
     * @return array{post_id:int,reason:string}|\WP_Error
     */
    public static function reject_post(int $post_id, int $reviewer_id, string $reason): array|\WP_Error
    {
        $post = get_post($post_id);
        if (!$post || !in_array($post->post_type, Roles::IMPORTANT, true)) {
            return new \WP_Error('hg_invalid_post', '目标内容不存在。', ['status' => 404]);
        }
        if (!user_can($reviewer_id, 'hg_review_' . $post->post_type) && !user_can($reviewer_id, 'manage_options')) {
            return new \WP_Error('hg_review_forbidden', '无权退回该重要内容。', ['status' => 403]);
        }
        $reason = trim($reason);
        if ($reason === '') {
            return new \WP_Error('hg_reject_reason_required', '退回修改必须填写退回原因。', ['status' => 400]);
        }

        $is_revision = ($post->post_status === 'publish' && get_post_meta($post_id, '_hg_pending_review', true) === '1');
        update_post_meta($post_id, '_hg_reject_reason', $reason);
        update_post_meta($post_id, '_hg_rejected_by', $reviewer_id);
        update_post_meta($post_id, '_hg_rejected_at', current_time('mysql', true));

        if ($is_revision) {
            // 保留已发布旧版公开展示，仅解除待审标记让编辑修改修订草稿
            delete_post_meta($post_id, '_hg_pending_review');
        } else {
            self::$internal_commit = true;
            try {
                wp_update_post([
                    'ID'          => $post_id,
                    'post_status' => 'draft',
                ]);
            } finally {
                self::$internal_commit = false;
            }
        }

        AuditLog::record('review:rejected', $post->post_type, $post_id, sprintf('reviewer=%d reason=%s', $reviewer_id, $reason));
        return ['post_id' => $post_id, 'reason' => $reason];
    }

    /**
     * 撤回已发布的重要内容：同步从列表、搜索、sitemap、公开入口与附件快照下载中移除。
     *
     * @return array{post_id:int,reason:string}|\WP_Error
     */
    public static function withdraw_post(int $post_id, int $reviewer_id, string $reason = ''): array|\WP_Error
    {
        $post = get_post($post_id);
        if (!$post || !in_array($post->post_type, Roles::IMPORTANT, true)) {
            return new \WP_Error('hg_invalid_post', '目标内容不存在。', ['status' => 404]);
        }
        if (!user_can($reviewer_id, 'hg_review_' . $post->post_type) && !user_can($reviewer_id, 'manage_options')) {
            return new \WP_Error('hg_withdraw_forbidden', '无权撤回该重要内容。', ['status' => 403]);
        }

        $reason = trim($reason);
        self::$internal_commit = true;
        try {
            wp_update_post([
                'ID'          => $post_id,
                'post_status' => 'draft',
            ]);
        } finally {
            self::$internal_commit = false;
        }

        update_post_meta($post_id, '_hg_withdrawn', '1');
        update_post_meta($post_id, '_hg_withdrawn_at', current_time('mysql', true));
        update_post_meta($post_id, '_hg_withdrawn_by', $reviewer_id);
        update_post_meta($post_id, '_hg_withdrawn_reason', $reason);
        delete_post_meta($post_id, '_hg_scheduled_snapshot');
        delete_post_meta($post_id, '_hg_pending_review');

        AuditLog::record('review:withdrawn', $post->post_type, $post_id, sprintf('reviewer=%d reason=%s', $reviewer_id, $reason));
        return ['post_id' => $post_id, 'reason' => $reason];
    }

    /**
     * 校验权限、禁止自审、校验价格约束并生成不可变审批快照与附件字节副本。
     *
     * @return array{post:\WP_Post,snapshot:array<string,mixed>}|\WP_Error
     */
    private static function prepare_approval_snapshot(int $post_id, int $reviewer_id): array|\WP_Error
    {
        $post = get_post($post_id);
        if (!$post || !in_array($post->post_type, Roles::IMPORTANT, true)) {
            return new \WP_Error('hg_invalid_post', '目标内容不存在。', ['status' => 404]);
        }
        if (!user_can($reviewer_id, 'hg_review_' . $post->post_type) && !user_can($reviewer_id, 'manage_options')) {
            return new \WP_Error('hg_review_forbidden', '无权审核发布该重要内容。', ['status' => 403]);
        }

        $submitter_id = self::get_submitter_id($post_id);
        if ($submitter_id > 0 && $submitter_id === $reviewer_id) {
            return new \WP_Error(
                'hg_self_review_forbidden',
                '禁止自审：提交人或最后修改人不能批准自己提交的重要内容。',
                ['status' => 403]
            );
        }

        $is_revision = ($post->post_status === 'publish' && get_post_meta($post_id, '_hg_pending_review', true) === '1');
        $draft = $is_revision ? get_post_meta($post_id, '_hg_pending_draft', true) : null;

        $title = is_array($draft) ? (string) ($draft['title'] ?? $post->post_title) : $post->post_title;
        $content = is_array($draft) ? (string) ($draft['content'] ?? $post->post_content) : $post->post_content;
        $excerpt = is_array($draft) ? (string) ($draft['excerpt'] ?? $post->post_excerpt) : $post->post_excerpt;
        $meta = is_array($draft) && is_array($draft['meta'] ?? null)
            ? $draft['meta']
            : self::collect_post_meta($post_id, $post->post_type);
        $att_ids = is_array($draft) && is_array($draft['attachment_ids'] ?? null)
            ? $draft['attachment_ids']
            : self::collect_attachment_ids($post_id);

        if ($post->post_type === 'hg_price') {
            $validated = Prices::validate_data($meta, $post_id, true);
            if (is_wp_error($validated)) {
                return $validated;
            }
            $meta = $validated;
        }

        $history = get_post_meta($post_id, '_hg_approval_history', true);
        $history = is_array($history) ? $history : [];
        $current_snap = get_post_meta($post_id, '_hg_approved_snapshot', true);
        $max_ver = is_array($current_snap) ? (int) ($current_snap['version'] ?? 0) : 0;
        foreach ($history as $h) {
            $max_ver = max($max_ver, (int) ($h['version'] ?? 0));
        }
        $next_version = $max_ver + 1;

        $attachments = self::freeze_attachments($post_id, $next_version, $att_ids);

        $snapshot = [
            'version'      => $next_version,
            'approved_at'  => current_time('mysql', true),
            'approved_by'  => $reviewer_id,
            'submitted_by' => $submitter_id,
            'title'        => $title,
            'content'      => $content,
            'excerpt'      => $excerpt,
            'meta'         => $meta,
            'attachments'  => $attachments,
        ];

        return ['post' => $post, 'snapshot' => $snapshot];
    }

    /**
     * 原子切换公开快照并同步主文章记录与历史追溯数组。
     */
    private static function commit_snapshot_as_public(\WP_Post $post, array $snapshot): void
    {
        $post_id = (int) $post->ID;
        self::$internal_commit = true;
        try {
            $update = [
                'ID'           => $post_id,
                'post_status'  => 'publish',
                'post_title'   => (string) ($snapshot['title'] ?? $post->post_title),
                'post_content' => (string) ($snapshot['content'] ?? $post->post_content),
                'post_excerpt' => (string) ($snapshot['excerpt'] ?? $post->post_excerpt),
            ];
            if ($post->post_status !== 'publish') {
                $now_gmt = current_time('mysql', true);
                $update['post_date_gmt'] = $now_gmt;
                $update['post_date'] = get_date_from_gmt($now_gmt);
                $update['edit_date'] = true;
            }
            wp_update_post($update);
            if (is_array($snapshot['meta'] ?? null)) {
                foreach ($snapshot['meta'] as $k => $v) {
                    update_post_meta($post_id, $k, $v);
                }
            }
            if (is_array($snapshot['attachments'] ?? null)) {
                $ids = array_values(array_filter(array_map(static fn ($a) => absint($a['attachment_id'] ?? 0), $snapshot['attachments'])));
                if (in_array($post->post_type, ['hg_disclosure', 'hg_procurement'], true)) {
                    update_post_meta($post_id, 'attachment_ids', implode(',', $ids));
                }
            }
        } finally {
            self::$internal_commit = false;
        }

        update_post_meta($post_id, '_hg_approved_snapshot', $snapshot);
        $history = get_post_meta($post_id, '_hg_approval_history', true);
        $history = is_array($history) ? $history : [];
        $history[] = $snapshot;
        update_post_meta($post_id, '_hg_approval_history', $history);
        update_post_meta($post_id, '_hg_edit_version', self::get_edit_version($post_id) + 1);
    }

    /**
     * 将附件字节复制到不可变快照目录 uploads/hg-snapshots/{post_id}/v{version}/。
     *
     * @param int[] $att_ids
     * @return array<int,array<string,mixed>>
     */
    private static function freeze_attachments(int $post_id, int $version, array $att_ids): array
    {
        $upload = wp_upload_dir();
        $base_dir = trailingslashit($upload['basedir']) . 'hg-snapshots/' . $post_id . '/v' . $version;
        $out = [];

        foreach ($att_ids as $att_id) {
            $att_id = absint($att_id);
            if ($att_id <= 0) {
                continue;
            }
            $att_post = get_post($att_id);
            if (!$att_post || $att_post->post_type !== 'attachment') {
                continue;
            }
            $src = get_attached_file($att_id);
            if (!$src || !is_readable($src)) {
                continue;
            }
            wp_mkdir_p($base_dir);
            $orig_name = sanitize_file_name(basename($src));
            $dest_name = $att_id . '-' . $orig_name;
            $dest = trailingslashit($base_dir) . $dest_name;
            if (!copy($src, $dest)) {
                continue;
            }
            $sha256 = hash_file('sha256', $dest) ?: '';
            $size = (int) filesize($dest);
            $rel = 'hg-snapshots/' . $post_id . '/v' . $version . '/' . $dest_name;
            $out[] = [
                'attachment_id'     => $att_id,
                'version_id'        => sprintf('v%d-%s', $version, substr($sha256, 0, 8)),
                'title'             => $att_post->post_title !== '' ? $att_post->post_title : $orig_name,
                'filename'          => $orig_name,
                'mime_type'         => (string) $att_post->post_mime_type ?: 'application/octet-stream',
                'size'              => $size,
                'sha256'            => $sha256,
                'snapshot_rel_path' => $rel,
            ];
        }
        return $out;
    }

    /**
     * 获取前台对外展示的已审批不可变快照（已撤回或未发布返回 null）。
     *
     * @return array<string,mixed>|null
     */
    public static function get_public_snapshot(int $post_id): ?array
    {
        $post = get_post($post_id);
        if (!$post || $post->post_status !== 'publish' || get_post_meta($post_id, '_hg_withdrawn', true) === '1') {
            return null;
        }
        $snap = get_post_meta($post_id, '_hg_approved_snapshot', true);
        if (is_array($snap) && !empty($snap['version'])) {
            return $snap;
        }
        // 兼容旧导入或尚未生成快照的已发布内容
        return [
            'version'     => 0,
            'approved_at' => $post->post_date_gmt,
            'approved_by' => 0,
            'title'       => $post->post_title,
            'content'     => $post->post_content,
            'excerpt'     => $post->post_excerpt,
            'meta'        => self::collect_post_meta($post_id, $post->post_type),
            'attachments' => [],
        ];
    }

    public static function get_attachment_download_url(int $post_id, int $version, int $att_id): string
    {
        return add_query_arg([
            'hg_notice_file' => '1',
            'post_id'        => $post_id,
            'ver'            => $version,
            'att'            => $att_id,
        ], home_url('/'));
    }

    /**
     * 受控附件快照下载端点：
     * - 仅允许下载当前公开生效快照中声明的文件版本；
     * - 文章未发布或已撤回时立即返回 404，撤销公开下载入口；
     * - 有审核/管理权限且传 history=1 时可追溯旧版不可变快照。
     */
    public static function serve_snapshot_file(): void
    {
        if (empty($_GET['hg_notice_file'])) {
            return;
        }
        $post_id = absint($_GET['post_id'] ?? 0);
        $ver = absint($_GET['ver'] ?? 0);
        $att_id = absint($_GET['att'] ?? 0);
        $allow_history = !empty($_GET['history']) && (current_user_can('hg_review_queue') || current_user_can('manage_options'));

        $post = $post_id > 0 ? get_post($post_id) : null;
        if (!$post || !in_array($post->post_type, Roles::IMPORTANT, true)) {
            status_header(404);
            exit('Not Found');
        }

        $target_snap = null;
        if ($allow_history) {
            $history = get_post_meta($post_id, '_hg_approval_history', true);
            if (is_array($history)) {
                foreach ($history as $h) {
                    if ((int) ($h['version'] ?? 0) === $ver) {
                        $target_snap = $h;
                        break;
                    }
                }
            }
        } else {
            $pub = self::get_public_snapshot($post_id);
            if ($pub !== null && (int) ($pub['version'] ?? 0) === $ver) {
                $target_snap = $pub;
            }
        }

        if (!is_array($target_snap) || empty($target_snap['attachments'])) {
            status_header(404);
            exit('Attachment snapshot not available');
        }

        $matched = null;
        foreach ($target_snap['attachments'] as $att) {
            if ((int) ($att['attachment_id'] ?? 0) === $att_id) {
                $matched = $att;
                break;
            }
        }
        if ($matched === null || empty($matched['snapshot_rel_path'])) {
            status_header(404);
            exit('Attachment not found in snapshot');
        }

        $upload = wp_upload_dir();
        $root = realpath(trailingslashit($upload['basedir']) . 'hg-snapshots');
        $file = realpath(trailingslashit($upload['basedir']) . ltrim((string) $matched['snapshot_rel_path'], '/'));
        if (!$root || !$file || !str_starts_with($file, $root) || !is_readable($file)) {
            status_header(404);
            exit('Snapshot file missing');
        }

        nocache_headers();
        header('Content-Type: ' . ($matched['mime_type'] ?: 'application/octet-stream'));
        header('Content-Disposition: attachment; filename="' . rawurlencode((string) $matched['filename']) . '"');
        header('Content-Length: ' . (string) filesize($file));
        header('X-Content-Type-Options: nosniff');
        header('X-HG-Snapshot-Version: v' . $ver);
        header('X-HG-SHA256: ' . (string) ($matched['sha256'] ?? ''));
        readfile($file);
        exit;
    }

    /**
     * 查询某篇公告/招采的双向关联关系（原公告 + 指向本条的结果公告）。
     *
     * @return array{parent:?\WP_Post,results:\WP_Post[]}
     */
    public static function get_notice_relations(int $post_id): array
    {
        $post = get_post($post_id);
        if (!$post) {
            return ['parent' => null, 'results' => []];
        }
        $snap = self::get_public_snapshot($post_id);
        $rel_id = absint($snap['meta']['related_notice_id'] ?? get_post_meta($post_id, 'related_notice_id', true));
        $parent = null;
        if ($rel_id > 0 && $rel_id !== $post_id) {
            $cand = get_post($rel_id);
            if ($cand && $cand->post_status === 'publish' && get_post_meta($rel_id, '_hg_withdrawn', true) !== '1') {
                $parent = $cand;
            }
        }

        $children = get_posts([
            'post_type'      => ['hg_disclosure', 'hg_procurement'],
            'post_status'    => 'publish',
            'posts_per_page' => 20,
            'meta_query'     => [
                ['key' => 'related_notice_id', 'value' => $post_id, 'type' => 'NUMERIC'],
            ],
            'orderby'        => 'ID',
            'order'          => 'DESC',
        ]);
        $results = array_values(array_filter($children, static fn (\WP_Post $p): bool =>
            (int) $p->ID !== $post_id && get_post_meta($p->ID, '_hg_withdrawn', true) !== '1'));

        return ['parent' => $parent, 'results' => $results];
    }

    public static function exclude_withdrawn_from_sitemap(array $args, string $post_type): array
    {
        if (in_array($post_type, Roles::IMPORTANT, true)) {
            $meta = isset($args['meta_query']) && is_array($args['meta_query']) ? $args['meta_query'] : [];
            $meta[] = [
                'relation' => 'OR',
                ['key' => '_hg_withdrawn', 'compare' => 'NOT EXISTS'],
                ['key' => '_hg_withdrawn', 'value' => '1', 'compare' => '!='],
            ];
            $args['meta_query'] = $meta;
        }
        return $args;
    }

    public static function get_edit_version(int $post_id): int
    {
        return max(1, (int) get_post_meta($post_id, '_hg_edit_version', true));
    }

    public static function get_submitter_id(int $post_id): int
    {
        $draft = get_post_meta($post_id, '_hg_pending_draft', true);
        if (is_array($draft) && get_post_meta($post_id, '_hg_pending_review', true) === '1' && !empty($draft['submitted_by'])) {
            return (int) $draft['submitted_by'];
        }
        $sub = (int) get_post_meta($post_id, '_hg_submitted_by', true);
        if ($sub > 0) {
            return $sub;
        }
        $post = get_post($post_id);
        return $post ? (int) $post->post_author : 0;
    }

    /** @return array<string,mixed> */
    public static function collect_post_meta(int $post_id, string $post_type): array
    {
        $fields = MetaFields::managed_fields($post_type);
        $out = [];
        foreach (array_keys($fields) as $key) {
            $out[$key] = get_post_meta($post_id, $key, true);
        }
        return $out;
    }

    /** @return int[] */
    public static function collect_attachment_ids(int $post_id): array
    {
        $raw = (string) get_post_meta($post_id, 'attachment_ids', true);
        $ids = self::parse_id_list($raw);
        if ($ids !== []) {
            return $ids;
        }
        $attached = get_attached_media('', $post_id);
        $out = [];
        foreach ($attached as $f) {
            if ($f->post_mime_type !== '' && !str_starts_with($f->post_mime_type, 'image/')) {
                $out[] = (int) $f->ID;
            }
        }
        return $out;
    }

    /** @return int[] */
    public static function parse_id_list(string $raw): array
    {
        $parts = preg_split('/[\s,]+/', trim($raw)) ?: [];
        return array_values(array_unique(array_filter(array_map('absint', $parts))));
    }

    private static function parse_local_datetime_to_gmt(string $input): ?string
    {
        if ($input === '') {
            return null;
        }
        $norm = str_replace('T', ' ', $input);
        if (preg_match('/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}$/', $norm)) {
            $norm .= ':00';
        }
        try {
            $tz = new \DateTimeZone('Asia/Shanghai');
            $dt = \DateTimeImmutable::createFromFormat('Y-m-d H:i:s', $norm, $tz);
            if (!$dt) {
                return null;
            }
            return $dt->setTimezone(new \DateTimeZone('UTC'))->format('Y-m-d H:i:s');
        } catch (\Throwable) {
            return null;
        }
    }

    public static function preserve_lead(array $data, array $post): array
    {
        if ($data['post_type'] !== 'hg_lead' || empty($post['ID']) || !get_current_user_id()
            || current_user_can('manage_options')) {
            return $data;
        }
        $stored = get_post((int) $post['ID']);
        foreach (['post_title', 'post_content', 'post_excerpt', 'post_status', 'post_type',
            'post_author', 'post_name', 'post_parent', 'post_date', 'post_date_gmt',
            'comment_status', 'ping_status', 'post_password'] as $key) {
            $data[$key] = wp_slash($stored->$key);
        }
        return $data;
    }

    public static function lead_box(\WP_Post $post): void
    {
        foreach (['contact_name' => '联系人', 'contact_info' => '联系方式', 'message' => '留言'] as $key => $label) {
            printf('<p><strong>%s</strong><br>%s</p>', esc_html($label),
                nl2br(esc_html(get_post_meta($post->ID, $key, true))));
        }
        wp_nonce_field('hg_handle_lead_' . $post->ID, 'hg_lead_nonce');
        $status = get_post_meta($post->ID, 'lead_status', true);
        echo '<label for="hg-lead-status">处理状态</label> <select id="hg-lead-status" name="hg_lead_status">';
        foreach (self::LEAD_STATUSES as $key => $label) {
            printf('<option value="%s"%s>%s</option>', esc_attr($key),
                selected($status ?: 'new', $key, false), esc_html($label));
        }
        echo '</select>';
    }

    public static function save_lead(int $post_id): void
    {
        if (!isset($_POST['hg_lead_nonce'], $_POST['hg_lead_status'])
            || !current_user_can('edit_post', $post_id)
            || !wp_verify_nonce(sanitize_text_field(wp_unslash($_POST['hg_lead_nonce'])), 'hg_handle_lead_' . $post_id)) {
            return;
        }
        $next = sanitize_key($_POST['hg_lead_status']);
        if (isset(self::LEAD_STATUSES[$next]) && update_post_meta($post_id, 'lead_status', $next)) {
            AuditLog::record('lead:status', 'hg_lead', $post_id, $next);
        }
    }
}
