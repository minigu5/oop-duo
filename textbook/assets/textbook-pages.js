"use strict";
/* 교재 장 페이지의 쪽 넘기기. 본문(main.content)을 CSS 다단(column-fill:auto, 높이 = 화면)으로 흘려 보내고, 쪽 = 한 화면 폭만큼의 단 묶음이다.
   쪽을 넘기는 것은 content.scrollLeft 를 쪽 폭의 배수로 옮기는 일이라 DOM은 그대로다(절 요소·id·편집기 상태·IntersectionObserver 진도 측정이 그대로 동작).
   방향키 ← → (PageUp/PageDown·Home/End)로 넘기고, 글·코드를 쓰는 칸이나 팝업 안에서는 방향키를 건드리지 않는다(Esc로 칸에서 나옴).
   [스크롤로 보기] 버튼으로 이전 방식(html.tb-paged 해제)으로 돌아갈 수 있고 선택은 이 브라우저에 기억된다. */
(function () {
  const body = document.body, html = document.documentElement, content = document.querySelector("main.content");
  if (!body.classList.contains("chapter") || !content) return;
  const KEY = "dp-tb-paged", layout = document.querySelector(".layout");
  const on = () => html.classList.contains("tb-paged");
  const sections = Array.from(content.querySelectorAll("section[id]"));
  let step = 1, pages = 1, page = 0, anchor = null, bar, toggle;
  const EDIT = "input, textarea, select, [contenteditable=''], [contenteditable='true']";
  const el = (tag, cls, ...kids) => { const e = document.createElement(tag); if (cls) e.className = cls; kids.forEach(k => e.append(k)); return e; };

  function measure() {
    html.style.setProperty("--pg-h", content.clientHeight + "px");      // 코드 창 최대 높이(CSS)가 쓴다
    const gap = parseFloat(getComputedStyle(content).columnGap) || 0;
    step = Math.max(1, content.clientWidth + gap);
    pages = Math.max(1, Math.ceil((content.scrollWidth + gap - 4) / step));
  }
  /* 한 요소가 시작하는 쪽(여러 단에 걸쳐 쪼개져 있으면 첫 조각 기준) */
  function pageOf(node) {
    const r = node.getClientRects()[0]; if (!r) return page;
    return Math.max(0, Math.min(pages - 1, Math.floor((r.left - content.getBoundingClientRect().left + content.scrollLeft + 2) / step)));
  }
  function goTo(p) {
    if (!on()) return;
    page = Math.max(0, Math.min(pages - 1, p)); content.scrollLeft = page * step; refresh();
  }
  function refresh() {
    if (!bar) return;
    const cr = content.getBoundingClientRect();
    /* 지금 쪽에서 가장 많이 보이는 절 → 쪽 바의 이름과 왼쪽 목차 표시 */
    let best = null, area = 0;
    sections.forEach(s => { let a = 0; for (const r of s.getClientRects()) { const w = Math.min(r.right, cr.right) - Math.max(r.left, cr.left), h = Math.min(r.bottom, cr.bottom) - Math.max(r.top, cr.top); if (w > 0 && h > 0) a += w * h; } if (a > area) { area = a; best = s; } });
    cur = best;
    const h2 = best && best.querySelector("h2"); let label = "";
    if (h2) { const c = h2.cloneNode(true); c.querySelectorAll("button, .focus-q").forEach(n => n.remove()); label = c.textContent.trim(); }
    bar.querySelector(".pg-label").textContent = label || "장 머리";
    bar.querySelector(".pg-count").textContent = `${page + 1} / ${pages}쪽`;
    bar.querySelectorAll(".pg-dot").forEach((d, i) => d.setAttribute("aria-current", String(i === page)));
    const b = bar.querySelectorAll(".pg-btn"); b[0].disabled = page === 0; b[1].disabled = page === pages - 1;
    syncCode();
    document.querySelectorAll(".side-toc a").forEach(a => a.classList.toggle("cur", !!best && a.getAttribute("href") === "#" + best.id));
    const probe = document.elementFromPoint(cr.left + 12, cr.top + 40); anchor = probe && content.contains(probe) ? probe : anchor;
  }
  let cur = null;
  function buildBar() {
    bar = el("nav", "pgbar");
    bar.setAttribute("aria-label", "쪽 이동");
    const mk = (t, label, fn) => { const b = el("button", "pg-btn", t); b.type = "button"; b.title = b.ariaLabel = label; b.addEventListener("click", fn); return b; };
    const dots = el("div", "pg-dots"); dots.setAttribute("role", "group");
    bar.append(mk("‹", "이전 쪽 (←)", () => goTo(page - 1)), el("div", "pg-mid", el("span", "pg-label"), dots, el("span", "pg-count")), mk("›", "다음 쪽 (→)", () => goTo(page + 1)),
      el("span", "pg-hint", (() => { const k = el("span"); k.append(el("kbd", "", "←"), el("kbd", "", "→"), " 쪽 넘기기"); return k; })()));
    (layout || body).append(bar);
  }
  function rebuildDots() {
    const d = bar.querySelector(".pg-dots"); d.replaceChildren();
    if (pages > 24) return;
    for (let i = 0; i < pages; i++) { const b = el("button", "pg-dot"); b.type = "button"; b.setAttribute("aria-label", `${i + 1}쪽`); b.addEventListener("click", () => goTo(i)); d.append(b); }
  }
  /* 쪽 수·폭이 바뀌었을 수 있을 때(창 크기·글꼴·편집기·상세 펼침) 다시 재고, 보던 자리를 지킨다. */
  let lastSW = -1, lastCW = -1, lastCH = -1;
  function relayout(force) {
    if (!on()) return;
    if (!force && content.scrollWidth === lastSW && content.clientWidth === lastCW && content.clientHeight === lastCH) return;
    lastSW = content.scrollWidth; lastCW = content.clientWidth; lastCH = content.clientHeight;
    const had = pages;
    measure();
    const a = document.activeElement && content.contains(document.activeElement) && document.activeElement.matches(EDIT) ? document.activeElement : anchor;   // 입력 중인 칸이 있으면 그 칸을 따라간다
    const p = a && a.isConnected ? pageOf(a) : page;
    if (pages !== had || !bar.querySelector(".pg-dot") && pages <= 24) rebuildDots();
    goTo(p);
  }
  function setPaged(v) {
    const a = anchor; html.classList.toggle("tb-paged", v); applyMode(); toggle.classList.toggle("on", true);
    toggle.textContent = v ? "스크롤로 보기" : "쪽으로 보기";
    try { localStorage.setItem(KEY, v ? "1" : "0"); } catch (e) {}
    if (v) { lastSW = -1; setTimeout(() => { relayout(true); if (a && a.isConnected) goTo(pageOf(a)); }, 30); }
    else { content.scrollLeft = 0; if (a && a.isConnected) a.scrollIntoView({ block: "start" }); }
  }
  function toHash() {
    const id = decodeURIComponent(location.hash.slice(1)), t = id && document.getElementById(id);
    if (t && content.contains(t) && on()) goTo(pageOf(t));
  }

  /* ---------- 코드 창: 오른쪽 칸에 항상 세로로 가득 차게 ----------
     넓은 화면(≥1000px)에서는 본문의 코드 블록(figure.code)·연습문제 시작 코드를 오른쪽 코드 창으로 옮기고, 본문에는 그 자리에 작은 [▶ 코드 창에서 보기] 표시만 남긴다.
     그래서 코드 뒤의 글은 왼쪽 글에 끊김 없이 이어진다. 코드 창에는 지금 쪽의 글과 가장 가까운 코드가 나오고(위쪽 탭이나 본문 표시를 눌러 다른 코드를 볼 수 있다),
     긴 코드는 창 안에서 스크롤한다. 노드는 옮기기만 하므로 편집 내용·자동 저장은 그대로다. 스크롤 방식이나 좁은 화면에서는 제자리로 돌려놓는다. */
  const SPLIT_MIN = 1000;
  let split = false, pane = null, items = [], manual = false, manualPage = -1;
  function collectItems() {
    return Array.from(content.querySelectorAll("figure.code, .pr.pr-exercise")).filter(n => !n.closest("details") && !(n.matches(".pr") && n.closest("figure.code"))).map(n => {
      let title = "코드";
      if (n.matches("figure")) { const c = n.querySelector("figcaption"); title = c && c.firstChild ? c.firstChild.textContent.trim() || title : title; }
      else { const h = n.closest(".exercise") && n.closest(".exercise").querySelector("h3"); title = h ? h.textContent.trim() : "연습문제 코드"; }
      return { node: n, title };
    });
  }
  function enterSplit() {
    items = collectItems(); if (!items.length) return false;
    pane = el("aside", "code-pane"); pane.setAttribute("aria-label", "코드 창");
    const tabs = el("div", "cp-tabs"), body = el("div", "cp-body"); pane.append(tabs, body);
    items.forEach((it, i) => {
      const slot = el("div", "cp-slot"), ref = el("button", "code-ref", "▶ 코드 창에서 보기 · " + it.title), tab = el("button", "cp-tab", it.title);
      ref.type = tab.type = "button"; tab.title = it.title;
      ref.addEventListener("click", () => showCode(i, true)); tab.addEventListener("click", () => showCode(i, true));
      Object.assign(it, { slot, ref, tab }); it.node.replaceWith(ref); slot.append(it.node); body.append(slot); tabs.append(tab);
    });
    (layout || body).append(pane); html.classList.add("tb-split"); split = true; return true;
  }
  function leaveSplit() {
    items.forEach(it => it.ref.replaceWith(it.node));
    if (pane) pane.remove(); pane = null; items = []; html.classList.remove("tb-split"); split = false;
  }
  function showCode(i, isManual) {
    if (!split || !items[i]) return;
    items.forEach((it, k) => { it.slot.classList.toggle("on", k === i); it.tab.setAttribute("aria-selected", String(k === i)); it.ref.classList.toggle("cur", k === i); });
    const t = items[i].tab, bar = t.parentNode; bar.scrollLeft = Math.max(0, t.offsetLeft - 40);
    manual = !!isManual; manualPage = page;
  }
  /* 지금 쪽의 글과 맞는 코드: 이 쪽에 표시가 있으면 그중 첫째, 없으면 앞 쪽에서 가장 가까운 것, 아직 없으면 첫 코드 */
  function syncCode() {
    if (!split || !items.length) return;
    if (manual && manualPage === page) return;
    let first = -1, last = -1;
    items.forEach((it, i) => { const p = pageOf(it.ref); if (p === page && first < 0) first = i; if (p <= page) last = i; });
    showCode(first >= 0 ? first : last >= 0 ? last : 0, false);
  }
  function applyMode() {
    const want = on() && innerWidth >= SPLIT_MIN && (split || collectItems().length > 0);
    if (want === split) return false;
    if (want) enterSplit(); else leaveSplit();
    return true;
  }
  window.__tbCurrentCode = () => { const it = items.find(x => x.slot.classList.contains("on")); const ta = it && it.node.querySelector("textarea.pr-ta"); return it ? { title: it.title, code: ta ? ta.value : "" } : null; };

  /* ---------- 펼침(해설)은 레이아웃을 밀지 않고 팝업 레이어로 ---------- */
  let pop = null;
  function openPop(d) {
    if (pop) return;
    const sum = d.querySelector(":scope > summary"), kids = Array.from(d.children).filter(c => c !== sum);
    const ov = el("div", "dp-pop-ov"), box = el("div", "dp-pop"), head = el("div", "dp-pop-head"), body = el("div", "dp-pop-body"), x = el("button", "dp-pop-x", "✕");
    x.type = "button"; x.setAttribute("aria-label", "닫기"); box.setAttribute("role", "dialog"); box.setAttribute("aria-modal", "true");
    head.append(el("b", "", sum ? sum.textContent.trim() : "펼침"), x); box.append(head, body); ov.append(box);
    kids.forEach(k => body.append(k));
    const onKey = e => { if (e.key === "Escape") { e.preventDefault(); e.stopPropagation(); close(); } };
    const close = () => { kids.forEach(k => d.append(k)); ov.remove(); document.removeEventListener("keydown", onKey, true); pop = null; if (sum && sum.focus) sum.focus({ preventScroll: true }); };
    x.addEventListener("click", close); ov.addEventListener("mousedown", e => { if (e.target === ov) close(); });
    document.addEventListener("keydown", onKey, true);
    document.body.append(ov); pop = { close }; x.focus();
  }
  content.addEventListener("click", e => {
    const sm = e.target.closest && e.target.closest("details.solution > summary");
    if (!sm || !on()) return;
    e.preventDefault(); openPop(sm.parentElement);
  });

  /* 옛 스타일 시트가 캐시에 남아 있으면(쪽 넘기기 규칙이 없으면) 쪽 넘기기를 끄고 이전 스크롤 방식으로 둔다. */
  if (on() && getComputedStyle(content).columnCount === "auto") { html.classList.remove("tb-paged"); return; }
  buildBar();
  toggle = el("button", "mode-toggle on"); toggle.type = "button"; toggle.textContent = on() ? "스크롤로 보기" : "쪽으로 보기";
  toggle.addEventListener("click", () => setPaged(!on()));
  const tt = document.querySelector(".topbar .theme-toggle"); if (tt) tt.before(toggle); else document.querySelector(".topbar").append(toggle);

  document.addEventListener("keydown", e => {
    const t = e.target;
    if (e.key === "Escape" && t && t.matches && t.matches(EDIT)) { t.blur(); return; }
    if (!on() || pop || e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    if (t && t.closest && (t.matches(EDIT) || t.closest("[role=dialog], [aria-modal=true], .ai-panel, .fq-overlay, .code-pin, .cs-scroll"))) return;
    const k = e.key;
    if (k === "ArrowRight" || k === "PageDown") goTo(page + 1);
    else if (k === "ArrowLeft" || k === "PageUp") goTo(page - 1);
    else if (k === "Home") goTo(0); else if (k === "End") goTo(pages - 1);
    else return;
    e.preventDefault();
  });
  /* 앵커 이동·Tab 으로 다른 쪽의 칸에 초점이 가는 일 등으로 스크롤 위치가 쪽 경계에서 벗어나면 가장 가까운 쪽에 맞춘다. */
  let st = null;
  content.addEventListener("scroll", () => { if (!on()) return; clearTimeout(st); st = setTimeout(() => { const p = Math.round(content.scrollLeft / step); if (Math.abs(content.scrollLeft - p * step) > 1 || p !== page) { page = Math.max(0, Math.min(pages - 1, p)); content.scrollLeft = page * step; refresh(); } }, 70); });
  /* 터치: 가로로 쓸어 넘기기 */
  let tx = null, ty = 0;
  content.addEventListener("touchstart", e => { tx = e.touches[0].clientX; ty = e.touches[0].clientY; }, { passive: true });
  content.addEventListener("touchend", e => { if (tx == null || !on()) return; const dx = e.changedTouches[0].clientX - tx, dy = e.changedTouches[0].clientY - ty; tx = null; if (Math.abs(dx) > 70 && Math.abs(dx) > 1.5 * Math.abs(dy)) goTo(page + (dx < 0 ? 1 : -1)); }, { passive: true });
  addEventListener("resize", () => { applyMode(); relayout(true); });
  addEventListener("hashchange", toHash);
  content.addEventListener("toggle", () => setTimeout(() => relayout(), 0), true);
  content.addEventListener("input", () => setTimeout(() => relayout(), 0), true);
  if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => relayout(true));
  setInterval(() => relayout(), 600);      // 편집기가 뒤늦게 만들어지거나 높이가 변하는 경우를 따라간다
  addEventListener("load", () => { relayout(true); toHash(); });
  applyMode(); relayout(true); toHash();

  /* 다른 스크립트(AI 도우미 맥락 등)가 지금 쪽의 절을 알 수 있게 한다 */
  window.TBPages = { on, currentCode: () => window.__tbCurrentCode && window.__tbCurrentCode(), currentSection: () => cur, goTo, get page() { return page; } };
})();
