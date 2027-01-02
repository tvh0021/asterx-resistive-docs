/* Step player widget: one time step of a resistive run as a score.
   Columns are the calls of one step in order (the IMEX loop of ODESolvers, from
   WIDGET_DATA.steps, read from the pinned odesolvers_solve.cxx and imex_tableaux.hxx);
   rows are the variables of the module map; a dot marks a routine of that call writing
   (filled) or reading (ring) the variable. Which routines run in a call comes from the
   schedule bins and conditions in MAP_DATA, decided for the settings the reader picks.
   State lives on the figure element. */
(function () {
  "use strict";
  var W = window.AsterXWidgets = window.AsterXWidgets || {};

  function el(tag, attrs, kids) {
    var e = document.createElement(tag);
    for (var k in (attrs || {})) {
      var v = attrs[k];
      if (v === null || v === undefined || v === false) continue;
      if (k === "text") e.textContent = v;
      else if (k === "cls") e.className = v;
      else if (k.slice(0, 2) === "on") e.addEventListener(k.slice(2), v);
      else e.setAttribute(k, v === true ? "" : v);
    }
    (kids || []).forEach(function (c) { if (c !== null && c !== undefined) e.appendChild(typeof c === "string" ? document.createTextNode(c) : c); });
    return e;
  }
  function link(h) {
    var m = /^([\w-]+)\.html(?:#(.*))?$/.exec(h || "");
    if (!m) return h || "";
    return window.AsterXSite ? window.AsterXSite.href(m[1], m[2] || "") : h;
  }
  function brk(name) {
    var f = document.createDocumentFragment();
    var parts = String(name).split(/(_|\/|::|, )/);
    parts.forEach(function (p, i) {
      if (!p) return;
      p.replace(/([a-z0-9])([A-Z][a-z])/g, "$1\u0001$2").split("\u0001").forEach(function (q, i) {
        if (i) f.appendChild(document.createElement("wbr"));
        f.appendChild(document.createTextNode(q));
      });
      /* no break before a tail of one or two letters (Eflux_z stays whole) */
      if ((p === "_" || p === "/" || p === "::" || p === ", ") && (parts[i + 1] || "").length > 2) f.appendChild(document.createElement("wbr"));
    });
    return f;
  }
  function num(x) { return (Math.round(x * 1e4) / 1e4).toString(); }

  /* ------------------------------------------------ schedule conditions */
  /* Grammar of the conditions in the map data: idents, !, &&, ||, ( ), CCTK_Equals(ident, "text"). */
  function evalCond(text, val) {
    if (!text) return true;
    var toks = text.match(/CCTK_Equals|&&|\|\||[!(),]|"[^"]*"|[A-Za-z_]\w*/g) || [], i = 0;
    function peek() { return toks[i]; }
    function next() { return toks[i++]; }
    function truthy(v) { v = String(v === undefined ? "" : v).toLowerCase(); return v === "yes" || v === "true" || v === "1"; }
    function atom() {
      var t = next();
      if (t === "!") return !atom();
      if (t === "(") { var v = or(); next(); return v; }
      if (t === "CCTK_Equals") {
        next(); var a = next(); next(); var b = next(); next();
        return String(val[a] || "").toLowerCase() === b.replace(/"/g, "").toLowerCase();
      }
      return truthy(val[t]);
    }
    function and() { var v = atom(); while (peek() === "&&") { next(); var w = atom(); v = v && w; } return v; }
    function or() { var v = and(); while (peek() === "||") { next(); var w = and(); v = v || w; } return v; }
    return or();
  }

  var GROUP = {
    ODESolvers_RHS: { kind: "explicit", short: "E", label: "Explicit right-hand side" },
    ODESolvers_ImplicitStep: { kind: "implicit", short: "S", label: "Implicit solve" },
    ODESolvers_ImplicitRHS: { kind: "implicit", short: "H", label: "Stiff right-hand-side hook" },
    ODESolvers_PreImplicitStep: { kind: "post", short: "p", label: "Short preparation" },
    ODESolvers_PostImplicitStep: { kind: "post", short: "q", label: "Short follow-up" },
    ODESolvers_PostStep: { kind: "post", short: "P", label: "Post-step" }
  };

  function moments(S) {
    var I = S.integ, out = [];
    out.push({ id: "pre", kind: "around", short: "B", label: "Before the step", group: "CCTK_PRESTEP", stage: -1, mapStage: "prestep" });
    I.stages.forEach(function (st) {
      st.calls.forEach(function (c, j) {
        var g = GROUP[c.group] || { kind: "post", short: "?", label: c.group };
        var label = g.label;
        if (c.group === "ODESolvers_ImplicitStep") label += ", length " + (c.length === "γ" ? "γΔt" : c.length + " Δt");
        if (c.why === "pre") label += " before the implicit part";
        if (c.why === "post") label += " after the implicit part";
        out.push({ id: "s" + st.index + "-" + j, kind: g.kind, short: g.short, label: label, group: c.group, why: c.why, stage: st.index, st: st });
      });
    });
    (I.final || []).forEach(function (c, j) {
      out.push({ id: "fin" + j, kind: "post", short: "P", label: "Combine the stages, then post-step", group: c.group, why: "final", stage: -2 });
    });
    out.push({ id: "rep", kind: "around", short: "R", label: "End-of-step repair", group: "CCTK_EVOL, after the solve", stage: -2, mapStage: "repair" });
    out.push({ id: "ana", kind: "around", short: "A", label: "Diagnostics", group: "ODESolvers_Analysis", stage: -2, mapStage: "analysis" });
    return out;
  }
  function matches(when, st) {
    if (!when) return true;
    if (Array.isArray(when)) return when.length === 0 || when.some(function (w) { return matches(w, st); });
    for (var k in when) if (st[k] !== when[k]) return false;
    return true;
  }
  function stateOf(S) {
    /* the player shows a resistive run: the switches it offers, with the mode on */
    var st = {}; for (var k in S.sw) st[k] = S.sw[k];
    st.resistive = "yes";
    return st;
  }
  function routinesFor(S, m) {
    var val = S.val, st = stateOf(S);
    /* a ghost exchange opens the group that holds it */
    function first(r) { return r.name === "AsterX_LightSync" ? 0 : 1; }
    function last(r) { return m.mapStage === "repair" && r.stage !== "repair" ? 1 : 0; }
    return S.D.routines.filter(function (r) {
      if (!matches(r.when, st) || (r.hiddenWhen && matches(r.hiddenWhen, st))) return false;
      return (r.bins || []).some(function (b) {
        if (m.mapStage) {
          /* the stress-energy refresh sits with the recovery on the map and also closes the repair group */
          var late = m.mapStage === "repair" && r.stage === "recover" && b.bin === "CCTK_EVOL";
          if (r.stage !== m.mapStage && !late) return false;
          if (m.mapStage === "analysis" && b.bin !== "ODESolvers_Analysis") return false;
          if (m.mapStage === "prestep" && b.bin !== "CCTK_PRESTEP") return false;
          if (m.mapStage === "repair" && b.bin !== "CCTK_EVOL" && b.bin !== "CCTK_POSTSTEP") return false;
        } else if (b.bin !== m.group) return false;
        return evalCond(b.condition, val);
      });
    }).map(function (r, i) { return [r, i]; }).sort(function (a, b) { return (first(a[0]) - first(b[0])) || (last(a[0]) - last(b[0])) || (a[1] - b[1]); }).map(function (x) { return x[0]; });
  }
  function rw(S, r) {
    /* reads and writes with the settings shown; the routine's own lists when they do not depend on them */
    var st = stateOf(S), x = (r.rw || []).filter(function (v) { return matches(v.when, st); })[0] || r;
    /* a variable that needs a setting beyond the player's controls is not part of the run shown */
    function inRun(id) { var v = S.vById[id]; return !(v && v.needs && v.needs.length); }
    return { reads: (x.reads || []).filter(inRun), writes: (x.writes || []).filter(inRun) };
  }

  function whySentence(S, m) {
    if (!m.st && m.why !== "final") return null;
    var rule = { pre: "pre", post: "post", final: "final" }[m.why] || (m.group === "ODESolvers_RHS" ? "rhs" : "hook");
    if (m.group === "ODESolvers_PreImplicitStep" || m.group === "ODESolvers_PostImplicitStep") rule = "short";
    var code = (S.steps.rule_text || {})[rule];
    var st = m.st, parts = [];
    if (m.why === "pre") parts.push("Runs because the loop tests ", el("code", { text: code }), st.index > 0 ? " and this is stage " + (st.index + 1) + ", which the loop counts as " + st.index + "." : " and the implicit abscissa c_imp = " + num(st.c_imp) + " is not zero.");
    else if (m.why === "post") parts.push("Runs because the loop tests ", el("code", { text: code }), " and the diagonal is " + st.diag_label + (st.diag ? "" : ", with c_exp = " + num(st.c_exp) + " and c_imp = " + num(st.c_imp)) + ".");
    else if (m.why === "final") parts.push("After the last stage the loop combines the stage results and calls ", el("code", { text: "ODESolvers_PostStep" }), ".");
    else if (m.group === "ODESolvers_ImplicitRHS") parts.push("The diagonal of this stage is 0, so the loop calls the hook ", el("code", { text: m.group }), " instead of a solve.");
    else if (m.group === "ODESolvers_ImplicitStep") parts.push("The diagonal of this stage is " + st.diag_label + (st.diag_label === "γ" ? " = " + num(st.diag) : "") + ", so the loop calls ", el("code", { text: m.group }), " with length diagonal times Δt.");
    else parts.push("Every stage ends with the explicit right-hand side, ", el("code", { text: code || "calcrhs" }), ".");
    return el("p", { cls: "sp-why" }, parts);
  }

  function render(fig, S) {
    var root = S.root, D = S.D, steps = S.steps;
    S.integ = steps.integrators.filter(function (x) { return x.name === S.method; })[0];
    S.val = {}; for (var k in (steps.defaults || {})) S.val[k] = steps.defaults[k];
    S.val.use_resistive = "yes";
    S.val.use_ho_fv = S.sw.hofv;
    S.ms = moments(S);
    if (S.cur >= S.ms.length) S.cur = S.ms.length - 1;
    S.ms.forEach(function (m) { m.rts = routinesFor(S, m); });
    root.textContent = "";

    /* controls */
    var ctr = el("div", { cls: "sp-controls" });
    function seg(label, id, values, current, set, href) {
      var g = el("div", { cls: "wk-seg", role: "group", "aria-label": label });
      values.forEach(function (v) {
        g.appendChild(el("button", { type: "button", "aria-pressed": String(v === current), text: v, "data-ctl": id, "data-v": v, onclick: function () { set(v); } }));
      });
      return el("div", { cls: "sp-ctl" }, [href ? el("a", { cls: "wk-label", href: link(href), text: label }) : el("span", { cls: "wk-label", text: label }), g]);
    }
    ctr.appendChild(seg("Integrator", "method", steps.accepted, S.method, function (v) { S.method = v; S.cur = 0; S.redraw("method", v); }, steps.method_href));
    ["hofv"].forEach(function (id) {
      var sw = S.M[id]; if (!sw) return;
      ctr.appendChild(seg(sw.label, id, sw.values, S.sw[id], function (v) { S.sw[id] = v; S.redraw(id, v); }, sw.href));
    });
    root.appendChild(ctr);

    var I = S.integ;
    var nPost = 0, nE = 0, nS = 0, nH = 0, nB = 0, nA = 0;
    S.ms.forEach(function (m) { if (m.group === "ODESolvers_PreImplicitStep") nB++; if (m.group === "ODESolvers_PostImplicitStep") nA++; });
    S.ms.forEach(function (m) { if (m.group === "ODESolvers_PostStep") nPost++; if (m.group === "ODESolvers_RHS") nE++; if (m.group === "ODESolvers_ImplicitStep") nS++; if (m.group === "ODESolvers_ImplicitRHS") nH++; });
    root.appendChild(el("p", { cls: "wk-sentence sp-sum" }, [el("b", { text: I.name }), " has " + I.nstages + " stages with diagonal " + I.diag_label.join(", ") + ". One step calls the explicit right-hand side " + nE + " times, the implicit solve " + nS + " times, the stiff right-hand-side hook " + nH + (nH === 1 ? " time" : " times") + ", the short preparation before a solve " + nB + " times, the short follow-up after it " + nA + " times and the full post-step group " + (nPost === 1 ? "once." : nPost + " times.")]));

    /* transport: play, back, forward, and the row of calls */
    var playing = !!S.timer;
    var bar = el("div", { cls: "sp-bar" }, [
      el("button", { type: "button", cls: "wk-btn wk-btn-primary sp-play", "aria-label": playing ? "Pause" : "Play the step", onclick: function () { S.toggle(); } }, [playing ? "Pause" : "Play"]),
      el("button", { type: "button", cls: "wk-btn wk-btn-icon", "aria-label": "Previous call", disabled: S.cur === 0, onclick: function () { S.go(S.cur - 1); } }, ["‹"]),
      el("button", { type: "button", cls: "wk-btn wk-btn-icon", "aria-label": "Next call", disabled: S.cur === S.ms.length - 1, onclick: function () { S.go(S.cur + 1); } }, ["›"])
    ]);
    root.appendChild(bar);

    /* the score: one column per call, grouped by integrator stage */
    /* a row for every variable that a call of this run touches */
    var vars = D.variables.slice();
    var used = {};
    S.ms.forEach(function (m) { m.touch = {}; m.rts.forEach(function (r) { var x = rw(S, r); x.reads.forEach(function (id) { if (!m.touch[id]) m.touch[id] = "r"; used[id] = 1; }); x.writes.forEach(function (id) { m.touch[id] = "w"; used[id] = 1; }); }); });
    vars = vars.filter(function (v) { return used[v.id]; });
    var score = el("div", { cls: "sp-score", role: "group", "aria-label": "Calls of one step" , style: "--sp-n:" + S.ms.length });
    /* stage brackets */
    var brow = el("div", { cls: "sp-brow", "aria-hidden": "true" }, [el("span", { cls: "sp-corner" })]);
    var i0 = 0;
    while (i0 < S.ms.length) {
      var s = S.ms[i0].stage, j = i0;
      while (j < S.ms.length && S.ms[j].stage === s) j++;
      var lab = s >= 0 ? "Stage " + (s + 1) + " of " + I.nstages : "";
      var on = S.ms[S.cur].stage === s && s >= 0;
      brow.appendChild(el("span", { cls: "sp-bracket" + (s >= 0 ? " is-stage" : "") + (on ? " is-on" : ""), style: "grid-column: span " + (j - i0), text: lab }));
      i0 = j;
    }
    score.appendChild(brow);
    var head = el("div", { cls: "sp-hrow" }, [el("span", { cls: "sp-corner sp-key", text: "Calls in order" })]);
    S.ms.forEach(function (m, i) {
      /* the first call of a stage carries the stage's name; the narrow layout, which has no brackets, shows it */
      var first = i === 0 || S.ms[i - 1].stage !== m.stage;
      var grp = m.stage >= 0 ? "Stage " + (m.stage + 1) : (i === 0 ? "Before" : "After");
      head.appendChild(el("button", { type: "button", cls: "sp-col k-" + m.kind + (i === S.cur ? " is-cur" : "") + (first ? " is-first" : ""), "data-grp": first ? grp : null, "aria-pressed": String(i === S.cur),
        "aria-label": (i + 1) + ". " + m.label + (m.stage >= 0 ? ", stage " + (m.stage + 1) + " of " + I.nstages : ""), "data-i": String(i),
        onclick: function () { S.stop(); S.go(i); } }, [el("span", { cls: "sp-short", text: m.short }), el("span", { cls: "sp-n", text: String(i + 1) })]));
    });
    score.appendChild(head);
    var grid = el("div", { cls: "sp-rows" });
    var lastLayer = null;
    vars.forEach(function (v) {
      if (v.layer !== lastLayer) {
        var L = (D.layers.filter(function (l) { return l.id === v.layer; })[0] || {}).label || v.layer;
        grid.appendChild(el("div", { cls: "sp-lrow", text: L }));
        lastLayer = v.layer;
      }
      var row = el("div", { cls: "sp-row" + (S.ms[S.cur].touch[v.id] ? " is-hit" : "") }, [el("span", { cls: "sp-vname" + (v.origin === "added" ? " is-added" : "") }, [brk(v.name)])]);
      S.ms.forEach(function (m, i) {
        var t = m.touch[v.id];
        row.appendChild(el("span", { cls: "sp-cell" + (i === S.cur ? " is-cur" : "") }, t ? [el("i", { cls: "sp-dot d-" + t + " k-" + m.kind, title: (t === "w" ? "written" : "read") })] : []));
      });
      grid.appendChild(row);
    });
    score.appendChild(grid);
    root.appendChild(el("div", { cls: "sp-scorewrap" }, [score]));
    root.appendChild(el("div", { cls: "wk-key sp-legend" }, [
      el("span", {}, [el("b", { cls: "sp-lk k-explicit", text: "E" }), "explicit right-hand side"]),
      el("span", {}, [el("b", { cls: "sp-lk k-implicit", text: "S" }), "implicit solve"]),
      el("span", {}, [el("b", { cls: "sp-lk k-implicit", text: "H" }), "stiff right-hand-side hook"]),
      el("span", {}, [el("b", { cls: "sp-lk k-post", text: "P" }), "post-step (recovery)"]),
      el("span", {}, [el("b", { cls: "sp-lk k-post", text: "p" }), "short preparation"]),
      el("span", {}, [el("b", { cls: "sp-lk k-post", text: "q" }), "short follow-up"]),
      el("span", {}, [el("b", { cls: "sp-lk k-around", text: "B" }), "before the step"]),
      el("span", {}, [el("b", { cls: "sp-lk k-around", text: "R" }), "end-of-step repair"]),
      el("span", {}, [el("b", { cls: "sp-lk k-around", text: "A" }), "diagnostics"]),
      el("span", {}, [el("i", { cls: "sp-dot d-w k-post" }), "writes"]),
      el("span", {}, [el("i", { cls: "sp-dot d-r k-post" }), "reads"])
    ]));

    /* the current call */
    var m = S.ms[S.cur];
    var card = el("section", { cls: "wk-card sp-card k-" + m.kind, "aria-live": "polite", "aria-label": "Current call" });
    card.appendChild(el("p", { cls: "sp-where", text: "Call " + (S.cur + 1) + " of " + S.ms.length + (m.stage >= 0 ? ", integrator stage " + (m.stage + 1) + " of " + I.nstages : "") }));
    card.appendChild(el("h4", {}, [m.label]));
    card.appendChild(el("p", { cls: "sp-group" }, ["Schedule group ", el("code", {}, [brk(m.group)])]));
    var why = whySentence(S, m); if (why) card.appendChild(why);
    if (m.rts.length) {
      var ul = el("ul", { cls: "sp-rts" });
      m.rts.forEach(function (r) {
        var x = rw(S, r);
        var names = function (ids) { return ids.map(function (id) { var v = S.vById[id]; return v ? v.name : id; }).join("; "); };
        ul.appendChild(el("li", { cls: r.origin === "added" ? "is-added" : "is-stock" }, [
          r.href ? el("a", { href: link(r.href), cls: "sp-rn" }, [brk(r.name)]) : el("code", { cls: "sp-rn" }, [brk(r.name)]),
          el("span", { cls: "wk-tag" + (r.origin === "added" ? " added" : " explicit"), text: r.origin === "added" ? "added" : "stock" }),
          x.writes.length ? el("span", { cls: "sp-rw" }, [el("b", { text: "writes " }), brk(names(x.writes))]) : null,
          x.reads.length ? el("span", { cls: "sp-rw" }, [el("b", { text: "reads " }), brk(names(x.reads))]) : null
        ]));
      });
      card.appendChild(ul);
    } else card.appendChild(el("p", { text: "No resistive or stock AsterX routine on the map runs in this call with these settings." }));
    root.appendChild(card);
    if (S.note) root.appendChild(el("p", { cls: "wk-sentence sp-note", "aria-live": "polite", text: S.note }));
  }

  W["step-player"] = function (fig, options) {
    var D = window.MAP_DATA, WD = window.WIDGET_DATA;
    if (!D || !WD || !WD.steps || !WD.steps.integrators) return;
    options = options || {};
    var steps = WD.steps;
    steps.rule_text = steps.rule_text || {};
    var S = fig._stepPlayer = { D: D, steps: steps, M: {}, sw: {}, vById: {}, cur: 0, timer: null, note: "" };
    D.switches.forEach(function (s) { S.M[s.id] = s; S.sw[s.id] = s["default"]; });
    D.variables.forEach(function (v) { S.vById[v.id] = v; });
    S.method = steps.accepted.indexOf(options.method) >= 0 ? options.method : steps.accepted[0];
    if (options.charge) S.sw.charge = options.charge;
    if (options.hofv) S.sw.hofv = options.hofv;
    Array.prototype.forEach.call(fig.children, function (c) { if (c.tagName !== "FIGCAPTION") { c.setAttribute("hidden", ""); c.classList.add("sp-fallback"); } });
    S.root = el("div", { cls: "wk sp" });
    var cap = fig.querySelector("figcaption");
    fig.insertBefore(S.root, cap && cap === fig.firstElementChild ? cap.nextSibling : fig.firstChild);
    fig.classList.add("fig-wide");

    function focusAfter(sel) { var b = S.root.querySelector(sel); if (b) b.focus(); }
    S.redraw = function (ctl, v) {
      var before = S.ms ? S.ms.reduce(function (n, m) { return n + m.rts.length; }, 0) : 0;
      render(fig, S);
      var after = S.ms.reduce(function (n, m) { return n + m.rts.length; }, 0);
      S.note = "";
      if (ctl !== "method" && after !== before) S.note = (S.M[ctl] ? S.M[ctl].param : ctl) + " = " + v + " brings the routine calls in one step from " + before + " to " + after + ".";
      else if (ctl === "method") S.note = "With " + v + ", one step has " + S.ms.length + " calls.";
      render(fig, S);
      focusAfter('button[data-ctl="' + ctl + '"][data-v="' + v + '"]');
    };
    S.go = function (i) {
      S.cur = Math.max(0, Math.min(S.ms.length - 1, i));
      var hadFocus = S.root.contains(document.activeElement) ? document.activeElement : null;
      var key = hadFocus && (hadFocus.getAttribute("aria-label") || "");
      render(fig, S);
      if (hadFocus) {
        if (/^\d+\. /.test(key)) focusAfter('.sp-col[data-i="' + S.cur + '"]');
        else if (key === "Previous call" || key === "Next call") { var b = S.root.querySelector('[aria-label="' + key + '"]'); if (b && !b.disabled) b.focus(); else focusAfter(".sp-play"); }
        else if (key === "Pause" || key === "Play the step") focusAfter(".sp-play");
      }
      var col = S.root.querySelector(".sp-col.is-cur");
      var wrap = S.root.querySelector(".sp-scorewrap");
      if (col && wrap && wrap.scrollWidth > wrap.clientWidth) wrap.scrollLeft = Math.max(0, col.offsetLeft - wrap.clientWidth / 2);
    };
    S.stop = function () { if (S.timer) { clearInterval(S.timer); S.timer = null; } };
    S.toggle = function () {
      if (S.timer) { S.stop(); S.go(S.cur); return; }
      if (S.cur >= S.ms.length - 1) S.cur = 0;
      S.timer = setInterval(function () {
        if (!document.documentElement.contains(fig) || S.cur >= S.ms.length - 1) { S.stop(); if (document.documentElement.contains(fig)) S.go(S.cur); return; }
        S.go(S.cur + 1);
      }, 1600);
      S.go(S.cur);
    };
    render(fig, S);
  };
})();
