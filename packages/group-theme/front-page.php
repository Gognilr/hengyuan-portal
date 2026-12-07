<?php
/**
 * 首页：内容由编辑在页面中用集团区块编排（04 首页规格与 sites/<site>/home.json 对齐）。
 * 模板只负责版心与渲染，不写死文案；未编排时回退到碳材首页标准区块组合。
 */
defined('ABSPATH') || exit;
get_header();

$rendered = false;
if (is_page() && have_posts()) {
    the_post();
    $content = trim((string) get_the_content());
    if ($content !== '') {
        echo '<div class="home-canvas">';
        the_content();
        echo '</div>';
        $rendered = true;
    }
}

if (!$rendered) {
    echo '<div class="home-canvas">';
    echo do_blocks(
        '<!-- wp:group/hero {"title":"油系碳材料","subtitle":"针状焦、石墨与负极材料","ctaText":"查找材料","ctaUrl":"/products/"} /-->'
        . '<!-- wp:group/material-index {"heading":"产品与应用","count":6} /-->'
        . '<!-- wp:group/tech-feature {"heading":"技术与研发","count":3} /-->'
        . '<!-- wp:group/news-list {"heading":"新闻动态","count":5} /-->'
        . '<!-- wp:group/disclosure-list {"heading":"采购与公示","count":5} /-->'
        . '<!-- wp:group/contact-cta {"heading":"技术咨询与样本索取","text":"联系我们","url":"/contact/"} /-->'
    );
    echo '</div>';
}

get_footer();
