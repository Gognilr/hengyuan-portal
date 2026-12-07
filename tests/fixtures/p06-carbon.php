<?php
/**
 * P06 碳材三页与双端设计测试夹具（全部为虚构测试数据）。
 * 覆盖：双牌号 + 0 值 + null 未知值 + 正常 PDF + 失效源文件 + 长标题/长英文词 + 3 牌号 + 无图单牌号 + 旧标量隔离验证。
 */

function p06_png_bytes(int $r, int $g, int $b): string
{
    // 生成合法 1x1 PNG（无 GD 依赖）
    $sig = "\x89PNG\r\n\x1a\n";
    $ihdr_data = pack('NNCCCCC', 1, 1, 8, 2, 0, 0, 0);
    $ihdr = pack('N', strlen($ihdr_data)) . 'IHDR' . $ihdr_data . pack('N', crc32('IHDR' . $ihdr_data));
    $raw = "\x00" . chr($r) . chr($g) . chr($b);
    $z = gzcompress($raw);
    $idat = pack('N', strlen($z)) . 'IDAT' . $z . pack('N', crc32('IDAT' . $z));
    $iend = pack('N', 0) . 'IEND' . pack('N', crc32('IEND'));
    return $sig . $ihdr . $idat . $iend;
}

function p06_pdf_bytes(string $marker): string
{
    $pdf = "%PDF-1.4\n% {$marker}\n";
    $offsets = [0];
    $objects = [
        '<< /Type /Catalog /Pages 2 0 R >>',
        '<< /Type /Pages /Count 1 /Kids [3 0 R] >>',
        '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 200 200] /Contents 4 0 R >>',
        "<< /Length " . strlen($marker) . " >>\nstream\n{$marker}\nendstream",
    ];
    foreach ($objects as $i => $obj) {
        $n = $i + 1;
        $offsets[] = strlen($pdf);
        $pdf .= "{$n} 0 obj\n{$obj}\nendobj\n";
    }
    $xref = strlen($pdf);
    $pdf .= "xref\n0 5\n0000000000 65535 f \n";
    foreach (array_slice($offsets, 1) as $off) {
        $pdf .= sprintf("%010d 00000 n \n", $off);
    }
    $pdf .= "trailer\n<< /Size 5 /Root 1 0 R >>\nstartxref\n{$xref}\n%%EOF\n";
    return $pdf;
}

function p06_upsert_post(string $type, string $slug, string $title, string $content = '', int $menu_order = 0): int
{
    $existing = get_posts([
        'post_type'      => $type,
        'post_status'    => ['draft', 'pending', 'publish', 'private'],
        'meta_key'       => '_p06_fixture',
        'meta_value'     => $slug,
        'fields'         => 'ids',
        'posts_per_page' => 1,
    ]);
    $id = wp_insert_post([
        'ID'           => $existing[0] ?? 0,
        'post_type'    => $type,
        'post_status'  => 'publish',
        'post_name'    => $slug,
        'post_title'   => $title,
        'post_content' => $content,
        'menu_order'   => $menu_order,
    ], true);
    if (is_wp_error($id)) {
        WP_CLI::error($id->get_error_message());
    }
    update_post_meta($id, '_p06_fixture', $slug);
    return (int) $id;
}

function p06_upsert_attachment(string $slug, string $filename, string $mime, string $bytes, string $title, int $parent_id = 0): int
{
    $existing = get_posts([
        'post_type'      => 'attachment',
        'post_status'    => 'any',
        'meta_key'       => '_p06_fixture',
        'meta_value'     => $slug,
        'fields'         => 'ids',
        'posts_per_page' => 1,
    ]);
    if (!empty($existing[0])) {
        $att_id = (int) $existing[0];
        $path = (string) get_attached_file($att_id);
        if ($path !== '' && !file_exists($path)) {
            wp_mkdir_p(dirname($path));
            file_put_contents($path, $bytes);
        }
        return $att_id;
    }
    $upload = wp_upload_bits($filename, null, $bytes);
    if (!empty($upload['error'])) {
        WP_CLI::error($upload['error']);
    }
    $att_id = wp_insert_attachment([
        'post_name'      => $slug,
        'post_title'     => $title,
        'post_mime_type' => $mime,
    ], $upload['file'], $parent_id, true);
    if (is_wp_error($att_id)) {
        WP_CLI::error($att_id->get_error_message());
    }
    update_post_meta($att_id, '_p06_fixture', $slug);
    return (int) $att_id;
}

