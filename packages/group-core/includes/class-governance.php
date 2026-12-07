<?php
namespace GroupCore;

defined('ABSPATH') || exit;

/**
 * 本地按日聚合浏览统计（M16）与后台断链检测报告（M17 / P10）：
 * - 按日聚合浏览统计仅记录 (stat_date, post_id, post_type, lang, path, views)，
 *   严禁存储 IP、User-Agent、Cookie、Session、用户 ID 或任何访客身份与表单数据；
 * - 断链检测扫描已发布公开内容的正文链接、图片、受管外链字段与材料文档附件，
 *   报告可精准定位到源条目 ID、标题、类型、语言与后台编辑链接。
 */
final class Governance
{
    private const VERSION = 1;
    private const REPORT_OPTION = 'group_broken_links_report';

    public static function views_table(): string
    {
        global $wpdb;
        return $wpdb->prefix . 'group_daily_views';
    }

    public static function install(): void
    {
        global $wpdb;
        $table = self::views_table();
        $charset = $wpdb->get_charset_collate();
        require_once ABSPATH . 'wp-admin/includes/upgrade.php';
        // 严格只含聚合维度与计数，绝不含 IP / UA / Cookie / User ID 等访客身份字段。
        dbDelta("CREATE TABLE {$table} (
            id BIGINT UNSIGNED NOT NULL AUTO_INCREMENT,
            stat_date DATE NOT NULL,
            post_id BIGINT UNSIGNED NOT NULL DEFAULT 0,
            post_type VARCHAR(64) NOT NULL DEFAULT '',
            lang VARCHAR(16) NOT NULL DEFAULT 'zh',
            path VARCHAR(255) NOT NULL DEFAULT '/',
            views BIGINT UNSIGNED NOT NULL DEFAULT 0,
            PRIMARY KEY (id),
            UNIQUE KEY uniq_day_target (stat_date, post_id, path),
            KEY idx_stat_date (stat_date),
            KEY idx_post_id (post_id)
        ) {$charset};");

        if ($wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $table)) === $table) {
            update_option('group_daily_views_version', self::VERSION);
        }
    }

    public static function register(): void
    {
        add_action('init', static function (): void {
            if (!defined('WP_CLI') && (int) get_option('group_daily_views_version') !== self::VERSION) {
                self::install();
            }
        }, 4);

        add_action('template_redirect', [self::class, 'record_public_view'], 20);
        add_action('admin_menu', [self::class, 'register_admin_menu']);
        add_action('admin_post_hg_run_link_scan', [self::class, 'handle_admin_scan']);

        if (defined('WP_CLI') && WP_CLI) {
            \WP_CLI::add_command('group governance', [self::class, 'cli_command']);
        }
    }

    /**
     * 记录公开页面按日聚合浏览计数（无访客身份信息）。
     */
    public static function record_public_view(): void
    {
        if (!ModuleRegistry::is_enabled('M16')) {
            return;
        }
        if (is_admin() || is_404() || is_preview() || is_feed() || is_trackback()
            || wp_doing_ajax() || wp_doing_cron() || (defined('REST_REQUEST') && REST_REQUEST)
        ) {
            return;
        }
        if (strtoupper((string) ($_SERVER['REQUEST_METHOD'] ?? 'GET')) !== 'GET') {
            return;
        }
        // 不统计 sitemap / robots / 后台静态探针
        $req_uri = (string) ($_SERVER['REQUEST_URI'] ?? '/');
        $path = (string) (wp_parse_url($req_uri, PHP_URL_PATH) ?? '/');
        $path = '/' . ltrim($path, '/');
        if (str_contains($path, 'wp-sitemap') || str_ends_with($path, 'robots.txt') || str_starts_with($path, '/wp/')) {
            return;
        }

        $post_id = 0;
        $post_type = 'archive';
        if (is_singular()) {
            $post_id = (int) get_queried_object_id();
            $post_type = (string) get_post_type($post_id);
            if ($post_id <= 0 || get_post_status($post_id) !== 'publish'
                || in_array($post_type, ['hg_lead', 'hg_price'], true)
                || (class_exists(Editorial::class) && Editorial::is_withdrawn($post_id))
            ) {
                return;
            }
        } elseif (is_front_page() || is_home()) {
            $post_type = 'home';
            $post_id = (int) get_queried_object_id();
        } elseif (is_search()) {
            $post_type = 'search';
        } elseif (is_post_type_archive()) {
            $pt = get_query_var('post_type');
            $post_type = is_array($pt) ? (string) reset($pt) : (string) $pt;
        } elseif (is_tax()) {
            $term = get_queried_object();
            $post_type = $term instanceof \WP_Term ? $term->taxonomy : 'taxonomy';
        }

        if ((int) get_option('group_daily_views_version') !== self::VERSION) {
            self::install();
        }

        global $wpdb;
        $table = self::views_table();
        $stat_date = wp_date('Y-m-d');
        $lang = I18n::current_lang();
        $norm_path = substr($path, 0, 255);

        $wpdb->query($wpdb->prepare(
            "INSERT INTO {$table} (stat_date, post_id, post_type, lang, path, views)
             VALUES (%s, %d, %s, %s, %s, 1)
             ON DUPLICATE KEY UPDATE views = views + 1",
            $stat_date,
            $post_id,
            substr($post_type, 0, 64),
            substr($lang, 0, 16),
            $norm_path
        ));
    }

    /**
     * 读取按日聚合浏览统计记录。
     *
     * @return array<int,array<string,mixed>>
     */
    public static function get_daily_views(?string $date = null, int $limit = 50): array
    {
        global $wpdb;
        $table = self::views_table();
        if ($wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $table)) !== $table) {
            return [];
        }
        $limit = max(1, min(500, $limit));
        if ($date !== null && preg_match('/^\d{4}-\d{2}-\d{2}$/', $date)) {
            $rows = $wpdb->get_results($wpdb->prepare(
                "SELECT stat_date, post_id, post_type, lang, path, views
                 FROM {$table}
                 WHERE stat_date = %s
                 ORDER BY views DESC, id DESC
                 LIMIT %d",
                $date,
                $limit
            ), ARRAY_A);
        } else {
            $rows = $wpdb->get_results($wpdb->prepare(
                "SELECT stat_date, post_id, post_type, lang, path, views
                 FROM {$table}
                 ORDER BY stat_date DESC, views DESC, id DESC
                 LIMIT %d",
                $limit
            ), ARRAY_A);
        }
        return is_array($rows) ? $rows : [];
    }

    /**
     * 扫描全站已发布公开内容的断链（正文链接、图片、受管外链与材料文档附件）。
     *
     * @return array{scanned_at:string,scanned_posts:int,broken_count:int,items:array<int,array<string,mixed>>}
     */
    public static function scan_broken_links(): array
    {
        $post_types = Seo::searchable_post_types();
        $posts = get_posts([
            'post_type'        => $post_types,
            'post_status'      => 'publish',
            'posts_per_page'   => -1,
            'orderby'          => 'ID',
            'order'            => 'ASC',
            'suppress_filters' => true,
            'lang'             => '',
        ]);

        $items = [];
        $scanned = 0;

        foreach ($posts as $post) {
            $pid = (int) $post->ID;
            if (class_exists(Editorial::class) && Editorial::is_withdrawn($pid)) {
                continue;
            }
            $scanned++;
            $lang = I18n::get_post_lang($pid);
            $edit_url = admin_url('post.php?post=' . $pid . '&action=edit');
            $permalink = (string) get_permalink($pid);

            $candidates = [];

            // 1. 正文 <a href="...">
            if (preg_match_all('/<a\b[^>]*\bhref\s*=\s*["\']([^"\']+)["\']/i', (string) $post->post_content, $m)) {
                foreach ($m[1] as $href) {
                    $candidates[] = ['field' => 'post_content:a[href]', 'url' => html_entity_decode(trim($href), ENT_QUOTES, 'UTF-8')];
                }
            }

            // 2. 正文 <img src="...">
            if (preg_match_all('/<img\b[^>]*\bsrc\s*=\s*["\']([^"\']+)["\']/i', (string) $post->post_content, $m)) {
                foreach ($m[1] as $src) {
                    $candidates[] = ['field' => 'post_content:img[src]', 'url' => html_entity_decode(trim($src), ENT_QUOTES, 'UTF-8')];
                }
            }

            // 3. 受管外链字段 url
            $meta_url = trim((string) get_post_meta($pid, 'url', true));
            if ($meta_url !== '') {
                $candidates[] = ['field' => 'meta:url', 'url' => $meta_url];
            }

            foreach ($candidates as $cand) {
                $reason = self::check_url($cand['url']);
                if ($reason !== null) {
                    $items[] = [
                        'post_id'      => $pid,
                        'post_title'   => (string) $post->post_title,
                        'post_type'    => (string) $post->post_type,
                        'lang'         => $lang,
                        'edit_url'     => $edit_url,
                        'permalink'    => $permalink,
                        'source_field' => $cand['field'],
                        'url'          => $cand['url'],
                        'reason'       => $reason,
                    ];
                }
            }

            // 4. 产品材料文档附件有效性检查
            if ($post->post_type === 'hg_product') {
                $details = Materials::get_details($pid);
                foreach ($details['documents'] as $doc) {
                    if (empty($doc['available'])) {
                        $items[] = [
                            'post_id'      => $pid,
                            'post_title'   => (string) $post->post_title,
                            'post_type'    => (string) $post->post_type,
                            'lang'         => $lang,
                            'edit_url'     => $edit_url,
                            'permalink'    => $permalink,
                            'source_field' => 'material_documents:' . (string) $doc['file_key'],
                            'url'          => (string) ($doc['file_name'] ?: ('attachment#' . (int) $doc['attachment_id'])),
                            'reason'       => '产品技术资料附件缺失或不可读',
                        ];
                    }
                }
            }
        }

        $report = [
            'scanned_at'    => wp_date('Y-m-d H:i:s'),
            'scanned_posts' => $scanned,
            'broken_count'  => count($items),
            'items'         => $items,
        ];
        update_option(self::REPORT_OPTION, $report, false);
        return $report;
    }

    /**
     * 校验单条链接是否失效；有效返回 null，失效返回中文原因说明。
     */
    private static function check_url(string $url): ?string
    {
        if ($url === '' || str_starts_with($url, '#')
            || preg_match('/^(mailto:|tel:|javascript:|data:)/i', $url)
        ) {
            return null;
        }

        $home_host = (string) (wp_parse_url(home_url('/'), PHP_URL_HOST) ?? '');
        $parsed = wp_parse_url($url);
        if (!is_array($parsed)) {
            return 'URL 格式不合法';
        }

        $scheme = strtolower((string) ($parsed['scheme'] ?? ''));
        $host = strtolower((string) ($parsed['host'] ?? ''));
        $is_internal = ($host === '') || ($home_host !== '' && $host === strtolower($home_host))
            || in_array($host, ['127.0.0.1', 'localhost'], true);

        if ($is_internal) {
            return self::check_internal_path((string) ($parsed['path'] ?? '/'));
        }

        if (!in_array($scheme, ['http', 'https'], true)) {
            return '不支持的链接协议：' . $scheme;
        }

        // 保留测试无效域名（RFC 2606 .invalid / .test）直接判定为不可达断链，避免阻塞外网超时
        if (str_ends_with($host, '.invalid') || str_ends_with($host, '.example') || $host === 'invalid') {
            return '外链目标域名不可达（' . $host . '）';
        }

        $resp = wp_remote_head($url, ['timeout' => 3, 'redirection' => 2]);
        if (is_wp_error($resp)) {
            return '外链请求失败：' . $resp->get_error_message();
        }
        $code = (int) wp_remote_retrieve_response_code($resp);
        if ($code >= 400 || $code === 0) {
            return sprintf('外链返回 HTTP %d', $code);
        }
        return null;
    }

    /**
     * 纯服务端校验站内路径（不依赖容器回环 HTTP，避免 Docker 端口映射误报）。
     */
    private static function check_internal_path(string $raw_path): ?string
    {
        $path = '/' . trim($raw_path, '/');
        if ($path === '/' || $path === '/en') {
            return null;
        }

        // 1. 公开上传文件校验
        if (str_starts_with($path, '/app/uploads/')) {
            $rel = substr($path, strlen('/app/uploads/'));
            $upload_dir = wp_upload_dir();
            $base = rtrim(str_replace('\\', '/', (string) ($upload_dir['basedir'] ?? '')), '/');
            $target = $base . '/' . ltrim($rel, '/');
            if (!is_file($target) || !is_readable($target)) {
                return '站内媒体文件不存在：' . $path;
            }
            return null;
        }

        // 去掉语言前缀 /en
        $clean = $path;
        if (str_starts_with($clean, '/en/')) {
            $clean = substr($clean, 3);
        }
        $clean_trimmed = trim($clean, '/');
        if ($clean_trimmed === '') {
            return null;
        }

        $segments = explode('/', $clean_trimmed);
        $first = $segments[0];

        // 2. 公开 CPT 归档与详情校验
        $slug_to_cpt = [];
        foreach (PostTypes::names() as $pt) {
            $slug = PostTypes::public_slug($pt);
            if ($slug !== null && post_type_exists($pt)) {
                $slug_to_cpt[$slug] = $pt;
            }
        }
        if (isset($slug_to_cpt[$first])) {
            if (count($segments) === 1 || ($segments[1] === 'page' && isset($segments[2]) && ctype_digit($segments[2]))) {
                return null;
            }
            $post_slug = $segments[1];
            $found = get_posts([
                'post_type'        => $slug_to_cpt[$first],
                'name'             => $post_slug,
                'post_status'      => 'publish',
                'posts_per_page'   => 1,
                'fields'           => 'ids',
                'suppress_filters' => true,
                'lang'             => '',
            ]);
            if ($found === []) {
                return '目标内容不存在或未发布：' . $path;
            }
            $tid = (int) $found[0];
            if (class_exists(Editorial::class) && Editorial::is_withdrawn($tid)) {
                return '目标内容已撤回：' . $path;
            }
            return null;
        }

        // 3. 公开分类法路径校验
        $tax_slug_map = [
            'product_cat'    => 'hg_product_cat',
            'industry'       => 'hg_industry',
            'disclosure_cat' => 'hg_disclosure_cat',
            'news_cat'       => 'hg_news_cat',
        ];
        if (isset($tax_slug_map[$first]) && isset($segments[1])) {
            $term = get_term_by('slug', $segments[1], $tax_slug_map[$first]);
            if ($term instanceof \WP_Term) {
                return null;
            }
            return '目标分类不存在：' . $path;
        }

        // 4. 页面 / 文章 slug 校验
        $page = get_page_by_path($clean_trimmed, OBJECT, ['page', 'post']);
        if ($page && $page->post_status === 'publish') {
            return null;
        }

        $post_id = url_to_postid(home_url($path));
        if ($post_id > 0 && get_post_status($post_id) === 'publish') {
            if (class_exists(Editorial::class) && Editorial::is_withdrawn($post_id)) {
                return '目标内容已撤回：' . $path;
            }
            return null;
        }

        // 5. 导入映射旧路径 301 重定向校验
        global $wpdb;
        $imp_table = Import::table();
        if ($wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $imp_table)) === $imp_table) {
            $mapped_id = (int) $wpdb->get_var($wpdb->prepare(
                "SELECT post_id FROM {$imp_table} WHERE old_path = %s AND post_id > 0 LIMIT 1",
                $path
            ));
            if ($mapped_id > 0 && get_post_status($mapped_id) === 'publish') {
                return null;
            }
        }

        return '站内目标路径不存在（404）：' . $path;
    }

    public static function register_admin_menu(): void
    {
        if (!ModuleRegistry::is_enabled('M17') && !ModuleRegistry::is_enabled('M16')) {
            return;
        }
        add_menu_page(
            '内容治理与统计',
            '内容治理',
            'edit_others_posts',
            'group-governance',
            [self::class, 'render_admin_page'],
            'dashicons-chart-bar',
            66
        );
    }

    public static function handle_admin_scan(): void
    {
        if (!current_user_can('edit_others_posts')) {
            wp_die('无权执行断链扫描。', '权限不足', ['response' => 403]);
        }
        check_admin_referer('hg_run_link_scan');
        self::scan_broken_links();
        wp_safe_redirect(admin_url('admin.php?page=group-governance&scanned=1'));
        exit;
    }

    public static function render_admin_page(): void
    {
        if (!current_user_can('edit_others_posts')) {
            wp_die('无权访问。', '权限不足', ['response' => 403]);
        }

        $report = get_option(self::REPORT_OPTION, null);
        if (!is_array($report)) {
            $report = self::scan_broken_links();
        }
        $views = self::get_daily_views(null, 30);

        echo '<div class="wrap">';
        echo '<h1>内容治理与本地统计</h1>';
        if (!empty($_GET['scanned'])) {
            echo '<div class="notice notice-success is-dismissible"><p>断链检测已完成。</p></div>';
        }

        echo '<h2>断链检测报告（M17）</h2>';
        echo '<p>最近扫描时间：<strong>' . esc_html((string) ($report['scanned_at'] ?? '')) . '</strong>'
            . ' · 已扫描公开条目：<strong>' . (int) ($report['scanned_posts'] ?? 0) . '</strong>'
            . ' · 发现断链：<strong>' . (int) ($report['broken_count'] ?? 0) . '</strong></p>';

        echo '<form method="post" action="' . esc_url(admin_url('admin-post.php')) . '" style="margin-bottom:16px">';
        echo '<input type="hidden" name="action" value="hg_run_link_scan">';
        wp_nonce_field('hg_run_link_scan');
        submit_button('立即重新扫描断链', 'primary', 'submit', false);
        echo '</form>';

        $items = is_array($report['items'] ?? null) ? $report['items'] : [];
        if ($items === []) {
            echo '<p>未发现断链或失效附件。</p>';
        } else {
            echo '<table class="widefat striped" id="hg-broken-links-table"><thead><tr>'
                . '<th>源条目 ID</th><th>源条目标题</th><th>类型</th><th>语言</th><th>位置</th><th>失效链接</th><th>原因</th><th>操作</th>'
                . '</tr></thead><tbody>';
            foreach ($items as $it) {
                echo '<tr data-source-post-id="' . (int) $it['post_id'] . '">'
                    . '<td>' . (int) $it['post_id'] . '</td>'
                    . '<td>' . esc_html((string) $it['post_title']) . '</td>'
                    . '<td><code>' . esc_html((string) $it['post_type']) . '</code></td>'
                    . '<td>' . esc_html((string) $it['lang']) . '</td>'
                    . '<td><code>' . esc_html((string) $it['source_field']) . '</code></td>'
                    . '<td><code>' . esc_html((string) $it['url']) . '</code></td>'
                    . '<td>' . esc_html((string) $it['reason']) . '</td>'
                    . '<td><a class="button button-small" href="' . esc_url((string) $it['edit_url']) . '">编辑源条目</a></td>'
                    . '</tr>';
            }
            echo '</tbody></table>';
        }

        echo '<h2 style="margin-top:2em">本地按日浏览统计（M16）</h2>';
        echo '<p>仅按日期与公开页面路径聚合计数，不保存 IP、User-Agent、Cookie、用户身份或任何表单内容。</p>';
        if ($views === []) {
            echo '<p>暂无浏览记录。</p>';
        } else {
            echo '<table class="widefat striped" id="hg-daily-views-table"><thead><tr>'
                . '<th>日期</th><th>路径</th><th>条目 ID</th><th>类型</th><th>语言</th><th>浏览量</th>'
                . '</tr></thead><tbody>';
            foreach ($views as $row) {
                echo '<tr>'
                    . '<td>' . esc_html((string) $row['stat_date']) . '</td>'
                    . '<td><code>' . esc_html((string) $row['path']) . '</code></td>'
                    . '<td>' . (int) $row['post_id'] . '</td>'
                    . '<td><code>' . esc_html((string) $row['post_type']) . '</code></td>'
                    . '<td>' . esc_html((string) $row['lang']) . '</td>'
                    . '<td><strong>' . (int) $row['views'] . '</strong></td>'
                    . '</tr>';
            }
            echo '</tbody></table>';
        }
        echo '</div>';
    }

    /**
     * WP-CLI 命令：
     * - wp group governance scan
     * - wp group governance views [--date=YYYY-MM-DD]
     *
     * @param string[] $args
     * @param array<string,mixed> $assoc
     */
    public static function cli_command(array $args, array $assoc): void
    {
        $sub = (string) ($args[0] ?? 'scan');
        if ($sub === 'scan') {
            $report = self::scan_broken_links();
            fwrite(STDOUT, wp_json_encode($report, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) . "\n");
            return;
        }
        if ($sub === 'views') {
            $date = isset($assoc['date']) ? (string) $assoc['date'] : null;
            $rows = self::get_daily_views($date, 100);
            fwrite(STDOUT, wp_json_encode($rows, JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) . "\n");
            return;
        }
        \WP_CLI::error('未知子命令，请使用 scan 或 views。');
    }
}
