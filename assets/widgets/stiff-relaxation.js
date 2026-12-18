/* Stiff relaxation widget: the conduction term alone, as a model problem.
   With the fluid held fixed, the conduction term pulls the electric field toward its ideal
   value at the rate alpha*sigma. Over a stage of length h = d*dt (d = diagonal of the
   integrator's implicit tableau, from WIDGET_DATA.steps) the deviation from the ideal value
   is multiplied by 1 - K for an explicit (forward Euler) update and by 1/(1 + K) for an
   implicit (backward Euler) one, where K = h*alpha*sigma. Symbols come from
   WIDGET_DATA.notation. State lives on the figure element. */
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
  function fmt(x) {
    if (x === 0) return "0";
    var a = Math.abs(x);
    if (a >= 1e4 || a < 1e-2) { var e = Math.floor(Math.log10(a)), m = x / Math.pow(10, e); return (Math.round(m * 10) / 10) + "e" + e; }
    if (a >= 100) return String(Math.round(x));
    return String(Math.round(x * 100) / 100);
  }
  /* inline symbol: MathJax if the page has it, else the plain glyph */
  function sym(N, id, plain) {
    var s = N[id];
    var t = s && window.MathJax ? "\\(" + s.tex + "\\)" : plain;
    return s && s.href ? el("a", { href: link(s.href), cls: "sr-sym", title: s.name }, [t]) : el("span", { cls: "sr-sym" }, [t]);
  }

  var STEPS = 12, WIDTH = 640, HEIGHT = 250, PADL = 46, PADR = 16, PADT = 16, PADB = 34, YMAX = 1.6;

  W["stiff-relaxation"] = function (fig, options) {
    var WD = window.WIDGET_DATA;
    if (!WD || !WD.steps || !WD.steps.integrators) return;
    options = options || {};
    var N = WD.notation || {};
    var integ = WD.steps.integrators.filter(function (x) { return (WD.steps.accepted || []).indexOf(x.name) >= 0; });
    if (!integ.length) return;
    integ.sort(function (a, b) { return WD.steps.accepted.indexOf(a.name) - WD.steps.accepted.indexOf(b.name); });
    var S = fig._stiff = { lsig: options.log_sigma !== undefined ? options.log_sigma : 6, ldt: options.log_dt !== undefined ? options.log_dt : -3, method: integ[0].name };

    Array.prototype.forEach.call(fig.children, function (c) { if (c.tagName !== "FIGCAPTION") { c.setAttribute("hidden", ""); c.classList.add("sr-fallback"); } });
    var root = el("div", { cls: "wk srx" });
    var cap = fig.querySelector("figcaption");
    fig.insertBefore(root, cap && cap === fig.firstElementChild ? cap.nextSibling : fig.firstChild);
    var uid = "sr" + Math.random().toString(36).slice(2, 8);

    /* controls (built once, so typeset symbols survive updates) */
    var sigOut = el("output", { cls: "sr-val", "for": uid + "-s" });
    var dtOut = el("output", { cls: "sr-val", "for": uid + "-t" });
    var sig = el("input", { type: "range", cls: "wk-range", id: uid + "-s", min: "-2", max: "9", step: "0.25", value: String(S.lsig), "aria-describedby": uid + "-k" });
    var dt = el("input", { type: "range", cls: "wk-range", id: uid + "-t", min: "-5", max: "-0.5", step: "0.25", value: String(S.ldt), "aria-describedby": uid + "-k" });
    var seg = el("div", { cls: "wk-seg", role: "group", "aria-label": "Integrator" });
    integ.forEach(function (I) {
      seg.appendChild(el("button", { type: "button", "aria-pressed": String(I.name === S.method), text: I.name, onclick: function () { S.method = I.name; update(); } }));
    });
    root.appendChild(el("div", { cls: "sr-controls" }, [
      el("div", { cls: "sr-ctl" }, [el("label", { "for": uid + "-s", cls: "wk-label" }, ["Conductivity "]), el("div", { cls: "sr-in" }, [sig, sigOut])]),
      el("div", { cls: "sr-ctl" }, [el("label", { "for": uid + "-t", cls: "wk-label" }, ["Time step Δt "]), el("div", { cls: "sr-in" }, [dt, dtOut])]),
      el("div", { cls: "sr-ctl" }, [el("span", { cls: "wk-label", text: "Integrator" }), seg])
    ]));
    var kLine = el("p", { cls: "sr-k", id: uid + "-k", "aria-live": "polite" });
    root.appendChild(kLine);

    var plot = svg("svg", { viewBox: "0 0 " + WIDTH + " " + HEIGHT, "class": "sr-plot", role: "img", "aria-labelledby": uid + "-k" });
    var gx = svg("g"), gData = svg("g");
    plot.appendChild(gx); plot.appendChild(gData);
    function X(n) { return PADL + (WIDTH - PADL - PADR) * n / STEPS; }
    function Y(v) { return PADT + (HEIGHT - PADT - PADB) * (YMAX - v) / (2 * YMAX); }
    [-1, 0, 1].forEach(function (v) {
      gx.appendChild(svg("line", { x1: PADL, x2: WIDTH - PADR, y1: Y(v), y2: Y(v), "class": v === 0 ? "ax-zero" : "ax-grid" }));
    });
    gx.appendChild(svg("text", { x: PADL - 8, y: Y(1) + 4, "class": "ax-t", "text-anchor": "end" }, "start"));
    gx.appendChild(svg("text", { x: PADL - 8, y: Y(0) + 4, "class": "ax-t", "text-anchor": "end" }, "ideal"));
    for (var n = 0; n <= STEPS; n += 2) gx.appendChild(svg("text", { x: X(n), y: HEIGHT - PADB + 18, "class": "ax-t", "text-anchor": "middle" }, String(n)));
    gx.appendChild(svg("text", { x: WIDTH - PADR, y: HEIGHT - 4, "class": "ax-t", "text-anchor": "end" }, "stages taken"));
    root.appendChild(el("div", { cls: "sr-plotwrap" }, [plot]));
    root.appendChild(el("div", { cls: "wk-key sr-legend" }, [
      el("span", {}, [el("i", { cls: "sr-lk exact" }), "exact relaxation"]),
      el("span", {}, [el("i", { cls: "sr-lk explicit" }), "explicit update"]),
      el("span", {}, [el("i", { cls: "sr-lk implicit" }), "implicit update, as resistive mode does"])
    ]));
    var out = el("div", { cls: "sr-out" });
    root.appendChild(out);
    var foot = el("p", { cls: "sr-foot" }, [
      "Model of the conduction term alone, with the fluid held fixed: the deviation of ", sym(N, "E", "E"), " from its ideal value shrinks at the rate ", sym(N, "alpha", "α"), sym(N, "sigma", "σ"),
      ", here with ", sym(N, "alpha", "α"), " = 1. A stage of length h multiplies it by 1 − K when the update is explicit and by 1/(1 + K) when it is implicit, with K = h", sym(N, "alpha", "α"), sym(N, "sigma", "σ"), "."
    ]);
    root.appendChild(foot);

    function poly(pts, cls) {
      var d = pts.map(function (p, i) { return (i ? "L" : "M") + p[0].toFixed(1) + " " + p[1].toFixed(1); }).join(" ");
      return svg("path", { d: d, "class": cls });
    }
    function update() {
      S.lsig = parseFloat(sig.value); S.ldt = parseFloat(dt.value);
      var I = integ.filter(function (x) { return x.name === S.method; })[0];
      Array.prototype.forEach.call(seg.children, function (b) { b.setAttribute("aria-pressed", String(b.textContent === S.method)); });
      var d = Math.max.apply(null, I.diag), dl = I.diag_label[I.diag.indexOf(d)];
      var sigma = Math.pow(10, S.lsig), step = Math.pow(10, S.ldt), h = d * step, K = h * sigma;
      sigOut.textContent = fmt(sigma); dtOut.textContent = fmt(step);
      var fe = 1 - K, fi = 1 / (1 + K);
      kLine.textContent = "Stage length h = " + dl + " × Δt = " + fmt(h) + " (the largest diagonal of " + I.name + "), so K = hασ = " + fmt(K) + ".";
      while (gData.firstChild) gData.removeChild(gData.firstChild);
      var ex = [], ip = [], ec = [];
      for (var n = 0; n <= 120; n++) { var t = n / 10; ec.push([X(t), Y(Math.exp(-K * t))]); }
      gData.appendChild(poly(ec, "ln-exact"));
      var esc = -1;
      for (var m = 0; m <= STEPS; m++) {
        var ve = Math.pow(fe, m), vi = Math.pow(fi, m);
        if (esc < 0 && Math.abs(ve) > YMAX) esc = m;
        if (esc < 0) ex.push([X(m), Y(ve)]);
        ip.push([X(m), Y(vi)]);
      }
      gData.appendChild(poly(ex, "ln-explicit"));
      gData.appendChild(poly(ip, "ln-implicit"));
      ex.forEach(function (p) { gData.appendChild(svg("rect", { x: p[0] - 4, y: p[1] - 4, width: 8, height: 8, "class": "pt-explicit" })); });
      ip.forEach(function (p) { gData.appendChild(svg("circle", { cx: p[0], cy: p[1], r: 4.2, "class": "pt-implicit" })); });
      if (esc >= 0) {
        var last = ex[ex.length - 1], up = Math.pow(fe, esc) > 0;
        gData.appendChild(svg("path", { d: "M" + last[0] + " " + last[1] + " L" + X(esc) + " " + Y(up ? YMAX : -YMAX), "class": "ln-explicit esc" }));
        gData.appendChild(svg("text", { x: Math.min(X(esc) + 6, WIDTH - PADR - 4), y: up ? PADT + 10 : HEIGHT - PADB - 6, "class": "ax-t t-explicit", "text-anchor": X(esc) > WIDTH - 200 ? "end" : "start" }, "explicit leaves the chart at stage " + esc));
      }
      out.textContent = "";
      var eText, eCls;
      if (K <= 1) { eText = "decays without overshoot, because 1 − K = " + fmt(fe) + " lies between 0 and 1."; eCls = "ok"; }
      else if (K < 2) { eText = "overshoots the ideal value and swings back each stage, because 1 − K = " + fmt(fe) + " is negative; it still decays."; eCls = "warn"; }
      else if (K === 2) { eText = "swings between the start value and its mirror image forever, because 1 − K = −1."; eCls = "bad"; }
      else { eText = "overshoots and grows by a factor " + fmt(Math.abs(fe)) + " each stage: the update blows up. Keeping it stable would need K below 2, a time step below " + fmt(2 / (d * sigma)) + "."; eCls = "bad"; }
      out.appendChild(el("p", { cls: "sr-row explicit " + eCls }, [el("b", { text: "Explicit: " }), "the field " + eText]));
      out.appendChild(el("p", { cls: "sr-row implicit" }, [el("b", { text: "Implicit: " }), "the field moves toward the ideal value by a factor 1/(1 + K) = " + fmt(fi) + " each stage, " + (K > 50 ? "so it lands practically on the ideal value in one stage. The time step does not have to shrink." : K > 1 ? "never overshooting, whatever the time step." : "close to the exact relaxation.")]));
    }
    sig.addEventListener("input", update);
    dt.addEventListener("input", update);
    update();
    /* the symbols are inserted after the page may already have been typeset */
    if (window.MathJax && window.MathJax.typesetPromise && window.AsterXSite) window.AsterXSite.typeset(foot);
  };
})();
