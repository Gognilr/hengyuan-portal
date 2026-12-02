<?php
/** 兜底模板：归档与单篇的具体模板随 T03–T06 各卡补齐。 */
defined('ABSPATH') || exit;
get_header();
if (have_posts()) {
    while (have_posts()) {
        the_post();
        echo '<article>';
        the_title('<h2>', '</h2>');
        the_content();
        echo '</article>';
    }
} else {
    echo '<p>暂无内容。</p>';
}
get_footer();
