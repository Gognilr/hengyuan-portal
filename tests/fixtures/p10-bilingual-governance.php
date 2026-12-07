<?php
/**
 * P10 双语、搜索与内容治理虚构测试夹具（V08 / V09）。
 * 在容器内执行：wp eval-file /tmp/p10-bilingual-governance.php
 */

use GroupCore\I18n;
use GroupCore\Materials;

// 确保 Polylang 语言就绪
I18n::ensure_default_languages(['zh', 'en']);

// 幂等清理先前同名 P10 测试样本
global $wpdb;
$old_ids = $wpdb->get_col(
    "SELECT ID FROM {$wpdb->posts}
     WHERE post_name LIKE 'p10-%'
        OR post_title LIKE 'P10 %'
        OR post_title LIKE 'P10SEARCHKEY%'
        OR post_title LIKE 'P10_%'"
);
foreach ((array) $old_ids as $oid) {
    wp_delete_post((int) $oid, true);
}
$imp_table = \GroupCore\Import::table();
if ($wpdb->get_var($wpdb->prepare('SHOW TABLES LIKE %s', $imp_table)) === $imp_table) {
    $wpdb->delete($imp_table, ['source' => 'p10-test']);
}

// 1. 有译文产品对（中 / 英），含多牌号与自定义 SEO 元数据
$zh_prod_id = wp_insert_post([
    'post_type'    => 'hg_product',
    'post_status'  => 'publish',
    'post_name'    => 'p10-isostatic-graphite-zh',
    'post_title'   => 'P10 虚构高纯等静压石墨材料与超长技术规格标题测试样本',
    'post_excerpt' => '用于验证双语切换、双向 hreflang、分享元数据、多牌号无障碍阅读与按日浏览统计的虚构碳材。',
    'post_content' => '<p>本条目为 P10 双语与传播验收的虚构等静压石墨材料样本，包含多牌号指标对比与公开规格说明。</p>',
], true);
if (is_wp_error($zh_prod_id)) {
    WP_CLI::error($zh_prod_id->get_error_message());
}
$zh_prod_id = (int) $zh_prod_id;
update_post_meta($zh_prod_id, 'seo_title', 'P10 高纯等静压石墨 - 恒源碳材');
update_post_meta($zh_prod_id, 'seo_description', 'P10 虚构高纯等静压石墨材料技术参数与双语对照说明。');
update_post_meta($zh_prod_id, Materials::META, [
    'family'   => '等静压石墨',
    'language' => 'zh',
    'specs'    => [
        ['key' => 'density', 'label' => '体积密度', 'unit' => 'g/cm³', 'kind' => 'number', 'dimension' => 'physical', 'order' => 1],
        ['key' => 'ash', 'label' => '灰分', 'unit' => 'ppm', 'kind' => 'number', 'dimension' => 'purity', 'order' => 2],
        ['key' => 'strength', 'label' => '抗折强度', 'unit' => 'MPa', 'kind' => 'number', 'dimension' => 'mechanical', 'order' => 3],
    ],
    'grades'   => [
        ['key' => 'IG-100', 'name' => 'IG-100 基准级', 'values' => ['density' => 1.85, 'ash' => 15, 'strength' => 62]],
        ['key' => 'IG-200', 'name' => 'IG-200 高纯级', 'values' => ['density' => 1.91, 'ash' => 5, 'strength' => 74]],
        ['key' => 'IG-300', 'name' => 'IG-300 精微级', 'values' => ['density' => 1.94, 'ash' => 2, 'strength' => 82]],
    ],
    'documents'    => [],
    'research_ids' => [],
]);

$en_prod_id = wp_insert_post([
    'post_type'    => 'hg_product',
    'post_status'  => 'publish',
    'post_name'    => 'p10-isostatic-graphite-en',
    'post_title'   => 'P10 Fictional High-Purity Isostatic Graphite Material',
    'post_excerpt' => 'Fictional English material record for P10 bilingual switching, hreflang, and English-only search checks.',
    'post_content' => '<p>This fictional English product entry pairs with its Chinese counterpart via Polylang adapter.</p>',
], true);
if (is_wp_error($en_prod_id)) {
    WP_CLI::error($en_prod_id->get_error_message());
}
$en_prod_id = (int) $en_prod_id;
update_post_meta($en_prod_id, 'seo_title', 'P10 High-Purity Isostatic Graphite - Hengyuan Carbon');
update_post_meta($en_prod_id, 'seo_description', 'Fictional technical datasheet and bilingual comparison for P10 isostatic graphite.');
update_post_meta($en_prod_id, Materials::META, [
    'family'   => 'Isostatic Graphite',
    'language' => 'en',
    'specs'    => [
        ['key' => 'density', 'label' => 'Bulk Density', 'unit' => 'g/cm³', 'kind' => 'number', 'dimension' => 'physical', 'order' => 1],
        ['key' => 'ash', 'label' => 'Ash Content', 'unit' => 'ppm', 'kind' => 'number', 'dimension' => 'purity', 'order' => 2],
    ],
    'grades'   => [
        ['key' => 'IG-100', 'name' => 'IG-100 Standard', 'values' => ['density' => 1.85, 'ash' => 15]],
        ['key' => 'IG-200', 'name' => 'IG-200 High Purity', 'values' => ['density' => 1.91, 'ash' => 5]],
    ],
    'documents'    => [],
    'research_ids' => [],
]);

