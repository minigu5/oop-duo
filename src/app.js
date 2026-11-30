/* 홈(길) ↔ 한 장 읽기(한 화면에 한 걸음). 진행·메모·고친 코드는 이 브라우저(localStorage)에만 저장한다. */
(function () {
  "use strict";
  var $ = function (s, r) { return (r || document).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || document).querySelectorAll(s)); };
  var app = $("#app"), CH = window.CHAPTERS, KEY = "oop-duo-v1";
  var S = { max: {}, pos: {}, memo: {}, code: {}, done: {} };
  try { Object.assign(S, JSON.parse(localStorage.getItem(KEY)) || {}); } catch (e) {}
  function save() { try { localStorage.setItem(KEY, JSON.stringify(S)); } catch (e) {} }
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function byId(id) { return CH.filter(function (c) { return c.id === id; })[0]; }
  var UNIT = { intro: "시작", create: "생성 패턴", struct: "구조 패턴", behave: "행위 패턴", wrap: "마무리" };
  var UNIT_SUB = { intro: "패턴이 왜 필요한지 알아봐요", create: "객체를 어떻게 만들지 정해요", struct: "객체를 어떻게 이어 붙일지 정해요", behave: "객체가 어떻게 일하고 소통할지 정해요", wrap: "비슷한 패턴을 비교하고 합쳐 봐요" };
  var toastT = null;
  function toast(t) { var e = $("#toast"); e.textContent = t; e.hidden = false; clearTimeout(toastT); toastT = setTimeout(function () { e.hidden = true; }, 6000); }

  /* ── 홈 ── */
  function home() {
    var h = "<div class='home'><h1>파이썬으로 배우는 디자인 패턴</h1><p>객체지향프로그래밍 · 대구과학고등학교 2학기. 한 화면에 한 걸음씩 읽고, 코드는 그 자리에서 고쳐 실행해 봐요. 진행 상황은 이 브라우저에만 저장돼요.</p>";
    var units = ["intro", "create", "struct", "behave", "wrap"];
    units.forEach(function (u) {
      var list = CH.filter(function (c) { return c.unit === u; });
      if (!list.length) return;
      var fin = list.filter(function (c) { return S.done[c.id]; }).length;
      h += "<section class='u-" + u + "'><div class='unit'><b>" + UNIT[u] + "</b><span>" + UNIT_SUB[u] + " · " + list.length + "개 중 " + fin + "개 끝냄</span></div><ol class='path'>";
      list.forEach(function (c) {
        var m = S.max[c.id], started = m !== undefined, ratio = S.done[c.id] ? 1 : started ? (m + 1) / c.screens.length : 0, circ = 2 * Math.PI * 46;
        h += "<li><a class='node " + (started ? "" : "todo") + (S.done[c.id] ? " fin" : "") + "' href='#/c/" + c.id + "' aria-label='" + esc(c.title) + "'>" +
          (started ? "<svg viewBox='0 0 100 100'><circle cx='50' cy='50' r='46' stroke='#e5e5e5'/><circle cx='50' cy='50' r='46' stroke='#ffc800' stroke-dasharray='" + (circ * ratio) + " " + circ + "'/></svg>" : "") +
          "<span>" + (c.n === 0 ? "시" : c.n === 99 ? "종" : c.n) + "</span></a><span class='t'>" + esc(c.title) + "</span><span class='s'>" + esc(c.sub) + "</span></li>";
      });
      h += "</ol></section>";
    });
    app.innerHTML = h + "</div>";
  }

  /* ── 코드 편집기(교재와 같은 PyRun) ── */
  function mountCode(root, id, at) {
    var n = 0;
    $$("figure.code", root).forEach(function (fig) {
      var codeEl = fig.querySelector("code"), pre = fig.querySelector("pre");
      if (!codeEl || !pre) return;
      mount(pre, codeEl.textContent, fig.querySelector("figcaption") ? fig.querySelector("figcaption").textContent : "코드");
    });
    $$("pre", root).forEach(function (pre) {   // 연습문제 시작 코드 등 그림 상자 밖의 코드
      if (pre.closest(".pr") || pre.closest("figure")) return;
      mount(pre, pre.textContent, "연습문제 코드");
    });
    function mount(pre, original, label) {
      var k = id + ":" + at + ":" + (n++), saved = S.code[k];
      var ed = PyRun.mountEditor({ code: saved != null ? saved : original, starter: original, label: label + " 편집기",
        onChange: function (v) { if (v === original) delete S.code[k]; else S.code[k] = v; save(); } });
      ed.textarea.dataset.maxh = "2400";
      pre.replaceWith(ed.el);
    }
  }

  /* ── 한 장 ── */
  function lesson(id, at) {
    var c = byId(id);
    if (at === undefined) at = Math.min(S.pos[id] === undefined || S.done[id] ? 0 : S.pos[id], c.screens.length - 1);
    var s = c.screens[at], total = c.screens.length;
    S.pos[id] = at; S.max[id] = Math.max(S.max[id] === undefined ? -1 : S.max[id], at);
    if (at === total - 1) S.done[id] = 1;
    save();
    $("#bar").hidden = false; $("#bar i").style.width = ((at + 1) / total * 100) + "%";
    $("#where").textContent = c.title.replace(/\s*\(.*\)$/, "");
    var chip = s.chip ? "<span class='chip'>" + esc(s.chip) + "</span>" : "";
    var body = s.html;
    app.innerHTML = "<section class='screen k-" + s.kind + "'>" + chip + "<h1>" + esc(s.title) + "</h1><div class='body'>" + body + "</div>" +
      (s.kind === "end" ? "<p class='endmark'>🎉</p>" : "") + "</section>" +
      "<div class='foot'><div><button id='prev'" + (at ? "" : " disabled") + ">이전</button><button class='go' id='next'>" +
      (at === total - 1 ? "목록으로" : "계속") + "</button></div></div>";
    // 생각해 보기: 질문마다 메모 칸
    if (s.kind === "think") $$("ol.qs li", app).forEach(function (li, i) {
      var k = id + ":" + at + ":q" + i, ta = document.createElement("textarea");
      ta.rows = 3; ta.placeholder = "내 생각을 써 보세요"; ta.value = S.memo[k] || "";
      ta.oninput = function () { S.memo[k] = ta.value; save(); };
      li.appendChild(ta);
    });
    if (s.kind === "ex") {
      var ta = $(".mine textarea", app), k2 = id + ":" + at + ":ans";
      ta.value = S.memo[k2] || ""; ta.oninput = function () { S.memo[k2] = ta.value; save(); };
    }
    mountCode($(".body", app), id, at);
    $$("dfn.term", app).forEach(function (d) {
      d.tabIndex = 0;
      var def = (d.getAttribute("title") || "").replace(/`/g, ""), name = d.textContent;
      if (!def) return;
      d.removeAttribute("title");   // 터치 화면에서는 기본 툴팁이 안 보이므로 눌러서 보게 한다
      var show = function () { toast(name + ": " + def); };
      d.onclick = show; d.onkeydown = function (e) { if (e.key === "Enter") show(); };
    });
    $("#prev").onclick = function () { go(at - 1); };
    $("#next").onclick = function () { if (at === total - 1) location.hash = "#/"; else go(at + 1); };
    window.scrollTo(0, 0);
  }
  function go(i) { location.hash = "#/c/" + currentId + "/" + i; }

  var currentId = null;
  function route() {
    var m = location.hash.slice(2).split("/");
    $("#toast").hidden = true;
    var isLesson = m[0] === "c" && byId(m[1]);
    $("#bar").hidden = !isLesson; $("#x").hidden = !isLesson; $(".brand").hidden = isLesson; $("#where").textContent = "";
    if (isLesson) { currentId = m[1]; lesson(m[1], m[2] === undefined ? undefined : Math.max(0, Math.min(+m[2] || 0, byId(m[1]).screens.length - 1))); }
    else home();
    window.scrollTo(0, 0);
  }
  document.addEventListener("keydown", function (e) {
    if (/^(TEXTAREA|INPUT)$/.test(e.target.tagName) || e.altKey || e.ctrlKey || e.metaKey) return;
    var b = e.key === "ArrowRight" ? $("#next") : e.key === "ArrowLeft" ? $("#prev") : null;
    if (b && !b.disabled) b.click();
  });
  window.addEventListener("hashchange", route);
  route();
})();