// 1. 分类与行业
$cat_needle = wp_insert_term('针状焦', 'hg_product_cat', ['slug' => 'needle-coke']);
$cat_needle_id = is_wp_error($cat_needle) ? (int) get_term_by('slug', 'needle-coke', 'hg_product_cat')->term_id : (int) $cat_needle['term_id'];

$cat_graphite = wp_insert_term('特种石墨', 'hg_product_cat', ['slug' => 'specialty-graphite']);
$cat_graphite_id = is_wp_error($cat_graphite) ? (int) get_term_by('slug', 'specialty-graphite', 'hg_product_cat')->term_id : (int) $cat_graphite['term_id'];

$ind_electrode = wp_insert_term('超高功率电极', 'hg_industry', ['slug' => 'uhp-electrode']);
$ind_electrode_id = is_wp_error($ind_electrode) ? (int) get_term_by('slug', 'uhp-electrode', 'hg_industry')->term_id : (int) $ind_electrode['term_id'];

$ind_battery = wp_insert_term('新能源负极', 'hg_industry', ['slug' => 'battery-anode']);
$ind_battery_id = is_wp_error($ind_battery) ? (int) get_term_by('slug', 'battery-anode', 'hg_industry')->term_id : (int) $ind_battery['term_id'];

// 2. 首页主图与样本图
$hero_img = p06_upsert_attachment('p06-hero-img', 'p06-hero-specimen.png', 'image/png', p06_png_bytes(32, 48, 42), '油系针状焦断面示意');
$needle_img = p06_upsert_attachment('p06-needle-img', 'p06-needle-sample.png', 'image/png', p06_png_bytes(44, 58, 52), '针状焦样本图');
$graphite_img = p06_upsert_attachment('p06-graphite-img', 'p06-graphite-sample.png', 'image/png', p06_png_bytes(28, 36, 33), '等静压石墨样本图');

$front_id = (int) get_option('page_on_front', 0);
if ($front_id > 0) {
    set_post_thumbnail($front_id, $hero_img);
}

// 3. 研发、新闻、公示
$research_1 = p06_upsert_post('hg_research', 'p06-rd-refining', '原料精制与中间相调控', '<p>通过减压精馏与热缩聚工艺控制中间相小球长大速率，形成高度定向纤维结构（虚构测试专题）。</p>', 1);
update_post_meta($research_1, 'stage', '中试验证');
update_post_meta($research_1, 'period', '2024–2026');

$research_2 = p06_upsert_post('hg_research', 'p06-rd-graphitization', '高温石墨化微观结构演进', '<p>研究 2800°C 以上晶面间距与热膨胀系数变化规律（虚构测试专题）。</p>', 2);
update_post_meta($research_2, 'stage', '工艺优化');
update_post_meta($research_2, 'period', '2025–2026');

p06_upsert_post('hg_news', 'p06-news-1', '恒源碳材测试实验室完成新一轮针状焦样本检测', '<p>虚构测试新闻正文。</p>', 1);
$disc_1 = p06_upsert_post('hg_disclosure', 'p06-notice-1', '2026 年度碳材料检测设备公开询价公告（测试）', '<p>虚构测试公告正文。</p>', 1);
update_post_meta($disc_1, 'document_no', 'HYTC-TEST-2026-01');

// 4. 产品 1：油系针状焦（双牌号：0 值 + null 未知值 + 有效 PDF + 失效源文件 + 旧标量隔离验证）
$p_needle = p06_upsert_post('hg_product', 'p06-needle-coke', '油系针状焦（测试样例）', '<p>用于超高功率石墨电极与锂离子电池负极前驱体的虚构测试碳材料。</p>', 1);
wp_set_object_terms($p_needle, [$cat_needle_id], 'hg_product_cat');
wp_set_object_terms($p_needle, [$ind_electrode_id, $ind_battery_id], 'hg_industry');
set_post_thumbnail($p_needle, $needle_img);
// 故意写入旧标量字段，验证前台不再渲染旧标量字段
update_post_meta($p_needle, 'purity', 'LEGACY-SCALAR-SHOULD-NOT-SHOW');
update_post_meta($p_needle, 'cas', 'LEGACY-CAS-9999');