I18n::save_translations(['zh' => $zh_prod_id, 'en' => $en_prod_id]);

// 2. 缺译产品（仅中文）
$missing_prod_id = wp_insert_post([
    'post_type'    => 'hg_product',
    'post_status'  => 'publish',
    'post_name'    => 'p10-untranslated-carbon-zh',
    'post_title'   => 'P10 虚构单语特碳材料（缺译样本）',
    'post_excerpt' => '仅提供中文版本的虚构材料样本，用于验证缺译提示与语言切换落点。',
    'post_content' => '<p>本条目暂无英文译文，点击语言切换应引导至英文目录并显示缺译提示与源页返回链接。</p>',
], true);
$missing_prod_id = (int) $missing_prod_id;
I18n::set_post_lang($missing_prod_id, 'zh');

// 3. 搜索与分类分页样本（同一新闻分类下 12 条中文新闻 + 2 条英文新闻，均包含共享搜索关键词 P10SEARCHKEY）
$zh_news_cat = wp_insert_term('P10 双语资讯', 'hg_news_cat', ['slug' => 'p10-bilingual-news']);
$zh_cat_id = is_wp_error($zh_news_cat) ? (int) get_term_by('slug', 'p10-bilingual-news', 'hg_news_cat')->term_id : (int) $zh_news_cat['term_id'];
if (function_exists('pll_set_term_language')) {
    pll_set_term_language($zh_cat_id, 'zh');
}

$zh_news_ids = [];
for ($i = 1; $i <= 12; $i++) {
    $nid = wp_insert_post([
        'post_type'    => 'hg_news',
        'post_status'  => 'publish',
        'post_name'    => sprintf('p10-zh-news-%02d', $i),
        'post_title'   => sprintf('P10SEARCHKEY 中文分页样本新闻第 %02d 条', $i),
        'post_excerpt' => sprintf('中文新闻分页与站内搜索样本 %02d。', $i),
        'post_content' => sprintf('<p>P10SEARCHKEY 中文测试正文第 %02d 条。</p>', $i),
    ], true);
    if (!is_wp_error($nid)) {
        $nid = (int) $nid;
        I18n::set_post_lang($nid, 'zh');
        wp_set_object_terms($nid, [$zh_cat_id], 'hg_news_cat', false);
        $zh_news_ids[] = $nid;
    }
}

$en_news_ids = [];
for ($i = 1; $i <= 2; $i++) {
    $nid = wp_insert_post([
        'post_type'    => 'hg_news',
        'post_status'  => 'publish',
        'post_name'    => sprintf('p10-en-news-%02d', $i),
        'post_title'   => sprintf('P10SEARCHKEY English News Sample %02d', $i),
        'post_excerpt' => sprintf('English-only search sample %02d.', $i),
        'post_content' => sprintf('<p>P10SEARCHKEY English body content %02d.</p>', $i),
    ], true);
    if (!is_wp_error($nid)) {
        $nid = (int) $nid;
        I18n::set_post_lang($nid, 'en');
        $en_news_ids[] = $nid;
    }
}

// 4. 人为设置断链的源条目（包含不存在的站内产品链接、不存在的媒体图片、不可达外链）
$broken_post_id = wp_insert_post([
    'post_type'    => 'hg_news',
    'post_status'  => 'publish',
    'post_name'    => 'p10-broken-link-source',
    'post_title'   => 'P10 断链测试源条目新闻',
    'post_excerpt' => '包含人为构造的失效站内链接、缺失图片与不可达外链，用于验证后台断链报告。',
    'post_content' => '<p>正常链接：<a href="/products/">产品目录</a></p>'
        . '<p>失效站内链接：<a href="/products/p10-nonexistent-material-404/">不存在的材料</a></p>'
        . '<p>失效站内图片：<img src="/app/uploads/2026/12/p10-missing-image-404.png" alt="missing"></p>'
        . '<p>不可达外链：<a href="https://p10-broken.example.invalid/spec.pdf">无效外链文档</a></p>',
], true);
$broken_post_id = (int) $broken_post_id;
I18n::set_post_lang($broken_post_id, 'zh');

