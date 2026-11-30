"""교재(textbook/*-plain.html)를 듀오링고식 화면으로 바꿔 docs/ 에 만든다.

한 장 = 한 줄기 화면(커버 → 절마다 몇 화면 → 생각해 보기 → 연습문제 → 마무리).
본문 글·코드·UML 그림·표는 교재 그대로 쓰고, 화면 나누기만 이 파일이 한다.
사용: python build.py   (표준 라이브러리만 사용)
"""
import html
import json
import re
import shutil
from html.parser import HTMLParser
from pathlib import Path

ROOT = Path(__file__).resolve().parent
TB = ROOT / "textbook"
SRC = ROOT / "src"
OUT = ROOT / "docs"

VOID = {"br", "img", "input", "meta", "link", "hr", "path", "circle", "rect", "line", "polygon", "polyline", "stop", "use"}
TEXT_LIMIT = 760      # 한 화면에 담는 글자 수(대략)


# ---------- 아주 작은 DOM ----------
class Node:
    def __init__(self, tag, attrs=None, parent=None):
        self.tag, self.attrs, self.parent, self.kids = tag, dict(attrs or []), parent, []

    def cls(self):
        return (self.attrs.get("class") or "").split()

    def text(self):
        if self.tag == "#text":
            return self.attrs["t"]
        return "".join(k.text() for k in self.kids)

    def find_all(self, pred):
        out = []
        for k in self.kids:
            if k.tag != "#text":
                if pred(k):
                    out.append(k)
                out += k.find_all(pred)
        return out

    def first(self, pred):
        r = self.find_all(pred)
        return r[0] if r else None

    def ser(self):
        if self.tag == "#text":
            return html.escape(self.attrs["t"], quote=False)
        a = "".join(' %s="%s"' % (k, html.escape(v, quote=True)) for k, v in self.attrs.items() if v is not None)
        if self.tag in VOID:
            return "<%s%s/>" % (self.tag, a)
        return "<%s%s>%s</%s>" % (self.tag, a, "".join(k.ser() for k in self.kids), self.tag)

    def inner(self):
        return "".join(k.ser() for k in self.kids)


class Builder(HTMLParser):
    def __init__(self):
        super().__init__(convert_charrefs=True)
        self.root = Node("#root")
        self.cur = self.root

    def handle_starttag(self, tag, attrs):
        n = Node(tag, [(k, v if v is not None else "") for k, v in attrs], self.cur)
        self.cur.kids.append(n)
        if tag not in VOID:
            self.cur = n

    def handle_startendtag(self, tag, attrs):
        n = Node(tag, [(k, v if v is not None else "") for k, v in attrs], self.cur)
        self.cur.kids.append(n)

    def handle_endtag(self, tag):
        if tag in VOID:
            return
        n = self.cur
        while n is not None and n.tag != tag:
            n = n.parent
        if n is not None and n.parent is not None:
            self.cur = n.parent

    def handle_data(self, data):
        t = Node("#text", {"t": data}, self.cur)
        self.cur.kids.append(t)


def parse(s):
    b = Builder()
    b.feed(s)
    return b.root


# ---------- 변환 ----------
def is_(n, tag=None, cls=None):
    return n.tag == tag and (cls is None or cls in n.cls()) if tag else False


def strip_focus(h):
    """절 제목 안의 '읽으며 생각할 질문' 단추를 떼어 질문 목록을 돌려준다."""
    qs = []
    for b in h.find_all(lambda x: x.tag == "button" and "focus-q" in x.cls()):
        try:
            qs = json.loads(b.attrs.get("data-questions", "[]"))
        except ValueError:
            pass
        b.parent.kids.remove(b)
    return qs


def clean(n):
    """화면에 필요 없는 속성·요소를 정리한다."""
    for k in list(n.kids):
        if k.tag == "#text":
            continue
        if k.tag in ("script", "style") or (k.tag == "button" and "focus-q" in k.cls()):
            n.kids.remove(k)
            continue
        if k.tag == "mark" and "ans" in k.cls():
            k.attrs["class"] = "ans"
        clean(k)


