/* 渐进增强交互脚本：无 JS 时全部导航、查找、筛选、牌号切换均可用；有 JS 时补齐键盘 Esc、焦点返回、抽屉与无刷新切换。 */
(function () {
  'use strict';

  // 1. 移动端菜单：Escape 关闭并返回焦点至触发按钮，点击外部关闭。
  document.querySelectorAll('.js-mobile-nav').forEach(function (details) {
    var summary = details.querySelector('summary');
    if (!summary) return;

    details.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && details.open) {
        e.preventDefault();
        details.open = false;
        summary.focus();
      }
    });

    document.addEventListener('click', function (e) {
      if (details.open && !details.contains(e.target)) {
        details.open = false;
      }
    });
  });

  // 2. 产品查找筛选抽屉：移动端默认折叠，桌面默认展开；“取消”按钮还原未提交的修改并收起抽屉。
  document.querySelectorAll('.js-filter-drawer').forEach(function (drawer) {
    var summary = drawer.querySelector('summary');
    var form = drawer.querySelector('.js-finder-form');
    var cancelBtn = drawer.querySelector('.js-filter-cancel');
    var mq = window.matchMedia('(max-width: 767px)');

    function syncDrawerForViewport() {
      if (mq.matches) {
        drawer.open = false;
      } else {
        drawer.open = true;
      }
    }
    syncDrawerForViewport();
    if (mq.addEventListener) {
      mq.addEventListener('change', syncDrawerForViewport);
    }

    drawer.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && mq.matches && drawer.open) {
        e.preventDefault();
        if (form) form.reset();
        drawer.open = false;
        if (summary) summary.focus();
      }
    });

    if (cancelBtn) {
      cancelBtn.addEventListener('click', function () {
        if (mq.matches && drawer.open) {
          drawer.open = false;
          if (summary) summary.focus();
        }
      });
    }
  });

  // 3. 首页双入口索引（按材料 / 按应用）：平滑切换 + 键盘左右方向键支持。
  document.querySelectorAll('.js-tab-group').forEach(function (group) {
    var tabs = Array.prototype.slice.call(group.querySelectorAll('[role="tab"]'));
    var panels = Array.prototype.slice.call(group.querySelectorAll('[role="tabpanel"]'));
    if (!tabs.length || !panels.length) return;

    function activateTab(tab, updateUrl) {
      var targetId = tab.getAttribute('aria-controls');
      var tabKey = tab.getAttribute('data-tab') || 'material';
      tabs.forEach(function (t) {
        var active = t === tab;
        t.classList.toggle('is-active', active);
        t.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      panels.forEach(function (p) {
        var active = p.id === targetId;
        p.classList.toggle('is-active', active);
        p.hidden = !active;
      });
      if (updateUrl && window.history && window.history.replaceState) {
        try {
          var url = new URL(window.location.href);
          url.searchParams.set('tab', tabKey);
          window.history.replaceState(null, '', url.toString());
        } catch (_) {}
      }
    }

    tabs.forEach(function (tab, idx) {
      tab.addEventListener('click', function (e) {
        e.preventDefault();
        activateTab(tab, true);
      });
      tab.addEventListener('keydown', function (e) {
        if (e.key === 'ArrowRight' || e.key === 'ArrowLeft') {
          e.preventDefault();
          var next = e.key === 'ArrowRight'
            ? (idx + 1) % tabs.length
            : (idx - 1 + tabs.length) % tabs.length;
          tabs[next].focus();
          activateTab(tabs[next], true);
        }
      });
    });
  });

  // 4. 产品详情页牌号切换器：点击标签或下拉框即时切换当前牌号（手机切纵表，桌面高亮列并同步询价链接）。
  var switcher = document.querySelector('.js-grade-switcher');
  var specTable = document.querySelector('.js-spec-table');
  if (switcher && specTable) {
    var pills = Array.prototype.slice.call(switcher.querySelectorAll('[data-grade-key]'));
    var select = switcher.querySelector('.js-grade-select');
    var inquiryLinks = Array.prototype.slice.call(document.querySelectorAll('.js-inquiry-link'));

    function setGrade(gradeKey, updateUrl) {
      switcher.setAttribute('data-active-grade', gradeKey);
      specTable.setAttribute('data-active-grade', gradeKey);

      pills.forEach(function (pill) {
        var active = pill.getAttribute('data-grade-key') === gradeKey;
        pill.classList.toggle('is-active', active);
        pill.setAttribute('aria-selected', active ? 'true' : 'false');
      });

      if (select && select.value !== gradeKey) {
        select.value = gradeKey;
      }

      specTable.querySelectorAll('[data-grade-col]').forEach(function (cell) {
        var active = cell.getAttribute('data-grade-col') === gradeKey;
        cell.classList.toggle('is-active-grade', active);
      });

      inquiryLinks.forEach(function (link) {
        var base = link.getAttribute('data-base-href');
        if (!base) return;
        try {
          var u = new URL(base, window.location.origin);
          u.searchParams.set('grade', gradeKey);
          link.setAttribute('href', u.pathname + u.search);
        } catch (_) {}
      });

      if (updateUrl && window.history && window.history.replaceState) {
        try {
          var current = new URL(window.location.href);
          current.searchParams.set('grade', gradeKey);
          window.history.replaceState(null, '', current.toString());
        } catch (_) {}
      }
    }

    pills.forEach(function (pill) {
      pill.addEventListener('click', function (e) {
        e.preventDefault();
        setGrade(pill.getAttribute('data-grade-key'), true);
      });
    });

    if (select) {
      select.addEventListener('change', function () {
        setGrade(select.value, true);
      });
    }
  }

  // 5. 可访问字号缩放控件（标准 100% / 大字 115% / 特大 130%），持久化于 localStorage 并同步所有按钮 aria-pressed 状态。
  var scaleButtons = Array.prototype.slice.call(document.querySelectorAll('.js-font-scale'));
  if (scaleButtons.length) {
    var allowedScales = { md: true, lg: true, xl: true };
    var storageKey = 'hg_font_scale';

    function applyFontScale(scale, persist) {
      var next = allowedScales[scale] ? scale : 'md';
      document.documentElement.setAttribute('data-font-scale', next);
      scaleButtons.forEach(function (btn) {
        var active = btn.getAttribute('data-font-scale') === next;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      if (persist) {
        try {
          window.localStorage.setItem(storageKey, next);
        } catch (_) {}
      }
    }

    var saved = 'md';
    try {
      var raw = window.localStorage.getItem(storageKey);
      if (raw && allowedScales[raw]) {
        saved = raw;
      }
    } catch (_) {}
    applyFontScale(saved, false);

    scaleButtons.forEach(function (btn) {
      btn.addEventListener('click', function () {
        applyFontScale(btn.getAttribute('data-font-scale') || 'md', true);
      });
    });
  }

  // 6. 荣誉证书放大预览灯箱（M01 / V11）：支持点击放大、关闭按钮与 Escape 键退出。
  var certDialog = document.querySelector('.js-cert-lightbox');
  if (certDialog) {
    var titleEl = certDialog.querySelector('.js-cert-lightbox-title');
    var stageEl = certDialog.querySelector('.js-cert-lightbox-stage');
    var codeEl = certDialog.querySelector('.js-cert-lightbox-code');
    var closeBtn = certDialog.querySelector('.js-cert-lightbox-close');
    var lastTrigger = null;

    document.querySelectorAll('.js-cert-zoom').forEach(function (btn) {
      btn.addEventListener('click', function () {
        lastTrigger = btn;
        var title = btn.getAttribute('data-cert-title') || '';
        var code = btn.getAttribute('data-cert-code') || '';
        var img = btn.getAttribute('data-cert-image') || '';
        if (titleEl) titleEl.textContent = title;
        if (codeEl) codeEl.textContent = code ? '证书编号：' + code : '';
        if (stageEl) {
          stageEl.innerHTML = '';
          if (img) {
            var im = document.createElement('img');
            im.src = img;
            im.alt = title;
            stageEl.appendChild(im);
          } else {
            var box = document.createElement('div');
            box.className = 'cert-lightbox__placeholder';
            box.textContent = title + (code ? '（' + code + '）' : '');
            stageEl.appendChild(box);
          }
        }
        if (typeof certDialog.showModal === 'function') {
          certDialog.showModal();
        } else {
          certDialog.setAttribute('open', 'open');
        }
      });
    });

    if (closeBtn) {
      closeBtn.addEventListener('click', function () {
        if (typeof certDialog.close === 'function') {
          certDialog.close();
        } else {
          certDialog.removeAttribute('open');
        }
        if (lastTrigger) lastTrigger.focus();
      });
    }
  }

  // 7. 期刊 PDF 翻页预览器（M02 / V11）：通过 #page=N 驱动浏览器内置 PDF 阅读器翻页。
  document.querySelectorAll('.js-pdf-viewer').forEach(function (viewer) {
    var pdfUrl = viewer.getAttribute('data-pdf-url') || '';
    var iframe = viewer.querySelector('.js-pdf-iframe');
    var prevBtn = viewer.querySelector('.js-pdf-prev');
    var nextBtn = viewer.querySelector('.js-pdf-next');
    var numEl = viewer.querySelector('.js-pdf-page-num');
    if (!pdfUrl || !iframe) return;
    var page = 1;

    function renderPage(nextPage) {
      page = Math.max(1, nextPage);
      if (numEl) numEl.textContent = String(page);
      iframe.setAttribute('src', pdfUrl + '#page=' + page);
    }

    if (prevBtn) {
      prevBtn.addEventListener('click', function () { renderPage(page - 1); });
    }
    if (nextBtn) {
      nextBtn.addEventListener('click', function () { renderPage(page + 1); });
    }
  });
})();
