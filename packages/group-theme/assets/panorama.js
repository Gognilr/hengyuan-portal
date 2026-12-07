/**
 * 自托管全景查看器（M13 / T06b）：
 * - 零第三方嵌入，纯 Canvas 2D 等距圆柱全景投影
 * - 支持多场景切换、热点跳转往返、信息热点浮层、平面导览图联动
 * - 支持桌面键盘（方向键 / +/- / 0 / 数字键）与移动端触摸拖动/双指缩放
 * - 图片或脚本加载失败时平滑降级为静态封面与场景文字导览，绝不白屏
 */
(function () {
  'use strict';

  function clamp(val, min, max) {
    return Math.max(min, Math.min(max, val));
  }

  function normYaw(deg) {
    var r = deg % 360;
    return r < 0 ? r + 360 : r;
  }

  function initPanorama(root) {
    var cfgNode = root.querySelector('script[data-panorama-config]');
    if (!cfgNode) return;
    var config;
    try {
      config = JSON.parse(cfgNode.textContent || '{}');
    } catch (e) {
      return;
    }
    var scenes = Array.isArray(config.scenes) ? config.scenes : [];
    if (!scenes.length) return;

    var viewport = root.querySelector('.panorama-viewport');
    var canvas = root.querySelector('.panorama-canvas');
    var hotspotsLayer = root.querySelector('.panorama-hotspots-layer');
    var hud = root.querySelector('.panorama-hud');
    var liveRegion = root.querySelector('.panorama-live');
    var fallbackStatus = root.querySelector('.panorama-fallback__status');
    var fallbackDesc = root.querySelector('.panorama-fallback__desc');
    var fallbackImg = root.querySelector('.panorama-fallback__img');
    var popover = root.querySelector('.panorama-info-popover');
    var popoverTitle = root.querySelector('.panorama-info-popover__title');
    var popoverBody = root.querySelector('.panorama-info-popover__body');
    var popoverClose = root.querySelector('.panorama-info-popover__close');
    var cone = root.querySelector('.panorama-floorplan__cone');

    if (!viewport || !canvas || !canvas.getContext) return;
    var ctx = canvas.getContext('2d');
    if (!ctx) return;

    var state = {
      sceneIndex: 0,
      yaw: 90,
      pitch: 0,
      fov: 75,
      img: null,
      imgLoaded: false,
      loadToken: 0,
      dragging: false,
      dragMode: null, // 'pointer' | 'touch'
      lastX: 0,
      lastY: 0,
      pinchDist: 0
    };

    function announce(msg) {
      if (liveRegion) liveRegion.textContent = msg;
    }

    function hidePopover() {
      if (popover) popover.hidden = true;
    }

    function showPopover(title, detail) {
      if (!popover) return;
      if (popoverTitle) popoverTitle.textContent = title || '';
      if (popoverBody) popoverBody.textContent = detail || '';
      popover.hidden = false;
    }

    if (popoverClose) {
      popoverClose.addEventListener('click', hidePopover);
    }

    function currentScene() {
      return scenes[state.sceneIndex] || scenes[0];
    }

    function syncAttributes() {
      var sc = currentScene();
      root.setAttribute('data-scene', sc.id);
      root.setAttribute('data-yaw', String(Math.round(state.yaw)));
      root.setAttribute('data-pitch', String(Math.round(state.pitch)));
      root.setAttribute('data-fov', String(Math.round(state.fov)));
      if (hud) {
        hud.textContent =
          sc.title +
          ' · 方位 ' +
          Math.round(state.yaw) +
          '° · 俯仰 ' +
          Math.round(state.pitch) +
          '° · 视角 ' +
          Math.round(state.fov) +
          '°';
      }
      if (cone) {
        cone.style.left = sc.map_x + '%';
        cone.style.top = sc.map_y + '%';
        cone.style.transform = 'translate(-50%, -50%) rotate(' + Math.round(state.yaw) + 'deg)';
      }
    }

    function syncActiveButtons() {
      var sc = currentScene();
      root.querySelectorAll('.panorama-scene-btn').forEach(function (btn) {
        var active = btn.getAttribute('data-scene-id') === sc.id;
        btn.classList.toggle('is-active', active);
        btn.setAttribute('aria-pressed', active ? 'true' : 'false');
      });
      root.querySelectorAll('.panorama-floorplan__pin').forEach(function (pin) {
        var active = pin.getAttribute('data-scene-id') === sc.id;
        pin.classList.toggle('is-active', active);
        pin.setAttribute('aria-current', active ? 'true' : 'false');
      });
      document.querySelectorAll('.panorama-scene-card').forEach(function (card) {
        card.classList.toggle('is-active', card.getAttribute('data-scene-id') === sc.id);
      });
    }

    function renderHotspots() {
      if (!hotspotsLayer) return;
      var sc = currentScene();
      var cw = viewport.clientWidth || 800;
      var ch = viewport.clientHeight || 450;
      var hfov = state.fov;
      var vfov = hfov * (ch / cw);

      hotspotsLayer.innerHTML = '';
      if (!state.imgLoaded) return;

      (sc.hotspots || []).forEach(function (hs) {
        var dyaw = ((Number(hs.yaw) - state.yaw + 540) % 360) - 180;
        var dpitch = Number(hs.pitch) - state.pitch;
        if (Math.abs(dyaw) > hfov * 0.56 || Math.abs(dpitch) > vfov * 0.56) {
          return;
        }
        var leftPct = 50 + (dyaw / hfov) * 100;
        var topPct = 50 - (dpitch / vfov) * 100;

        var btn = document.createElement('button');
        btn.type = 'button';
        btn.className = 'panorama-hotspot ' + (hs.type === 'scene' ? 'panorama-hotspot--scene' : 'panorama-hotspot--info');
        btn.style.left = leftPct.toFixed(2) + '%';
        btn.style.top = topPct.toFixed(2) + '%';
        btn.setAttribute('data-hotspot-id', hs.id || '');
        btn.setAttribute('data-hotspot-type', hs.type || 'info');
        if (hs.target) btn.setAttribute('data-hotspot-target', hs.target);
        btn.innerHTML = '<span class="panorama-hotspot__dot" aria-hidden="true"></span><span></span>';
        btn.lastChild.textContent = hs.label || '热点';

        btn.addEventListener('click', function (ev) {
          ev.stopPropagation();
          if (hs.type === 'scene' && hs.target) {
            loadSceneById(hs.target);
          } else {
            showPopover(hs.label, hs.detail);
          }
        });
        hotspotsLayer.appendChild(btn);
      });
    }

    function renderCanvas() {
      syncAttributes();
      if (!state.imgLoaded || !state.img) {
        renderHotspots();
        return;
      }
      var dpr = Math.min(window.devicePixelRatio || 1, 2);
      var cw = Math.max(1, Math.floor(viewport.clientWidth));
      var ch = Math.max(1, Math.floor(viewport.clientHeight));
      if (canvas.width !== Math.floor(cw * dpr) || canvas.height !== Math.floor(ch * dpr)) {
        canvas.width = Math.floor(cw * dpr);
        canvas.height = Math.floor(ch * dpr);
      }
      var rw = canvas.width;
      var rh = canvas.height;
      var sw = state.img.naturalWidth || state.img.width;
      var sh = state.img.naturalHeight || state.img.height;
      if (!sw || !sh) return;

      var hfov = state.fov;
      var vfov = clamp(hfov * (rh / rw), 25, 110);

      var srcW = (hfov / 360) * sw;
      var srcH = (vfov / 180) * sh;
      var centerX = (state.yaw / 360) * sw;
      var centerY = ((90 - state.pitch) / 180) * sh;
      var sx = centerX - srcW / 2;
      var sy = clamp(centerY - srcH / 2, 0, Math.max(0, sh - srcH));

      // Wrap sx cleanly into [0, sw)
      sx = ((sx % sw) + sw) % sw;

      ctx.clearRect(0, 0, rw, rh);
      if (sx + srcW <= sw) {
        ctx.drawImage(state.img, sx, sy, srcW, srcH, 0, 0, rw, rh);
      } else {
        var firstW = sw - sx;
        var secondW = srcW - firstW;
        var destFirstW = (firstW / srcW) * rw;
        ctx.drawImage(state.img, sx, sy, firstW, srcH, 0, 0, destFirstW, rh);
        ctx.drawImage(state.img, 0, sy, secondW, srcH, destFirstW, 0, rw - destFirstW, rh);
      }

      renderHotspots();
    }

    function enterFallback(reasonText) {
      var sc = currentScene();
      state.imgLoaded = false;
      root.setAttribute('data-panorama-state', 'fallback-error');
      if (fallbackImg && sc.cover) {
        fallbackImg.src = sc.cover;
        fallbackImg.alt = sc.title + ' 静态封面';
      }
      if (fallbackStatus) {
        fallbackStatus.textContent = reasonText || '全景图加载失败，已自动降级为静态导览与场景文字视图。';
      }
      if (fallbackDesc) {
        fallbackDesc.textContent = sc.title + '：' + (sc.summary || '');
      }
      renderHotspots();
      syncAttributes();
      announce(fallbackStatus ? fallbackStatus.textContent : '已切换为静态降级视图');
    }

    function loadScene(index) {
      if (index < 0 || index >= scenes.length) return;
      state.sceneIndex = index;
      var sc = currentScene();
      state.yaw = normYaw(Number(sc.initial_yaw || 90));
      state.pitch = clamp(Number(sc.initial_pitch || 0), -40, 40);
      state.fov = clamp(Number(sc.fov || 75), 45, 95);
      state.imgLoaded = false;
      hidePopover();
      syncActiveButtons();
      syncAttributes();

      var token = ++state.loadToken;
      root.setAttribute('data-panorama-state', 'loading');
      var img = new Image();
      img.decoding = 'async';
      img.onload = function () {
        if (token !== state.loadToken) return;
        state.img = img;
        state.imgLoaded = true;
        root.setAttribute('data-panorama-state', 'ready');
        renderCanvas();
        announce('已切换至场景：' + sc.title);
      };
      img.onerror = function () {
        if (token !== state.loadToken) return;
        enterFallback('全景图加载失败，已切换至静态封面与场景文字降级视图。');
      };
      img.src = sc.image;
    }

    function loadSceneById(sceneId) {
      for (var i = 0; i < scenes.length; i++) {
        if (scenes[i].id === sceneId) {
          loadScene(i);
          return true;
        }
      }
      return false;
    }

    function panBy(dyaw, dpitch) {
      state.yaw = normYaw(state.yaw + dyaw);
      state.pitch = clamp(state.pitch + dpitch, -40, 40);
      renderCanvas();
    }

    function zoomBy(dfov) {
      state.fov = clamp(state.fov + dfov, 45, 95);
      renderCanvas();
    }

    // 场景按钮与平面导览图点位绑定
    root.querySelectorAll('.panorama-scene-btn, .panorama-floorplan__pin').forEach(function (el) {
      el.addEventListener('click', function () {
        var id = el.getAttribute('data-scene-id');
        if (id) loadSceneById(id);
      });
    });

    // 工具栏按钮（桌面与触屏均可用）
    root.querySelectorAll('[data-pano-action]').forEach(function (btn) {
      btn.addEventListener('click', function () {
        var act = btn.getAttribute('data-pano-action');
        if (act === 'left') panBy(-15, 0);
        else if (act === 'right') panBy(15, 0);
        else if (act === 'up') panBy(0, 8);
        else if (act === 'down') panBy(0, -8);
        else if (act === 'zoom-in') zoomBy(-8);
        else if (act === 'zoom-out') zoomBy(8);
        else if (act === 'reset') {
          var sc = currentScene();
          state.yaw = normYaw(Number(sc.initial_yaw || 90));
          state.pitch = clamp(Number(sc.initial_pitch || 0), -40, 40);
          state.fov = clamp(Number(sc.fov || 75), 45, 95);
          renderCanvas();
        }
      });
    });

    // 桌面键盘操作
    viewport.addEventListener('keydown', function (ev) {
      var key = ev.key;
      if (key === 'ArrowLeft') {
        ev.preventDefault();
        panBy(-12, 0);
      } else if (key === 'ArrowRight') {
        ev.preventDefault();
        panBy(12, 0);
      } else if (key === 'ArrowUp') {
        ev.preventDefault();
        panBy(0, 6);
      } else if (key === 'ArrowDown') {
        ev.preventDefault();
        panBy(0, -6);
      } else if (key === '+' || key === '=') {
        ev.preventDefault();
        zoomBy(-6);
      } else if (key === '-' || key === '_') {
        ev.preventDefault();
        zoomBy(6);
      } else if (key === '0' || key === 'Home') {
        ev.preventDefault();
        var sc = currentScene();
        state.yaw = normYaw(Number(sc.initial_yaw || 90));
        state.pitch = clamp(Number(sc.initial_pitch || 0), -40, 40);
        state.fov = clamp(Number(sc.fov || 75), 45, 95);
        renderCanvas();
      } else if (key >= '1' && key <= '9') {
        var idx = Number(key) - 1;
        if (idx < scenes.length) {
          ev.preventDefault();
          loadScene(idx);
        }
      }
    });

    // Pointer 拖动（鼠标 + 支持 Pointer Events 的触屏）
    viewport.addEventListener('pointerdown', function (ev) {
      if (ev.target && ev.target.closest && ev.target.closest('button')) return;
      state.dragging = true;
      state.dragMode = 'pointer';
      state.lastX = ev.clientX;
      state.lastY = ev.clientY;
      if (viewport.setPointerCapture) {
        try { viewport.setPointerCapture(ev.pointerId); } catch (e) {}
      }
    });

    viewport.addEventListener('pointermove', function (ev) {
      if (!state.dragging || state.dragMode !== 'pointer') return;
      var dx = ev.clientX - state.lastX;
      var dy = ev.clientY - state.lastY;
      state.lastX = ev.clientX;
      state.lastY = ev.clientY;
      var sens = state.fov / Math.max(viewport.clientWidth || 400, 260);
      panBy(-dx * sens * 1.15, dy * sens * 0.9);
    });

    function endPointerDrag() {
      if (state.dragMode === 'pointer') {
        state.dragging = false;
        state.dragMode = null;
      }
    }
    viewport.addEventListener('pointerup', endPointerDrag);
    viewport.addEventListener('pointercancel', endPointerDrag);

    // Touch 手势（单指旋转 + 双指缩放，兼容直接派发 TouchEvent 的移动浏览器与自动化测试）
    viewport.addEventListener('touchstart', function (ev) {
      if (ev.target && ev.target.closest && ev.target.closest('button')) return;
      if (state.dragMode === 'pointer') return;
      if (ev.touches.length === 1) {
        state.dragging = true;
        state.dragMode = 'touch';
        state.lastX = ev.touches[0].clientX;
        state.lastY = ev.touches[0].clientY;
      } else if (ev.touches.length === 2) {
        state.dragging = true;
        state.dragMode = 'touch';
        var dx = ev.touches[0].clientX - ev.touches[1].clientX;
        var dy = ev.touches[0].clientY - ev.touches[1].clientY;
        state.pinchDist = Math.hypot(dx, dy);
      }
    }, { passive: true });

    viewport.addEventListener('touchmove', function (ev) {
      if (!state.dragging || state.dragMode !== 'touch') return;
      if (ev.touches.length === 1) {
        var dx = ev.touches[0].clientX - state.lastX;
        var dy = ev.touches[0].clientY - state.lastY;
        state.lastX = ev.touches[0].clientX;
        state.lastY = ev.touches[0].clientY;
        var sens = state.fov / Math.max(viewport.clientWidth || 360, 240);
        panBy(-dx * sens * 1.2, dy * sens * 0.9);
      } else if (ev.touches.length === 2 && state.pinchDist > 0) {
        var pdx = ev.touches[0].clientX - ev.touches[1].clientX;
        var pdy = ev.touches[0].clientY - ev.touches[1].clientY;
        var dist = Math.hypot(pdx, pdy);
        var delta = (state.pinchDist - dist) * 0.15;
        state.pinchDist = dist;
        zoomBy(delta);
      }
    }, { passive: true });

    viewport.addEventListener('touchend', function () {
      if (state.dragMode === 'touch') {
        state.dragging = false;
        state.dragMode = null;
        state.pinchDist = 0;
      }
    }, { passive: true });

    // 滚轮缩放
    viewport.addEventListener('wheel', function (ev) {
      ev.preventDefault();
      zoomBy(ev.deltaY > 0 ? 5 : -5);
    }, { passive: false });

    window.addEventListener('resize', renderCanvas);

    // 加载首个场景
    loadScene(0);
  }

  document.addEventListener('DOMContentLoaded', function () {
    document.querySelectorAll('.panorama-app').forEach(initPanorama);
  });
})();
