<?php
/**
 * Disposable P01 test site's MU plugin. Copy to verify only, never to the app image.
 */

add_filter('pll_get_post_types', static function (array $types): array {
    $types['hg_product'] = 'hg_product';
    return $types;
});

add_filter('group_seo_enabled', static fn (): bool => !function_exists('pll_the_languages'));

// The product role/capability mapping is scheduled for P03. Give the disposable
// site's administrator access to the product list for both sides of this trial.
add_filter('user_has_cap', static function (array $caps): array {
    $product = get_post_type_object('hg_product');
    if (!empty($caps['manage_options']) && $product) {
        foreach (get_object_vars($product->cap) as $capability) {
            if (str_contains($capability, 'hg_product')) {
                $caps[$capability] = true;
            }
        }
    }
    return $caps;
});

add_shortcode('p01_language_switch', static function (): string {
    if (!function_exists('pll_the_languages')) {
        return do_blocks('<!-- wp:group/lang-switch /-->');
    }

    return '<ul id="p01-language-switch">' . pll_the_languages([
        'echo' => 0,
        'hide_current' => 1,
        'hide_if_empty' => 0,
        'hide_if_no_translation' => 0,
    ]) . '</ul>';
});
