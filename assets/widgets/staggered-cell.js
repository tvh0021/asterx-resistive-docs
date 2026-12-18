/* Staggered cell widget: one grid cell, and where each variable of the module map lives on
   it (centre, faces, edges, vertices), stock and added by resistive mode, for second-order
   runs and with the fourth-order option. Placement comes from the grid centering of each
   variable group in MAP_DATA (generated from interface.ccl at the pinned commit).
   State lives on the figure element. */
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
  function svg(tag, attrs, text) {
    var e = document.createElementNS(NS, tag);
    for (var k in (attrs || {})) e.setAttribute(k, attrs[k]);
    if (text !== undefined) e.textContent = text;
    return e;
  }
  function link(h) {
    var m = /^([\w-]+)\.html(?:#(.*))?$/.exec(h || "");
    if (!m) return h || "";
    return window.AsterXSite ? window.AsterXSite.href(m[1], m[2] || "") : h;
  }
  function brk(name) {
    var f = document.createDocumentFragment(), parts = String(name).split(/(_|::|, )/);
    parts.forEach(function (p, i) {
      if (!p) return;
      f.appendChild(document.createTextNode(p));
      if ((p === "_" || p === "::" || p === ", ") && (parts[i + 1] || "").length > 2) f.appendChild(document.createElement("wbr"));
    });
    return f;
  }

  var WHERE = [
    { id: "cell", label: "Cell centre", codes: ["ccc"] },
    { id: "face", label: "Faces", codes: ["vcc", "cvc", "ccv"] },
    { id: "edge", label: "Edges", codes: ["cvv", "vcv", "vvc"] },
    { id: "vertex", label: "Vertices", codes: ["vvv"] }
  ];
  var AXIS = { vcc: "x", cvc: "y", ccv: "z", cvv: "x", vcv: "y", vvc: "z" };
  /* oblique projection (an isometric one would draw the cell centre on top of the near
     vertex); "v" sits on the visible corner (1), "c" at the middle */
  var S0 = 150, CX = 165, CY = 225;
  function P(x, y, z) { return [CX + x * S0 * 0.95 - y * S0 * 0.5, CY + x * S0 * 0.22 + y * S0 * 0.42 - z * S0]; }
  function at(code) { return code.split("").map(function (c) { return c === "v" ? 1 : 0.5; }); }

  function codesOf(v) {
    var p = (v.placement || []).filter(function (x) { return x.centering; });
    if (p.length) return p.map(function (x) { return { code: x.centering, group: x.thorn + "::" + x.group }; });
    var w = WHERE.filter(function (x) { return x.id === v.centering; })[0];
    return w ? w.codes.map(function (c) { return { code: c, group: "" }; }) : [];
  }
  function whereOf(code) { return WHERE.filter(function (w) { return w.codes.indexOf(code) >= 0; })[0]; }

  W["staggered-cell"] = function (fig, options) {
    var D = window.MAP_DATA;
    if (!D || !D.variables) return;
    options = options || {};
    var M = {}; D.switches.forEach(function (s) { M[s.id] = s; });
    var S = fig._cell = { hofv: options.hofv || "no", charge: options.charge || "derived", sel: options.select || "v_dEvec" };
    Array.prototype.forEach.call(fig.children, function (c) { if (c.tagName !== "FIGCAPTION") { c.setAttribute("hidden", ""); c.classList.add("sc-fallback"); } });
    var root = el("div", { cls: "wk sc" });
    var cap = fig.querySelector("figcaption");
    fig.insertBefore(root, cap && cap === fig.firstElementChild ? cap.nextSibling : fig.firstChild);

    function active(v) {
      var st = { resistive: "yes", hofv: S.hofv, charge: S.charge, speed: "no" };
      for (var k in (v.when || {})) if (st[k] !== v.when[k]) return false;
      return codesOf(v).length > 0;
    }
    function seg(label, id, values, names, href) {
      var g = el("div", { cls: "wk-seg", role: "group", "aria-label": label });
      values.forEach(function (val, i) {
        g.appendChild(el("button", { type: "button", "aria-pressed": String(S[id] === val), "data-ctl": id, "data-v": val, text: names[i], onclick: function () { S[id] = val; render(); focus('[data-ctl="' + id + '"][data-v="' + val + '"]'); } }));
      });
      return el("div", { cls: "sc-ctl" }, [href ? el("a", { cls: "wk-label", href: link(href), text: label }) : el("span", { cls: "wk-label", text: label }), g]);
    }
    function focus(sel) { var b = root.querySelector(sel); if (b) b.focus(); }

    function drawCube(vars, selV) {
      var s = svg("svg", { viewBox: "0 0 400 330", "class": "sc-cube", "aria-hidden": "true", focusable: "false" });
      var corners = { o: P(0, 0, 0) };
      function line(a, b, cls) { var p = P.apply(null, a), q = P.apply(null, b); return svg("line", { x1: p[0], y1: p[1], x2: q[0], y2: q[1], "class": cls }); }
      /* hidden edges dashed, visible edges solid */
      var hid = [[[0, 0, 0], [1, 0, 0]], [[0, 0, 0], [0, 1, 0]], [[0, 0, 0], [0, 0, 1]]];
      var vis = [[[1, 0, 0], [1, 1, 0]], [[0, 1, 0], [1, 1, 0]], [[1, 0, 0], [1, 0, 1]], [[0, 1, 0], [0, 1, 1]], [[1, 1, 0], [1, 1, 1]],
        [[0, 0, 1], [1, 0, 1]], [[0, 0, 1], [0, 1, 1]], [[1, 0, 1], [1, 1, 1]], [[0, 1, 1], [1, 1, 1]]];
      /* faces x=1, y=1, z=1 lightly filled */
      [[[1, 0, 0], [1, 1, 0], [1, 1, 1], [1, 0, 1]], [[0, 1, 0], [1, 1, 0], [1, 1, 1], [0, 1, 1]], [[0, 0, 1], [1, 0, 1], [1, 1, 1], [0, 1, 1]]].forEach(function (f) {
        s.appendChild(svg("polygon", { points: f.map(function (c) { return P.apply(null, c).join(","); }).join(" "), "class": "sc-face" }));
      });
      hid.forEach(function (e) { s.appendChild(line(e[0], e[1], "sc-edge hidden")); });
      vis.forEach(function (e) { s.appendChild(line(e[0], e[1], "sc-edge")); });
      /* axes */
      var ax = [["x", [1.25, 0, 0]], ["y", [0, 1.25, 0]], ["z", [0, 0, 1.25]]];
      ax.forEach(function (a) {
        var p = P(0, 0, 0), q = P.apply(null, a[1]);
        if (a[0] === "z") { p = P(0, 0, 1); q = P(0, 0, 1.3); }
        if (a[0] === "x") { p = P(1, 0, 0); q = P(1.25, 0, 0); }
        if (a[0] === "y") { p = P(0, 1, 0); q = P(0, 1.25, 0); }
        s.appendChild(svg("line", { x1: p[0], y1: p[1], x2: q[0], y2: q[1], "class": "sc-axis" }));
        s.appendChild(svg("text", { x: q[0] + (a[0] === "x" ? 6 : a[0] === "y" ? -14 : -4), y: q[1] + (a[0] === "z" ? -4 : 4), "class": "sc-axt" }, a[0]));
      });
      /* markers: every location used by an active variable, emphasised for the selected one */
      var used = {};
      vars.forEach(function (v) { codesOf(v).forEach(function (c) { var u = used[c.code] = used[c.code] || { added: false, stock: false }; u[v.origin === "added" ? "added" : "stock"] = true; }); });
      var selCodes = selV ? codesOf(selV).map(function (c) { return c.code; }) : [];
      Object.keys(used).forEach(function (code) {
        var u = used[code], w = whereOf(code); if (!w) return;
        var on = selCodes.indexOf(code) >= 0;
        var cls = "sc-mark " + (on ? (selV.origin === "added" ? "is-added" : "is-stock") + " is-sel" : (u.added && !u.stock ? "is-added" : "is-stock"));
        var c = at(code), p = P(c[0], c[1], c[2]);
        if (w.id === "cell") s.appendChild(svg("circle", { cx: p[0], cy: p[1], r: on ? 9 : 6.5, "class": cls }));
        else if (w.id === "vertex") s.appendChild(svg("circle", { cx: p[0], cy: p[1], r: on ? 9 : 6.5, "class": cls }));
        else if (w.id === "face") {
          var a = AXIS[code], d = 0.09, q;
          if (a === "x") q = [[1, .5 - d, .5 - d], [1, .5 + d, .5 - d], [1, .5 + d, .5 + d], [1, .5 - d, .5 + d]];
          if (a === "y") q = [[.5 - d, 1, .5 - d], [.5 + d, 1, .5 - d], [.5 + d, 1, .5 + d], [.5 - d, 1, .5 + d]];
          if (a === "z") q = [[.5 - d, .5 - d, 1], [.5 + d, .5 - d, 1], [.5 + d, .5 + d, 1], [.5 - d, .5 + d, 1]];
          s.appendChild(svg("polygon", { points: q.map(function (k) { return P.apply(null, k).join(","); }).join(" "), "class": cls }));
        } else if (w.id === "edge") {
          var b = AXIS[code], e0, e1, lo = 0.3, hi = 0.7;
          if (b === "x") { e0 = [lo, 1, 1]; e1 = [hi, 1, 1]; }
          if (b === "y") { e0 = [1, lo, 1]; e1 = [1, hi, 1]; }
          if (b === "z") { e0 = [1, 1, lo]; e1 = [1, 1, hi]; }
          var p0 = P.apply(null, e0), p1 = P.apply(null, e1);
          s.appendChild(svg("line", { x1: p0[0], y1: p0[1], x2: p1[0], y2: p1[1], "class": cls + " sc-emark" }));
        }
      });
      return s;
    }

    function render() {
      root.textContent = "";
      var vars = D.variables.filter(active);
      if (!vars.some(function (v) { return v.id === S.sel; })) S.sel = vars.filter(function (v) { return v.origin === "added"; })[0] ? vars.filter(function (v) { return v.origin === "added"; })[0].id : null;
      var selV = vars.filter(function (v) { return v.id === S.sel; })[0];
      root.appendChild(el("div", { cls: "sc-controls" }, [
        M.hofv ? seg("Order", "hofv", ["no", "yes"], ["Second order", "Fourth order"], M.hofv.href) : null,
        M.charge ? seg(M.charge.label, "charge", M.charge.values, M.charge.values, M.charge.href) : null
      ]));
      var lists = el("div", { cls: "sc-lists" });
      WHERE.forEach(function (w) {
        var here = vars.filter(function (v) { return codesOf(v).some(function (c) { return w.codes.indexOf(c.code) >= 0; }); });
        if (!here.length) return;
        lists.appendChild(el("div", { cls: "sc-where" }, [
          el("h5", { text: w.label }),
          el("ul", {}, here.map(function (v) {
            return el("li", {}, [el("button", { type: "button", cls: "sc-var " + (v.origin === "added" ? "is-added" : "is-stock"), "aria-pressed": String(v.id === S.sel), "data-v": v.id,
              onclick: function () { S.sel = v.id; render(); focus('.sc-var[data-v="' + v.id + '"]'); } }, [el("span", { cls: "sc-nm" }, [brk(v.name)]), v.origin === "added" ? el("span", { cls: "wk-tag added", text: "added" }) : null])]);
          }))
        ]));
      });
      var card = null;
      if (selV) {
        var places = codesOf(selV);
        card = el("section", { cls: "wk-card sc-card", "aria-live": "polite", "aria-label": "Selected variable" }, [
          el("h4", {}, [brk(selV.name)]),
          selV.tex && window.MathJax ? el("p", { cls: "sc-tex", text: "\\(" + selV.tex + "\\)" }) : null,
          el("p", { text: selV.summary || "" }),
          el("ul", { cls: "sc-places" }, places.map(function (c) {
            var w = whereOf(c.code), ax = AXIS[c.code];
            var what = w.id === "face" ? "face normal to " + ax : w.id === "edge" ? "edge along " + ax : w.id === "cell" ? "cell centre" : "vertex";
            return el("li", {}, [c.group ? el("code", {}, [brk(c.group)]) : null, " ", el("code", { cls: "sc-code", text: c.code }), " " + what]);
          })),
          selV.href ? el("a", { cls: "sc-ref", href: link(selV.href) }, ["Reference entry"]) : null
        ]);
      }
      var art = el("div", { cls: "sc-art" }, [drawCube(vars, selV),
        el("div", { cls: "wk-key sc-legend" }, [el("span", {}, [el("i", { cls: "wk-sw explicit" }), "stock AsterX"]), el("span", {}, [el("i", { cls: "wk-sw implicit" }), "added by resistive mode"])])]);
      root.appendChild(el("div", { cls: "sc-body" }, [art, el("div", { cls: "sc-side" }, [lists, card])]));
      root.appendChild(el("p", { cls: "sc-foot", text: "Each letter of a centering code is one direction, x, y, z: c is the middle of the cell in that direction and v its boundary. The drawing puts boundary positions on the near faces of the cell." }));
      if (card && window.AsterXSite && window.AsterXSite.typeset && window.MathJax && window.MathJax.typesetPromise) window.AsterXSite.typeset(card);
    }
    render();
  };
})();
