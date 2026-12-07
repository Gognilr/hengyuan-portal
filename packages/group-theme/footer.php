<?php defined('ABSPATH') || exit; ?>
</main>
<footer class="site-footer">
  <div class="site-footer__inner">
    <div class="site-footer__brand">
      <strong class="site-footer__name"><?php bloginfo('name'); ?></strong>
      <?php
      $phone = trim((string) get_option('group_contact_phone', ''));
      $email = trim((string) get_option('group_contact_email', ''));
      $address = trim((string) get_option('group_contact_address', ''));
      $contacts = array_filter([
          $phone !== '' ? '电话：' . $phone : '',
          $email !== '' ? '邮箱：' . $email : '',
          $address !== '' ? '地址：' . $address : '',
      ]);
      if ($contacts !== []) {
          echo '<p class="site-footer__contact">' . esc_html(implode(' · ', $contacts)) . '</p>';
      }
      ?>
    </div>
    <nav class="site-footer__nav" aria-label="页脚导航">
      <?php
      if (has_nav_menu('footer')) {
          wp_nav_menu(['theme_location' => 'footer', 'container' => false, 'fallback_cb' => false]);
      } else {
          echo '<ul>'
              . '<li><a href="' . esc_url(home_url('/products/')) . '">产品与应用</a></li>'
              . '<li><a href="' . esc_url(home_url('/research/')) . '">技术与研发</a></li>'
              . '<li><a href="' . esc_url(home_url('/notices/')) . '">采购与公示</a></li>'
              . '<li><a href="' . esc_url(home_url('/contact/')) . '">联系我们</a></li>'
              . '</ul>';
      }
      ?>
    </nav>
  </div>
  <?php
  // 备案号与版权由站点配置注入（自定义项 group_icp / group_copyright），不在模板硬编码。
  $icp = trim((string) get_option('group_icp', ''));
  $copyright = trim((string) get_option('group_copyright', ''));
  if ($icp !== '' || $copyright !== '') {
      echo '<div class="site-footer__legal">';
      if ($copyright !== '') {
          echo '<p class="copyright">' . esc_html($copyright) . '</p>';
      }
      if ($icp !== '') {
          echo '<p class="icp">' . esc_html($icp) . '</p>';
      }
      echo '</div>';
  }
  ?>
</footer>
<?php wp_footer(); ?>
</body>
</html>
