<?php
/**
 * 站内搜索结果（M16 / P10）：
 * 仅在当前语言与已启用公开模块范围内检索，排除停用模块、已撤回内容与私密线索/资料，支持完整分页。
 */
defined('ABSPATH') || exit;
get_header();

$i18n_ready = class_exists('GroupCore\\I18n');
$t = static fn (string $zh, string $en): string => $i18n_ready ? \GroupCore\I18n::t($zh, $en) : $zh;
$lurl = static fn (string $path = '/'): string => $i18n_ready ? \GroupCore\I18n::home_url($path) : home_url($path);
$cur_lang = $i18n_ready ? \GroupCore\I18n::current_lang() : 'zh';
$query_text = trim((string) get_search_query(false));
global $wp_query;
$total = (int) ($wp_query->found_posts ?? 0);

$type_labels = [
    'hg_product'        => $t('产品', 'Material'),
    'hg_news'           => $t('新闻', 'News'),
    'hg_application'    => $t('应用案例', 'Application'),
    'hg_research'       => $t('技术研发', 'Research'),
    'hg_disclosure'     => $t('公示披露', 'Disclosure'),
    'hg_procurement'    => $t('招采公告', 'Procurement'),
    'hg_responsibility' => $t('社会责任', 'Responsibility'),
    'hg_job'            => $t('招聘岗位', 'Career'),
    'hg_unit'           => $t('产业单位', 'Business Unit'),
    'page'              => $t('页面', 'Page'),
    'post'              => $t('文章', 'Article'),
];
?>
<section class="search-page" data-search-lang="<?php echo esc_attr($cur_lang); ?>">
  <header class="page-head">
    <h1 class="page-head__title">
      <?php
      echo $query_text !== ''
          ? esc_html($t('搜索：', 'Search: ') . $query_text)
          : esc_html($t('站内搜索', 'Site Search'));
      ?>
    </h1>
    <?php if ($query_text !== '') : ?>
      <p class="page-head__count" aria-live="polite">
        <?php
        echo esc_html($t(
            sprintf('当前语言（中文）共找到 %d 条结果', $total),
            sprintf('%d result(s) in English', $total)
        ));
        ?>
      </p>
    <?php endif; ?>
  </header>

  <form class="search-page__form" role="search" method="get" action="<?php echo esc_url($lurl('/')); ?>">
    <label class="sr-only" for="page-search-input"><?php echo esc_html($t('搜索关键词', 'Search keywords')); ?></label>
    <input id="page-search-input" type="search" name="s" value="<?php echo esc_attr($query_text); ?>"
           placeholder="<?php echo esc_attr($t('输入材料名称、牌号、公告编号或关键词', 'Enter material name, grade, or keyword')); ?>">
    <button type="submit" class="btn-primary"><?php echo esc_html($t('搜索', 'Search')); ?></button>
  </form>

  <?php if (have_posts()) : ?>
    <ul class="news-list search-results">
      <?php
      while (have_posts()) :
          the_post();
          $pid = (int) get_the_ID();
          $ptype = (string) get_post_type($pid);
          $badge = $type_labels[$ptype] ?? $ptype;
          $excerpt = wp_trim_words(wp_strip_all_tags((string) get_the_excerpt()), 40);
          ?>
        <li class="search-result" data-post-id="<?php echo $pid; ?>" data-post-type="<?php echo esc_attr($ptype); ?>">
          <div class="search-result__head">
            <span class="search-result__type"><?php echo esc_html($badge); ?></span>
            <time datetime="<?php echo esc_attr(get_the_date('c')); ?>"><?php echo esc_html(get_the_date('Y-m-d')); ?></time>
          </div>
          <a class="search-result__title" href="<?php echo esc_url(get_permalink($pid)); ?>"><?php echo esc_html(get_the_title($pid)); ?></a>
          <?php if ($excerpt !== '') : ?>
            <p class="search-result__excerpt"><?php echo esc_html($excerpt); ?></p>
          <?php endif; ?>
        </li>
      <?php endwhile; ?>
    </ul>
    <div class="search-pagination">
      <?php
      the_posts_pagination([
          'mid_size'  => 2,
          'prev_text' => $t('上一页', 'Previous'),
          'next_text' => $t('下一页', 'Next'),
      ]);
      ?>
    </div>
  <?php else : ?>
    <div class="empty-box">
      <h2><?php echo esc_html($t('没有找到相关内容', 'No matching results')); ?></h2>
      <p><?php echo esc_html($t('请尝试更换关键词，或直接浏览当前语言的产品与公告目录。', 'Try another keyword or browse the catalog in the current language.')); ?></p>
      <a class="btn-secondary" href="<?php echo esc_url($lurl('/products/')); ?>"><?php echo esc_html($t('浏览产品目录', 'Browse Materials')); ?></a>
    </div>
  <?php endif; ?>
</section>
<?php get_footer(); ?>
