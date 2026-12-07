<?php
/**
 * 产品详情页（P06 / 04 / boards.html）：
 * 仅使用 P03 材料模型（牌号、规格、资料版本），移除旧标量字段与按附件列资料；
 * 桌面多牌号按列比较，手机单牌号切换（仅 1 牌号时省略切换器）；
 * 严格区分 0（有效值）与 null（暂无数据）；支持返回原筛选与关联询价。
 */
defined('ABSPATH') || exit;
get_header();

while (have_posts()) :
    the_post();
    $id = get_the_ID();
    $details = \GroupCore\Materials::get_details($id);
    $specs = $details['specs'];
    $grades = $details['grades'];
    $documents = $details['documents'];
    $applications = \GroupCore\Materials::get_product_applications($id);
    $researches = \GroupCore\Materials::get_product_research($id, $details);

    $i18n_ready = class_exists('GroupCore\\I18n');
    $lurl = static fn (string $path = '/'): string => $i18n_ready ? \GroupCore\I18n::home_url($path) : home_url($path);
    $raw_from = isset($_GET['from']) ? wp_unslash((string) $_GET['from']) : '';
    $return_url = \GroupCore\Materials::sanitize_return_url($raw_from);
    $finder_url = $return_url !== '' ? $return_url : $lurl('/products/');

    // 确定当前选中牌号（移动端展示用；支持无 JS ?grade= 参数）。
    $grade_keys = array_column($grades, 'key');
    $req_grade = isset($_GET['grade']) ? sanitize_text_field(wp_unslash((string) $_GET['grade'])) : '';
    $active_grade = in_array($req_grade, $grade_keys, true) ? $req_grade : ($grade_keys[0] ?? '');

    $inquiry_args = ['product' => $id];
    if ($active_grade !== '') {
        $inquiry_args['grade'] = $active_grade;
    }
    $inquiry_url = add_query_arg($inquiry_args, $lurl('/contact/'));
    ?>
