'use strict';

(() => {
  const MANIFEST_URL = './assets/issues.json';
  const $ = (sel, root = document) => root.querySelector(sel);

  // 图片改由 jsDelivr 免费 CDN 从本仓库分发(大陆访问比直连 GitHub 快)。
  // 图片 URL 自带内容哈希(?v=),新内容即新网址,发布后无需清缓存;
  // 清单/脚本仍走本站,保证更新即时生效。本地预览时自动退回本机相对路径。
  const CDN_ORIGIN = 'https://cdn.jsdelivr.net/gh/CaryWang1234/YY-WeeklyLetter@main/';
  const isLocalPreview = location.protocol === 'file:' ||
    /^(localhost|127\.0\.0\.1|0\.0\.0\.0|\[::1\])$/i.test(location.hostname);

  const assetOf = (p) => {
    if (!p || /^https?:\/\//i.test(p) || isLocalPreview) return p;
    return CDN_ORIGIN + p.replace(/^\.\//, '');
  };

  // CDN 加载失败时回退到本站同源地址重试一次,避免 CDN 故障导致图片空白
  const fallbackToLocal = (img, localSrc) => {
    img.addEventListener('error', function onErr() {
      if (img.src.indexOf(CDN_ORIGIN) === 0) {
        img.removeEventListener('error', onErr);
        img.src = localSrc;
      }
    });
  };

  const viewHome = $('#view-home');
  const viewIssue = $('#view-issue');
  const issueGrid = $('#issue-grid');
  const mastCount = $('#mast-count');
  const footerNote = $('#footer-note');

  const issueTitle = $('#issue-title');
  const issueSub = $('#issue-sub');
  const readerIntro = $('#reader-intro');
  const readerPages = $('#reader-pages');
  const issueNav = $('#issue-nav');
  const prevIssueBtn = $('#prev-issue-btn');
  const nextIssueBtn = $('#next-issue-btn');
  const archiveTools = $('#archive-tools');
  const yearChipsEl = $('#year-chips');
  const monthChipsEl = $('#month-chips');
  const filterQ = $('#filter-q');
  const filterClear = $('#filter-clear');

  let data = null;       // 清单原文
  let issues = [];       // 按 年→月→当月期号 升序
  let currentIdx = -1;   // 阅读中第几期
  const filter = { year: null, month: null, q: '' };  // 归档筛选:年 / 月 / 关键词

  const pad2 = (n) => String(n).padStart(2, '0');
  // 期号含义:年-月-当月第 n 期(如 2026-09-01 = 2026年9月第1期)
  const periodOf = (issue) =>
    issue.year ? `${issue.year}年${issue.month}月 · 第 ${issue.issue} 期` : '期号未知';
  const monthOf = (issue) =>
    issue.year ? `${issue.year} 年 ${issue.month} 月` : '';
  const issueKey = (issue) =>
    issue.year ? `${issue.year}-${pad2(issue.month)}-${pad2(issue.issue)}` : '';

  const esc = (s) =>
    String(s).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));

  /* ---------- 归档筛选 ---------- */
  const distinctYears = () =>
    [...new Set(issues.filter((i) => i.year).map((i) => i.year))].sort((a, b) => b - a);
  const distinctMonths = (year) =>
    [...new Set(issues.filter((i) => i.year === year && i.month).map((i) => i.month))].sort((a, b) => b - a);

  // 供关键词匹配的检索文本:期名 / id / 年份 / 月份 / 当月期号
  const haystackOf = (issue) => {
    const bits = [issue.name, issue.id || ''];
    if (issue.year) {
      bits.push(
        String(issue.year), String(issue.year).slice(2),
        `${issue.month}月`, `第${issue.issue}期`, String(issue.issue),
      );
    }
    return bits.join(' ').toLowerCase();
  };

  const matchesFilter = (issue) => {
    if (filter.year && issue.year !== filter.year) return false;
    if (filter.month && issue.month !== filter.month) return false;
    const q = filter.q.trim().toLowerCase();
    return !q || haystackOf(issue).includes(q);
  };

  function resetFilters() {
    filter.year = null;
    filter.month = null;
    filter.q = '';
    filterQ.value = '';
    renderHome();
  }

  function renderChips() {
    const mkChip = (container, label, active, onClick) => {
      const b = document.createElement('button');
      b.type = 'button';
      b.className = 'chip' + (active ? ' active' : '');
      b.textContent = label;
      b.addEventListener('click', onClick);
      container.appendChild(b);
    };

    yearChipsEl.textContent = '';
    mkChip(yearChipsEl, '全部年份', !filter.year, () => {
      filter.year = null;
      filter.month = null;
      renderHome();
    });
    distinctYears().forEach((y) => {
      mkChip(yearChipsEl, `${y} 年`, filter.year === y, () => {
        filter.year = y;
        filter.month = null;
        renderHome();
      });
    });

    const months = filter.year ? distinctMonths(filter.year) : [];
    monthChipsEl.hidden = months.length === 0;
    if (months.length > 0) {
      monthChipsEl.textContent = '';
      mkChip(monthChipsEl, '全部月份', !filter.month, () => {
        filter.month = null;
        renderHome();
      });
      months.forEach((m) => {
        mkChip(monthChipsEl, `${m} 月`, filter.month === m, () => {
          filter.month = m;
          renderHome();
        });
      });
    }

    filterClear.hidden = !(filter.year || filter.month || filter.q.trim());
  }

  /* ---------- 路由 ---------- */
  const parseHash = () => {
    const h = location.hash.replace(/^#\/?/, '');
    if (!h) return { view: 'home' };
    if (h.startsWith('issue/')) return { view: 'issue', id: decodeURIComponent(h.slice(6)) };
    return { view: 'home' };
  };

  function navigate() {
    const route = parseHash();
    if (route.view === 'issue') showIssue(route.id, { push: false });
    else showHome();
  }

  /* ---------- 主页 ---------- */
  function showHome() {
    currentIdx = -1;
    document.title = data ? `${data.siteTitle} · 往期存档` : '耀阳周报 · 往期存档';
    viewIssue.classList.remove('active');
    viewHome.classList.add('active');
    renderHome();
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function renderHome() {
    if (!data) return;
    const total = issues.length;
    const pageCount = issues.reduce((n, i) => n + i.pages.length, 0);
    archiveTools.hidden = total === 0;
    renderChips();

    const visible = issues.filter(matchesFilter);
    const label = [
      filter.year ? `${filter.year}年` : '',
      filter.month ? `${filter.month}月` : '',
      filter.q.trim() ? `含「${filter.q.trim()}」` : '',
    ].join('').trim();

    if (!label) {
      mastCount.textContent = `共 ${total} 期 · ${pageCount} 页,最新在前`;
    } else {
      mastCount.textContent = visible.length > 0
        ? `筛选 ${label} · ${visible.length} 期`
        : `筛选 ${label} · 无结果`;
    }
    footerNote.textContent = '把新一期的文件夹放进 reports/ 并运行 node tools/scan.js,即可自动收录。';

    // 最新在前
    const order = [...visible].reverse();
    issueGrid.textContent = '';

    if (order.length === 0) {
      const li = document.createElement('li');
      li.className = 'issue-error';
      const p = document.createElement('p');
      p.textContent = total === 0
        ? '还没有收录任何一期,添加后会自动显示。'
        : (filter.q.trim() ? `没有匹配「${filter.q.trim()}」的期次。` : '该时间段还没有收录期次。');
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = 'issue-error-btn';
      btn.textContent = '清除筛选';
      btn.addEventListener('click', resetFilters);
      li.appendChild(p);
      li.appendChild(btn);
      issueGrid.appendChild(li);
      return;
    }

    order.forEach((issue, cardIdx) => {
      const li = document.createElement('li');
      li.className = 'issue-item';

      const a = document.createElement('a');
      a.className = 'issue-card';
      a.href = `#/issue/${encodeURIComponent(issue.id)}`;

      // 兼容旧清单(cover 为字符串)与新清单(cover 为 {src,view,thumb} 对象)
      const coverSrc = !issue.cover ? null
        : (typeof issue.cover === 'string' ? issue.cover
          : (issue.cover.thumb || issue.cover.view || issue.cover.src));
      if (coverSrc) {
        const img = document.createElement('img');
        img.className = 'card-cover';
        img.loading = 'lazy';
        img.decoding = 'async';
        img.alt = `${issue.name} 封面`;
        img.width = 420;
        img.height = 747;
        img.src = assetOf(coverSrc);
        fallbackToLocal(img, coverSrc);
        a.appendChild(img);
      }

      const tape = document.createElement('i');
      tape.className = 'tape';
      tape.setAttribute('aria-hidden', 'true');
      a.appendChild(tape);

      const meta = document.createElement('span');
      meta.className = 'card-meta';
      meta.innerHTML =
        `<span class="card-ord">${esc(issue.issue ? `${issue.month}月 · 第${issue.issue}期` : '期号未知')}</span>` +
        `<span class="card-name">${esc(issue.name)}</span>` +
        (monthOf(issue) ? `<span class="card-date">${esc(monthOf(issue))}</span>` : '');
      a.appendChild(meta);

      li.appendChild(a);
      issueGrid.appendChild(li);
      // 交错入场 + 错落的“手贴”倾斜
      li.style.setProperty('--i', String(Math.min(cardIdx, 12)));
      li.style.setProperty('--tilt', cardIdx % 2 ? '-0.8deg' : '0.8deg');
    });
  }

  /* ---------- 阅读页 ---------- */
  function showIssue(id, { push = true } = {}) {
    if (!data) return;
    const idx = issues.findIndex((i) => i.id === id);
    if (idx === -1) { showHome(); return; }

    if (push && location.hash !== `#/issue/${encodeURIComponent(id)}`) {
      location.hash = `#/issue/${encodeURIComponent(id)}`;
    }

    currentIdx = idx;
    const issue = issues[idx];
    document.title = `${issue.name} · ${data.siteTitle}`;

    viewHome.classList.remove('active');
    viewIssue.classList.add('active');

    issueTitle.textContent = issue.name;
    issueSub.textContent = `${periodOf(issue)} · 共 ${issue.pages.length} 张,向下翻阅`;

    // 顶部导读
    readerIntro.textContent = '';
    const intro = document.createElement('p');
    intro.className = 'reader-hint';
    intro.textContent = '↓ 向下滑动,逐页阅读本期周报';
    readerIntro.appendChild(intro);

    // 页面
    readerPages.textContent = '';
    issue.pages.forEach((page, pi) => {
      const src = page.src || page;
      const view = page.view || src;
      const fig = document.createElement('figure');
      fig.className = 'page';

      const img = document.createElement('img');
      img.loading = pi === 0 ? 'eager' : 'lazy';
      img.decoding = 'async';
      img.alt = `${issue.name} 第 ${pi + 1} 页 / 共 ${issue.pages.length} 页`;
      img.width = 540;
      img.height = 960;
      img.src = assetOf(view);
      fallbackToLocal(img, view);
      fig.appendChild(img);

      if (src && src !== view) {
        const orig = document.createElement('a');
        orig.className = 'page-original';
        orig.href = src;
        orig.target = '_blank';
        orig.rel = 'noopener';
        orig.textContent = '查看原图';
        fig.appendChild(orig);
      }
      readerPages.appendChild(fig);
    });

    renderIssueNav(idx);
    window.scrollTo({ top: 0, behavior: 'auto' });
  }

  function renderIssueNav(idx) {
    const issue = issues[idx];
    issueNav.textContent = '';

    const prev = issues[idx - 1];
    const next = issues[idx + 1];

    if (!prev && !next) {
      const note = document.createElement('p');
      note.className = 'issue-nav-solo';
      note.textContent = '这是目前唯一的一期,新一期发布后会自动出现在这里。';
      issueNav.appendChild(note);
      prevIssueBtn.disabled = true;
      nextIssueBtn.disabled = true;
      return;
    }

    const mkBtn = (label, dir, target) => {
      const b = document.createElement('a');
      b.className = `issue-nav-btn ${dir}`;
      b.href = target ? `#/issue/${encodeURIComponent(target.id)}` : '#/';
      b.setAttribute('aria-label', target ? `${label} ${target.name}` : '');
      b.innerHTML =
        `<span class="issue-nav-arrow">${dir === 'prev' ? '‹' : '›'}</span>` +
        `<span class="issue-nav-body">` +
        `<span class="issue-nav-label">${esc(label)}</span>` +
        `<span class="issue-nav-name">${target ? esc(target.name) : '—'}</span>` +
        `</span>`;
      return b;
    };

    const wrap = document.createElement('div');
    wrap.className = 'issue-nav-row';

    const prevLink = mkBtn('上一期', 'prev', prev);
    const nextLink = mkBtn('下一期', 'next', next);
    if (!prev) prevLink.classList.add('is-empty');
    if (!next) nextLink.classList.add('is-empty');
    wrap.appendChild(prevLink);
    wrap.appendChild(nextLink);
    issueNav.appendChild(wrap);

    prevIssueBtn.disabled = !prev;
    nextIssueBtn.disabled = !next;
    prevIssueBtn.title = prev ? `上一期:${prev.name}` : '已经是最早一期';
    nextIssueBtn.title = next ? `下一期:${next.name}` : '已经是最新一期';
  }

  /* ---------- 新年倒数 ---------- */
  function renderCountdown() {
    const wrap = $('#countdown');
    const kicker = $('#cd-kicker');
    const daysEl = $('#cd-days');
    const cap = $('#cd-cap');
    const fillEl = $('#cd-fill');
    const noteEl = $('#cd-note');
    if (!wrap || !daysEl) return;

    const now = new Date();
    const year = now.getFullYear();
    const target = new Date(year + 1, 0, 1, 0, 0, 0);
    const msLeft = target - now;
    if (msLeft <= 0) { wrap.hidden = true; return; }

    const days = Math.ceil(msLeft / 86400000);
    const yearStart = new Date(year, 0, 1, 0, 0, 0);
    const pct = Math.min(100, Math.max(0, ((now - yearStart) / (target - yearStart)) * 100));

    kicker.textContent = `${year} 倒数`;
    daysEl.textContent = String(days);
    cap.textContent = `距离 ${year + 1} 年元旦`;
    fillEl.style.width = `${pct.toFixed(1)}%`;
    noteEl.textContent = `${year} 已走过 ${Math.floor(pct)}%`;
    wrap.hidden = false;
  }

  /* ---------- 交互 ---------- */
  function wireEvents() {
    prevIssueBtn.addEventListener('click', () => {
      if (currentIdx > 0) location.hash = `#/issue/${encodeURIComponent(issues[currentIdx - 1].id)}`;
    });
    nextIssueBtn.addEventListener('click', () => {
      if (currentIdx > -1 && currentIdx < issues.length - 1) {
        location.hash = `#/issue/${encodeURIComponent(issues[currentIdx + 1].id)}`;
      }
    });

    filterQ.addEventListener('input', () => {
      filter.q = filterQ.value;
      renderHome();
    });
    filterClear.addEventListener('click', resetFilters);

    window.addEventListener('hashchange', navigate);

    document.addEventListener('keydown', (e) => {
      const inIssue = viewIssue.classList.contains('active') && currentIdx > -1;
      if (!inIssue) return;
      if (e.key === 'ArrowLeft' && currentIdx > 0) {
        location.hash = `#/issue/${encodeURIComponent(issues[currentIdx - 1].id)}`;
      } else if (e.key === 'ArrowRight' && currentIdx < issues.length - 1) {
        location.hash = `#/issue/${encodeURIComponent(issues[currentIdx + 1].id)}`;
      } else if (e.key === 'Escape') {
        location.hash = '#/';
      }
    });
  }

  /* ---------- 启动 ---------- */
  function boot() {
    wireEvents();
    renderCountdown();
    fetch(MANIFEST_URL, { cache: 'no-cache' })
      .then((res) => {
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        return res.json();
      })
      .then((json) => {
        data = json;
        // 按期号升序:年→月→当月期号;无法解析的排在末尾
        issues = (json.issues || [])
          .slice()
          .sort((a, b) => {
            const ka = issueKey(a);
            const kb = issueKey(b);
            if (ka && kb) return ka < kb ? -1 : 1;
            if (ka) return -1;
            if (kb) return 1;
            return 0;
          });
        if (issues.length === 0) {
          issueGrid.textContent = '';
          mastCount.textContent = '还没有收录任何一期,添加后会自动显示。';
        }
        navigate();
      })
      .catch(() => {
        mastCount.textContent = '清单加载失败。';
        footerNote.textContent = '请确认 assets/issues.json 存在,并通过本地 http 服务或 GitHub Pages 访问本站。';
        issueGrid.innerHTML = `<li class="issue-error">读取往期清单失败:assets/issues.json 无法访问。<br>本地预览请用 <code>python -m http.server</code> 后访问,而不是直接双击 HTML。</li>`;
      });
  }

  boot();
})();
