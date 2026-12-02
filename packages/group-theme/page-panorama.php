<?php
/**
 * Template Name: 全景展示
 * 全景页（M13/T06b）：自托管全景图 + Photo Sphere Viewer（开源播放器，图与脚本均自托管，
 * 不用第三方平台嵌入）。图片地址取页面字段 panorama_image（附件 ID 或 URL），
 * 播放器脚本由部署时放进主题 assets/vendor/psv/ 并在下方登记后启用。
 * 本模板先行交付结构与降级：无播放器时显示静态图与说明，不白屏。
 */
defined('ABSPATH') || exit;
get_header();
while (have_posts()) {
    the_post();
    $id = get_the_ID();
    the_title('<h1>', '</h1>');
    the_content();
    $img = (string) get_post_meta($id, 'panorama_image', true);
    if ($img !== '') {
        $src = ctype_digit($img) ? (string) wp_get_attachment_url((int) $img) : $img;
        echo '<div class="panorama" data-panorama="' . esc_url($src) . '">'
            . '<img src="' . esc_url($src) . '" alt="' . esc_attr(get_the_title()) . ' 全景">'
            . '<p class="panorama__hint">全景图（等距圆柱投影）。播放器加载后可拖动浏览；未加载时显示静态图。</p></div>';
    }
}
get_footer();
