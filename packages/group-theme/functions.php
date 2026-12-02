<?php
/**
 * 集团共享主题引导：只做支持声明、菜单与变量层加载。
 * 业务逻辑一律在 group-core 插件，主题停用不丢内容与功能。
 */
defined('ABSPATH') || exit;

add_action('after_setup_theme', static function (): void {
    add_theme_support('title-tag');
    add_theme_support('post-thumbnails');
    add_theme_support('responsive-embeds');
    add_theme_support('html5', ['search-form', 'gallery', 'caption', 'style', 'script']);
    register_nav_menus([
        'primary' => '主导航',
        'footer'  => '页脚导航',
        'utility' => '顶部工具（语言/搜索/联系）',
    ]);
});

add_action('wp_enqueue_scripts', static function (): void {
    wp_enqueue_style('group-tokens', get_theme_file_uri('assets/tokens.css'), [], '0.1.0');
    wp_enqueue_style('group-theme', get_stylesheet_uri(), ['group-tokens'], '0.1.0');
    wp_enqueue_style('group-site', get_theme_file_uri('assets/site.css'), ['group-theme'], '0.1.0');
}, 5);
