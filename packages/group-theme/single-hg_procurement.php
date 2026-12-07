<?php
/**
 * 招采公告与结果详情（M07 · P07）：
 * - 公开访客严格读取已审批不可变快照（_hg_approved_snapshot）；
 * - 展示招采编号、采购主体、公告类型、发布/截止日期及「进行中 / 已截止」状态；
 * - 自动双向互链原招标公告与中标/采购结果；附件走不可变快照受控下载。
 */
defined('ABSPATH') || exit;
get_header();

while (have_posts()) :
    the_post();
    $id = (int) get_the_ID();
    $snap = class_exists('GroupCore\\Editorial') ? \GroupCore\Editorial::get_public_snapshot($id) : null;
    $title = is_array($snap) ? (string) ($snap['title'] ?? get_the_title()) : get_the_title();
    $content = is_array($snap) ? (string) ($snap['content'] ?? '') : '';
    $meta = is_array($snap) && is_array($snap['meta'] ?? null) ? $snap['meta'] : [];
    $version = is_array($snap) ? (int) ($snap['version'] ?? 0) : 0;
    $attachments = is_array($snap) && is_array($snap['attachments'] ?? null) ? $snap['attachments'] : [];
    $is_expired = function_exists('GroupCore\\group_is_expired') ? \GroupCore\group_is_expired($id) : false;
    $relations = class_exists('GroupCore\\Editorial') ? \GroupCore\Editorial::get_notice_relations($id) : ['parent' => null, 'results' => []];

    $get_meta = static function (string $key) use ($id, $meta): string {
        if (array_key_exists($key, $meta)) {
            return (string) $meta[$key];
        }
        return (string) get_post_meta($id, $key, true);
    };

    $kind_key = $get_meta('notice_kind');
    $kind_map = \GroupCore\Editorial::NOTICE_KINDS['hg_procurement'] ?? [];
    $kind_label = $kind_map[$kind_key] ?? '招采公告';
    $expiry_date = $get_meta('expiry_date');
    ?>
<article class="procurement-detail notice-detail" data-post-id="<?php echo $id; ?>" data-snapshot-version="<?php echo $version; ?>" data-expired="<?php echo $is_expired ? '1' : '0'; ?>">
  <header class="notice-header">
    <div class="notice-badges">
      <span class="notice-badge notice-badge--kind"><?php echo esc_html($kind_label); ?></span>
      <?php if ($expiry_date !== '') : ?>
        <?php if ($is_expired) : ?>
          <span class="notice-badge notice-badge--expired">已截止</span>
        <?php else : ?>
          <span class="notice-badge notice-badge--active">进行中</span>
        <?php endif; ?>
      <?php endif; ?>
      <?php if ($version > 0) : ?>
        <span class="notice-badge notice-badge--version">已审批版本 v<?php echo $version; ?></span>
      <?php endif; ?>
    </div>
    <h1><?php echo esc_html($title); ?></h1>
  </header>

  <?php
  $rows = [
      '招采编号' => $get_meta('document_no'),
      '采购主体' => $get_meta('issuer'),
      '发布日期' => $get_meta('publish_date') ?: get_the_date('Y-m-d'),
      '截止日期' => $expiry_date !== '' ? ($expiry_date . ($is_expired ? '（已截止）' : '')) : '',
  ];
  $trs = '';
  foreach ($rows as $label => $v) {
      if ($v !== '') {
          $trs .= '<tr><th>' . esc_html($label) . '</th><td>' . esc_html($v) . '</td></tr>';
      }
  }
  if ($trs !== '') {
      echo '<table class="spec-table notice-meta-table"><tbody>' . $trs . '</tbody></table>';
  }
  ?>

  <?php if ($relations['parent'] || $relations['results'] !== []) : ?>
    <section class="notice-relations" aria-label="招采公告与结果互链">
      <h2>关联公告与结果</h2>
      <ul>
        <?php if ($relations['parent']) :
            $p = $relations['parent'];
            $pno = (string) get_post_meta($p->ID, 'document_no', true);
            ?>
          <li class="notice-relation-parent">
            <span class="notice-relation__tag">原招采公告</span>
            <a href="<?php echo esc_url(get_permalink($p->ID)); ?>">
              <?php echo esc_html(($pno !== '' ? '[' . $pno . '] ' : '') . $p->post_title); ?>
            </a>
          </li>
        <?php endif; ?>
        <?php foreach ($relations['results'] as $res) :
            $rno = (string) get_post_meta($res->ID, 'document_no', true);
            ?>
          <li class="notice-relation-result">
            <span class="notice-relation__tag">中标 / 采购结果</span>
            <a href="<?php echo esc_url(get_permalink($res->ID)); ?>">
              <?php echo esc_html(($rno !== '' ? '[' . $rno . '] ' : '') . $res->post_title); ?>
            </a>
          </li>
        <?php endforeach; ?>
      </ul>
    </section>
  <?php endif; ?>

  <div class="notice-body prose">
    <?php
    if ($content !== '') {
        echo wp_kses_post(apply_filters('the_content', $content));
    } else {
        the_content();
    }
    ?>
  </div>

  <?php if ($attachments !== []) : ?>
    <section class="product-docs notice-docs">
      <h2>招标 / 结果文件（审批快照）</h2>
      <ul class="doc-list">
        <?php foreach ($attachments as $att) :
            $att_id = (int) ($att['attachment_id'] ?? 0);
            $url = \GroupCore\Editorial::get_attachment_download_url($id, $version, $att_id);
            $meta_txt = implode(' · ', array_filter([
                (string) ($att['version_id'] ?? ''),
                !empty($att['size']) ? size_format((int) $att['size']) : '',
                !empty($att['sha256']) ? 'SHA-256 ' . substr((string) $att['sha256'], 0, 12) : '',
            ]));
            ?>
          <li class="doc-row" data-attachment-id="<?php echo $att_id; ?>" data-sha256="<?php echo esc_attr((string) ($att['sha256'] ?? '')); ?>">
            <div class="doc-row__info">
              <strong class="doc-row__title"><?php echo esc_html((string) ($att['title'] ?? $att['filename'] ?? '附件')); ?></strong>
              <?php if ($meta_txt !== '') : ?>
                <span class="doc-row__meta"><?php echo esc_html($meta_txt); ?></span>
              <?php endif; ?>
            </div>
            <a class="doc-row__action" href="<?php echo esc_url($url); ?>" download="<?php echo esc_attr((string) ($att['filename'] ?? '')); ?>">下载文件</a>
          </li>
        <?php endforeach; ?>
      </ul>
    </section>
  <?php endif; ?>
</article>
<?php
endwhile;
get_footer();
