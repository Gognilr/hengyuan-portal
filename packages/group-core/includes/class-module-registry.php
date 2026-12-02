<?php
namespace GroupCore;

defined('ABSPATH') || exit;

/**
 * 轻量模块登记（T01/T02）。
 *
 * 定义来自随包发布的 modules.registry.json（M01–M17 与依赖关系）；
 * 本站启用集存于选项 group_enabled_modules，缺省回退到登记表中的站点无关默认值。
 *
 * 可后置项（评审修订记录第 3 条）：「存在活动依赖时拒绝停用」尚未实现——
 * 当前 disable 检查仅给出警告数组，调用方（T02 设置页）负责展示；硬拦截在主链跑通后补。
 */
final class ModuleRegistry
{
    /** @var array<int,array<string,mixed>>|null */
    private static ?array $definitions = null;

    /** @return array<int,array<string,mixed>> */
    public static function definitions(): array
    {
        if (self::$definitions !== null) {
            return self::$definitions;
        }
        $file = GROUP_CORE_DIR . 'modules.registry.json';
        $raw  = is_readable($file) ? file_get_contents($file) : false;
        $data = $raw ? json_decode($raw, true) : null;
        self::$definitions = is_array($data['modules'] ?? null) ? $data['modules'] : [];
        return self::$definitions;
    }

    /** @return string[] 本站启用的模块 ID */
    public static function enabled(): array
    {
        $saved = get_option('group_enabled_modules', null);
        if (is_array($saved)) {
            return array_values(array_map('strval', $saved));
        }
        return self::default_enabled();
    }

    /** @return string[] 登记表无站点差异时的保守默认：全部基础模块 */
    public static function default_enabled(): array
    {
        return ['M01', 'M02', 'M03', 'M09', 'M11', 'M14', 'M16', 'M17'];
    }

    public static function is_enabled(string $module_id): bool
    {
        return in_array($module_id, self::enabled(), true);
    }

    /**
     * 停用前的影响面（软检查）：返回仍启用且依赖本模块的模块 ID 列表。
     * 硬拦截为可后置项，见类注释。
     *
     * @return string[]
     */
    public static function dependents_of(string $module_id): array
    {
        $out = [];
        foreach (self::definitions() as $def) {
            $deps = $def['depends'] ?? [];
            if (in_array($module_id, $deps, true) && self::is_enabled((string) $def['id'])) {
                $out[] = (string) $def['id'];
            }
        }
        return $out;
    }
}
