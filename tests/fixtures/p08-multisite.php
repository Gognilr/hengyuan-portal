<?php
/**
 * P08 三站与公共模块虚构测试夹具（幂等）。
 * 按 SITE_ID 为 hytcl / hyshjt / sdrlxc 分别注入各自独有的演练数据。
 *
 * 用法：
 *   wp eval-file /tmp/p08-multisite.php <hytcl_url> <hyshjt_url> <sdrlxc_url>
 */

defined('ABSPATH') || exit;

$site_id    = (string) getenv('SITE_ID');
$hytcl_url  = isset($args[0]) && $args[0] !== '' ? rtrim((string) $args[0], '/') : 'http://127.0.0.1:8081';
$hyshjt_url = isset($args[1]) && $args[1] !== '' ? rtrim((string) $args[1], '/') : 'http://127.0.0.1:8083';
$sdrlxc_url = isset($args[2]) && $args[2] !== '' ? rtrim((string) $args[2], '/') : 'http://127.0.0.1:8084';

if (!function_exists('p08_upsert_post')) {
    function p08_upsert_post(string $post_type, string $slug, string $title, string $content, string $excerpt = '', array $meta = []): int
    {
        $existing = get_page_by_path($slug, OBJECT, $post_type);
        $data = [
            'post_type'    => $post_type,
            'post_status'  => 'publish',
            'post_name'    => $slug,
            'post_title'   => $title,
            'post_content' => $content,
            'post_excerpt' => $excerpt,
        ];
        if ($existing && $existing->post_status !== 'trash') {
            $data['ID'] = $existing->ID;
            wp_update_post($data);
            $id = (int) $existing->ID;
        } else {
            $id = (int) wp_insert_post($data, true);
        }
        foreach ($meta as $k => $v) {
            update_post_meta($id, $k, $v);
        }
        if (class_exists('GroupCore\\I18n')) {
            \GroupCore\I18n::set_post_lang($id, 'zh');
        }
        return $id;
    }

    function p08_create_pdf_attachment(string $filename, string $title, string $cat_slug = '', string $cat_name = '', string $doc_lang = 'zh', int $parent_id = 0): int
    {
        $existing = get_posts([
            'post_type'      => 'attachment',
            'post_status'    => 'inherit',
            'name'           => sanitize_title(pathinfo($filename, PATHINFO_FILENAME)),
            'posts_per_page' => 1,
        ]);
        if ($existing) {
            $att_id = (int) $existing[0]->ID;
        } else {
            $pdf_bytes = "%PDF-1.4\n1 0 obj << /Type /Catalog /Pages 2 0 R >> endobj\n"
                . "2 0 obj << /Type /Pages /Kids [3 0 R 4 0 R] /Count 2 >> endobj\n"
                . "3 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] >> endobj\n"
                . "4 0 obj << /Type /Page /Parent 2 0 R /MediaBox [0 0 300 144] >> endobj\n"
                . "xref\n0 5\n0000000000 65535 f \n0000000009 00000 n \n0000000058 00000 n \n0000000121 00000 n \n0000000192 00000 n \n"
                . "trailer << /Size 5 /Root 1 0 R >>\nstartxref\n263\n%%EOF\n";
            $upload = wp_upload_bits($filename, null, $pdf_bytes);
            if (!empty($upload['error'])) {
                throw new RuntimeException('PDF upload failed: ' . $upload['error']);
            }
            $att_id = (int) wp_insert_attachment([
                'post_mime_type' => 'application/pdf',
                'post_title'     => $title,
                'post_name'      => sanitize_title(pathinfo($filename, PATHINFO_FILENAME)),
                'post_content'   => '',
                'post_status'    => 'inherit',
            ], $upload['file'], $parent_id);
        }
        update_post_meta($att_id, '_hg_doc_lang', $doc_lang);
        if ($cat_slug !== '') {
            $term = term_exists($cat_slug, 'hg_media_cat');
            if (!$term) {
                $term = wp_insert_term($cat_name !== '' ? $cat_name : $cat_slug, 'hg_media_cat', ['slug' => $cat_slug]);
            }
            if (!is_wp_error($term)) {
                $tid = is_array($term) ? (int) $term['term_id'] : (int) $term;
                wp_set_object_terms($att_id, [$tid], 'hg_media_cat', false);
            }
        }
        return $att_id;
    }
}

$out = ['site' => $site_id];

