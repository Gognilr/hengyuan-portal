<?php
/** 404（04）：说明 + 搜索 + 主要栏目入口，不回退成首页。 */
defined('ABSPATH') || exit;
get_header();
?>
<h1>页面不存在</h1>
<p>您访问的页面可能已下线或地址有误。可以用搜索继续查找，或从下面进入主要栏目。</p>
<?php get_search_form(); ?>
<nav aria-label="主要栏目">
<?php wp_nav_menu(['theme_location' => 'primary', 'container' => false, 'fallback_cb' => false]); ?>
</nav>
<?php
get_footer();
