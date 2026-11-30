// 轻章 PaperKit 官网 — Scroll-Driven Showcase & Interactive Engine
(() => {
  'use strict';

  const root = document.documentElement;
  const $ = (s, el = document) => el.querySelector(s);
  const $$ = (s, el = document) => [...el.querySelectorAll(s)];
  const clamp = (v, a = 0, b = 1) => Math.min(b, Math.max(a, v));
  const easeOut = (x) => 1 - Math.pow(1 - x, 3);
  const easeInOut = (x) => (x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2);
  const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const coarse = matchMedia('(pointer: coarse)').matches;

  const cornerRadius = () => (coarse ? Math.min(40, innerWidth * 0.09) : 18);
  root.style.setProperty('--r', cornerRadius() + 'px');

  /* ================= 1. 开场流光跑边动画 (EdgeGlow Intro) ================= */
  const GLOW = ['#38BDF8', '#1D9BF0', '#818CF8', '#F59E0B', '#FBBF24', '#34D399', '#38BDF8'];
  let intro = $('#intro');
  let canvas = $('#glow');
  let entered = root.classList.contains('entered');
  let stopIntro = () => {};

  function enter() {
    if (entered) return;
    entered = true;
    root.classList.add('entered');
    root.classList.remove('locked');
    window.dispatchEvent(new Event('paperkit:entered'));
  }

  function releaseIntro() {
    stopIntro();
    stopIntro = () => {};
    if (canvas) {
      canvas.width = canvas.height = 0;
      canvas.remove();
    }
    if (intro) intro.remove();
    intro = canvas = null;
  }

  function dropIntro() {
    root.classList.add('no-intro');
    enter();
    releaseIntro();
  }

  function runIntro() {
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('no 2d context');
    const statusEl = $('#intro-status');
    let W = 0, H = 0, dpr = 1, path = null, segs = [], total = 0;

    function layout() {
      dpr = Math.min(window.devicePixelRatio || 1, 2);
      W = innerWidth;
      H = innerHeight;
      canvas.width = Math.round(W * dpr);
      canvas.height = Math.round(H * dpr);
      const inset = 1.5;
      const r = Math.max(0, Math.min(cornerRadius() - inset, W / 2 - inset, H / 2 - inset));
      const l = inset, t = inset, rt = W - inset, b = H - inset;
      segs = [
        ['L', W / 2, t, rt - r, t],
        ['A', rt - r, t + r, r, -Math.PI / 2, 0],
        ['L', rt, t + r, rt, b - r],
        ['A', rt - r, b - r, r, 0, Math.PI / 2],
        ['L', rt - r, b, l + r, b],
        ['A', l + r, b - r, r, Math.PI / 2, Math.PI],
        ['L', l, b - r, l, t + r],
        ['A', l + r, t + r, r, Math.PI, Math.PI * 1.5],
        ['L', l + r, t, W / 2, t],
      ].map((s) => {
        const len = s[0] === 'L' ? Math.hypot(s[3] - s[1], s[4] - s[2]) : s[3] * (s[5] - s[4]);
        return { s, len };
      });
      total = segs.reduce((a, x) => a + x.len, 0);
      path = new Path2D();
      path.moveTo(W / 2, t);
      for (const { s } of segs) {
        if (s[0] === 'L') path.lineTo(s[3], s[4]);
        else if (s[3] > 0) path.arc(s[1], s[2], s[3], s[4], s[5]);
      }
    }

    function pointAt(d) {
      for (const { s, len } of segs) {
        if (d <= len || s === segs[segs.length - 1].s) {
          const f = len ? clamp(d / len) : 0;
          if (s[0] === 'L') return [s[1] + (s[3] - s[1]) * f, s[2] + (s[4] - s[2]) * f];
          const a = s[4] + (s[5] - s[4]) * f;
          return [s[1] + Math.cos(a) * s[3], s[2] + Math.sin(a) * s[3]];
        }
        d -= len;
      }
      return [W / 2, 1.5];
    }

    function gradient(angle) {
      let g;
      if (ctx.createConicGradient) {
        g = ctx.createConicGradient(angle, W / 2, H / 2);
      } else {
        g = ctx.createLinearGradient(0, 0, W, H);
      }
      GLOW.forEach((c, i) => g.addColorStop(i / (GLOW.length - 1), c));
      return g;
    }

    function draw(p, alpha, clock) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, W, H);
      if (alpha <= 0 || p <= 0) return;
      const end = total * p;
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle = gradient((clock * 45 * Math.PI) / 180);
      ctx.setLineDash(p >= 1 ? [] : [end, total + 60]);
      for (const [w, a] of [[28, 0.16], [11, 0.42], [3, 1]]) {
        ctx.globalAlpha = alpha * a;
        ctx.lineWidth = w;
        ctx.stroke(path);
      }
      if (p < 1) {
        const [x, y] = pointAt(end);
        ctx.fillStyle = '#fff';
        ctx.globalAlpha = alpha * 0.24;
        ctx.beginPath();
        ctx.arc(x, y, 13, 0, Math.PI * 2);
        ctx.fill();
        ctx.globalAlpha = alpha * 0.92;
        ctx.beginPath();
        ctx.arc(x, y, 3, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.globalAlpha = 1;
    }

    let quick = false;
    try {
      quick = sessionStorage.getItem('paperkit-intro') === '1';
      sessionStorage.setItem('paperkit-intro', '1');
    } catch (_) {}
    const k = quick ? 0.45 : 1;
    const stages = [
      { at: 0, p: 0.5, text: '正在准备 X 长文排版引擎…' },
      { at: 580 * k, p: 1, text: '工作台已就绪' },
    ];

    let target = stages[0].p, shown = 0, clock = 0;
    let alpha = 0, last = -1, start = -1, finishedAt = -1, stageIdx = 0, skipped = false;

    function setStatus(text) {
      if (!statusEl || statusEl.textContent === text) return;
      statusEl.classList.add('swap');
      setTimeout(() => {
        statusEl.textContent = text;
        statusEl.classList.remove('swap');
      }, 100);
    }

    function skip() {
      if (skipped) return;
      skipped = true;
      stageIdx = stages.length - 1;
      target = 1;
      setStatus(stages[stageIdx].text);
    }

    const unlisten = () => {
      if (intro) intro.removeEventListener('click', skip);
      removeEventListener('keydown', skip);
      removeEventListener('wheel', skip);
      removeEventListener('touchstart', skip);
    };
    let raf = 0;
    stopIntro = () => {
      cancelAnimationFrame(raf);
      unlisten();
      removeEventListener('resize', layout);
    };

    layout();
    addEventListener('resize', layout);
    intro.addEventListener('click', skip);
    addEventListener('keydown', skip, { once: true });
    addEventListener('wheel', skip, { once: true, passive: true });
    addEventListener('touchstart', skip, { once: true, passive: true });

    function frame(now) {
      try {
        if (root.classList.contains('no-intro')) {
          dropIntro();
          return;
        }
        if (start < 0) start = now;
        const dt = last < 0 ? 0 : Math.min(0.1, (now - last) / 1000);
        last = now;
        const elapsed = now - start;

        while (!skipped && stageIdx < stages.length - 1 && elapsed >= stages[stageIdx + 1].at) {
          stageIdx++;
          target = stages[stageIdx].p;
          setStatus(stages[stageIdx].text);
        }

        clock += dt;
        if (finishedAt < 0) {
          alpha = Math.min(1, alpha + dt / 0.14);
          const rate = target >= 1 ? 7.5 : 2.2;
          shown = Math.max(shown, shown + (target - shown) * (1 - Math.exp(-rate * dt)));
          if (target >= 1 && shown > 0.994) {
            shown = 1;
            finishedAt = now;
            unlisten();
            intro.classList.add('reveal');
            enter();
          }
        } else {
          const t = now - finishedAt - 110;
          alpha = t <= 0 ? 1 : 1 - easeOut(clamp(t / 420));
        }

        draw(shown, alpha, clock);
        if (finishedAt >= 0 && alpha <= 0) {
          releaseIntro();
          return;
        }
        raf = requestAnimationFrame(frame);
      } catch (_) {
        dropIntro();
      }
    }
    raf = requestAnimationFrame(frame);
  }

  if (!entered && intro && canvas && canvas.getContext) {
    if (!location.hash) {
      if ('scrollRestoration' in history) history.scrollRestoration = 'manual';
      scrollTo(0, 0);
    }
    try {
      runIntro();
    } catch (_) {
      dropIntro();
    }
  } else {
    dropIntro();
  }

  /* ================= 2. 首屏驻留缩放舞台 + 封面视差仰角动效 ================= */
  const stageEl = $('#top');
  const sticky = $('.stage-sticky');
  const device = $('#device');
  const caption = $('#stage-caption');
  const cue = $('.scroll-cue svg');
  const nav = $('#localnav');
  const coverFrame = $('#cover-frame');
  const storySteps = $$('.story-step');
  const storyScenes = $$('.ss-scene');
  const mobileStepBtns = $$('[data-step-btn]');
  const storyUrl = $('#story-url');

  let scale = 1;
  let ticking = false;
  let navShown = null;

  function showNav(on) {
    if (!nav || on === navShown) return;
    navShown = on;
    nav.classList.toggle('show', on);
    nav.inert = !on;
  }

  const TARGET_RATIO = 16 / 10;
  function targetDeviceSize(w, h) {
    if (h / w >= 1.45) return [w, h];
    return w / h > TARGET_RATIO ? [h * TARGET_RATIO, h] : [w, w / TARGET_RATIO];
  }

  const STORY_URLS = [
    'x.com/compose/articles · 步骤 1：打开编辑页',
    'x.com/compose/articles/edit · 步骤 2：导入文稿与配图',
    'x.com/compose/articles/edit · 步骤 3：封面与大纲巡检',
  ];

  function setActiveStoryStep(idx) {
    storySteps.forEach((el, i) => el.classList.toggle('active', i === idx));
    storyScenes.forEach((el, i) => el.classList.toggle('active', i === idx));
    mobileStepBtns.forEach((btn, i) => btn.classList.toggle('on', i === idx));
    if (storyUrl && STORY_URLS[idx]) storyUrl.textContent = STORY_URLS[idx];
  }

  function onFrameScroll() {
    ticking = false;
    const y = scrollY;
    const vh = innerHeight;

    // A) 首屏全屏收缩回金属显示器外框
    if (stageEl && sticky && device) {
      const range = Math.max(1, stageEl.offsetHeight - vh);
      if (reduced) {
        showNav(y > vh * 0.65);
      } else {
        const p = clamp(y / (range * 0.78));
        const e = easeInOut(p);
        const sw = sticky.clientWidth;
        const sh = sticky.clientHeight;
        const [fw, fh] = targetDeviceSize(sw, sh);
        const isTall = fw === sw && fh === sh;

        device.style.width = isTall ? '' : `${(100 + ((fw / sw) * 100 - 100) * e).toFixed(3)}%`;
        device.style.height = isTall ? '' : `${(100 + ((fh / sh) * 100 - 100) * e).toFixed(3)}%`;
        const endScale = isTall ? 0.76 : 0.72;
        scale = 1 - (1 - endScale) * e;
        device.style.transform = `translate3d(0, ${(-e * vh * 0.046).toFixed(2)}px, 0) scale(${scale.toFixed(4)})`;

        if (caption) {
          const c = clamp((p - 0.58) / 0.3);
          caption.style.opacity = c.toFixed(3);
          caption.style.transform = `translateY(${((1 - c) * 18).toFixed(1)}px)`;
        }
        if (cue) cue.style.opacity = (1 - clamp(p * 9)).toFixed(3);
        showNav(sw <= 720 ? y > range * 0.85 : p > 0.52 || y > range);
      }
    }

    // B) 5:2 概览封面画框随滚动仰角展开 (3D Tilt-Up)
    if (coverFrame && !reduced) {
      const rect = coverFrame.getBoundingClientRect();
      const progress = clamp((vh - rect.top) / (vh * 0.82));
      const ep = easeOut(progress);
      const deg = (1 - ep) * 15;
      const sc = 0.9 + 0.1 * ep;
      coverFrame.style.transform = `rotateX(${deg.toFixed(2)}deg) scale(${sc.toFixed(4)})`;
    }

    // C) 三步上手 Scrollytelling：根据滚动位置切换右侧固定演示大屏
    if (storySteps.length && storyScenes.length && innerWidth > 920) {
      let activeIdx = 0;
      let bestDist = Infinity;
      const mid = vh * 0.48;
      storySteps.forEach((stepEl, idx) => {
        const r = stepEl.getBoundingClientRect();
        const center = (r.top + r.bottom) / 2;
        const dist = Math.abs(center - mid);
        if (dist < bestDist) {
          bestDist = dist;
          activeIdx = idx;
        }
      });
      setActiveStoryStep(activeIdx);
    }
  }

  const requestScrollTick = () => {
    if (!ticking) {
      ticking = true;
      requestAnimationFrame(onFrameScroll);
    }
  };
  addEventListener('scroll', requestScrollTick, { passive: true });
  addEventListener('resize', () => {
    root.style.setProperty('--r', cornerRadius() + 'px');
    requestScrollTick();
  });
  addEventListener('paperkit:entered', requestScrollTick);
  onFrameScroll();

  /* ================= 3. 首屏工作台时钟 & 可自由拖拽桌面小窗 ================= */
  const clockEl = $('#clock');
  const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];
  function tickClock() {
    if (!clockEl) return;
    const d = new Date();
    const hm = `${d.getHours()}:${String(d.getMinutes()).padStart(2, '0')}`;
    clockEl.textContent = innerWidth < 720 ? hm : `${d.getMonth() + 1}月${d.getDate()}日 ${WEEK[d.getDay()]} ${hm}`;
  }
  tickClock();
  setInterval(tickClock, 15000);

  if (!coarse) {
    let z = 10;
    for (const el of $$('[data-drag]')) {
      let sx = 0, sy = 0, ox = 0, oy = 0, dx = 0, dy = 0, dragging = false;
      el.addEventListener('pointerdown', (ev) => {
        if (ev.button !== 0) return;
        dragging = true;
        sx = ev.clientX;
        sy = ev.clientY;
        ox = dx;
        oy = dy;
        el.style.zIndex = ++z;
        el.setPointerCapture(ev.pointerId);
      });
      el.addEventListener('pointermove', (ev) => {
        if (!dragging) return;
        const mx = (ev.clientX - sx) / scale;
        const my = (ev.clientY - sy) / scale;
        dx = ox + mx;
        dy = oy + my;
        el.style.translate = `${dx.toFixed(1)}px ${dy.toFixed(1)}px`;
      });
      const stop = () => { dragging = false; };
      el.addEventListener('pointerup', stop);
      el.addEventListener('pointercancel', stop);
      el.addEventListener('dragstart', (ev) => ev.preventDefault());
    }
  }

  /* ================= 4. 巨幕左右滑动前后对比 (Aerial-style Wipe Slider) ================= */
  const compare = $('#compare');
  const replayBtn = $('#replay-compare');
  if (compare) {
    let pct = 0;
    let wipeRaf = 0;

    const setWipe = (val) => {
      pct = clamp(val, 0, 100);
      compare.style.setProperty('--x', `${pct.toFixed(2)}%`);
      compare.setAttribute('aria-valuenow', String(Math.round(pct)));
      if (pct <= 0.05) compare.dataset.edge = 'start';
      else if (pct >= 99.95) compare.dataset.edge = 'end';
      else delete compare.dataset.edge;
    };

    const animateWipeTo = (targetVal, duration = 180) => {
      cancelAnimationFrame(wipeRaf);
      const fromVal = pct;
      const delta = targetVal - fromVal;
      if (Math.abs(delta) < 0.05 || reduced) {
        setWipe(targetVal);
        return;
      }
      const t0 = performance.now();
      const step = (now) => {
        const k = clamp((now - t0) / duration);
        setWipe(fromVal + delta * easeOut(k));
        if (k < 1) wipeRaf = requestAnimationFrame(step);
      };
      wipeRaf = requestAnimationFrame(step);
    };

    const playWipeDemo = () => {
      cancelAnimationFrame(wipeRaf);
      if (reduced) {
        setWipe(76);
        return;
      }
      const startVal = 0;
      const endVal = 76;
      setWipe(startVal);
      const t0 = performance.now();
      const step = (now) => {
        const k = clamp((now - t0) / 1350);
        setWipe(startVal + (endVal - startVal) * easeInOut(k));
        if (k < 1) wipeRaf = requestAnimationFrame(step);
      };
      wipeRaf = requestAnimationFrame(step);
    };

    const pointerToPct = (clientX) => {
      const r = compare.getBoundingClientRect();
      return ((clientX - r.left) / Math.max(1, r.width)) * 100;
    };

    let scrubbing = false;
    compare.addEventListener('pointermove', (ev) => {
      if (ev.pointerType === 'mouse' || scrubbing) {
        cancelAnimationFrame(wipeRaf);
        setWipe(pointerToPct(ev.clientX));
      }
    });
    compare.addEventListener('pointerleave', (ev) => {
      if (ev.pointerType !== 'mouse' || scrubbing) return;
      const r = compare.getBoundingClientRect();
      // 仅当鼠标真正移出画框左/右外边界时，才平滑补完最后一点行程，在画框内部绝不突兀吸附
      if (ev.clientX <= r.left + 1) animateWipeTo(0, 160);
      else if (ev.clientX >= r.right - 1) animateWipeTo(100, 160);
    });
    compare.addEventListener('pointerdown', (ev) => {
      scrubbing = true;
      cancelAnimationFrame(wipeRaf);
      setWipe(pointerToPct(ev.clientX));
      compare.setPointerCapture(ev.pointerId);
    });
    const endScrub = () => { scrubbing = false; };
    compare.addEventListener('pointerup', endScrub);
    compare.addEventListener('pointercancel', endScrub);

    compare.addEventListener('keydown', (ev) => {
      if (ev.key === 'ArrowLeft') { ev.preventDefault(); animateWipeTo(clamp(pct - 8, 0, 100), 140); }
      if (ev.key === 'ArrowRight') { ev.preventDefault(); animateWipeTo(clamp(pct + 8, 0, 100), 140); }
    });

    if (replayBtn) replayBtn.addEventListener('click', playWipeDemo);

    if ('IntersectionObserver' in window) {
      const io = new IntersectionObserver(([en]) => {
        if (en.isIntersecting) {
          playWipeDemo();
          io.disconnect();
        }
      }, { threshold: 0.35 });
      io.observe(compare);
    } else {
      setWipe(74);
    }
  }

  /* ================= 5. 5:2 概览封面主题切换 + 自动轮播演示 ================= */
  const coverCanvas = $('#cover-canvas');
  const coverNote = $('#cover-note');
  const themeBtns = $$('[data-cover-opt]');
  if (coverCanvas && themeBtns.length) {
    const THEMES = {
      midnight: '极夜黑金：深邃蓝黑底色配琥珀金导览条，适合科技、AI 与深度商业复盘。',
      ocean: '深空蓝紫：流光靛紫渐变，极具现代数字杂志感，在深浅色时间流中都格外醒目。',
      paper: '极简白昼：纯净纸张质感配克制排版，适合人文随笔、读书笔记与方法论长文。',
    };
    const keys = Object.keys(THEMES);
    let idx = 0;
    let timer = 0;
    let userPicked = false;

    const applyTheme = (name) => {
      coverCanvas.dataset.theme = name;
      themeBtns.forEach((b) => b.setAttribute('aria-pressed', String(b.dataset.coverOpt === name)));
      if (coverNote && THEMES[name]) coverNote.textContent = THEMES[name];
    };

    themeBtns.forEach((btn) => {
      btn.addEventListener('click', () => {
        userPicked = true;
        clearInterval(timer);
        applyTheme(btn.dataset.coverOpt);
      });
    });

    if (!reduced && 'IntersectionObserver' in window) {
      new IntersectionObserver(([en]) => {
        clearInterval(timer);
        if (en.isIntersecting && !userPicked) {
          timer = setInterval(() => {
            idx = (idx + 1) % keys.length;
            applyTheme(keys[idx]);
          }, 2600);
        }
      }, { threshold: 0.4 }).observe(coverCanvas);
    }
  }

  /* ================= 6. 第三步演示：展开浮窗 <-> 44px 圆形悬浮球互切 ================= */
  const sc3Dock = $('#sc3-dock');
  const sc3Orb = $('#sc3-orb');
  const sc3Collapse = $('#sc3-collapse');
  if (sc3Dock && sc3Orb && sc3Collapse) {
    sc3Collapse.addEventListener('click', () => {
      sc3Dock.style.display = 'none';
      sc3Orb.style.display = 'block';
    });
    sc3Orb.addEventListener('click', () => {
      sc3Orb.style.display = 'none';
      sc3Dock.style.display = 'block';
    });
  }

  // 移动端点击顶部步骤切换条或下方步骤卡片均可切换演示画面
  mobileStepBtns.forEach((btn) => {
    btn.addEventListener('click', () => {
      setActiveStoryStep(Number(btn.dataset.stepBtn) || 0);
    });
  });

  storySteps.forEach((el, idx) => {
    el.addEventListener('click', () => {
      setActiveStoryStep(idx);
    });
  });

  /* ================= 7. 阶梯式滚动渐显 (.reveal) ================= */
  const groups = ['.pillars', '.nv', '.checks', '.faq', '.dl-steps'];
  for (const g of groups) {
    for (const parent of $$(g)) {
      $$(':scope > .reveal', parent).forEach((el, i) => {
        el.style.transitionDelay = `${Math.min(i, 6) * 70}ms`;
      });
    }
  }

  if ('IntersectionObserver' in window && !reduced) {
    const io = new IntersectionObserver((entries) => {
      for (const en of entries) {
        if (en.isIntersecting) {
          en.target.classList.add('in');
          io.unobserve(en.target);
        }
      }
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });
    $$('.reveal').forEach((el) => io.observe(el));
  } else {
    $$('.reveal').forEach((el) => el.classList.add('in'));
  }

  root.classList.add('ready');
})();
