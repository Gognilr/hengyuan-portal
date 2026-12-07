<?php
/**
 * With Polylang active and the P01 MU fixture loaded:
 * wp eval-file /tmp/p01-polylang-setup.php <zh product> <en product> <untranslated product>
 */

foreach (['zh' => 'zh_CN', 'en' => 'en_US'] as $slug => $locale) {
    if (!in_array($slug, pll_languages_list(), true)) {
        $result = PLL()->model->add_language(['locale' => $locale, 'slug' => $slug]);
        if (is_wp_error($result)) {
            WP_CLI::error($result->get_error_message());
        }
    }
}

$options = get_option('polylang');
$options['default_lang'] = 'zh';
$options['force_lang'] = 1;
$options['hide_default'] = 1;
$options['browser'] = 0;
update_option('polylang', $options);

[$zh, $en, $missing] = array_map('intval', $args);
pll_set_post_language($zh, 'zh');
pll_set_post_language($en, 'en');
pll_set_post_language($missing, 'zh');
pll_save_post_translations(['zh' => $zh, 'en' => $en]);

if (pll_get_post($zh, 'en') !== $en || pll_get_post($en, 'zh') !== $zh || pll_get_post($missing, 'en')) {
    WP_CLI::error('Unexpected Polylang translation mapping.');
}

WP_CLI::success('Paired zh/en products and one Chinese-only product.');