if ($site_id === 'hytcl') {
    $cat = term_exists('needle-coke', 'hg_product_cat') ?: wp_insert_term('油系针状焦', 'hg_product_cat', ['slug' => 'needle-coke']);
    $cat_id = is_array($cat) ? (int) $cat['term_id'] : (int) $cat;

    $prod_id = p08_upsert_post(
        'hg_product',
        'hytcl-p08-needle-coke',
        '碳材独有针状焦 HY-NC08',
        '<p>恒源碳材试点收口演练专用油系针状焦产品，低硫低CTE，适用于超高功率石墨电极。</p>',
        '油系针状焦（碳材独有演练样本）'
    );
    wp_set_object_terms($prod_id, [$cat_id], 'hg_product_cat', false);
    if (class_exists('GroupCore\\Materials')) {
        update_post_meta($prod_id, \GroupCore\Materials::META, [
            'family'       => '油系针状焦',
            'language'     => 'zh',
            'research_ids' => [],
            'specs'        => [
                ['key' => 'sulfur', 'label' => '硫含量', 'unit' => '%', 'kind' => 'number', 'dimension' => 'purity', 'order' => 1],
                ['key' => 'cte', 'label' => '热膨胀系数 CTE', 'unit' => '×10⁻⁶/℃', 'kind' => 'number', 'dimension' => 'thermal', 'order' => 2],
            ],
            'grades'       => [
                ['key' => 'HY-NC08-A', 'name' => 'HY-NC08-A（电极级）', 'values' => ['sulfur' => 0.35, 'cte' => 0.42]],
                ['key' => 'HY-NC08-B', 'name' => 'HY-NC08-B（负极级）', 'values' => ['sulfur' => 0.28, 'cte' => null]],
            ],
            'documents'    => [],
        ]);
    }
    $proc_id = p08_upsert_post(
        'hg_procurement',
        'hytcl-p08-procurement',
        '碳材独有原料采购公告（P08收口演练）',
        '<p>本公告仅属于恒源碳材站点，用于验证碳材试点收口与三站数据隔离。</p>',
        '碳材原料招采演练公告',
        ['document_no' => 'HYTCL-ZB-2026-08', 'issuer' => '恒源碳材采购部', 'expiry_date' => '2027-12-31']
    );
    $disc_id = p08_upsert_post(
        'hg_disclosure',
        'hytcl-p08-disclosure',
        '碳材环保监测公示（P08收口演练）',
        '<p>恒源碳材季度环保监测公开披露说明。</p>',
        '碳材公示样本',
        ['document_no' => 'HYTCL-GS-2026-08', 'issuer' => '恒源碳材安环部']
    );
    $sds_id = p08_create_pdf_attachment('hytcl-sds-nc08.pdf', 'HY-NC08 安全数据表（SDS）', 'sds', '安全数据表（SDS）', 'zh', $prod_id);
    $out += ['product_id' => $prod_id, 'procurement_id' => $proc_id, 'disclosure_id' => $disc_id, 'sds_id' => $sds_id];
} elseif ($site_id === 'hyshjt') {
    // 集团产业单位（M06）：包含直达碳材、瑞来子站入口 + 1个无外链保留介绍的分公司
    $u_carbon = p08_upsert_post(
        'hg_unit',
        'unit-hytcl',
        '恒源碳材科技有限公司',
        '<p>专注油系针状焦、特种石墨与锂电负极材料研发制造，是集团碳基新材料核心产业子公司。</p>',
        '油系针状焦与碳材料核心产业平台',
        [
            'url'            => $hytcl_url . '/',
            'relation_type'  => '控股子公司',
            'parent_unit'    => '恒源集团',
            'region'         => '山东·临邑',
            'business_scope' => '油系针状焦、特种石墨与负极材料',
        ]
    );
    $u_ruilai = p08_upsert_post(
        'hg_unit',
        'unit-sdrlxc',
        '山东瑞来新材料有限公司',
        '<p>运营芳烃精细化工与特种树脂助剂两条核心产业链，提供稳定工业供货与透明参考报价。</p>',
        '双产业链特种化工新材料企业',
        [
            'url'            => $sdrlxc_url . '/',
            'relation_type'  => '控股子公司',
            'parent_unit'    => '恒源集团',
            'region'         => '山东·临邑',
            'business_scope' => '芳烃衍生物、特种树脂助剂产业链',
        ]
    );
    $u_offline = p08_upsert_post(
        'hg_unit',
        'unit-overseas-hub',
        '恒源国际贸易与海外联络处',
        '<p>负责海外客户对接、国际物流协调与跨境技术资料合规支持。独立站点筹建中，当前在本页保留完整介绍。</p>',
        '海外市场拓展与国际贸易协作（独立站点筹建中）',
        [
            'url'            => '',
            'relation_type'  => '海外机构',
            'parent_unit'    => '恒源集团',
            'region'         => '新加坡 / 欧洲联络点',
            'business_scope' => '国际贸易、海外客户服务与供应链合作',
            'status_note'    => '独立分站暂未上线，本页保留完整业务介绍与联络说明。',
        ]
    );

    // 国际动态（M06）
    $intl_id = p08_upsert_post(
        'hg_news',
        'hyshjt-overseas-expo-2026',
        '恒源集团亮相国际碳材料与新能源供应链峰会（集团独有）',
        '<p>集团海外业务团队与多家欧洲及东南亚工业客户围绕绿色碳材料供应展开深入交流。</p>',
        '集团海外动态与国际合作报道',
        ['media_kind' => 'overseas', 'external_url' => $hytcl_url . '/products/']
    );

    // 媒体期刊（M02）：带真实 PDF 附件
    $journal_pdf = p08_create_pdf_attachment('hengyuan-journal-2026-01.pdf', '《恒源视界》2026年第1期 PDF', 'journal', '企业期刊', 'zh');
    $journal_id = p08_upsert_post(
        'hg_news',
        'hyshjt-journal-2026-01',
        '《恒源视界》2026年第1期：碳基新材料与绿色产业协同',
        '<p>本期专题聚焦集团三大产业协同发展、低碳技改实践与研发团队风采，支持在线翻页预览与完整 PDF 下载。</p>',
        '集团内部期刊 2026 年第 1 期',
        ['media_kind' => 'journal', 'issue_no' => '2026年第1期', 'pdf_attachment_id' => $journal_pdf]
    );

    // 集团普通新闻（M02）
    $news_id = p08_upsert_post(
        'hg_news',
        'hyshjt-annual-conference',
        '恒源集团召开年度产业协同工作会议（集团独有）',
        '<p>会议明确了碳材、瑞来等核心产业板块的协同目标与绿色发展路线。</p>',
        '集团年度产业协同会议报道',
        ['media_kind' => 'news']
    );

    // 公示披露（M09）
    $disc_id = p08_upsert_post(
        'hg_disclosure',
        'hyshjt-governance-notice',
        '恒源集团年度治理结构与信息披露公告',
        '<p>按集团信息披露制度公开年度治理架构及安全环保关键指标。</p>',
        '集团治理结构公示',
        ['document_no' => 'HYSHJT-GS-2026-01', 'issuer' => '恒源集团董办']
    );

    // 社会责任（M10）：正文与报告 PDF 独立维护
    $csr_pdf = p08_create_pdf_attachment('hyshjt-esg-report-2026.pdf', '恒源集团 2026 年度可持续发展与 ESG 报告', 'csr-report', '社会责任报告', 'zh');
    $csr_id = p08_upsert_post(
        'hg_responsibility',
        'hyshjt-esg-2026',
        '恒源集团 2026 年绿色低碳与社会责任实践',
        '<p>围绕节能降碳、循环水利用、社区公益与员工职业健康安全，持续推进绿色工厂建设。</p>',
        '环保、公益与可持续发展年度实践',
        ['topic_type' => '可持续发展', 'report_year' => '2026', 'report_attachment_id' => $csr_pdf]
    );

    // 集团招聘（M12）
    $job_id = p08_upsert_post(
        'hg_job',
        'hyshjt-job-esg-manager',
        '集团 ESG 与合规管理专员（集团独有）',
        '<p>负责集团可持续发展报告编制、环保数据核查与多站信息披露协调。</p>',
        '负责集团 ESG 体系建设与报告编制',
        ['work_location' => '山东·德州', 'headcount' => 2, 'expiry_date' => '2027-12-31']
    );

    // 同步集团外链使用实际端口
    update_option('group_friend_links', wp_json_encode([
        ['name' => '恒源碳材（本地站）', 'url' => $hytcl_url . '/'],
        ['name' => '瑞来新材（本地站）', 'url' => $sdrlxc_url . '/'],
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));

    $out += [
        'unit_ids'    => [$u_carbon, $u_ruilai, $u_offline],
        'intl_id'     => $intl_id,
        'journal_id'  => $journal_id,
        'journal_pdf' => $journal_pdf,
        'news_id'     => $news_id,
        'disc_id'     => $disc_id,
        'csr_id'      => $csr_id,
        'csr_pdf'     => $csr_pdf,
        'job_id'      => $job_id,
    ];
} elseif ($site_id === 'sdrlxc') {
    $cat_arom = term_exists('aromatics', 'hg_product_cat') ?: wp_insert_term('芳烃衍生物', 'hg_product_cat', ['slug' => 'aromatics']);
    $cat_resin = term_exists('resin-additives', 'hg_product_cat') ?: wp_insert_term('特种树脂助剂', 'hg_product_cat', ['slug' => 'resin-additives']);
    $cat_arom_id = is_array($cat_arom) ? (int) $cat_arom['term_id'] : (int) $cat_arom;
    $cat_resin_id = is_array($cat_resin) ? (int) $cat_resin['term_id'] : (int) $cat_resin;

    // 瑞来独有产品（挂接两条产业链）
    $p1 = p08_upsert_post('hg_product', 'rl-aromatic-solvent-150', '瑞来芳烃溶剂 RL-S150', '<p>高沸点精制芳烃溶剂，适用于工业重防腐涂料与油墨体系（瑞来独有）。</p>', '芳烃精制溶剂 RL-S150');
    $p2 = p08_upsert_post('hg_product', 'rl-high-purity-c9', '精制重芳烃原料 RL-C9H', '<p>芳烃精细化工链上游核心中间体，窄馏程低杂质（瑞来独有）。</p>', '精制重芳烃中间体 RL-C9H');
    $p3 = p08_upsert_post('hg_product', 'rl-epoxy-modifier-82', '特种环氧增韧助剂 RL-EM82', '<p>特种树脂助剂产业链核心产品，显著提升电子封装树脂韧性与耐热性（瑞来独有）。</p>', '电子级环氧增韧助剂 RL-EM82');
    wp_set_object_terms($p1, [$cat_arom_id], 'hg_product_cat', false);
    wp_set_object_terms($p2, [$cat_arom_id], 'hg_product_cat', false);
    wp_set_object_terms($p3, [$cat_resin_id], 'hg_product_cat', false);

    if (class_exists('GroupCore\\Materials')) {
        $rl_specs = [
            ['key' => 'purity', 'label' => '有效组分纯度', 'unit' => '%', 'kind' => 'number', 'dimension' => 'purity', 'order' => 1],
            ['key' => 'flash_point', 'label' => '闪点', 'unit' => '℃', 'kind' => 'number', 'dimension' => 'thermal', 'order' => 2],
        ];
        update_post_meta($p1, \GroupCore\Materials::META, [
            'family'       => '芳烃衍生物',
            'language'     => 'zh',
            'research_ids' => [],
            'specs'        => $rl_specs,
            'grades'       => [
                ['key' => 'RL-S150-STD', 'name' => 'RL-S150 标准级', 'values' => ['purity' => 99.2, 'flash_point' => 64]],
                ['key' => 'RL-S150-EL', 'name' => 'RL-S150 精制级', 'values' => ['purity' => 99.7, 'flash_point' => 66]],
            ],
            'documents'    => [],
        ]);
        update_post_meta($p3, \GroupCore\Materials::META, [
            'family'       => '特种树脂助剂',
            'language'     => 'zh',
            'research_ids' => [],
            'specs'        => $rl_specs,
            'grades'       => [
                ['key' => 'RL-EM82-A', 'name' => 'RL-EM82-A', 'values' => ['purity' => 98.5, 'flash_point' => 112]],
            ],
            'documents'    => [],
        ]);
    }

    // 两条示例产业链（M04）：每条链有序节点，单节点关联多产品
    $c1_n1 = p08_upsert_post('hg_application', 'chain-arom-01', '重芳烃原料精馏与脱硫', '<p>芳烃产业链上游精制环节，产出窄馏程精制重芳烃。</p>', '上游精制节点，稳定供应精馏中间体', [
        'chain_name' => '芳烃精细化工产业链', 'chain_order' => 1, 'chain_stage' => '上游原料', 'product_ids' => (string) $p2,
    ]);
    $c1_n2 = p08_upsert_post('hg_application', 'chain-arom-02', '高沸点芳烃溶剂合成与复配', '<p>中游精制合成节点，同时关联精制中间体与成品高沸点芳烃溶剂。</p>', '中游合成节点，覆盖多牌号溶剂产品', [
        'chain_name' => '芳烃精细化工产业链', 'chain_order' => 2, 'chain_stage' => '中游产品', 'product_ids' => "{$p1},{$p2}",
    ]);
    $c2_n1 = p08_upsert_post('hg_application', 'chain-resin-01', '功能单体聚合与助剂改性', '<p>特种树脂助剂产业链核心反应环节，产出高纯度增韧改性助剂。</p>', '中游改性节点，服务复合材料与电子封装', [
        'chain_name' => '特种树脂助剂产业链', 'chain_order' => 1, 'chain_stage' => '中游合成', 'product_ids' => (string) $p3,
    ]);
    $c2_n2 = p08_upsert_post('hg_application', 'chain-resin-02', '电子封装与防腐涂层终端应用', '<p>下游终端应用方案，协同使用芳烃溶剂与环氧增韧助剂。</p>', '下游应用验证，配套全套 SDS 与有效报价', [
        'chain_name' => '特种树脂助剂产业链', 'chain_order' => 2, 'chain_stage' => '下游应用', 'product_ids' => "{$p3},{$p1}",
    ]);

    // 人工有效报价 + 过期报价（M08）：验证有效列表只含当期有效报价
    $today = current_time('Y-m-d');
    $valid_from = gmdate('Y-m-d', strtotime($today . ' -10 days'));
    $valid_to   = gmdate('Y-m-d', strtotime($today . ' +30 days'));
    $exp_from   = gmdate('Y-m-d', strtotime($today . ' -90 days'));
    $exp_to     = gmdate('Y-m-d', strtotime($today . ' -30 days'));

    $pr_active_1 = p08_upsert_post('hg_price', 'price-rl-s150-active', 'RL-S150 当期有效报价', '', '', [
        'product_id' => $p1, 'grade_key' => 'RL-S150-STD', 'quote' => '8650.00', 'currency' => 'CNY',
        'unit' => '吨', 'valid_from' => $valid_from, 'valid_to' => $valid_to, 'note' => '出厂含税参考价（演练数据）',
    ]);
    $pr_active_2 = p08_upsert_post('hg_price', 'price-rl-em82-active', 'RL-EM82 当期有效报价', '', '', [
        'product_id' => $p3, 'grade_key' => 'RL-EM82-A', 'quote' => '19200.00', 'currency' => 'CNY',
        'unit' => '吨', 'valid_from' => $valid_from, 'valid_to' => $valid_to, 'note' => '桶装参考价（演练数据）',
    ]);
    $pr_expired = p08_upsert_post('hg_price', 'price-rl-s150-expired', 'RL-S150 历史过期报价', '', '', [
        'product_id' => $p1, 'grade_key' => 'RL-S150-STD', 'quote' => '7999.00', 'currency' => 'CNY',
        'unit' => '吨', 'valid_from' => $exp_from, 'valid_to' => $exp_to, 'note' => '历史过期参考价',
    ]);

    // 研发（M05）
    $res_id = p08_upsert_post('hg_research', 'rl-process-distillation', '芳烃连续精馏节能工艺研究', '<p>通过热耦合精馏工艺显著降低能耗并提升溶剂纯度。</p>', '连续精馏工艺优化专题', [
        'stage' => '中试放量', 'period' => '2025-2026', 'process_order' => 1, 'product_ids' => "{$p1},{$p2}",
    ]);

    // 资料下载（M14）：中文 SDS + 英文手册，验证按类型与语言筛选
    $doc_sds_zh = p08_create_pdf_attachment('rl-s150-sds-zh.pdf', 'RL-S150 芳烃溶剂安全数据表（中文 SDS）', 'sds', '安全数据表（SDS）', 'zh');
    $doc_man_en = p08_create_pdf_attachment('rl-em82-manual-en.pdf', 'RL-EM82 Technical Manual (EN)', 'manual', '产品手册', 'en');

    // 新闻与招聘（M02 / M12）
    $news_id = p08_upsert_post('hg_news', 'sdrlxc-chain-upgrade', '瑞来新材特种树脂助剂产线完成技改（瑞来独有）', '<p>产线技改后有效提升批次稳定性与供货响应速度。</p>', '瑞来产线技改动态', ['media_kind' => 'news']);
    $job_id = p08_upsert_post('hg_job', 'sdrlxc-job-process-eng', '化工工艺工程师（瑞来独有）', '<p>负责芳烃精馏与特种树脂助剂产线工艺优化与质量控制。</p>', '负责双产业链工艺优化', [
        'work_location' => '山东·临邑', 'headcount' => 3, 'expiry_date' => '2027-12-31',
    ]);

    update_option('group_friend_links', wp_json_encode([
        ['name' => '恒源集团主站（本地站）', 'url' => $hyshjt_url . '/'],
        ['name' => '恒源碳材（本地站）', 'url' => $hytcl_url . '/'],
    ], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES));

    $out += [
        'products'     => [$p1, $p2, $p3],
        'chain_nodes'  => [$c1_n1, $c1_n2, $c2_n1, $c2_n2],
        'prices'       => ['active' => [$pr_active_1, $pr_active_2], 'expired' => $pr_expired],
        'research_id'  => $res_id,
        'docs'         => [$doc_sds_zh, $doc_man_en],
        'news_id'      => $news_id,
        'job_id'       => $job_id,
    ];
}

echo wp_json_encode($out, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n";
