<?php defined('ABSPATH') || exit; ?>
</main>
<footer class="site-footer">
  <nav aria-label="页脚导航">
    <?php wp_nav_menu(['theme_location' => 'footer', 'container' => false, 'fallback_cb' => false]); ?>
  </nav>
  <?php
  // 备案号与版权由站点配置注入（自定义项 group_icp / group_copyright），不在模板硬编码。
  $icp = get_option('group_icp', '');
  $copyright = get_option('group_copyright', '');
  if ($icp) { echo '<p class="icp">' . esc_html($icp) . '</p>'; }
  if ($copyright) { echo '<p class="copyright">' . esc_html($copyright) . '</p>'; }
  ?>
</footer>
<?php wp_footer(); ?>
</body>
</html>
