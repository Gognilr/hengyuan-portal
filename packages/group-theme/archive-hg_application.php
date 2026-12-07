<?php
/** 应用与产业链归档（M04）：优先展示有序产业链导览（图与列表），并列出全部应用条目。 */
defined('ABSPATH') || exit;
get_header();
echo '<section class="archive-page">';
echo '<header class="archive-head"><h1>应用与产业链</h1>'
    . '<p class="archive-lead">按产业链顺序浏览各工艺节点及关联产品，点击产品可直达规格参数与当期有效报价。</p></header>';

if (class_exists('GroupCore\\Blocks')) {
    echo \GroupCore\Blocks::value_chain(['heading' => '核心产业链']);
}

if (have_posts()) {
    echo '<section class="home-section"><h2>全部应用与节点目录</h2><ul class="application-grid">';
    while (have_posts()) {
        the_post();
        $id    = get_the_ID();
        $cname = trim((string) get_post_meta($id, 'chain_name', true));
        $stage = trim((string) get_post_meta($id, 'chain_stage', true));
        echo '<li class="application-card">'
            . ($cname !== '' ? '<p class="application-card__meta"><span class="badge">' . esc_html($cname) . '</span>'
                . ($stage !== '' ? ' <span>' . esc_html($stage) . '</span>' : '') . '</p>' : '')
            . '<h3><a href="' . esc_url(get_permalink()) . '">' . esc_html(get_the_title()) . '</a></h3>'
            . '<p>' . esc_html(wp_trim_words((string) get_the_excerpt(), 30)) . '</p>'
            . '</li>';
    }
    echo '</ul>';
    the_posts_pagination();
    echo '</section>';
} else {
    echo '<p class="empty-state">暂无应用与产业链条目。</p>';
}
echo '</section>';
get_footer();
