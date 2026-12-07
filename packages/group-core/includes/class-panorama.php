<?php
namespace GroupCore;

defined('ABSPATH') || exit;

/**
 * 全景模块数据与配置封装（M13 / T06b）。
 *
 * 原则：
 * - 零第三方嵌入：所有全景图、平面导览图与查看器脚本均自托管在站点内部。
 * - 不含单站硬编码：任何站点只要启用 M13 并使用 page-panorama.php 模板即可使用，
 *   支持通过页面元数据 panorama_scenes / panorama_floorplan / panorama_image 自定义，
 *   未配置时回退到两处内置虚构等距圆柱全景场景（用于演示与验收）。
 * - 停用 M13 后路由与脚本全部关闭，但页面与元数据保留在数据库中，重新启用即恢复。
 */
final class Panorama
{
    /**
     * 安全清洗 panorama_scenes JSON 元数据。
     */
    public static function sanitize_scenes_meta($value): string
    {
        if (is_array($value)) {
            $json = wp_json_encode($value, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
            return is_string($json) ? $json : '';
        }
        $raw = trim((string) $value);
        if ($raw === '') {
            return '';
        }
        $decoded = json_decode($raw, true);
        if (!is_array($decoded)) {
            return '';
        }
        $clean = wp_json_encode($decoded, JSON_UNESCAPED_UNICODE | JSON_UNESCAPED_SLASHES);
        return is_string($clean) ? $clean : '';
    }

    /**
     * 解析附件 ID 或相对/绝对 URL 为本地可访问 URL。
     */
    private static function resolve_media_url(string $val, string $fallback = ''): string
    {
        $val = trim($val);
        if ($val === '') {
            return $fallback;
        }
        if (ctype_digit($val)) {
            $url = (string) wp_get_attachment_url((int) $val);
            return $url !== '' ? $url : $fallback;
        }
        return $val;
    }

    /**
     * 内置两处虚构等距圆柱全景场景（自托管素材，供默认演示与任意启用 M13 的站点开箱即用）。
     *
     * @return array<int,array<string,mixed>>
     */
    public static function default_scenes(string $asset_base_uri): array
    {
        $base = rtrim($asset_base_uri, '/');
        return [
            [
                'id'            => 'aromatics-zone',
                'title'         => '芳烃精制装置区',
                'en_title'      => 'Aromatics Refining Unit',
                'summary'       => '虚构测试场景一：展示连续精馏塔组、密闭管廊与在线质量监测通道，支持 360° 环视、热点跳转与平面图联动。',
                'en_summary'    => 'Fictional Scene 1: Continuous distillation columns, enclosed pipe racks, and inline quality monitoring corridor.',
                'image'         => $base . '/scene-aromatics-zone.png',
                'cover'         => $base . '/scene-aromatics-zone.png',
                'initial_yaw'   => 102,
                'initial_pitch' => 2,
                'fov'           => 75,
                'map_x'         => 30,
                'map_y'         => 36,
                'hotspots'      => [
                    [
                        'id'       => 'hs-to-control',
                        'type'     => 'scene',
                        'target'   => 'control-loading',
                        'yaw'      => 116,
                        'pitch'    => -2,
                        'label'    => '前往中控与储运装车区',
                        'en_label' => 'Go to Control & Loading Bay',
                        'detail'   => '点击热点切换至中控与储运装车区全景场景。',
                    ],
                    [
                        'id'       => 'hs-tower-info',
                        'type'     => 'info',
                        'target'   => '',
                        'yaw'      => 88,
                        'pitch'    => 8,
                        'label'    => '精馏塔组说明',
                        'en_label' => 'Distillation Columns Info',
                        'detail'   => '虚构演示点位：双塔串联精馏与自动温压闭环控制，配套出厂批次质检与 SDS 归档。',
                    ],
                ],
            ],
            [
                'id'            => 'control-loading',
                'title'         => '中控与储运装车区',
                'en_title'      => 'Control Center & Loading Bay',
                'summary'       => '虚构测试场景二：展示中央控制室、成品储罐区与密闭装车发运通道，可经返回热点回到芳烃精制装置区。',
                'en_summary'    => 'Fictional Scene 2: Central control room, finished product tank farm, and enclosed loading bay.',
                'image'         => $base . '/scene-control-loading.png',
                'cover'         => $base . '/scene-control-loading.png',
                'initial_yaw'   => 68,
                'initial_pitch' => 0,
                'fov'           => 75,
                'map_x'         => 70,
                'map_y'         => 68,
                'hotspots'      => [
                    [
                        'id'       => 'hs-to-aromatics',
                        'type'     => 'scene',
                        'target'   => 'aromatics-zone',
                        'yaw'      => 78,
                        'pitch'    => -2,
                        'label'    => '返回芳烃精制装置区',
                        'en_label' => 'Back to Aromatics Refining Unit',
                        'detail'   => '点击热点返回芳烃精制装置区全景场景。',
                    ],
                    [
                        'id'       => 'hs-loading-info',
                        'type'     => 'info',
                        'target'   => '',
                        'yaw'      => 52,
                        'pitch'    => 5,
                        'label'    => '密闭装车与联锁说明',
                        'en_label' => 'Loading Safety Interlock',
                        'detail'   => '虚构演示点位：密闭鹤管装车、静电接地联锁及发运单据核验通道。',
                    ],
                ],
            ],
        ];
    }

    /**
     * 读取指定页面的完整全景配置。
     *
     * @return array{enabled:bool,floorplan_url:string,floorplan_alt:string,scenes:array<int,array<string,mixed>>}
     */
    public static function get_config(int $post_id, string $asset_base_uri): array
    {
        $base = rtrim($asset_base_uri, '/');
        $default_scenes = self::default_scenes($base);

        $raw_scenes = (string) get_post_meta($post_id, 'panorama_scenes', true);
        $decoded = $raw_scenes !== '' ? json_decode($raw_scenes, true) : null;
        $scenes = [];

        if (is_array($decoded) && $decoded !== []) {
            foreach ($decoded as $idx => $item) {
                if (!is_array($item)) {
                    continue;
                }
                $id = sanitize_key((string) ($item['id'] ?? ('scene-' . ($idx + 1))));
                if ($id === '') {
                    $id = 'scene-' . ($idx + 1);
                }
                $fallback_img = $default_scenes[$idx % count($default_scenes)]['image'];
                $image = self::resolve_media_url((string) ($item['image'] ?? ''), $fallback_img);
                $cover = self::resolve_media_url((string) ($item['cover'] ?? ''), $image);
                $hotspots = [];
                if (isset($item['hotspots']) && is_array($item['hotspots'])) {
                    foreach ($item['hotspots'] as $hidx => $hs) {
                        if (!is_array($hs)) {
                            continue;
                        }
                        $hotspots[] = [
                            'id'       => sanitize_key((string) ($hs['id'] ?? ('hs-' . ($hidx + 1)))),
                            'type'     => (($hs['type'] ?? 'info') === 'scene') ? 'scene' : 'info',
                            'target'   => sanitize_key((string) ($hs['target'] ?? '')),
                            'yaw'      => (float) ($hs['yaw'] ?? 0),
                            'pitch'    => (float) ($hs['pitch'] ?? 0),
                            'label'    => sanitize_text_field((string) ($hs['label'] ?? '热点')),
                            'en_label' => sanitize_text_field((string) ($hs['en_label'] ?? ($hs['label'] ?? 'Hotspot'))),
                            'detail'   => sanitize_text_field((string) ($hs['detail'] ?? '')),
                        ];
                    }
                }
                $scenes[] = [
                    'id'            => $id,
                    'title'         => sanitize_text_field((string) ($item['title'] ?? $id)),
                    'en_title'      => sanitize_text_field((string) ($item['en_title'] ?? ($item['title'] ?? $id))),
                    'summary'       => sanitize_text_field((string) ($item['summary'] ?? '')),
                    'en_summary'    => sanitize_text_field((string) ($item['en_summary'] ?? ($item['summary'] ?? ''))),
                    'image'         => $image,
                    'cover'         => $cover,
                    'initial_yaw'   => (float) ($item['initial_yaw'] ?? 90),
                    'initial_pitch' => (float) ($item['initial_pitch'] ?? 0),
                    'fov'           => max(45.0, min(100.0, (float) ($item['fov'] ?? 75))),
                    'map_x'         => max(5.0, min(95.0, (float) ($item['map_x'] ?? 30))),
                    'map_y'         => max(5.0, min(95.0, (float) ($item['map_y'] ?? 50))),
                    'hotspots'      => $hotspots,
                ];
            }
        }

        if ($scenes === []) {
            $scenes = $default_scenes;
            $legacy_img = trim((string) get_post_meta($post_id, 'panorama_image', true));
            if ($legacy_img !== '') {
                $resolved = self::resolve_media_url($legacy_img, $scenes[0]['image']);
                $scenes[0]['image'] = $resolved;
                $scenes[0]['cover'] = $resolved;
            }
        }

        $fp_meta = trim((string) get_post_meta($post_id, 'panorama_floorplan', true));
        $floorplan_url = self::resolve_media_url($fp_meta, $base . '/floorplan-ruilai.svg');

        return [
            'enabled'       => ModuleRegistry::is_enabled('M13'),
            'floorplan_url' => $floorplan_url,
            'floorplan_alt' => '园区平面导览图（虚构演示）',
            'scenes'        => $scenes,
        ];
    }
}
