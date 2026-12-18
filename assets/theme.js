/* Behaviour of the documentation shell. Classic script, no network, no modules.
   Works on every page of the flat site and, with window.ONEFILE set, as the
   router of the single-file edition (pages live in <template> elements). */
(function () {
  "use strict";
  var doc = document, root = doc.documentElement;
  var ONE = !!window.ONEFILE;
  var store = window.AsterXStore;
  var $ = function (s, r) { return (r || doc).querySelector(s); };
  var $$ = function (s, r) { return Array.prototype.slice.call((r || doc).querySelectorAll(s)); };
  var reduce = window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches;

  function href(slug, id) { return ONE ? "#/" + slug + (id ? ":" + id : "") : slug + ".html" + (id ? "#" + id : ""); }

  /* ---- theme toggle ------------------------------------------------- */
  var themeBtn = $(".theme-btn");
  function setTheme(t) {
    root.setAttribute("data-theme", t);
    store.set("asterx-docs-theme", t);
    if (themeBtn) themeBtn.setAttribute("aria-pressed", t === "dark" ? "true" : "false");
  }
  if (themeBtn) {
    themeBtn.setAttribute("aria-pressed", root.getAttribute("data-theme") === "dark" ? "true" : "false");
    themeBtn.addEventListener("click", function () { setTheme(root.getAttribute("data-theme") === "dark" ? "light" : "dark"); });
  }

  /* ---- navigation drawer on narrow screens -------------------------- */
  var nav = $("#sidebar"), menuBtn = $(".menu-btn"), scrim = $(".scrim");
  function drawer(open) {
    if (!nav || !menuBtn) return;
    nav.classList.toggle("open", open);
    menuBtn.setAttribute("aria-expanded", open ? "true" : "false");
    if (scrim) scrim.hidden = !open;
    if (open) { var cur = $("a[aria-current]", nav) || $("a", nav); if (cur) cur.focus(); } else { /* keep focus where it is */ }
  }
  if (menuBtn) {
    menuBtn.addEventListener("click", function () { drawer(!nav.classList.contains("open")); });
    if (scrim) scrim.addEventListener("click", function () { drawer(false); menuBtn.focus(); });
    doc.addEventListener("keydown", function (e) { if (e.key === "Escape" && nav.classList.contains("open")) { drawer(false); menuBtn.focus(); } });
  }

  /* ---- on this page: scroll tracking -------------------------------- */
  var spyCleanup = null;
  function tocSetup() {
    if (spyCleanup) spyCleanup();
    spyCleanup = null;
    var toc = $("#page-toc .toc");
    if (!toc) return;
    var details = toc;
    var isNarrow = function () { var m = $("#main"); return !!(m && m.classList.contains("has-wide")) || !!(window.matchMedia && window.matchMedia("(max-width: 1040px)").matches); };
    if (details.tagName === "DETAILS") {
      if (isNarrow()) details.removeAttribute("open"); else details.setAttribute("open", "");
      $("summary", details).addEventListener("click", function (e) { if (!isNarrow()) e.preventDefault(); });
    }
    var links = $$("a", toc), map = {};
    var heads = [];
    links.forEach(function (a) {
      var id = a.getAttribute("data-id") || decodeURIComponent((a.getAttribute("href") || "").replace(/^.*[#:]/, ""));
      var h = id && doc.getElementById(id);
      if (h) { map[id] = a; heads.push(h); }
    });
    if (!heads.length) return;
    var current = null;
    function mark() {
      var y = (window.scrollY || root.scrollTop) + 90, best = heads[0];
      for (var i = 0; i < heads.length; i++) { if (heads[i].getBoundingClientRect().top + (window.scrollY || 0) <= y) best = heads[i]; }
      if ((window.innerHeight + (window.scrollY || 0)) >= root.scrollHeight - 4) best = heads[heads.length - 1];
      if (best.id === current) return;
      current = best.id;
      links.forEach(function (a) { a.classList.remove("active"); a.removeAttribute("aria-current"); });
      var a = map[current];
      if (a) { a.classList.add("active"); a.setAttribute("aria-current", "location"); }
    }
    var ticking = false;
    function onScroll() { if (!ticking) { ticking = true; window.requestAnimationFrame(function () { ticking = false; mark(); }); } }
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    spyCleanup = function () { window.removeEventListener("scroll", onScroll); window.removeEventListener("resize", onScroll); };
    mark();
  }

  /* ---- search ------------------------------------------------------- */
  var input = $("#q"), results = $("#results"), active = -1;
  function esc(s) { return String(s).replace(/[&<>"]/g, function (c) { return { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]; }); }
  function snippet(text, toks) {
    var low = text.toLowerCase(), at = -1;
    for (var i = 0; i < toks.length; i++) { var k = low.indexOf(toks[i]); if (k >= 0 && (at < 0 || k < at)) at = k; }
    var start = Math.max(0, at - 40), s = text.substr(start, 120);
    s = esc(s);
    toks.forEach(function (t) { if (t.length > 1) s = s.replace(new RegExp("(" + t.replace(/[.*+?^${}()|[\]\\]/g, "\\$&") + ")", "ig"), "<mark>$1</mark>"); });
    return (start > 0 ? "&hellip;" : "") + s + (start + 120 < text.length ? "&hellip;" : "");
  }
  function search(q) {
    var idx = window.SEARCH_INDEX || [];
    var toks = q.toLowerCase().split(/\s+/).filter(Boolean);
    if (!toks.length) return [];
    var out = [];
    idx.forEach(function (r) {
      var t = r.t.toLowerCase(), hd = (r.h || "").toLowerCase(), x = r.x.toLowerCase(), score = 0;
      for (var i = 0; i < toks.length; i++) {
        var k = toks[i], s = 0;
        if (t.indexOf(k) >= 0) s += 6;
        if (hd.indexOf(k) >= 0) s += 8;
        if (x.indexOf(k) >= 0) s += 1;
        if (!s) return;
        score += s;
      }
      if (!r.h) score += 2;
      out.push({ r: r, score: score });
    });
    out.sort(function (a, b) { return b.score - a.score; });
    return out.slice(0, 12);
  }
  function render(q) {
    var res = search(q), toks = q.toLowerCase().split(/\s+/).filter(Boolean);
    active = -1;
    if (!q.trim()) { results.hidden = true; input.setAttribute("aria-expanded", "false"); return; }
    results.innerHTML = res.length ? res.map(function (o) {
      var r = o.r;
      return '<li><a href="' + href(r.p, r.i) + '"><span class="r-title">' + esc(r.h || r.t) + '</span> <span class="r-page">' + (r.h ? esc(r.t) : "page") + '</span><span class="r-text">' + snippet(r.x, toks) + "</span></a></li>";
    }).join("") : '<li class="none">No results.</li>';
    results.hidden = false;
    input.setAttribute("aria-expanded", "true");
  }
  function move(d) {
    var as = $$("a", results);
    if (!as.length) return;
    active = (active + d + as.length) % as.length;
    as.forEach(function (a, i) { a.setAttribute("aria-selected", i === active ? "true" : "false"); });
    as[active].scrollIntoView({ block: "nearest" });
  }
  if (input && results) {
    input.addEventListener("input", function () { render(input.value); });
    input.addEventListener("keydown", function (e) {
      if (e.key === "ArrowDown") { e.preventDefault(); move(1); }
      else if (e.key === "ArrowUp") { e.preventDefault(); move(-1); }
      else if (e.key === "Enter") { var as = $$("a", results); var a = as[active] || as[0]; if (a) { e.preventDefault(); a.click(); } }
      else if (e.key === "Escape") { results.hidden = true; input.setAttribute("aria-expanded", "false"); }
    });
    doc.addEventListener("click", function (e) { if (!e.target.closest || !e.target.closest(".search")) { results.hidden = true; input.setAttribute("aria-expanded", "false"); } });
    results.addEventListener("click", function () { results.hidden = true; input.value = ""; input.setAttribute("aria-expanded", "false"); });
    doc.addEventListener("keydown", function (e) {
      var tag = (e.target && e.target.tagName) || "";
      if (e.key === "/" && tag !== "INPUT" && tag !== "TEXTAREA" && !e.ctrlKey && !e.metaKey) { e.preventDefault(); input.focus(); }
    });
  }

  /* ---- content hooks ------------------------------------------------ */
  function copyText(text, btn) {
    var done = function () { btn.textContent = "Copied"; setTimeout(function () { btn.textContent = "Copy"; }, 1600); };
    var fallback = function () {
      var ta = doc.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      doc.body.appendChild(ta); ta.select();
      try { doc.execCommand("copy"); done(); } catch (e) { btn.textContent = "Select and copy"; }
      ta.remove();
    };
    try {
      if (navigator.clipboard && navigator.clipboard.writeText) { navigator.clipboard.writeText(text).then(done, fallback); return; }
    } catch (e) { /* fall back below */ }
    fallback();
  }
  /* Page-level layout: hide an empty rail; a widget that marks its figure fig-wide gets the full width. */
  function layoutHooks() {
    var main = $("#main"), rail = $("#page-toc");
    if (rail) rail.hidden = !rail.querySelector("*");
    if (main) main.classList.toggle("has-wide", !!$("figure.fig-wide", main));
  }
  function initContent(scope) {
    $$("pre", scope).forEach(function (p) { if (!p.hasAttribute("tabindex")) p.setAttribute("tabindex", "0"); });
    $$("pre.parfile, pre.shell, pre.file", scope).forEach(function (p) {
      if (p.querySelector(".copy-btn")) return;
      var code = p.querySelector("code"), text = (code || p).textContent;
      var b = doc.createElement("button");
      b.type = "button"; b.className = "copy-btn"; b.textContent = "Copy";
      b.setAttribute("aria-label", p.classList.contains("shell") ? "Copy the shell commands" : p.classList.contains("file") ? "Copy the file text" : "Copy the parameter-file lines");
      b.addEventListener("click", function () { copyText(text.replace(/^\n+/, "").replace(/\s+$/, "") + "\n", b); });
      p.appendChild(b);
    });
    /* column names on the cells of reference tables, shown when rows stack on phones */
    $$("table.ref", scope).forEach(function (t) {
      var names = $$("thead th", t).map(function (th) { return th.textContent.trim(); });
      $$("tbody tr", t).forEach(function (tr) {
        Array.prototype.forEach.call(tr.children, function (td, i) { if (i > 0 && names[i] && !td.hasAttribute("data-label")) td.setAttribute("data-label", names[i]); });
      });
    });
    $$("figure[data-widget]", scope).forEach(function (fig) {
      var name = fig.getAttribute("data-widget"), fn = window.AsterXWidgets[name];
      if (typeof fn !== "function" || fig.getAttribute("data-widget-ready")) return;
      var opts = {};
      try { opts = JSON.parse(fig.getAttribute("data-options") || "{}"); } catch (e) { window.__asterxErrors.push("widget options: " + name); }
      try { fn(fig, opts); fig.setAttribute("data-widget-ready", "yes"); fig.classList.add("widget-live"); }
      catch (e) { window.__asterxErrors.push("widget " + name + ": " + e); if (window.console) console.error("widget " + name, e); }
    });
  }
  /* Inline formulas wider than their line cannot wrap: give each its own scroll box. */
  function fitMath(scope) {
    $$("mjx-container", scope).forEach(function (c) {
      var host = c.parentNode;
      if (c.getAttribute("display") === "true" || !host || (host.classList && host.classList.contains("mjx-scroll"))) return;
      var avail = host.clientWidth;
      if (avail && Math.max(c.getBoundingClientRect().width, c.scrollWidth) > avail + 1) {
        var box = doc.createElement("span");
        box.className = "mjx-scroll";
        box.tabIndex = 0;
        host.insertBefore(box, c);
        box.appendChild(c);
      }
    });
  }
  function typeset(scope) {
    if (window.MathJax && MathJax.typesetPromise) {
      return MathJax.typesetPromise(scope ? [scope] : undefined).then(function () {
        var bad = doc.querySelectorAll('[data-mml-node="merror"]').length;
        fitMath(scope || doc);
        root.setAttribute("data-mathjax", bad ? "error:" + bad : "ok");
      }, function (err) { window.__asterxErrors.push("MathJax: " + err); root.setAttribute("data-mathjax", "error:typeset"); });
    }
    return Promise.resolve();
  }

  var skip = $(".skip");
  if (skip) skip.addEventListener("click", function (e) { var m = $("#main"); if (m) { e.preventDefault(); m.focus(); m.scrollIntoView(); } });

  /* ---- single-file router ------------------------------------------- */
  function parseHash() {
    var m = /^#\/([A-Za-z0-9_-]+)(?::(.+))?$/.exec(decodeURIComponent(location.hash || ""));
    return m ? { slug: m[1], id: m[2] || "" } : { slug: "index", id: "" };
  }
  function target(id) {
    $$(".is-target").forEach(function (e) { e.classList.remove("is-target"); });
    if (!id) { window.scrollTo(0, 0); return; }
    var e = doc.getElementById(id);
    if (e) { e.classList.add("is-target"); e.scrollIntoView({ block: "start" }); }
  }
  function show(slug, id) {
    var t = doc.getElementById("pg-" + slug);
    if (!t) { slug = "index"; t = doc.getElementById("pg-" + slug); id = ""; }
    if (!t) return;
    var c = t.content;
    ["head", "toc", "body", "pager"].forEach(function (part) {
      var dst = $("#page-" + (part === "toc" ? "toc" : part)), src = c.querySelector('[data-part="' + part + '"]');
      if (dst && src) dst.innerHTML = src.innerHTML;
    });
    doc.title = t.getAttribute("data-title");
    doc.body.setAttribute("data-slug", slug);
    $$("a[aria-current]", nav).forEach(function (a) { a.removeAttribute("aria-current"); });
    var cur = $('a[data-slug="' + slug + '"]', nav);
    if (cur) {
      cur.setAttribute("aria-current", "page");
      var d = cur.parentNode;
      while (d && d !== nav) { if (d.tagName === "DETAILS") d.setAttribute("open", ""); d = d.parentNode; }
    }
    initContent($("#main"));
    layoutHooks();
    tocSetup();
    typeset($("#main")).then(function () { target(id); });
    target(id);
    drawer(false);
  }
  function route() { var p = parseHash(); show(p.slug, p.id); }

  function ready() {
    initContent(doc);
    layoutHooks();
    if (ONE) {
      window.addEventListener("hashchange", route);
      route();
    } else {
      tocSetup();
    }
    if (root.getAttribute("data-mathjax")) fitMath(doc);   /* MathJax can finish before this script runs */
    root.setAttribute("data-ready", "yes");
  }
  window.AsterXSite = { href: href, initContent: initContent, typeset: typeset, fitMath: fitMath };
  ready();
  if (!ONE && !(window.MathJax && window.MathJax.typesetPromise)) root.setAttribute("data-mathjax", "none");
})();

/* The notice sits above the layout, so until it scrolls away the sidebar starts lower
   than the top bar. Take its visible height off the sidebar so the version strip at
   the bottom stays inside the window. */
(function () {
  var notice = document.querySelector(".notice"), bar = document.querySelector(".topbar");
  if (!notice || !bar) return;
  var pending = false;
  function fit() {
    pending = false;
    var r = notice.getBoundingClientRect();
    var gap = Math.max(0, Math.min(r.height, r.bottom - bar.getBoundingClientRect().bottom));
    document.documentElement.style.setProperty("--notice-gap", Math.round(gap) + "px");
  }
  function later() { if (!pending) { pending = true; window.requestAnimationFrame(fit); } }
  window.addEventListener("scroll", later, { passive: true });
  window.addEventListener("resize", later);
  fit();
})();
