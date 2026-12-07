<?php
/**
 * Template Name: 资料下载
 * 资料下载页（M14）：聚合媒体分类 hg_media_cat 下的公开附件，支持按类型与语言筛选，并展示本站维护的相关外链。
 */
defined('ABSPATH') || exit;
get_header();

$selected_cat  = isset($_GET['cat']) ? sanitize_title(wp_unslash((string) $_GET['cat'])) : '';
$selected_lang = isset($_GET['lang']) ? sanitize_key(wp_unslash((string) $_GET['lang'])) : '';
$terms = get_terms(['taxonomy' => 'hg_media_cat', 'hide_empty' => false]);
if (is_wp_error($terms)) {
    $terms = [];
}

while (have_posts()) {
    the_post();
    echo '<section class="downloads-page">';
    echo '<header class="archive-head">';
    the_title('<h1>', '</h1>');
    echo '<p class="archive-lead">按资料类型与语言筛选安全数据表（SDS）、产品手册、资质证书与年度报告；私密文件不在此公开展示。</p>';
    echo '</header>';
    the_content();

    echo '<form class="downloads-filter" method="get" action="' . esc_url(get_permalink()) . '" aria-label="资料筛选">';
    echo '<label><span>资料类型</span><select name="cat"><option value="">全部类型</option>';
    foreach ($terms as $t) {
        printf('<option value="%s"%s>%s</option>', esc_attr($t->slug), selected($selected_cat, $t->slug, false), esc_html($t->name));
    }
    echo '</select></label>';
    echo '<label><span>语言</span><select name="lang">'
        . '<option value=""' . selected($selected_lang, '', false) . '>全部语言</option>'
        . '<option value="zh"' . selected($selected_lang, 'zh', false) . '>中文 (ZH)</option>'
        . '<option value="en"' . selected($selected_lang, 'en', false) . '>英文 (EN)</option>'
        . '</select></label>';
    echo '<button type="submit" class="btn-primary">筛选</button>';
    if ($selected_cat !== '' || $selected_lang !== '') {
        echo '<a class="btn-secondary" href="' . esc_url(get_permalink()) . '">重置</a>';
    }
    echo '</form>';

    $rendered_any = false;
    foreach ($terms as $t) {
        if ($selected_cat !== '' && $t->slug !== $selected_cat) {
            continue;
        }
        $files = get_posts([
            'post_type'      => 'attachment',
            'post_status'    => 'inherit',
            'posts_per_page' => -1,
            'orderby'        => 'date',
            'order'          => 'DESC',
            'tax_query'      => [['taxonomy' => 'hg_media_cat', 'field' => 'term_id', 'terms' => [$t->term_id]]],
        ]);
        $matched = [];
        foreach ($files as $f) {
            $doc_lang = trim((string) get_post_meta($f->ID, '_hg_doc_lang', true));
            if ($doc_lang === '') {
                $doc_lang = 'zh';
            }
            if ($selected_lang !== '' && $doc_lang !== $selected_lang) {
                continue;
            }
            $matched[] = [$f, $doc_lang];
        }
        if ($matched === []) {
            continue;
        }
        $rendered_any = true;
        echo '<section class="downloads-group" data-media-cat="' . esc_attr($t->slug) . '"><h2>' . esc_html($t->name) . '</h2><ul class="doc-list">';
        foreach ($matched as [$f, $doc_lang]) {
            $url  = (string) wp_get_attachment_url($f->ID);
            $path = get_attached_file($f->ID);
            $size = ($path && is_file($path)) ? size_format((int) filesize($path), 1) : '';
            $ext  = strtoupper(pathinfo((string) $path, PATHINFO_EXTENSION) ?: 'FILE');
            $lang_label = $doc_lang === 'en' ? 'EN' : '中文';
            $meta_line = implode(' · ', array_filter([$ext, $lang_label, $size, get_the_date('Y-m-d', $f)]));
            echo '<li class="doc-row" data-doc-lang="' . esc_attr($doc_lang) . '">'
                . '<div class="doc-row__info"><strong class="doc-row__title">' . esc_html($f->post_title) . '</strong>'
                . '<span class="doc-row__meta">' . esc_html($meta_line) . '</span></div>'
                . '<a class="doc-row__action" href="' . esc_url($url) . '" download>下载文件</a>'
                . '</li>';
        }
        echo '</ul></section>';
    }

    if (!$rendered_any) {
        echo '<p class="empty-state">当前筛选条件下暂无可公开下载的资料。</p>';
    }

    if (class_exists('GroupCore\\Blocks')) {
        echo \GroupCore\Blocks::links(['heading' => '相关外部链接']);
    }
    echo '</section>';
}
get_footer();
