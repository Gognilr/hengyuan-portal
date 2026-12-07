<?php defined('ABSPATH') || exit; ?>
<!DOCTYPE html>
<html <?php language_attributes(); ?>>
<head>
<meta charset="<?php bloginfo('charset'); ?>">
<meta name="viewport" content="width=device-width, initial-scale=1">
<?php wp_head(); ?>
</head>
<body <?php body_class(); ?>>
<?php wp_body_open(); ?>
<a class="skip-link" href="#main">跳到主内容</a>
<?php
$default_nav_items = [
    ['label' => '产品与应用', 'url' => home_url('/products/')],
    ['label' => '技术与研发', 'url' => home_url('/research/')],
    ['label' => '采购与公示', 'url' => home_url('/notices/')],
    ['label' => '联系我们', 'url' => home_url('/contact/')],
];
$alt_home = (string) get_option('group_alt_home', '/en/');
$has_primary = has_nav_menu('primary');
?>
<header class="site-header">
  <div class="site-header__inner">
    <div class="site-branding">
      <?php if (has_custom_logo()) { the_custom_logo(); } else { ?>
        <a class="site-name" href="<?php echo esc_url(home_url('/')); ?>"><?php bloginfo('name'); ?></a>
      <?php } ?>
    </div>

    <nav class="site-nav site-nav--desktop" aria-label="主导航">
      <?php
      if ($has_primary) {
          wp_nav_menu(['theme_location' => 'primary', 'container' => false, 'fallback_cb' => false]);
      } else {
          echo '<ul>';
          foreach ($default_nav_items as $item) {
              echo '<li><a href="' . esc_url($item['url']) . '">' . esc_html($item['label']) . '</a></li>';
          }
          echo '</ul>';
      }
      ?>
      <div class="site-utility">
        <a class="site-utility__link" href="<?php echo esc_url(home_url('/?s=')); ?>">搜索</a>
        <a class="site-utility__link" href="<?php echo esc_url(home_url($alt_home)); ?>">中 / EN</a>
      </div>
    </nav>

    <details class="site-mobile-nav js-mobile-nav">
      <summary class="site-menu-toggle" aria-label="展开或收起主导航菜单">菜单</summary>
      <nav class="site-mobile-nav__panel" aria-label="移动端主导航">
        <?php
        if ($has_primary) {
            wp_nav_menu(['theme_location' => 'primary', 'container' => false, 'fallback_cb' => false]);
        } else {
            echo '<ul>';
            foreach ($default_nav_items as $item) {
                echo '<li><a href="' . esc_url($item['url']) . '">' . esc_html($item['label']) . '</a></li>';
            }
            echo '</ul>';
        }
        ?>
        <div class="site-mobile-nav__utility">
          <form class="site-mobile-search" role="search" method="get" action="<?php echo esc_url(home_url('/')); ?>">
            <label class="sr-only" for="mobile-search-input">站内搜索</label>
            <input id="mobile-search-input" type="search" name="s" placeholder="搜索材料或内容">
            <button type="submit" class="btn-secondary">搜索</button>
          </form>
          <a class="site-mobile-nav__lang" href="<?php echo esc_url(home_url($alt_home)); ?>">语言：中 / EN</a>
        </div>
      </nav>
    </details>
  </div>
</header>
<main id="main" class="site-main" tabindex="-1">
