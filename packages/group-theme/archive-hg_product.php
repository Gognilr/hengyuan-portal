<?php
/**
 * 产品查找页（P06 / 04 / boards.html）：
 * 按材料 / 按应用双入口、规格与类别/行业组合筛选、已选条件逐项取消与重置、
 * 稳定 ID 次序排序、无结果保留筛选、无 JS 独立可用、手机抽屉含应用与取消。
 */
defined('ABSPATH') || exit;
get_header();

$raw_params = [
    'view'     => isset($_GET['view']) ? wp_unslash($_GET['view']) : 'material',
    'cat'      => isset($_GET['cat']) ? wp_unslash($_GET['cat']) : [],
    'industry' => isset($_GET['industry']) ? wp_unslash($_GET['industry']) : [],
    'app'      => isset($_GET['app']) ? wp_unslash($_GET['app']) : 0,
    'spec_key' => isset($_GET['spec_key']) ? wp_unslash($_GET['spec_key']) : '',
    'spec_min' => isset($_GET['spec_min']) ? wp_unslash($_GET['spec_min']) : '',
    'spec_max' => isset($_GET['spec_max']) ? wp_unslash($_GET['spec_max']) : '',
    'q'        => isset($_GET['q']) ? wp_unslash($_GET['q']) : '',
    'paged'    => isset($_GET['paged']) ? wp_unslash($_GET['paged']) : 1,
];

// 若通过分类法归档进入，自动注入对应筛选维度。
if (is_tax('hg_product_cat')) {
    $term = get_queried_object();
    if ($term instanceof WP_Term && empty($raw_params['cat'])) {
        $raw_params['cat'] = [$term->slug];
    }
} elseif (is_tax('hg_industry')) {
    $term = get_queried_object();
    if ($term instanceof WP_Term && empty($raw_params['industry'])) {
        $raw_params['industry'] = [$term->slug];
        $raw_params['view'] = 'application';
    }
}

