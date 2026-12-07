<?php
/**
 * 公示披露详情（M09 · P07）：
 * - 公开访客严格读取已审批不可变快照（_hg_approved_snapshot）；
 * - 展示公告编号、发布主体、类型、发布/生效/截止日期及过期状态徽章；
 * - 支持公告与结果双向互链、受控不可变附件快照下载（撤回后自动失效）。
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
    $kind_map = \GroupCore\Editorial::NOTICE_KINDS['hg_disclosure'] ?? [];
    $kind_label = $kind_map[$kind_key] ?? '';
    ?>
<article class="disclosure-detail notice-detail" data-post-id="<?php echo $id; ?>" data-snapshot-version="<?php echo $version; ?>">
  <header class="notice-header">
    <div class="notice-badges">
      <?php if ($kind_label !== '') : ?>
        <span class="notice-badge notice-badge--kind"><?php echo esc_html($kind_label); ?></span>
      <?php endif; ?>
      <?php if ($is_expired) : ?>
        <span class="notice-badge notice-badge--expired">已过期</span>
      <?php endif; ?>
      <?php if ($version > 0) : ?>
        <span class="notice-badge notice-badge--version">已审批版本 v<?php echo $version; ?></span>
      <?php endif; ?>
    </div>
    <h1><?php echo esc_html($title); ?></h1>
  </header>

  <?php
  $rows = [
      '公告编号' => $get_meta('document_no'),
      '发布主体' => $get_meta('issuer'),
      '发布日期' => $get_meta('publish_date') ?: get_the_date('Y-m-d'),
      '生效日期' => $get_meta('effective_date'),
      '失效/截止日期' => $get_meta('expiry_date'),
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
    <section class="notice-relations" aria-label="关联公告与结果">
      <h2>关联公告</h2>
      <ul>
        <?php if ($relations['parent']) :
            $p = $relations['parent'];
            $pno = (string) get_post_meta($p->ID, 'document_no', true);
            ?>
          <li class="notice-relation-parent">
            <span class="notice-relation__tag">原公告</span>
            <a href="<?php echo esc_url(get_permalink($p->ID)); ?>">
              <?php echo esc_html(($pno !== '' ? '[' . $pno . '] ' : '') . $p->post_title); ?>
            </a>
          </li>
        <?php endif; ?>
        <?php foreach ($relations['results'] as $res) :
            $rno = (string) get_post_meta($res->ID, 'document_no', true);
            ?>
          <li class="notice-relation-result">
            <span class="notice-relation__tag">关联结果</span>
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
      <h2>正式文件（审批快照）</h2>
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
  <?php else :
      $files = get_attached_media('', $id);
      $docs = array_filter($files, static fn ($f) => $f->post_mime_type !== '' && !str_starts_with($f->post_mime_type, 'image/'));
      if ($docs) : ?>
    <section class="product-docs notice-docs">
      <h2>正式文件</h2>
      <ul>
        <?php foreach ($docs as $f) : ?>
          <li><a href="<?php echo esc_url(wp_get_attachment_url($f->ID)); ?>"><?php echo esc_html($f->post_title); ?></a></li>
        <?php endforeach; ?>
      </ul>
    </section>
  <?php endif; endif; ?>
</article>
<?php
endwhile;
get_footer();
