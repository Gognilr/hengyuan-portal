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
<?php
$i18n_ready = class_exists('GroupCore\\I18n');
$t = static fn (string $zh, string $en): string => $i18n_ready ? \GroupCore\I18n::t($zh, $en) : $zh;
$lurl = static fn (string $path = '/'): string => $i18n_ready ? \GroupCore\I18n::home_url($path) : home_url($path);
$lang_ctx = $i18n_ready ? \GroupCore\I18n::switch_context() : [
    'current_lang'    => 'zh',
    'target_lang'     => 'en',
    'label'           => 'EN',
    'has_translation' => true,
    'url'             => home_url('/en/'),
    'fallback_type'   => 'none',
];
$missing_notice = $i18n_ready ? \GroupCore\I18n::missing_translation_notice() : null;

$default_nav_items = function_exists('group_theme_nav_items')
    ? group_theme_nav_items('primary')
    : [
        ['label' => $t('产品与应用', 'Materials'), 'url' => $lurl('/products/')],
        ['label' => $t('技术与研发', 'Research'), 'url' => $lurl('/research/')],
        ['label' => $t('采购与公示', 'Notices'), 'url' => $lurl('/notices/')],
        ['label' => $t('联系我们', 'Contact'), 'url' => $lurl('/contact/')],
    ];
$has_primary = has_nav_menu('primary');
$brand_cfg = function_exists('group_theme_brand_config') ? group_theme_brand_config() : [];
$site_display_name = ($i18n_ready && \GroupCore\I18n::is_en() && !empty($brand_cfg['en_name']))
    ? (string) $brand_cfg['en_name']
    : (string) get_bloginfo('name');
$m15_enabled = !class_exists('GroupCore\\ModuleRegistry') || \GroupCore\ModuleRegistry::is_enabled('M15');
$m16_enabled = !class_exists('GroupCore\\ModuleRegistry') || \GroupCore\ModuleRegistry::is_enabled('M16');
?>
<a class="skip-link" href="#main"><?php echo esc_html($t('跳到主内容', 'Skip to main content')); ?></a>
<header class="site-header">
  <div class="site-header__inner">
    <div class="site-branding">
      <?php if (has_custom_logo()) { the_custom_logo(); } else { ?>
        <a class="site-name" href="<?php echo esc_url($lurl('/')); ?>"><?php echo esc_html($site_display_name); ?></a>
      <?php } ?>
    </div>

    <nav class="site-nav site-nav--desktop" aria-label="<?php echo esc_attr($t('主导航', 'Primary navigation')); ?>">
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
        <a class="site-utility__link" href="<?php echo esc_url($lurl('/?s=')); ?>"><?php echo esc_html($t('搜索', 'Search')); ?></a>
        <div class="font-scale-controls" role="group" aria-label="<?php echo esc_attr($t('字号调整', 'Text size')); ?>">
          <button type="button" class="font-scale-btn js-font-scale is-active" data-font-scale="md" aria-pressed="true" aria-label="<?php echo esc_attr($t('标准字号', 'Default text size')); ?>">A</button>
          <button type="button" class="font-scale-btn js-font-scale" data-font-scale="lg" aria-pressed="false" aria-label="<?php echo esc_attr($t('放大字号 115%', 'Large text size 115%')); ?>">A+</button>
          <button type="button" class="font-scale-btn js-font-scale" data-font-scale="xl" aria-pressed="false" aria-label="<?php echo esc_attr($t('特大字号 130%', 'Extra large text size 130%')); ?>">A++</button>
        </div>
        <a class="site-utility__link site-utility__lang"
           href="<?php echo esc_url($lang_ctx['url']); ?>"
           hreflang="<?php echo esc_attr($lang_ctx['target_lang']); ?>"
           data-lang-switch="1"
           data-target-lang="<?php echo esc_attr($lang_ctx['target_lang']); ?>"
           data-has-translation="<?php echo $lang_ctx['has_translation'] ? '1' : '0'; ?>"><?php echo esc_html($lang_ctx['label']); ?></a>
      </div>
    </nav>

    <details class="site-mobile-nav js-mobile-nav">
      <summary class="site-menu-toggle" aria-label="<?php echo esc_attr($t('展开或收起主导航菜单', 'Toggle navigation menu')); ?>"><?php echo esc_html($t('菜单', 'Menu')); ?></summary>
      <nav class="site-mobile-nav__panel" aria-label="<?php echo esc_attr($t('移动端主导航', 'Mobile navigation')); ?>">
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
          <form class="site-mobile-search" role="search" method="get" action="<?php echo esc_url($lurl('/')); ?>">
            <label class="sr-only" for="mobile-search-input"><?php echo esc_html($t('站内搜索', 'Site search')); ?></label>
            <input id="mobile-search-input" type="search" name="s" placeholder="<?php echo esc_attr($t('搜索材料或内容', 'Search materials or content')); ?>">
            <button type="submit" class="btn-secondary"><?php echo esc_html($t('搜索', 'Search')); ?></button>
          </form>
          <div class="site-mobile-nav__controls">
            <div class="font-scale-controls" role="group" aria-label="<?php echo esc_attr($t('字号调整', 'Text size')); ?>">
              <button type="button" class="font-scale-btn js-font-scale is-active" data-font-scale="md" aria-pressed="true">A</button>
              <button type="button" class="font-scale-btn js-font-scale" data-font-scale="lg" aria-pressed="false">A+</button>
              <button type="button" class="font-scale-btn js-font-scale" data-font-scale="xl" aria-pressed="false">A++</button>
            </div>
            <a class="site-mobile-nav__lang"
               href="<?php echo esc_url($lang_ctx['url']); ?>"
               hreflang="<?php echo esc_attr($lang_ctx['target_lang']); ?>"
               data-lang-switch="1"
               data-target-lang="<?php echo esc_attr($lang_ctx['target_lang']); ?>"
               data-has-translation="<?php echo $lang_ctx['has_translation'] ? '1' : '0'; ?>"><?php echo esc_html($t('语言：', 'Language: ') . $lang_ctx['label']); ?></a>
          </div>
        </div>
      </nav>
    </details>
  </div>
</header>
<main id="main" class="site-main" tabindex="-1">
<?php if (is_array($missing_notice)) : ?>
  <aside class="translation-notice translation-notice--<?php echo esc_attr((string) $missing_notice['mode']); ?>"
         role="<?php echo $missing_notice['mode'] === 'redirected' ? 'status' : 'note'; ?>"
         data-translation-notice="<?php echo esc_attr((string) $missing_notice['mode']); ?>">
    <p class="translation-notice__text"><?php echo esc_html((string) $missing_notice['message']); ?></p>
    <div class="translation-notice__actions">
      <?php if ($missing_notice['mode'] === 'redirected') : ?>
        <a class="btn-secondary translation-notice__back" href="<?php echo esc_url((string) $missing_notice['source_url']); ?>"><?php echo esc_html((string) $missing_notice['back_label']); ?></a>
        <a class="translation-notice__dir" href="<?php echo esc_url((string) $missing_notice['catalog_url']); ?>"><?php echo esc_html((string) $missing_notice['dir_label']); ?></a>
      <?php else : ?>
        <a class="translation-notice__dir" href="<?php echo esc_url((string) $missing_notice['target_url']); ?>"><?php echo esc_html((string) $missing_notice['dir_label']); ?></a>
      <?php endif; ?>
    </div>
  </aside>
<?php endif; ?>
