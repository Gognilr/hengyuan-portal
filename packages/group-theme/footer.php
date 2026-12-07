<?php defined('ABSPATH') || exit; ?>
</main>
<?php
$i18n_ready = class_exists('GroupCore\\I18n');
$t = static fn (string $zh, string $en): string => $i18n_ready ? \GroupCore\I18n::t($zh, $en) : $zh;
$lurl = static fn (string $path = '/'): string => $i18n_ready ? \GroupCore\I18n::home_url($path) : home_url($path);
?>
<footer class="site-footer">
  <div class="site-footer__inner">
    <div class="site-footer__brand">
      <strong class="site-footer__name"><?php bloginfo('name'); ?></strong>
      <?php
      $phone = trim((string) get_option('group_contact_phone', ''));
      $email = trim((string) get_option('group_contact_email', ''));
      $address = trim((string) get_option('group_contact_address', ''));
      $contacts = array_filter([
          $phone !== '' ? $t('电话：', 'Tel: ') . $phone : '',
          $email !== '' ? $t('邮箱：', 'Email: ') . $email : '',
          $address !== '' ? $t('地址：', 'Address: ') . $address : '',
      ]);
      if ($contacts !== []) {
          echo '<p class="site-footer__contact">' . esc_html(implode(' · ', $contacts)) . '</p>';
      }
      ?>
    </div>
    <nav class="site-footer__nav" aria-label="<?php echo esc_attr($t('页脚导航', 'Footer navigation')); ?>">
      <?php
      if (has_nav_menu('footer')) {
          wp_nav_menu(['theme_location' => 'footer', 'container' => false, 'fallback_cb' => false]);
      } else {
          $footer_items = function_exists('group_theme_nav_items')
              ? group_theme_nav_items('footer')
              : [
                  ['label' => $t('产品与应用', 'Materials'), 'url' => $lurl('/products/')],
                  ['label' => $t('技术与研发', 'Research'), 'url' => $lurl('/research/')],
                  ['label' => $t('采购与公示', 'Notices'), 'url' => $lurl('/notices/')],
                  ['label' => $t('联系我们', 'Contact'), 'url' => $lurl('/contact/')],
              ];
          echo '<ul>';
          foreach ($footer_items as $fitem) {
              echo '<li><a href="' . esc_url($fitem['url']) . '">' . esc_html($fitem['label']) . '</a></li>';
          }
          echo '</ul>';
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