// 5. 私密线索样本（绝不可进入公开搜索与 sitemap）
$lead_id = wp_insert_post([
    'post_type'    => 'hg_lead',
    'post_status'  => 'private',
    'post_title'   => 'P10_SECRET_LEAD_TOKEN 虚构私密询价线索',
    'post_content' => 'P10_SECRET_LEAD_TOKEN 私密正文内容不得出现在任何公开搜索或索引中。',
], true);
$lead_id = (int) $lead_id;

// 6. 已撤回公告样本（绝不可进入公开搜索与 sitemap）
$withdrawn_id = wp_insert_post([
    'post_type'    => 'hg_disclosure',
    'post_status'  => 'draft',
    'post_name'    => 'p10-withdrawn-notice',
    'post_title'   => 'P10_WITHDRAWN_TOKEN 已撤回公示样本',
    'post_content' => '<p>P10_WITHDRAWN_TOKEN 已撤回公告内容。</p>',
], true);
$withdrawn_id = (int) $withdrawn_id;
update_post_meta($withdrawn_id, '_hg_withdrawn', '1');
I18n::set_post_lang($withdrawn_id, 'zh');

// 7. 停用模块内容样本（M10 hg_responsibility 在 hytcl 默认停用，直接入库 publish 以测试防泄漏）
$disabled_id = wp_insert_post([
    'post_type'    => 'hg_responsibility',
    'post_status'  => 'publish',
    'post_name'    => 'p10-disabled-module-item',
    'post_title'   => 'P10_DISABLED_MOD_TOKEN 停用模块社会责任报告',
    'post_content' => '<p>P10_DISABLED_MOD_TOKEN 本条目属于停用模块 M10，绝不可进入公开搜索或 sitemap。</p>',
], true);
$disabled_id = (int) $disabled_id;

// 8. 生成供导入器测试的双语 JSONL 包（测试导入器通过 Polylang 适配层写入语言关联）
$imp_dir = '/tmp/p10-import-bilingual';
if (!is_dir($imp_dir)) {
    mkdir($imp_dir, 0775, true);
}
file_put_contents($imp_dir . '/manifest.json', wp_json_encode([
    'schema_version' => '1.0',
    'source'         => 'p10-test',
    'timezone'       => 'Asia/Shanghai',
    'default_lang'   => 'zh',
    'files'          => ['records' => 'records.jsonl'],
], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT));

$imp_lines = [
    wp_json_encode([
        'type'              => 'product',
        'source_id'         => 'P10-IMP-01',
        'lang'              => 'zh',
        'translation_group' => 'grp-p10-imp-01',
        'title'             => 'P10 导入双语材料（中文）',
        'slug'              => 'p10-imported-zh',
        'status'            => 'published',
        'body_html'         => '<p>导入器双语配对中文测试产品。</p>',
    ], JSON_UNESCAPED_UNICODE),
    wp_json_encode([
        'type'              => 'product',
        'source_id'         => 'P10-IMP-01',
        'lang'              => 'en',
        'translation_group' => 'grp-p10-imp-01',
        'title'             => 'P10 Imported Bilingual Material (EN)',
        'slug'              => 'p10-imported-en',
        'status'            => 'published',
        'body_html'         => '<p>Imported bilingual test product in English.</p>',
    ], JSON_UNESCAPED_UNICODE),
];
file_put_contents($imp_dir . '/records.jsonl', implode("\n", $imp_lines) . "\n");

flush_rewrite_rules(false);

echo wp_json_encode([
    'paired' => [
        'zh_id'  => $zh_prod_id,
        'zh_url' => get_permalink($zh_prod_id),
        'en_id'  => $en_prod_id,
        'en_url' => get_permalink($en_prod_id),
    ],
    'missing' => [
        'zh_id'  => $missing_prod_id,
        'zh_url' => get_permalink($missing_prod_id),
    ],
    'news_cat_url'   => get_term_link($zh_cat_id, 'hg_news_cat'),
    'zh_news_count'  => count($zh_news_ids),
    'en_news_count'  => count($en_news_ids),
    'broken_post_id' => $broken_post_id,
    'broken_url'     => get_permalink($broken_post_id),
    'lead_id'        => $lead_id,
    'withdrawn_id'   => $withdrawn_id,
    'disabled_id'    => $disabled_id,
    'import_dir'     => $imp_dir,
], JSON_UNESCAPED_UNICODE | JSON_PRETTY_PRINT | JSON_UNESCAPED_SLASHES) . "\n";