// 正常 PDF 与失效 PDF
$valid_pdf_bytes = p06_pdf_bytes('P06-VALID-TDS-NEEDLE-COKE');
$valid_pdf_id = p06_upsert_attachment('p06-valid-tds', 'p06-needle-coke-tds.pdf', 'application/pdf', $valid_pdf_bytes, '油系针状焦技术资料（测试版）', $p_needle);
$valid_pdf_file = (string) get_attached_file($valid_pdf_id);
$valid_pdf_sha = hash_file('sha256', $valid_pdf_file);

$broken_pdf_bytes = p06_pdf_bytes('P06-BROKEN-MSDS');
$broken_pdf_id = p06_upsert_attachment('p06-broken-msds', 'p06-missing-msds.pdf', 'application/pdf', $broken_pdf_bytes, '安全技术说明书（模拟缺失源文件）', $p_needle);
$broken_pdf_file = (string) get_attached_file($broken_pdf_id);
$broken_pdf_sha = hash_file('sha256', $broken_pdf_file);
$broken_pdf_size = (int) filesize($broken_pdf_file);

// 挂在产品下但未登记进 _hg_material_details.documents 的旧附件，用于证明不再按 get_attached_media 列资料
$unreg_pdf_id = p06_upsert_attachment('p06-unreg-att', 'p06-unregistered-attachment.pdf', 'application/pdf', p06_pdf_bytes('UNREGISTERED'), 'UNREGISTERED-ATTACHMENT-SHOULD-NOT-SHOW', $p_needle);

$needle_details = [
    'family'       => '油系针状焦',
    'language'     => 'zh',
    'research_ids' => [$research_1, $research_2],
    'specs'        => [
        ['key' => 'ash', 'label' => '灰分', 'unit' => '%', 'kind' => 'number', 'dimension' => 'purity', 'order' => 1],
        ['key' => 'cte', 'label' => '热膨胀系数', 'unit' => '10⁻⁶/°C', 'kind' => 'range', 'dimension' => 'thermal', 'order' => 2],
        ['key' => 'density', 'label' => '真密度', 'unit' => 'g/cm³', 'kind' => 'number', 'dimension' => 'density', 'order' => 3],
        ['key' => 'finish', 'label' => '表面代码', 'unit' => '', 'kind' => 'text', 'dimension' => 'surface', 'order' => 4],
    ],
    'grades'       => [
        [
            'key'    => 'TEST-A',
            'name'   => 'TEST-A',
            'values' => [
                'ash'     => 0,
                'cte'     => ['min' => 0, 'max' => 1.2],
                'density' => 2.14,
                'finish'  => '0',
            ],
        ],
        [
            'key'    => 'TEST-B',
            'name'   => 'TEST-B',
            'values' => [
                'ash'     => null,
                'cte'     => ['min' => 1.0, 'max' => 1.8],
                'density' => 2.11,
                'finish'  => null,
            ],
        ],
    ],
    'documents'    => [
        [
            'file_key'      => 'needle-tds',
            'version'       => 'v1',
            'attachment_id' => $valid_pdf_id,
            'file_name'     => wp_basename($valid_pdf_file),
            'mime'          => 'application/pdf',
            'bytes'         => filesize($valid_pdf_file),
            'sha256'        => $valid_pdf_sha,
            'language'      => 'zh',
            'source'        => 'P06 fixture',
            'license'       => 'TEST only',
            'visibility'    => 'public',
        ],
        [
            'file_key'      => 'needle-msds-missing',
            'version'       => 'v2',
            'attachment_id' => $broken_pdf_id,
            'file_name'     => wp_basename($broken_pdf_file),
            'mime'          => 'application/pdf',
            'bytes'         => $broken_pdf_size,
            'sha256'        => $broken_pdf_sha,
            'language'      => 'zh',
            'source'        => 'P06 fixture',
            'license'       => 'TEST only',
            'visibility'    => 'public',
        ],
    ],
];
$v1 = \GroupCore\Materials::validate($needle_details);
if (is_wp_error($v1)) {
    WP_CLI::error('Needle details invalid: ' . $v1->get_error_message());
}
update_post_meta($p_needle, \GroupCore\Materials::META, $needle_details);
// 模拟源文件缺失（校验通过并入库后删除磁盘文件）
if (file_exists($broken_pdf_file)) {
    unlink($broken_pdf_file);
}