$catalog = \GroupCore\Materials::query_catalog($raw_params);
$p = $catalog['params'];
$facets = $catalog['facets'];
$build_url = $catalog['build_url'];
$view = $p['view'];
$i18n_ready = class_exists('GroupCore\\I18n');
$lurl = static fn (string $path = '/'): string => $i18n_ready ? \GroupCore\I18n::home_url($path) : home_url($path);
$tab_material_url = $lurl($build_url(['view' => 'material', 'paged' => 1]));
$tab_app_url = $lurl($build_url(['view' => 'application', 'paged' => 1]));
?>
<div class="finder-page">
  <nav class="breadcrumb" aria-label="面包屑导航">
    <ol>
      <li><a href="<?php echo esc_url($lurl('/')); ?>"><?php echo esc_html($i18n_ready ? \GroupCore\I18n::t('首页', 'Home') : '首页'); ?></a></li>
      <li aria-current="page"><?php echo esc_html($i18n_ready ? \GroupCore\I18n::t('产品与应用', 'Materials') : '产品与应用'); ?></li>
    </ol>
  </nav>

  <header class="page-head">
    <h1 class="page-head__title">查找材料</h1>
    <p class="page-head__count" aria-live="polite">共 <strong><?php echo (int) $catalog['total']; ?></strong> 种材料</p>
  </header>

  <nav class="dim-tabs" aria-label="查找入口维度">
    <a class="dim-tab<?php echo $view === 'material' ? ' is-active' : ''; ?>"
       href="<?php echo esc_url($tab_material_url); ?>"
       <?php echo $view === 'material' ? 'aria-current="page"' : ''; ?>>按材料</a>
    <a class="dim-tab<?php echo $view === 'application' ? ' is-active' : ''; ?>"
       href="<?php echo esc_url($tab_app_url); ?>"
       <?php echo $view === 'application' ? 'aria-current="page"' : ''; ?>>按应用</a>
  </nav>

  <?php if ($view === 'application' && !empty($facets['applications'])) : ?>
    <section class="app-entry-bar" aria-label="按应用领域快速定位">
      <p class="app-entry-bar__label">选择下游应用：</p>
      <ul class="app-entry-list">
        <?php foreach ($facets['applications'] as $app_post) :
            $is_current = ((int) $p['app'] === (int) $app_post->ID);
            $app_url = home_url($build_url([
                'view'  => 'application',
                'app'   => $is_current ? 0 : $app_post->ID,
                'paged' => 1,
            ]));
            $cnt = (int) ($facets['app_counts'][$app_post->ID] ?? 0);
            ?>
          <li>
            <a class="app-pill<?php echo $is_current ? ' is-active' : ''; ?>"
               href="<?php echo esc_url($app_url); ?>"
               <?php echo $is_current ? 'aria-current="true"' : ''; ?>>
              <?php echo esc_html($app_post->post_title); ?>
              <span class="app-pill__count">(<?php echo $cnt; ?>)</span>
            </a>
          </li>
        <?php endforeach; ?>
      </ul>
    </section>
  <?php endif; ?>

  <div class="finder-layout">
    <aside class="finder-sidebar" aria-label="筛选条件">
      <details class="finder-drawer js-filter-drawer" open>
        <summary class="finder-drawer__summary">
          <span>筛选条件</span>
          <span class="finder-drawer__badge"><?php echo count($catalog['active_filters']) > 0 ? '已选 ' . count($catalog['active_filters']) . ' 项' : '展开 / 收起'; ?></span>
        </summary>
        <form class="finder-form js-finder-form" method="get" action="<?php echo esc_url($lurl('/products/')); ?>">
          <input type="hidden" name="view" value="<?php echo esc_attr($view); ?>">

          <div class="filter-group">
            <label class="filter-group__label" for="finder-q">关键词</label>
            <input id="finder-q" type="search" name="q" value="<?php echo esc_attr($p['q']); ?>" placeholder="材料名、牌号或族系">
          </div>

          <?php if (!empty($facets['categories'])) : ?>
            <fieldset class="filter-group">
              <legend class="filter-group__label">材料类别</legend>
              <div class="filter-checks">
                <?php foreach ($facets['categories'] as $term) : ?>
                  <label class="filter-check">
                    <input type="checkbox" name="cat[]" value="<?php echo esc_attr($term->slug); ?>"
                      <?php checked(in_array($term->slug, $p['cat'], true)); ?>>
                    <span><?php echo esc_html($term->name); ?></span>
                  </label>
                <?php endforeach; ?>
              </div>
            </fieldset>
          <?php endif; ?>

          <?php if (!empty($facets['applications'])) : ?>
            <div class="filter-group">
              <label class="filter-group__label" for="finder-app">应用用途</label>
              <select id="finder-app" name="app">
                <option value="0">全部应用</option>
                <?php foreach ($facets['applications'] as $app_post) : ?>
                  <option value="<?php echo (int) $app_post->ID; ?>" <?php selected((int) $p['app'], (int) $app_post->ID); ?>>
                    <?php echo esc_html($app_post->post_title); ?>
                  </option>
                <?php endforeach; ?>
              </select>
            </div>
          <?php endif; ?>

          <?php if (!empty($facets['industries'])) : ?>
            <fieldset class="filter-group">
              <legend class="filter-group__label">应用行业</legend>
              <div class="filter-checks">
                <?php foreach ($facets['industries'] as $term) : ?>
                  <label class="filter-check">
                    <input type="checkbox" name="industry[]" value="<?php echo esc_attr($term->slug); ?>"
                      <?php checked(in_array($term->slug, $p['industry'], true)); ?>>
                    <span><?php echo esc_html($term->name); ?></span>
                  </label>
                <?php endforeach; ?>
              </div>
            </fieldset>
          <?php endif; ?>

          <?php if (!empty($facets['specs'])) : ?>
            <fieldset class="filter-group">
              <legend class="filter-group__label">规格指标筛选</legend>
              <label class="filter-sublabel" for="finder-spec-key">选择指标</label>
              <select id="finder-spec-key" name="spec_key">
                <option value="">不按规格筛选</option>
                <?php foreach ($facets['specs'] as $sp) :
                    if (!in_array($sp['kind'], ['number', 'range'], true)) {
                        continue;
                    }
                    $unit_txt = $sp['unit'] !== '' ? ' (' . $sp['unit'] . ')' : '';
                    ?>
                  <option value="<?php echo esc_attr($sp['key']); ?>" <?php selected($p['spec_key'], $sp['key']); ?>>
                    <?php echo esc_html($sp['label'] . $unit_txt); ?>
                  </option>
                <?php endforeach; ?>
              </select>
              <div class="filter-range">
                <div>
                  <label class="filter-sublabel" for="finder-spec-min">下限</label>
                  <input id="finder-spec-min" type="number" step="any" name="spec_min" value="<?php echo esc_attr($p['spec_min']); ?>" placeholder="如 0">
                </div>
                <div>
                  <label class="filter-sublabel" for="finder-spec-max">上限</label>
                  <input id="finder-spec-max" type="number" step="any" name="spec_max" value="<?php echo esc_attr($p['spec_max']); ?>" placeholder="如 2">
                </div>
              </div>
            </fieldset>
          <?php endif; ?>

          <div class="filter-actions">
            <button type="submit" class="btn-primary">应用筛选</button>
            <button type="reset" class="btn-secondary js-filter-cancel">取消</button>
            <?php if (!empty($catalog['active_filters'])) : ?>
              <a class="filter-reset-link" href="<?php echo esc_url($catalog['reset_url']); ?>">重置全部</a>
            <?php endif; ?>
          </div>
        </form>
      </details>
    </aside>

    <div class="finder-results">
      <div class="finder-summary">
        <div class="finder-summary__chips">
          <?php if (!empty($catalog['active_filters'])) : ?>
            <span class="finder-summary__prefix">已选</span>
            <?php foreach ($catalog['active_filters'] as $chip) : ?>
              <a class="filter-chip" href="<?php echo esc_url($chip['remove_url']); ?>" aria-label="<?php echo esc_attr('移除筛选：' . $chip['label']); ?>">
                <span><?php echo esc_html($chip['label']); ?></span>
                <span aria-hidden="true">×</span>
              </a>
            <?php endforeach; ?>
            <a class="filter-clear-all" href="<?php echo esc_url($catalog['reset_url']); ?>">清空条件</a>
          <?php else : ?>
            <span class="finder-summary__prefix">全部材料（按稳定次序排列）</span>
          <?php endif; ?>
        </div>
        <span class="finder-summary__total"><?php echo (int) $catalog['total']; ?> 种材料</span>
      </div>

      <?php if (!empty($catalog['items'])) : ?>
        <ul class="material-list">
          <?php foreach ($catalog['items'] as $item) :
              echo \GroupCore\Blocks::render_material_row($item['post'], $catalog['current_relative']);
          endforeach; ?>
        </ul>

        <?php if ($catalog['max_pages'] > 1) : ?>
          <nav class="finder-pagination" aria-label="分页导航">
            <?php for ($pg = 1; $pg <= $catalog['max_pages']; $pg++) :
                $pg_url = home_url($build_url(['paged' => $pg]));
                ?>
              <a class="page-num<?php echo $pg === (int) $catalog['paged'] ? ' is-current' : ''; ?>"
                 href="<?php echo esc_url($pg_url); ?>"
                 <?php echo $pg === (int) $catalog['paged'] ? 'aria-current="page"' : ''; ?>><?php echo $pg; ?></a>
            <?php endfor; ?>
          </nav>
        <?php endif; ?>
      <?php else : ?>
        <div class="empty-box" role="status">
          <h2>未找到符合当前条件的材料</h2>
          <p>当前筛选条件已保留，你可以逐项取消条件或清空后查看完整材料列表。</p>
          <a class="btn-primary" href="<?php echo esc_url($catalog['reset_url']); ?>">清除全部筛选</a>
        </div>
      <?php endif; ?>
    </div>
  </div>
</div>
<?php get_footer(); ?>