def is_figure(n):
    return (n.tag == "figure" and ("code" in n.cls() or "diagram" in n.cls())) or "table-wrap" in n.cls() or n.tag == "pre"


def size(n):
    return len(n.text())


def pack(blocks, title, chip=None):
    """블록 목록을 화면 몇 개로 나눈다. 그림·코드·표는 화면 끝에 붙는다."""
    screens, cur, n = [], [], 0

    def flush():
        nonlocal cur, n
        if cur:
            screens.append({"title": title, "chip": chip, "html": "".join(b.ser() for b in cur)})
        cur, n = [], 0

    for b in blocks:
        if b.tag == "h3":
            flush()
            cur.append(b)
            continue
        if is_figure(b):
            if n > TEXT_LIMIT * 1.4:
                flush()
            cur.append(b)
            flush()
            continue
        sz = size(b)
        if cur and n + sz > TEXT_LIMIT:
            flush()
        cur.append(b)
        n += sz
    flush()
    # h3 만 있는 화면은 다음 화면에 합친다
    out = []
    for s in screens:
        if out and re.fullmatch(r"<h3[^>]*>.*?</h3>", out[-1]["html"], re.S):
            out[-1]["html"] += s["html"]
        else:
            out.append(s)
    return out


def elements(sec):
    return [k for k in sec.kids if k.tag != "#text"]


def chapter(path, order, unit, title, sub):
    root = parse(path.read_text(encoding="utf-8"))
    main = root.first(lambda x: x.tag == "main")
    clean(main)
    hero = main.first(lambda x: x.tag == "header" and "hero" in x.cls())
    part = hero.first(lambda x: "part" in x.cls()).text().replace(" · 쉬운 말 판", "") if hero.first(lambda x: "part" in x.cls()) else ""
    screens = []
    cover = ('<div class="cover"><span class="part">%s</span><p class="subtitle">%s</p></div>' % (html.escape(part), html.escape(sub)))
    screens.append({"title": title, "chip": "시작", "html": cover, "kind": "cover"})

    for sec in main.kids:
        if sec.tag != "section":
            continue
        h2 = sec.first(lambda x: x.tag == "h2")
        qs = strip_focus(h2)
        for h in sec.find_all(lambda x: x.tag == "h3"):
            qs += strip_focus(h)   # 절 단위 질문은 h2 에만 있다. 방어용.
        sec_title = h2.text().strip()
        blocks = [k for k in elements(sec) if k is not h2]
        if sec.attrs.get("id") == "exercises":
            screens += exercise_screens(sec, blocks)
            continue
        if sec.attrs.get("id") == "goals":
            sec_title = "학습 목표"
        for s in pack(blocks, sec_title):
            s["kind"] = "read"
            screens.append(s)
        if qs:
            li = "".join("<li>%s</li>" % html.escape(q) for q in qs)
            screens.append({"title": sec_title, "chip": "생각해 보기", "kind": "think",
                            "html": '<p class="lead">읽은 내용을 떠올리며 아래 질문에 답해 보세요. 쓴 글은 이 브라우저에만 저장돼요.</p><ol class="qs">%s</ol>' % li})
    screens.append({"title": "여기까지 했어요", "chip": "마무리", "kind": "end",
                    "html": '<p class="lead">%s 장을 끝까지 읽었어요.</p>' % html.escape(title)})
    # 같은 제목의 화면에 2/3 같은 번호를 붙인다
    cnt = {}
    for s in screens:
        if s.get("kind") == "read":
            cnt[s["title"]] = cnt.get(s["title"], 0) + 1
    seen = {}
    for s in screens:
        if s.get("kind") == "read":
            seen[s["title"]] = seen.get(s["title"], 0) + 1
            if cnt[s["title"]] > 1:
                s["chip"] = "%d / %d" % (seen[s["title"]], cnt[s["title"]])
    return {"id": path.name.split("-")[0], "order": order, "unit": unit, "title": title, "sub": sub, "screens": screens}


