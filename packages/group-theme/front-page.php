<?php
/**
 * 首页：内容由编辑在页面中用集团区块编排（04 首页规格的区块顺序即编排规范）。
 * 模板只负责版心与渲染，不写死文案；未编排时回退到产品/新闻/披露的默认组合。
 */
defined('ABSPATH') || exit;
get_header();
if (have_posts()) {
    the_post();
    if (trim((string) get_the_content()) !== '') {
        the_content();
    } else {
        // 默认编排（04 碳材首页）：产品入口 → 重点产品 → 新闻 → 披露 → 联系。
        echo do_blocks('<!-- wp:group/product-cats /-->'
            . '<!-- wp:group/product-list /-->'
            . '<!-- wp:group/news-list /-->'
            . '<!-- wp:group/disclosure-list /-->'
            . '<!-- wp:group/contact-cta /-->');
    }
}
get_footer();
