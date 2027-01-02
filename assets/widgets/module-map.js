/* Module map widget.
   Form "strata": every layer of a resistive run, from the driver up, with the routines of each
   layer placed in the stage of the time step where they run. Form "stack": the parameter-file
   switches beside a stack of the layers they bring in, with a link to the full map.
   Everything shown comes from window.MAP_DATA (written by docs/build.py from map-layout.json
   and the generated code data). State lives on the figure element. */
(function () {
  "use strict";
  var W = window.AsterXWidgets = window.AsterXWidgets || {};
  var NS = "http://www.w3.org/2000/svg";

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
  function svg(tag, attrs) {
    var e = document.createElementNS(NS, tag);
    for (var k in (attrs || {})) e.setAttribute(k, attrs[k]);
    return e;
  }
  /* "ref-x.html#id" -> the link that works in this edition (pages or single file). */
  function link(h) {
    var m = /^([\w-]+)\.html(?:#(.*))?$/.exec(h || "");
    if (!m) return h || "";
    return window.AsterXSite ? window.AsterXSite.href(m[1], m[2] || "") : h;
  }
  /* A code name with break points after "_", "/" and "::" so it never breaks mid-word. */
  function brk(name) {
    var f = document.createDocumentFragment();
    var parts = String(name).split(/(_|\/|::|, )/);
    parts.forEach(function (p, i) {
      if (!p) return;
      /* also allow a break where a lower-case letter meets an upper-case one (CheckResistive|Params) */
      p.replace(/([a-z0-9])([A-Z][a-z])/g, "$1\u0001$2").split("\u0001").forEach(function (q, i) {
        if (i) f.appendChild(document.createElement("wbr"));
        f.appendChild(document.createTextNode(q));
      });
      /* no break before a tail of one or two letters (Eflux_z stays whole) */
      if ((p === "_" || p === "/" || p === "::" || p === ", ") && (parts[i + 1] || "").length > 2) f.appendChild(document.createElement("wbr"));
    });
    return f;
  }
  function sr(text) { return el("span", { cls: "mm-sr", text: text }); }
  function on(when, st) {
    if (!when) return true;
    if (Array.isArray(when)) {            // a list of alternatives: any one is enough
      for (var i = 0; i < when.length; i++) if (on(when[i], st)) return true;
      return when.length === 0;
    }
    for (var k in when) if (st[k] !== when[k]) return false;
    return true;
  }
  function plural(n, one, many) { return n + " " + (n === 1 ? one : many); }
  function listText(a) {
    if (a.length <= 1) return a.join("");
    return a.slice(0, -1).join(", ") + " and " + a[a.length - 1];
  }

  /* ---------------------------------------------------------------- model */

  function Model(D) {
    var m = { D: D, byId: {} };
    ["switches", "layers", "stages", "files", "variables", "routines", "modifiers"].forEach(function (k) {
      (D[k] || []).forEach(function (x) { m.byId[k + ":" + x.id] = x; });
    });
    m.get = function (kind, id) { return m.byId[kind + ":" + id]; };
    return m;
  }
  function effective(D, st) {
    /* a switch whose requirement is not met keeps its default */
    var e = {};
    D.switches.forEach(function (s) { e[s.id] = st[s.id]; });
    D.switches.forEach(function (s) { if (!on(s.requires, e)) e[s.id] = s["default"]; });
    return e;
  }
  function rwOf(r, st) {
    /* what a routine reads and writes with these switch settings */
    var v = (r.rw || []).filter(function (x) { return on(x.when, st); })[0] || r;
    return { reads: v.reads || [], writes: v.writes || [] };
  }
  function status(x, st) {
    if (!on(x.when, st)) return "off";
    if (x.hiddenWhen && on(x.hiddenWhen, st)) return "replaced";
    if (x.changedWhen && on(x.changedWhen, st)) return "changed";
    return "on";
  }
  function activeSets(D, st) {
    var s = { routines: {}, variables: {}, files: {}, layers: {} };
    ["routines", "variables", "files"].forEach(function (k) {
      D[k].forEach(function (x) { var t = status(x, st); if (t === "on" || t === "changed") s[k][x.id] = t; });
    });
    D.layers.forEach(function (l) {
      if (!on(l.when, st)) return;
      var any = ["routines", "variables", "files"].some(function (k) {
        return D[k].some(function (x) { return x.layer === l.id && s[k][x.id]; });
      });
      if (any) s.layers[l.id] = true;
    });
    return s;
  }
  function counts(D, st) {
    var a = activeSets(D, st), c = { layers: 0, routines: 0, variables: 0, files: 0, changed: 0 };
    D.layers.forEach(function (l) { if (a.layers[l.id] && l.origin === "added") c.layers++; });
    ["routines", "variables", "files"].forEach(function (k) {
      D[k].forEach(function (x) { if (a[k][x.id] && x.origin === "added" && a.layers[x.layer]) c[k]++; });
    });
    c.allFiles = D.files.filter(function (f) { return f.origin === "added"; }).length;
    D.routines.forEach(function (r) { if (a.routines[r.id] === "changed") c.changed++; });
    return c;
  }
  function summarySentence(D, st) {
    if (st.resistive !== "yes") return [el("b", { text: "Stock AsterX, ideal GRMHD." }), " Set the first line to yes to see what resistive mode adds."];
    var c = counts(D, st);
    return ["With these settings a run uses ", el("b", { text: plural(c.layers, "added layer", "added layers") }), ": ",
      el("b", { text: plural(c.routines, "routine", "routines") }), ", ",
      el("b", { text: plural(c.variables, "variable", "variables") }), " and ",
      el("b", { text: c.files + " of the " + c.allFiles + " added files" }), ". It changes ",
      el("b", { text: plural(c.changed, "stock routine", "stock routines") }), "."];
  }
  function diffSentence(D, before, after, sw, value) {
    var a = activeSets(D, before), b = activeSets(D, after), added = [], gone = [];
    D.routines.forEach(function (r) {
      if (b.routines[r.id] && !a.routines[r.id]) added.push(r.name);
      if (a.routines[r.id] && !b.routines[r.id]) gone.push(r.name);
    });
    var addV = D.variables.filter(function (v) { return b.variables[v.id] && !a.variables[v.id]; }).length;
    var goneV = D.variables.filter(function (v) { return a.variables[v.id] && !b.variables[v.id]; }).length;
    var mod = (D.modifiers || []).filter(function (x) { return on(x.when, after) !== on(x.when, before); });
    var parts = [];
    if (added.length) parts.push("adds " + plural(added.length, "routine", "routines") + (addV ? " and " + plural(addV, "variable", "variables") : ""));
    else if (addV) parts.push("adds " + plural(addV, "variable", "variables"));
    if (gone.length) parts.push("removes " + plural(gone.length, "routine", "routines") + (goneV ? " and " + plural(goneV, "variable", "variables") : ""));
    else if (goneV) parts.push("removes " + plural(goneV, "variable", "variables"));
    mod.forEach(function (x) {
      var t = D.routines.filter(function (r) { return r.id === x.target; })[0];
      if (t) parts.push((on(x.when, after) ? "changes how " : "restores the plain ") + t.name + (on(x.when, after) ? " works" : ""));
    });
    var lead = sw.param + " = " + value;
    if (!parts.length) return lead + " changes nothing else on the map with the other settings as they are.";
    return lead + " " + listText(parts) + (added.length && added.length <= 4 ? ": " + listText(added) + "." : ".");
  }

  /* --------------------------------------------------------------- pieces */

  function glyph(where) {
    /* small cube showing where a quantity sits in the cell */
    var s = svg("svg", { viewBox: "0 0 16 16", width: "15", height: "15", "aria-hidden": "true", "class": "mm-glyph", focusable: "false" });
    if (where === "scalar") { s.appendChild(svg("circle", { cx: 8, cy: 8, r: 4.2, "class": "g-line" })); s.appendChild(svg("circle", { cx: 8, cy: 8, r: 1.6, "class": "g-mark" })); return s; }
    s.appendChild(svg("path", { d: "M2 5.5 L8 2.5 L14 5.5 L14 11 L8 14 L2 11 Z M2 5.5 L8 8.5 L14 5.5 M8 8.5 L8 14", "class": "g-line" }));
    if (where === "cell") s.appendChild(svg("circle", { cx: 8, cy: 8.6, r: 1.8, "class": "g-mark" }));
    else if (where === "face") s.appendChild(svg("path", { d: "M8 8.5 L14 5.5 L14 11 L8 14 Z", "class": "g-fill" }));
    else if (where === "edge") s.appendChild(svg("path", { d: "M8 8.5 L8 14", "class": "g-edge" }));
    else if (where === "vertex") s.appendChild(svg("circle", { cx: 8, cy: 14, r: 1.9, "class": "g-mark" }));
    return s;
  }
  var WHERE = { cell: "cell centre", face: "cell faces", edge: "cell edges", vertex: "cell vertices", scalar: "one value per grid" };

  function switchRows(fig, S, big) {
    var D = S.D, st = S.st, eff = effective(D, st);
    var box = el("div", { cls: "mm-switches" });
    D.switches.forEach(function (sw, i) {
      var ok = on(sw.requires, eff);
      var seg = el("div", { cls: "wk-seg", role: "group", "aria-label": sw.label + " (" + sw.param + ")" });
      sw.values.forEach(function (v) {
        seg.appendChild(el("button", {
          type: "button", "aria-pressed": String(eff[sw.id] === v), disabled: !ok, "data-sw": sw.id, "data-v": v, text: v,
          onclick: function () { S.set(sw, v); }
        }));
      });
      var key = sw.href ? el("a", { href: link(sw.href), cls: "key", title: sw.summary }, [brk(sw.param)]) : el("span", { cls: "key" }, [brk(sw.param)]);
      var row = el("div", { cls: "wk-line mm-swline" + (ok ? "" : " off") + (big && i === 0 ? " mm-big" : "") }, [
        el("span", { cls: "ln", "aria-hidden": "true", text: String(i + 1) }), key, el("span", { cls: "eqs", "aria-hidden": "true", text: "=" }), seg
      ]);
      if (!ok) {
        var need = Object.keys(sw.requires || {}).map(function (k) { var o = S.M.get("switches", k); return (o ? o.param : k) + " = " + sw.requires[k]; });
        row.appendChild(el("span", { cls: "why", text: "Takes effect only with " + listText(need) + "." }));
      }
      box.appendChild(row);
    });
    return box;
  }

  /* ------------------------------------------------------------ strata */

  function routineButton(S, r, stt, tr) {
    var b = el("button", { type: "button", cls: "mm-item mm-rt " + (r.origin === "added" ? "is-added" : "is-stock") + " st-" + stt + (tr ? " tr-" + tr : ""),
      "data-key": "routines:" + r.id, "aria-pressed": String(!!(S.sel && S.sel.kind === "routines" && S.sel.id === r.id)),
      onclick: function () { S.select("routines", r.id); } });
    var nm = r.name, pre = "";
    var m = /^(AsterX_Resistive_|AsterX_)(.+)$/.exec(nm);
    if (m) { pre = m[1]; nm = m[2]; }
    if (pre) b.appendChild(el("span", { cls: "mm-pre" }, [brk(pre)]));
    b.appendChild(el("span", { cls: "mm-nm" }, [brk(nm)]));
    var chips = [];
    if (stt === "changed") chips.push(["changed", "changed"]);
    if (stt === "replaced") chips.push(["replaced", "replaced"]);
    (S.D.modifiers || []).forEach(function (x) { if (x.target === r.id && on(x.when, S.eff)) chips.push(["mod", x.id === "m_hofv_pv" ? "point values" : "modified"]); });
    if (r.needs && r.needs.length) chips.push(["opt", "optional"]);
    if (tr) chips.push(["trace", tr === "w" ? "writes" : tr === "r" ? "reads" : tr === "rw" ? "reads, writes" : "selected"]);
    if (chips.length) b.appendChild(el("span", { cls: "mm-chips" }, chips.map(function (c) { return el("span", { cls: "mm-chip c-" + c[0], text: c[1] }); })));
    if (r.needs && r.needs.length) b.className += " is-optional";
    return b;
  }
  function varButton(S, v, tr) {
    var where = (v.placement && v.placement[0] && v.placement[0].where) || v.centering;
    var b = el("button", { type: "button", cls: "mm-item mm-var " + (v.origin === "added" ? "is-added" : "is-stock") + (tr ? " tr-" + tr : ""),
      "data-key": "variables:" + v.id, "aria-pressed": String(!!(S.sel && S.sel.kind === "variables" && S.sel.id === v.id)),
      onclick: function () { S.select("variables", v.id); } }, [glyph(where), el("span", { cls: "mm-nm" }, [brk(v.name)]), sr(", " + (WHERE[where] || where))]);
    if (v.needs && v.needs.length) { b.className += " is-optional"; b.appendChild(el("span", { cls: "mm-chip c-opt", text: "optional" })); }
    if (tr) b.appendChild(el("span", { cls: "mm-chip c-trace", text: tr === "w" ? "written" : tr === "r" ? "read" : tr === "rw" ? "read, written" : "selected" }));
    return b;
  }
  function traceMap(S) {
    /* what the selected (or default) item touches: id -> "r" | "w" | "rw" | "sel" */
    var t = {}, D = S.D, a = S.act, key = S.sel || S.trace;
    if (!key) return t;
    function add(k, id, how) { var o = t[k + ":" + id]; t[k + ":" + id] = o && o !== how ? "rw" : how; }
    if (key.kind === "variables") {
      t["variables:" + key.id] = "sel";
      D.routines.forEach(function (r) {
        if (!a.routines[r.id]) return;
        var x = rwOf(r, S.eff);
        if (x.writes.indexOf(key.id) >= 0) add("routines", r.id, "w");
        if (x.reads.indexOf(key.id) >= 0) add("routines", r.id, "r");
      });
    } else if (key.kind === "routines") {
      var r = S.M.get("routines", key.id);
      t["routines:" + key.id] = "sel";
      if (r) {
        var y = rwOf(r, S.eff);
        y.writes.forEach(function (id) { add("variables", id, "w"); });
        y.reads.forEach(function (id) { add("variables", id, "r"); });
      }
    }
    return t;
  }

  function detailPanel(S) {
    var sel = S.sel, D = S.D, M = S.M, x = M.get(sel.kind, sel.id);
    if (!x) return null;
    var head = el("h4", { tabindex: "-1", cls: "mm-ph" });
    var body = el("div", { cls: "mm-pbody" });
    var dl = el("dl");
    function row(k, v) { if (v === null || v === undefined || v === "" || (v.length === 0)) return; dl.appendChild(el("dt", { text: k })); dl.appendChild(el("dd", {}, Array.isArray(v) ? v : [v])); }
    function goBtn(kind, id) {
      var o = M.get(kind, id); if (!o) return null;
      return el("button", { type: "button", cls: "mm-go", onclick: function () { S.select(kind, id); } }, [brk(o.name || o.label || o.path)]);
    }
    function joinNodes(arr) { var out = []; arr.filter(Boolean).forEach(function (n, i) { if (i) out.push(" "); out.push(n); }); return out; }
    function needNodes(arr) { var out = []; (arr || []).forEach(function (n, i) { if (i) out.push(" and "); out.push(el("code", {}, [brk(n)])); }); return out; }
    var refHref = x.href;
    if (sel.kind === "routines") {
      head.appendChild(brk(x.name));
      body.appendChild(el("p", { text: x.summary || "" }));
      var stt = status(x, S.eff);
      if (stt === "changed" && x.change) body.appendChild(el("p", { cls: "mm-change" }, [el("span", { cls: "wk-tag added", text: "Changed by resistive mode" }), " ", x.change]));
      if (stt === "replaced") {
        var rep = D.routines.filter(function (r) { return r.stage === x.stage && r.origin === "added" && S.act.routines[r.id] && r.layer === "recovery"; })[0];
        body.appendChild(el("p", { cls: "mm-change" }, [el("span", { cls: "wk-tag", text: "Not scheduled in resistive mode" })].concat(rep ? [" ", "Its place is taken by ", goBtn("routines", rep.id), "."] : [])));
      }
      (D.modifiers || []).forEach(function (m) { if (m.target === x.id && on(m.when, S.eff)) body.appendChild(el("p", { cls: "mm-change" }, [el("span", { cls: "wk-tag added", text: "Setting in effect" }), " ", m.summary])); });
      var stg = M.get("stages", x.stage), lay = M.get("layers", x.layer);
      if (x.needs && x.needs.length) body.appendChild(el("p", { cls: "mm-change" }, [el("span", { cls: "wk-tag", text: "Optional" }), " Runs only with "].concat(needNodes(x.needs), [", which is not the default."])));
      row("Stage", stg ? stg.label : x.stage);
      row("Layer", lay ? lay.label : x.layer);
      /* the bins that hold with the switches on screen; the conditions are on the reference page */
      var bat = (x.binsAt || []).filter(function (v) { return on(v.when, S.eff); })[0];
      var bins = (bat ? bat.bins : []).map(function (b) { return el("span", { cls: "mm-bin" }, [el("code", {}, [brk(b)])]); });
      if (bins.length) bins.push(el("span", { cls: "mm-fsum", text: "With the settings shown and every other setting at its default. The reference entry gives each condition." }));
      row("Scheduled in", bins);
      var f = M.get("files", x.file);
      /* a stock routine may name the file of its resistive-run replacement: show that file only in the runs that use it */
      if (f && (x.origin !== "stock" || on(f.when, S.eff))) row("File", f.href ? el("a", { href: link(f.href) }, [brk(f.path)]) : el("code", {}, [brk(f.path)]));
      var xrw = rwOf(x, S.eff);
      row("Reads", joinNodes(xrw.reads.map(function (id) { return goBtn("variables", id); })));
      row("Writes", joinNodes(xrw.writes.map(function (id) { return goBtn("variables", id); })));
      if (x.declaredOnly && x.declaredOnly.length) row("Declared, not written", joinNodes(x.declaredOnly.map(function (id) { return goBtn("variables", id); })).concat([el("span", { cls: "mm-fsum", text: "The schedule declares this write; the routine's code does not make it." })]));
    } else if (sel.kind === "variables") {
      head.appendChild(brk(x.name));
      if (x.tex && window.MathJax) body.appendChild(el("p", { cls: "mm-tex", text: "\\(" + x.tex + "\\)" }));
      body.appendChild(el("p", { text: x.summary || "" }));
      (x.optional || []).forEach(function (o) {
        body.appendChild(el("p", { cls: "mm-change" }, [el("span", { cls: "wk-tag", text: "Optional" }), " "].concat(
          x.needs ? ["Stored only with "] : [el("code", {}, [brk(o.groups.join(", "))]), " " + (o.groups.length === 1 ? "is" : "are") + " stored only with "],
          needNodes(o.needs), [", which is not the default."])));
      });
      var places = (x.placement || []).map(function (p) { return el("span", { cls: "mm-bin" }, [glyph(p.where), " ", el("code", {}, [brk(p.thorn + "::" + p.group)]), " on " + (WHERE[p.where] || p.where)]); });
      row("Where it lives", places.length ? places : (WHERE[x.centering] || x.centering));
      var lay2 = M.get("layers", x.layer);
      row("Layer", lay2 ? lay2.label : x.layer);
      var wr = [], rd = [];
      D.routines.forEach(function (r) {
        if (!S.act.routines[r.id]) return;
        var rr = rwOf(r, S.eff);
        if (rr.writes.indexOf(x.id) >= 0) wr.push(goBtn("routines", r.id));
        if (rr.reads.indexOf(x.id) >= 0) rd.push(goBtn("routines", r.id));
      });
      row("Written by", joinNodes(wr));
      row("Read by", joinNodes(rd));
      if (x.checkpointed !== undefined) row("Checkpointed", x.checkpointed ? "yes" : "no");
    } else if (sel.kind === "stages") {
      head.textContent = x.label;
      body.appendChild(el("p", { text: x.summary || "" }));
      row("Schedule group", el("code", {}, [brk(x.group)]));
      if (x.repeats) row("Runs", x.repeats);
      if (x.once) row("Runs", "once, before the first step");
      row("Routines here", joinNodes(D.routines.filter(function (r) { return r.stage === x.id && S.act.routines[r.id]; }).map(function (r) { return goBtn("routines", r.id); })));
      refHref = "";
    } else if (sel.kind === "layers") {
      head.textContent = x.label;
      body.appendChild(el("p", { text: x.summary || "" }));
      row("Origin", x.origin === "added" ? "added by resistive mode" : "stock AsterX and CarpetX");
      var fl = D.files.filter(function (f) { return f.layer === x.id && S.act.files[f.id]; });
      row("Files", fl.map(function (f) { return el("span", { cls: "mm-bin" }, [f.href ? el("a", { href: link(f.href) }, [brk(f.path)]) : el("code", {}, [brk(f.path)]), el("span", { cls: "mm-fsum", text: f.summary || "" })]); }));
      refHref = "";
    }
    var close = el("button", { type: "button", cls: "wk-btn mm-back", onclick: function () { S.close(); } }, ["Back to the map"]);
    var foot = el("div", { cls: "mm-pfoot" }, [close, refHref ? el("a", { cls: "mm-ref", href: link(refHref) }, ["Reference entry"]) : null]);
    if (dl.childNodes.length) body.appendChild(dl);
    return el("section", { cls: "wk-card mm-panel", "aria-label": "Details" }, [head, body, foot]);
  }

  function renderStrata(fig, S) {
    var D = S.D, a = S.act, t = traceMap(S);
    var root = S.root;
    root.textContent = "";
    var top = el("div", { cls: "mm-top" }, [
      el("div", { cls: "wk-parfile mm-par" }, [el("div", { cls: "wk-parfile-head" }, [el("span", { text: "Parameter file" }), el("span", { text: "Pick a value" })]), switchRows(fig, S, false)]),
      legend()
    ]);
    root.appendChild(top);
    root.appendChild(el("p", { cls: "wk-sentence mm-sum" }, summarySentence(D, S.eff)));
    root.appendChild(el("p", { cls: "wk-sentence mm-diff", "aria-live": "polite", text: S.diff || "" }));

    var stages = D.stages;
    var grid = el("div", { cls: "mm-grid", style: "--mm-n:" + stages.length });
    var headRow = el("div", { cls: "mm-row mm-head" }, [el("div", { cls: "mm-corner", text: "Layer, from the driver up" })]);
    stages.forEach(function (s) {
      var kind = s.id === "explicit" ? " s-explicit" : s.id === "implicit" ? " s-implicit" : "";
      headRow.appendChild(el("button", { type: "button", cls: "mm-stage" + kind, "data-key": "stages:" + s.id,
        "aria-pressed": String(!!(S.sel && S.sel.kind === "stages" && S.sel.id === s.id)),
        onclick: function () { S.select("stages", s.id); } }, [el("span", { cls: "mm-stl", text: s.label }), s.repeats ? el("span", { cls: "mm-rep", text: s.header || "each integrator stage" }) : null]));
    });
    grid.appendChild(headRow);
    var rows = [];
    D.layers.slice().reverse().forEach(function (l) {
      if (!a.layers[l.id]) return;
      var vs = D.variables.filter(function (v) { return v.layer === l.id && a.variables[v.id]; });
      var fs = D.files.filter(function (f) { return f.layer === l.id && a.files[f.id]; });
      var lh = el("div", { cls: "mm-lhead" }, [
        el("button", { type: "button", cls: "mm-ltitle", "data-key": "layers:" + l.id, "aria-pressed": String(!!(S.sel && S.sel.kind === "layers" && S.sel.id === l.id)),
          onclick: function () { S.select("layers", l.id); } }, [l.label]),
        el("div", { cls: "mm-lmeta" }, [el("span", { cls: "wk-tag" + (l.origin === "added" ? " added" : ""), text: l.origin === "added" ? "Added" : "Stock" }), " ", el("span", { text: plural(fs.length, "file", "files") })]),
        vs.length ? el("ul", { cls: "mm-vars" }, vs.map(function (v) { return el("li", {}, [varButton(S, v, t["variables:" + v.id])]); })) : null
      ]);
      var row = el("div", { cls: "mm-row mm-layer " + (l.origin === "added" ? "is-added" : "is-stock"), "data-layer": l.id }, [lh]);
      stages.forEach(function (s) {
        var cell = el("div", { cls: "mm-cell", "data-stage": s.label });
        D.routines.forEach(function (r) {
          if (r.layer !== l.id || r.stage !== s.id) return;
          var stt = status(r, S.eff);
          if (stt === "off") return;
          cell.appendChild(routineButton(S, r, stt, t["routines:" + r.id]));
        });
        if (l.id === "driver" && s.group) cell.appendChild(el("code", { cls: "mm-group" }, [brk(s.group)]));
        if (!cell.firstChild) cell.className += " is-empty";
        row.appendChild(cell);
      });
      grid.appendChild(row);
      rows.push(row);
    });
    root.appendChild(grid);
    if (D.notes && D.notes.length) root.appendChild(el("ul", { cls: "mm-notes" }, D.notes.map(function (n) { return el("li", { text: n }); })));
    root.appendChild(el("p", { cls: "mm-hint", text: "Pick a routine, variable, layer or stage to see what it does, what it reads and what it writes. The variable dEvec is traced until you pick something else." }));

    if (S.sel) {
      var p = detailPanel(S);
      if (p) {
        var anchor = grid.querySelector('[data-key="' + S.sel.kind + ":" + S.sel.id + '"]');
        var host = anchor ? anchor.closest(".mm-row") : null;
        if (host && host.nextSibling) grid.insertBefore(p, host.nextSibling); else grid.appendChild(p);
        if (window.AsterXSite && window.AsterXSite.typeset && window.MathJax && window.MathJax.typesetPromise) window.AsterXSite.typeset(p);
      }
    }
  }

  function legend() {
    return el("div", { cls: "mm-legend" }, [
      el("div", { cls: "wk-key" }, [
        el("span", {}, [el("i", { cls: "wk-sw explicit" }), "Stock AsterX"]),
        el("span", {}, [el("i", { cls: "wk-sw implicit" }), "Added by resistive mode"]),
        el("span", {}, [el("i", { cls: "wk-sw mm-sw-changed" }), "Stock, changed by it"]),
        el("span", {}, [el("i", { cls: "wk-sw mm-sw-opt" }), "Optional: needs one more setting"]),
        el("span", {}, [el("i", { cls: "mm-sw-col explicit" }), "Explicit stage"]),
        el("span", {}, [el("i", { cls: "mm-sw-col implicit" }), "Implicit stage"])
      ]),
      el("div", { cls: "wk-key mm-gkey" }, ["cell", "face", "edge", "vertex", "scalar"].map(function (w) { return el("span", {}, [glyph(w), w === "cell" ? "centre" : w]); }))
    ]);
  }

  /* ------------------------------------------------------------- stack */

  function renderStack(fig, S) {
    var D = S.D, a = S.act;
    var root = S.root;
    if (!S.svg) {
      root.textContent = "";
      S.par = el("div", { cls: "wk-parfile mm-par" });
      S.sum = el("p", { cls: "wk-sentence mm-sum" });
      S.diffEl = el("p", { cls: "wk-sentence mm-diff", "aria-live": "polite" });
      var more = el("a", { cls: "wk-btn wk-btn-primary mm-more", href: link("fit-map.html") }, ["Open the full module map"]);
      var left = el("div", { cls: "mm-stack-left" }, [S.par, S.sum, S.diffEl, more]);
      S.svg = svg("svg", { viewBox: "0 0 460 330", "class": "mm-iso", "aria-hidden": "true", focusable: "false" });
      S.slabs = {};
      D.layers.forEach(function (l) {
        var g = svg("g", { "class": "mm-slab " + (l.origin === "added" ? "is-added" : "is-stock") });
        var w = 120, dx = 48, dy = 34, T = 12;
        g.appendChild(svg("path", { "class": "f-top", d: "M0 0 L" + w + " 0 L" + (w + dx) + " " + (-dy) + " L" + dx + " " + (-dy) + " Z" }));
        g.appendChild(svg("path", { "class": "f-front", d: "M0 0 L" + w + " 0 L" + w + " " + T + " L0 " + T + " Z" }));
        g.appendChild(svg("path", { "class": "f-side", d: "M" + w + " 0 L" + (w + dx) + " " + (-dy) + " L" + (w + dx) + " " + (T - dy) + " L" + w + " " + T + " Z" }));
        g.appendChild(svg("path", { "class": "f-lead", d: "M" + (w + dx + 4) + " " + (T / 2 - dy) + " L" + (w + dx + 14) + " " + (T / 2 - dy) }));
        var tx = svg("text", { x: w + dx + 18, y: T / 2 - dy + 4, "class": "f-label" });
        tx.textContent = l.label;
        g.appendChild(tx);
        S.svg.appendChild(g);
        S.slabs[l.id] = g;
      });
      S.srList = el("ul", { cls: "mm-sr" });
      var art = el("div", { cls: "mm-stack-art" }, [S.svg, S.srList]);
      root.appendChild(el("div", { cls: "mm-stack-body" }, [left, art]));
    }
    S.par.textContent = "";
    S.par.appendChild(el("div", { cls: "wk-parfile-head" }, [el("span", { text: "your-run.par" }), el("span", { text: "Pick a value" })]));
    S.par.appendChild(switchRows(fig, S, true));
    S.sum.textContent = "";
    summarySentence(D, S.eff).forEach(function (n) { S.sum.appendChild(typeof n === "string" ? document.createTextNode(n) : n); });
    S.diffEl.textContent = S.diff || "";
    var shown = D.layers.filter(function (l) { return a.layers[l.id]; });
    var gap = 31, base = 300;
    var slot = 0;
    D.layers.forEach(function (l) {
      var g = S.slabs[l.id], vis = !!a.layers[l.id];
      var y = base - slot * gap;
      g.setAttribute("transform", "translate(6 " + (vis ? y : y + 16) + ")");
      g.style.opacity = vis ? "1" : "0";
      g.classList.toggle("is-new", vis && !!S.fresh[l.id]);
      if (vis) slot++;
    });
    S.svg.setAttribute("viewBox", "0 " + (base - (Math.max(shown.length, 1) - 1) * gap - 60) + " 460 " + ((Math.max(shown.length, 1) - 1) * gap + 84));
    S.srList.textContent = "";
    shown.slice().reverse().forEach(function (l) { S.srList.appendChild(el("li", { text: l.label + (l.origin === "added" ? ", added by resistive mode" : ", stock") })); });
    S.svg.setAttribute("aria-hidden", "true");
  }

  /* -------------------------------------------------------------- init */

  W["module-map"] = function (fig, options) {
    var D = window.MAP_DATA;
    if (!D || !D.layers) return;
    options = options || {};
    var form = options.form === "stack" ? "stack" : "strata";
    var M = Model(D);
    var st = {};
    D.switches.forEach(function (s) { st[s.id] = s["default"]; });
    st.resistive = "yes";
    var init = options.state || {};
    for (var k in init) if (st.hasOwnProperty(k)) st[k] = init[k];
    var S = fig._moduleMap = { D: D, M: M, st: st, sel: null, trace: null, diff: "", fresh: {}, form: form };
    /* the static fallback stays in the page for print and no-script readers */
    Array.prototype.forEach.call(fig.children, function (c) { if (c.tagName !== "FIGCAPTION") { c.setAttribute("hidden", ""); c.classList.add("mm-fallback"); } });
    S.root = el("div", { cls: "wk mm mm-" + form });
    var cap = fig.querySelector("figcaption");
    fig.insertBefore(S.root, cap && cap === fig.firstElementChild ? cap.nextSibling : fig.firstChild);
    if (form === "strata") fig.classList.add("fig-wide");

    function refresh() {
      S.eff = effective(D, S.st);
      S.act = activeSets(D, S.eff);
      if (S.sel && !(S.sel.kind === "stages" || (S.sel.kind === "layers" ? S.act.layers[S.sel.id] : S.act[S.sel.kind] && S.act[S.sel.kind][S.sel.id]) || (S.sel.kind === "routines" && status(M.get("routines", S.sel.id), S.eff) === "replaced"))) S.sel = null;
      S.trace = S.act.variables.v_dEvec ? { kind: "variables", id: "v_dEvec" } : null;
      if (form === "stack") renderStack(fig, S); else renderStrata(fig, S);
    }
    S.set = function (sw, v) {
      var before = effective(D, S.st);
      var beforeLayers = activeSets(D, before).layers;
      S.st[sw.id] = v;
      var after = effective(D, S.st);
      S.diff = diffSentence(D, before, after, sw, v);
      var nowLayers = activeSets(D, after).layers;
      S.fresh = {};
      for (var id in nowLayers) if (!beforeLayers[id]) S.fresh[id] = true;
      refresh();
      var b = S.root.querySelector('button[data-sw="' + sw.id + '"][data-v="' + v + '"]');
      if (b) b.focus();
    };
    S.select = function (kind, id) {
      var same = S.sel && S.sel.kind === kind && S.sel.id === id;
      if (same) { S.close(); return; }
      if (!S.sel) S.origin = kind + ":" + id;
      S.sel = { kind: kind, id: id };
      refresh();
      var h = S.root.querySelector(".mm-panel .mm-ph");
      if (h) h.focus({ preventScroll: true });
      var p = S.root.querySelector(".mm-panel");
      if (p && p.scrollIntoView) {
        var r = p.getBoundingClientRect();
        if (r.top < 60 || r.bottom > (window.innerHeight || 800)) p.scrollIntoView({ block: "nearest", behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth" });
      }
    };
    S.close = function () {
      var back = S.origin;
      S.sel = null; S.origin = null;
      refresh();
      var b = back && S.root.querySelector('[data-key="' + back + '"]');
      if (b) b.focus();
    };
    refresh();
  };
})();