def exercise_screens(sec, blocks):
    out = []
    exs = [b for b in blocks if "exercise" in b.cls()]
    for i, ex in enumerate(exs, 1):
        h3 = next(k for k in ex.kids if k.tag == "h3")
        sol = next((k for k in ex.kids if k.tag == "details"), None)
        body = [k for k in elements(ex) if k is not h3 and k is not sol]
        tag = h3.first(lambda x: "ex-tag" in x.cls())
        chip = "연습문제 %d / %d" % (i, len(exs))
        html_q = h3.ser() + "".join(b.ser() for b in body)
        html_q += '<div class="mine"><label>내 답<textarea rows="5" placeholder="여기에 생각을 써 보세요. 쓴 글은 이 브라우저에만 저장돼요."></textarea></label></div>'
        out.append({"title": "연습문제", "chip": chip, "kind": "ex", "html": html_q})
        if sol is not None:
            summ = sol.first(lambda x: x.tag == "summary")
            if summ:
                sol.kids.remove(summ)
            out.append({"title": "연습문제 해설", "chip": "해설 %d / %d" % (i, len(exs)), "kind": "sol",
                        "html": '<div class="sol">%s</div>' % sol.inner()})
    return out


def toc():
    t = (TB / "index.html").read_text(encoding="utf-8")
    items = []
    for g, body in re.findall(r'<section><h2>(.*?)</h2><ul class="toc-list">(.*?)</ul>', t, re.S):
        for href, title, sub in re.findall(r'href="([^"]+)"><b>([^<]*)</b><small>([^<]*)', body):
            items.append((g, href, html.unescape(title), html.unescape(sub)))
    return items


def book_css():
    """교재 스타일에서 본문 부품(상자·표·UML 그림·용어·형광펜)에 쓰는 부분만 뽑는다. 밝은 화면 하나만 쓴다."""
    s = (TB / "assets" / "style.css").read_text(encoding="utf-8")
    L = s.split("\n")
    root = re.search(r":root \{.*?\n\}", s, re.S).group(0)
    parts = [root, "\n".join(L[136:199]), "\n".join(L[230:232]), "\n".join(L[288:296])]
    return "/* 교재 스타일(textbook/assets/style.css)에서 본문 부품만 가져온 것. build.py 가 만든다. */\n" + "\n".join(parts) + "\n"


def main():
    items = toc()
    # 서론(시작과 정리) → 생성 → 구조 → 행위 → 종합
    order = sorted(items, key=lambda x: (0 if x[1].startswith("00") else 9 if x[1].startswith("99") else 1, x[1]))
    chapters = []
    for i, (g, href, title, sub) in enumerate(order):
        unit = {"시작과 정리": "intro", "생성 패턴": "create", "구조 패턴": "struct", "행위 패턴": "behave"}[g]
        if href.startswith("99"):
            unit = "wrap"
        c = chapter(TB / href, i, unit, title, sub)
        c["n"] = int(href[:2]) if href[:2] != "99" else 99
        chapters.append(c)
        print("%-4s %-34s 화면 %2d" % (c["id"], title[:30], len(c["screens"])))
    if OUT.exists():
        shutil.rmtree(OUT)
    (OUT / "assets").mkdir(parents=True)
    for f in ("pyrun.js", "pyrun.css", "pyhl.js"):
        shutil.copy(TB / "assets" / f, OUT / "assets" / f)
    for f in SRC.glob("*"):
        if f.is_file():
            shutil.copy(f, OUT / f.name)
    (OUT / "book.css").write_text(book_css(), encoding="utf-8")
    (OUT / "chapters.js").write_text("window.CHAPTERS = " + json.dumps(chapters, ensure_ascii=False) + ";\n", encoding="utf-8")
    (OUT / ".nojekyll").write_text("")
    print("끝: docs/ 에 %d장, 화면 %d개" % (len(chapters), sum(len(c["screens"]) for c in chapters)))


if __name__ == "__main__":
    main()