// 5. 产品 2：长标题 + 长英文词 + 3 牌号
$p_graphite = p06_upsert_post(
    'hg_product',
    'p06-isotropic-graphite',
    '等静压特种石墨（超长标题与英文长词回归样本 UltraHighDensityIsotropicGraphiteSpecimen2026）',
    '<p>用于测试长标题折行、英文长词防横向溢出以及三牌号横向/纵向对比。</p>',
    2
);
wp_set_object_terms($p_graphite, [$cat_graphite_id], 'hg_product_cat');
wp_set_object_terms($p_graphite, [$ind_electrode_id], 'hg_industry');
set_post_thumbnail($p_graphite, $graphite_img);

$graphite_details = [
    'family'       => '特种石墨',
    'language'     => 'zh',
    'research_ids' => [$research_2],
    'specs'        => [
        ['key' => 'ash', 'label' => '灰分', 'unit' => '%', 'kind' => 'number', 'dimension' => 'purity', 'order' => 1],
        ['key' => 'density', 'label' => '体积密度', 'unit' => 'g/cm³', 'kind' => 'number', 'dimension' => 'density', 'order' => 2],
    ],
    'grades'       => [
        ['key' => 'ISO-1', 'name' => 'ISO-1', 'values' => ['ash' => 0.08, 'density' => 1.82]],
        ['key' => 'ISO-2', 'name' => 'ISO-2', 'values' => ['ash' => 0.05, 'density' => 1.86]],
        ['key' => 'ISO-3', 'name' => 'ISO-3', 'values' => ['ash' => 0.02, 'density' => 1.90]],
    ],
    'documents'    => [],
];
update_post_meta($p_graphite, \GroupCore\Materials::META, $graphite_details);

// 6. 产品 3：无图 + 单牌号（用于验证无图布局稳定与单牌号省略切换器）
$p_single = p06_upsert_post('hg_product', 'p06-imageless-single-grade', '无图单牌号测试碳材', '<p>用于验证无样本图与单牌号省略切换器。</p>', 3);
wp_set_object_terms($p_single, [$cat_needle_id], 'hg_product_cat');
wp_set_object_terms($p_single, [$ind_battery_id], 'hg_industry');
delete_post_thumbnail($p_single);

$single_details = [
    'family'       => '前驱体碳材',
    'language'     => 'zh',
    'research_ids' => [],
    'specs'        => [
        ['key' => 'ash', 'label' => '灰分', 'unit' => '%', 'kind' => 'number', 'dimension' => 'purity', 'order' => 1],
    ],
    'grades'       => [
        ['key' => 'SINGLE-01', 'name' => 'SINGLE-01', 'values' => ['ash' => 0.85]],
    ],
    'documents'    => [],
];
update_post_meta($p_single, \GroupCore\Materials::META, $single_details);

// 7. 应用领域（关联产品）
$app_electrode = p06_upsert_post('hg_application', 'p06-app-electrode', '超高功率石墨电极制造', '<p>面向电炉炼钢超高功率电极的高定向低膨胀针状焦与石墨材料方案。</p>', 1);
wp_set_object_terms($app_electrode, [$ind_electrode_id], 'hg_industry');
update_post_meta($app_electrode, 'product_ids', implode(',', [$p_needle, $p_graphite]));

$app_anode = p06_upsert_post('hg_application', 'p06-app-anode', '锂离子电池负极包覆', '<p>面向动力与储能锂电池负极的高纯低灰分碳材料前驱体方案。</p>', 2);
wp_set_object_terms($app_anode, [$ind_battery_id], 'hg_industry');
update_post_meta($app_anode, 'product_ids', implode(',', [$p_needle, $p_single]));

echo wp_json_encode([
    'frontId'       => $front_id,
    'heroImgId'     => $hero_img,
    'needleId'      => $p_needle,
    'needleUrl'     => get_permalink($p_needle),
    'graphiteId'    => $p_graphite,
    'graphiteUrl'   => get_permalink($p_graphite),
    'singleId'      => $p_single,
    'singleUrl'     => get_permalink($p_single),
    'appElectrode'  => $app_electrode,
    'appAnode'      => $app_anode,
    'validPdfSha'   => $valid_pdf_sha,
    'validPdfUrl'   => wp_get_attachment_url($valid_pdf_id),
], JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES) . "\n";
