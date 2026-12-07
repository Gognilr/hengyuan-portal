<?php
/**
 * Template Name: 全景展示
 * 全景页（M13 / T06b）：自托管等距圆柱全景查看器、双虚构场景热点往返、
 * 平面导览图、桌面键盘操作、手机触摸手势与静态封面/场景文字降级。
 * 零第三方平台嵌入；脚本仅在本模板且 M13 启用时按需加载。
 */
defined('ABSPATH') || exit;

get_header();

while (have_posts()) {
    the_post();
    $post_id = get_the_ID();
    $asset_base = get_theme_file_uri('assets/panorama');
    $config = class_exists('GroupCore\\Panorama')
        ? \GroupCore\Panorama::get_config($post_id, $asset_base)
        : ['enabled' => true, 'floorplan_url' => $asset_base . '/floorplan-ruilai.svg', 'floorplan_alt' => '园区平面导览图', 'scenes' => []];
    $scenes = is_array($config['scenes'] ?? null) ? $config['scenes'] : [];
    $first_scene = $scenes[0] ?? null;
    $is_en = class_exists('GroupCore\\I18n') && \GroupCore\I18n::is_en();

    $client_scenes = [];
    foreach ($scenes as $sc) {
        $hotspots = [];
        foreach (($sc['hotspots'] ?? []) as $hs) {
            $hotspots[] = [
                'id'     => (string) ($hs['id'] ?? ''),
                'type'   => (string) ($hs['type'] ?? 'info'),
                'target' => (string) ($hs['target'] ?? ''),
                'yaw'    => (float) ($hs['yaw'] ?? 0),
                'pitch'  => (float) ($hs['pitch'] ?? 0),
                'label'  => $is_en && !empty($hs['en_label']) ? (string) $hs['en_label'] : (string) ($hs['label'] ?? ''),
                'detail' => (string) ($hs['detail'] ?? ''),
            ];
        }
        $client_scenes[] = [
            'id'            => (string) ($sc['id'] ?? ''),
            'title'         => $is_en && !empty($sc['en_title']) ? (string) $sc['en_title'] : (string) ($sc['title'] ?? ''),
            'summary'       => $is_en && !empty($sc['en_summary']) ? (string) $sc['en_summary'] : (string) ($sc['summary'] ?? ''),
            'image'         => (string) ($sc['image'] ?? ''),
            'cover'         => (string) ($sc['cover'] ?? ''),
            'initial_yaw'   => (float) ($sc['initial_yaw'] ?? 90),
            'initial_pitch' => (float) ($sc['initial_pitch'] ?? 0),
            'fov'           => (float) ($sc['fov'] ?? 75),
            'map_x'         => (float) ($sc['map_x'] ?? 30),
            'map_y'         => (float) ($sc['map_y'] ?? 50),
            'hotspots'      => $hotspots,
        ];
    }
    $client_payload = [
        'floorplan_url' => (string) ($config['floorplan_url'] ?? ''),
        'scenes'        => $client_scenes,
    ];
    ?>
    <main class="panorama-page" id="main-content">
        <header class="panorama-header">
            <p class="panorama-header__eyebrow"><?php echo esc_html($is_en ? 'SELF-HOSTED 360° PLANT PANORAMA' : '自托管 360° 园区全景导览 · M13'); ?></p>
            <h1><?php the_title(); ?></h1>
            <p class="panorama-header__lead">
                <?php
                echo esc_html(
                    $is_en
                        ? 'Self-hosted equirectangular panorama with scene hotspots, interactive floorplan, keyboard/touch controls, and static fallback (fictional demo scenes).'
                        : '全部全景图与交互脚本均本地自托管（零第三方嵌入）。支持两处虚构场景热点往返、平面导览图联动、键盘与手机触摸操作；脚本或图像异常时自动保留静态封面与场景文字。'
                );
                ?>
            </p>
            <?php if (trim((string) get_the_content()) !== '') : ?>
                <div class="panorama-intro"><?php the_content(); ?></div>
            <?php endif; ?>
        </header>

        <?php if ($first_scene !== null) : ?>
            <section
                class="panorama-app"
                data-panorama-state="static"
                data-scene="<?php echo esc_attr((string) $client_scenes[0]['id']); ?>"
                data-yaw="<?php echo esc_attr((string) round($client_scenes[0]['initial_yaw'])); ?>"
                data-pitch="<?php echo esc_attr((string) round($client_scenes[0]['initial_pitch'])); ?>"
                data-fov="<?php echo esc_attr((string) round($client_scenes[0]['fov'])); ?>"
                aria-label="<?php echo esc_attr($is_en ? 'Interactive panorama viewer' : '交互式全景查看器'); ?>"
            >
                <script type="application/json" data-panorama-config><?php echo wp_json_encode($client_payload, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES); ?></script>

                <div class="panorama-stage">
                    <div class="panorama-scene-tabs" role="group" aria-label="<?php echo esc_attr($is_en ? 'Scene switcher' : '场景导航'); ?>">
                        <?php foreach ($client_scenes as $idx => $sc) : ?>
                            <button
                                type="button"
                                class="panorama-scene-btn<?php echo $idx === 0 ? ' is-active' : ''; ?>"
                                data-scene-id="<?php echo esc_attr($sc['id']); ?>"
                                aria-pressed="<?php echo $idx === 0 ? 'true' : 'false'; ?>"
                            >
                                <?php echo esc_html(($idx + 1) . '. ' . $sc['title']); ?>
                            </button>
                        <?php endforeach; ?>
                    </div>

                    <div
                        class="panorama-viewport"
                        tabindex="0"
                        role="application"
                        aria-label="<?php echo esc_attr($is_en ? '360 panorama viewport. Use arrow keys to pan, +/- to zoom, 0 to reset.' : '360度全景视口：可用方向键环视，加减号缩放，0 键复位'); ?>"
                    >
                        <canvas class="panorama-canvas" aria-hidden="true"></canvas>

                        <div class="panorama-fallback">
                            <img
                                class="panorama-fallback__img"
                                src="<?php echo esc_url($client_scenes[0]['cover']); ?>"
                                alt="<?php echo esc_attr($client_scenes[0]['title'] . ' 静态封面'); ?>"
                            >
                            <div class="panorama-fallback__overlay">
                                <p class="panorama-fallback__status">静态封面与场景文字导览（未启用脚本或全景图加载失败时自动呈现）</p>
                                <p class="panorama-fallback__desc"><?php echo esc_html($client_scenes[0]['title'] . '：' . $client_scenes[0]['summary']); ?></p>
                            </div>
                        </div>

                        <div class="panorama-hotspots-layer" aria-label="<?php echo esc_attr($is_en ? 'Scene hotspots' : '场景热点'); ?>"></div>

                        <div class="panorama-info-popover" role="dialog" aria-live="polite" hidden>
                            <div class="panorama-info-popover__head">
                                <strong class="panorama-info-popover__title"></strong>
                                <button type="button" class="panorama-info-popover__close">关闭</button>
                            </div>
                            <p class="panorama-info-popover__body" style="margin:0;font-size:13px;"></p>
                        </div>
                    </div>

                    <div class="panorama-toolbar">
                        <div class="panorama-controls" role="group" aria-label="视角控制">
                            <button type="button" class="panorama-ctrl-btn" data-pano-action="left" aria-label="向左旋转">← 左转</button>
                            <button type="button" class="panorama-ctrl-btn" data-pano-action="right" aria-label="向右旋转">右转 →</button>
                            <button type="button" class="panorama-ctrl-btn" data-pano-action="up" aria-label="向上仰视">↑ 仰视</button>
                            <button type="button" class="panorama-ctrl-btn" data-pano-action="down" aria-label="向下俯视">↓ 俯视</button>
                            <button type="button" class="panorama-ctrl-btn" data-pano-action="zoom-in" aria-label="放大">＋ 放大</button>
                            <button type="button" class="panorama-ctrl-btn" data-pano-action="zoom-out" aria-label="缩小">－ 缩小</button>
                            <button type="button" class="panorama-ctrl-btn" data-pano-action="reset" aria-label="复位视角">复位</button>
                        </div>
                        <div class="panorama-hud" aria-live="off">
                            <?php echo esc_html($client_scenes[0]['title'] . ' · 方位 ' . round($client_scenes[0]['initial_yaw']) . '° · 俯仰 ' . round($client_scenes[0]['initial_pitch']) . '° · 视角 ' . round($client_scenes[0]['fov']) . '°'); ?>
                        </div>
                    </div>

                    <div class="panorama-live sr-only-live" aria-live="polite"></div>
                </div>

                <aside class="panorama-sidebar">
                    <div class="panorama-card">
                        <h2><?php echo esc_html($is_en ? 'Site Floorplan' : '园区平面导览图'); ?></h2>
                        <div class="panorama-floorplan">
                            <img
                                class="panorama-floorplan__img"
                                src="<?php echo esc_url((string) $config['floorplan_url']); ?>"
                                alt="<?php echo esc_attr((string) ($config['floorplan_alt'] ?? '园区平面导览图')); ?>"
                            >
                            <span
                                class="panorama-floorplan__cone"
                                aria-hidden="true"
                                style="left:<?php echo esc_attr((string) $client_scenes[0]['map_x']); ?>%;top:<?php echo esc_attr((string) $client_scenes[0]['map_y']); ?>%;"
                            ></span>
                            <?php foreach ($client_scenes as $idx => $sc) : ?>
                                <button
                                    type="button"
                                    class="panorama-floorplan__pin<?php echo $idx === 0 ? ' is-active' : ''; ?>"
                                    data-scene-id="<?php echo esc_attr($sc['id']); ?>"
                                    style="left:<?php echo esc_attr((string) $sc['map_x']); ?>%;top:<?php echo esc_attr((string) $sc['map_y']); ?>%;"
                                    title="<?php echo esc_attr($sc['title']); ?>"
                                    aria-label="<?php echo esc_attr('切换至 ' . $sc['title']); ?>"
                                    aria-current="<?php echo $idx === 0 ? 'true' : 'false'; ?>"
                                >
                                    <?php echo esc_html((string) ($idx + 1)); ?>
                                </button>
                            <?php endforeach; ?>
                        </div>
                    </div>

                    <div class="panorama-card">
                        <h2><?php echo esc_html($is_en ? 'Keyboard & Touch Controls' : '键盘与触屏操作说明'); ?></h2>
                        <ul class="panorama-keyboard-help">
                            <li>点击全景画面后可用方向键 <code>←</code><code>→</code><code>↑</code><code>↓</code> 环视，<code>+</code>/<code>-</code> 缩放，<code>0</code> 复位。</li>
                            <li>按数字键 <code>1</code>/<code>2</code> 或点击画面热点、平面图点位往返切换场景。</li>
                            <li>手机端支持单指拖动环视、双指缩放与底部工具栏按钮操作。</li>
                        </ul>
                    </div>
                </aside>
            </section>

            <section class="panorama-scenes-directory" aria-label="<?php echo esc_attr($is_en ? 'Scenes text guide' : '场景文字导览（无脚本静态可读）'); ?>">
                <?php foreach ($client_scenes as $idx => $sc) : ?>
                    <article
                        class="panorama-scene-card<?php echo $idx === 0 ? ' is-active' : ''; ?>"
                        id="scene-<?php echo esc_attr($sc['id']); ?>"
                        data-scene-id="<?php echo esc_attr($sc['id']); ?>"
                    >
                        <h3><?php echo esc_html(($idx + 1) . '. ' . $sc['title']); ?></h3>
                        <p><?php echo esc_html($sc['summary']); ?></p>
                        <?php if (!empty($sc['hotspots'])) : ?>
                            <ul class="panorama-scene-card__hotspots">
                                <?php foreach ($sc['hotspots'] as $hs) : ?>
                                    <li>
                                        <strong><?php echo esc_html($hs['label']); ?></strong>：
                                        <?php echo esc_html($hs['detail']); ?>
                                    </li>
                                <?php endforeach; ?>
                            </ul>
                        <?php endif; ?>
                    </article>
                <?php endforeach; ?>
            </section>
        <?php endif; ?>
    </main>
    <?php
}

get_footer();