<article class="product-detail">
  <div class="detail-topbar">
    <nav class="breadcrumb" aria-label="面包屑导航">
      <ol>
        <li><a href="<?php echo esc_url($lurl('/')); ?>"><?php echo esc_html($i18n_ready ? \GroupCore\I18n::t('首页', 'Home') : '首页'); ?></a></li>
        <li><a href="<?php echo esc_url($finder_url); ?>"><?php echo esc_html($i18n_ready ? \GroupCore\I18n::t('产品与应用', 'Materials') : '产品与应用'); ?></a></li>
        <li aria-current="page"><?php the_title(); ?></li>
      </ol>
    </nav>
    <?php if ($return_url !== '') : ?>
      <a class="back-filter-link" href="<?php echo esc_url($return_url); ?>">← 返回原筛选结果</a>
    <?php endif; ?>
  </div>

  <header class="detail-hero">
    <div class="detail-hero__copy">
      <?php if ($details['family'] !== '') : ?>
        <p class="detail-hero__eyebrow"><?php echo esc_html($details['family']); ?></p>
      <?php endif; ?>
      <h1 class="detail-hero__title"><?php the_title(); ?></h1>
      <?php
      $subtitle_parts = [];
      if ($applications !== []) {
          $subtitle_parts[] = '典型用途：' . implode('、', array_map(static fn ($a) => $a->post_title, $applications));
      }
      if (count($grades) > 0) {
          $subtitle_parts[] = count($grades) . ' 个牌号';
      }
      if (count($documents) > 0) {
          $subtitle_parts[] = '技术资料 ' . count($documents) . ' 份';
      }
      if ($subtitle_parts !== []) :
          ?>
        <p class="detail-hero__meta"><?php echo esc_html(implode(' · ', $subtitle_parts)); ?></p>
      <?php endif; ?>
      <div class="detail-hero__actions">
        <a class="btn-primary js-inquiry-link"
           data-base-href="<?php echo esc_url(add_query_arg('product', $id, $lurl('/contact/'))); ?>"
           href="<?php echo esc_url($inquiry_url); ?>"><?php echo esc_html($i18n_ready ? \GroupCore\I18n::t('咨询此材料', 'Inquire About Material') : '咨询此材料'); ?></a>
        <?php if (!empty($documents)) : ?>
          <a class="btn-secondary" href="#docs">查看技术资料</a>
        <?php endif; ?>
      </div>
    </div>

    <div class="detail-hero__media">
      <?php if (has_post_thumbnail($id)) : ?>
        <figure class="detail-sample">
          <?php the_post_thumbnail('large', ['fetchpriority' => 'high', 'decoding' => 'async']); ?>
        </figure>
      <?php else : ?>
        <div class="detail-sample detail-sample--empty" role="img" aria-label="<?php echo esc_attr(get_the_title() . ' 暂无样本图'); ?>">
          <span><?php echo esc_html($details['family'] !== '' ? $details['family'] : '材料样本'); ?></span>
          <small>暂无样本影像，参数与技术资料见下方</small>
        </div>
      <?php endif; ?>
    </div>
  </header>

  <nav class="dim-tabs detail-tabs" aria-label="产品详情分区">
    <a class="dim-tab is-active" href="#specs">规格与牌号</a>
    <a class="dim-tab" href="#docs">技术资料</a>
    <a class="dim-tab" href="#applications">应用与研发</a>
  </nav>

  <section id="specs" class="detail-section">
    <div class="section-head">
      <h2>规格与牌号</h2>
      <?php if (count($grades) > 1) : ?>
        <span class="section-head__note">桌面按列对比 · 手机切换牌号</span>
      <?php endif; ?>
    </div>

    <?php if (!empty($specs) && !empty($grades)) : ?>
      <?php if (count($grades) > 1) : ?>
        <div class="grade-switcher js-grade-switcher" data-active-grade="<?php echo esc_attr($active_grade); ?>">
          <span class="grade-switcher__label">当前牌号：</span>
          <div class="grade-switcher__tabs" role="tablist" aria-label="选择对比牌号">
            <?php foreach ($grades as $grade) :
                $gkey = $grade['key'];
                $gurl = add_query_arg(
                    array_filter(['grade' => $gkey, 'from' => $raw_from !== '' ? rawurlencode($raw_from) : null]),
                    get_permalink($id)
                ) . '#specs';
                $is_cur = ($gkey === $active_grade);
                ?>
              <a class="grade-pill<?php echo $is_cur ? ' is-active' : ''; ?>"
                 role="tab"
                 aria-selected="<?php echo $is_cur ? 'true' : 'false'; ?>"
                 data-grade-key="<?php echo esc_attr($gkey); ?>"
                 href="<?php echo esc_url($gurl); ?>"><?php echo esc_html($grade['name']); ?></a>
            <?php endforeach; ?>
          </div>
          <label class="grade-switcher__select-wrap">
            <span class="sr-only">选择查看的牌号</span>
            <select class="grade-switcher__select js-grade-select" aria-label="选择牌号">
              <?php foreach ($grades as $grade) : ?>
                <option value="<?php echo esc_attr($grade['key']); ?>" <?php selected($grade['key'], $active_grade); ?>>
                  <?php echo esc_html($grade['name']); ?>
                </option>
              <?php endforeach; ?>
            </select>
          </label>
        </div>
      <?php endif; ?>

      <div class="spec-table-wrap">
        <table class="spec-compare-table js-spec-table" data-active-grade="<?php echo esc_attr($active_grade); ?>">
          <thead>
            <tr>
              <th scope="col" class="spec-col-name">指标</th>
              <th scope="col" class="spec-col-unit">单位</th>
              <?php foreach ($grades as $grade) :
                  $is_cur = ($grade['key'] === $active_grade);
                  ?>
                <th scope="col"
                    class="spec-col-grade<?php echo $is_cur ? ' is-active-grade' : ''; ?>"
                    data-grade-col="<?php echo esc_attr($grade['key']); ?>">
                  <?php echo esc_html($grade['name']); ?>
                </th>
              <?php endforeach; ?>
            </tr>
          </thead>
          <tbody>
            <?php foreach ($specs as $spec) :
                $skey = $spec['key'];
                $unit_display = $spec['unit'] !== '' ? $spec['unit'] : '—';
                ?>
              <tr>
                <th scope="row" class="spec-col-name"><?php echo esc_html($spec['label']); ?></th>
                <td class="spec-col-unit"><?php echo esc_html($unit_display); ?></td>
                <?php foreach ($grades as $grade) :
                    $has_key = array_key_exists($skey, $grade['values']);
                    $raw_val = $has_key ? $grade['values'][$skey] : null;
                    $fmt = \GroupCore\Materials::format_value($spec, $raw_val, false);
                    $is_cur = ($grade['key'] === $active_grade);
                    $cell_class = 'spec-col-grade'
                        . ($is_cur ? ' is-active-grade' : '')
                        . ($fmt['is_missing'] ? ' spec-val--missing' : '')
                        . ($fmt['is_zero'] ? ' spec-val--zero' : '');
                    ?>
                  <td class="<?php echo esc_attr($cell_class); ?>" data-grade-col="<?php echo esc_attr($grade['key']); ?>">
                    <?php echo esc_html($fmt['display']); ?>
                  </td>
                <?php endforeach; ?>
              </tr>
            <?php endforeach; ?>
          </tbody>
        </table>
      </div>
    <?php else : ?>
      <p class="empty-state">暂未录入牌号与规格参数。</p>
    <?php endif; ?>
  </section>

  <?php if (class_exists('GroupCore\\Prices')) :
      $price_html = \GroupCore\Prices::box_html($id);
      if ($price_html !== '') : ?>
    <section class="detail-section detail-price">
      <?php echo $price_html; ?>
    </section>
  <?php endif; endif; ?>

  <section id="docs" class="detail-section">
    <div class="section-head">
      <h2>技术资料</h2>
    </div>
    <?php if (!empty($documents)) : ?>
      <ul class="doc-list">
        <?php foreach ($documents as $doc) :
            $meta_line = implode(' · ', array_filter([
                $doc['mime_label'],
                $doc['language_label'],
                $doc['version'],
                $doc['size_label'],
            ]));
            ?>
          <li class="doc-row<?php echo $doc['available'] ? '' : ' doc-row--unavailable'; ?>">
            <div class="doc-row__info">
              <strong class="doc-row__title"><?php echo esc_html($doc['title']); ?></strong>
              <span class="doc-row__meta"><?php echo esc_html($meta_line); ?></span>
            </div>
            <?php if ($doc['available']) : ?>
              <a class="doc-row__action"
                 href="<?php echo esc_url($doc['url']); ?>"
                 download="<?php echo esc_attr($doc['file_name']); ?>">下载资料</a>
            <?php else : ?>
              <span class="doc-row__status" role="status">源文件缺失，暂不可下载</span>
            <?php endif; ?>
          </li>
        <?php endforeach; ?>
      </ul>
    <?php else : ?>
      <p class="empty-state">暂无可公开下载的技术资料。</p>
    <?php endif; ?>
  </section>

  <?php if (trim((string) get_the_content()) !== '') : ?>
    <section class="detail-section detail-body">
      <h2>材料说明</h2>
      <div class="prose">
        <?php the_content(); ?>
      </div>
    </section>
  <?php endif; ?>

  <section id="applications" class="detail-section">
    <div class="section-head">
      <h2>相关应用与研发</h2>
    </div>
    <?php if (!empty($applications) || !empty($researches)) : ?>
      <div class="relation-grid">
        <?php if (!empty($applications)) : ?>
          <div class="relation-col">
            <h3>下游应用</h3>
            <ul class="relation-list">
              <?php foreach ($applications as $app) : ?>
                <li>
                  <a href="<?php echo esc_url(home_url('/products/?view=application&app=' . $app->ID)); ?>">
                    <?php echo esc_html($app->post_title); ?>
                  </a>
                </li>
              <?php endforeach; ?>
            </ul>
          </div>
        <?php endif; ?>

        <?php if (!empty($researches)) : ?>
          <div class="relation-col">
            <h3>关联研发</h3>
            <ul class="relation-list">
              <?php foreach ($researches as $res) : ?>
                <li>
                  <a href="<?php echo esc_url(get_permalink($res->ID)); ?>">
                    <?php echo esc_html($res->post_title); ?>
                  </a>
                </li>
              <?php endforeach; ?>
            </ul>
          </div>
        <?php endif; ?>
      </div>
    <?php else : ?>
      <p class="empty-state">暂无关联的应用或研发条目。</p>
    <?php endif; ?>
  </section>

  <?php if (!class_exists('GroupCore\\ModuleRegistry') || \GroupCore\ModuleRegistry::is_enabled('M11')) : ?>
  <section class="detail-section detail-inquiry-bar">
    <div>
      <h2>咨询此材料</h2>
      <p>提交规格选型、样品申请或技术交流，表单将自动带入当前材料信息。</p>
    </div>
    <div class="detail-inquiry-bar__actions">
      <a class="btn-primary js-inquiry-link"
         data-base-href="<?php echo esc_url(add_query_arg('product', $id, home_url('/contact/'))); ?>"
         href="<?php echo esc_url($inquiry_url); ?>">咨询此材料</a>
      <?php if ($return_url !== '') : ?>
        <a class="btn-secondary" href="<?php echo esc_url($return_url); ?>">返回原筛选结果</a>
      <?php endif; ?>
    </div>
  </section>
  <?php endif; ?>
</article>
<?php
endwhile;
get_footer();
