/* Parameter file builder: the reader picks the mode, conductivity, integrator, charge mode and
   order; the widget shows the lines to add to an ideal parameter file and, when the code
   refuses a combination, the tag of the message it stops with. Controls, lines and rules come
   from WIDGET_DATA.parfile (src/parfile-rules.json, checked against the generated settings
   and message tags at the pin). State lives on the figure element. */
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
    var f = document.createDocumentFragment(), parts = String(name).split(/(_|::|-)/);
    parts.forEach(function (p, i) {
      if (!p) return;
      f.appendChild(document.createTextNode(p));
      if ((p === "_" || p === "::" || p === "-") && (parts[i + 1] || "").length > 2) f.appendChild(document.createElement("wbr"));
    });
    return f;
  }
  function copyText(text, btn) {
    function done() { var t = btn.textContent; btn.textContent = "Copied"; setTimeout(function () { btn.textContent = t; }, 1400); }
    if (navigator.clipboard && window.isSecureContext) { navigator.clipboard.writeText(text).then(done, function () { fallback(); }); return; }
    fallback();
    function fallback() {
      var ta = document.createElement("textarea");
      ta.value = text; ta.setAttribute("readonly", ""); ta.style.position = "fixed"; ta.style.opacity = "0";
      document.body.appendChild(ta); ta.select();
      try { document.execCommand("copy"); done(); } catch (e) { /* nothing to do */ }
      ta.remove();
    }
  }

  function test(cond, st) {
    for (var k in (cond || {})) {
      var want = cond[k], have = st[k];
      if (typeof want === "string") { if (String(have) !== want) return false; continue; }
      var x = parseFloat(have);
      if (want.not_in && want.not_in.indexOf(have) >= 0) return false;
      if (want["in"] && want["in"].indexOf(have) < 0) return false;
      if (want.lt !== undefined && !(x < want.lt)) return false;
      if (want.gt !== undefined && !(x > want.gt)) return false;
      if (want.eq !== undefined && !(x === want.eq)) return false;
    }
    return true;
  }

  W["parfile-builder"] = function (fig, options) {
    var WD = window.WIDGET_DATA;
    if (!WD || !WD.parfile || !WD.parfile.controls) return;
    var P = WD.parfile;
    options = options || {};
    var S = fig._parfile = { st: {} };
    P.controls.forEach(function (c) { S.st[c.id] = (options.state || {})[c.id] !== undefined ? String(options.state[c.id]) : c["default"]; });
    Array.prototype.forEach.call(fig.children, function (c) { if (c.tagName !== "FIGCAPTION") { c.setAttribute("hidden", ""); c.classList.add("pb-fallback"); } });
    var root = el("div", { cls: "wk pb" });
    var cap = fig.querySelector("figcaption");
    fig.insertBefore(root, cap && cap === fig.firstElementChild ? cap.nextSibling : fig.firstChild);
    var uid = "pb" + Math.random().toString(36).slice(2, 8);

    /* controls are built once; render() only updates pressed states and the output */
    var ctl = el("div", { cls: "pb-controls" });
    var sigmaInput = null;
    P.controls.forEach(function (c) {
      var prm = P.params[c.param] || {};
      var lab = prm.href ? el("a", { href: link(prm.href), cls: "pb-param" }, [brk(c.param)]) : el("code", { cls: "pb-param" }, [brk(c.param)]);
      var box = el("div", { cls: "pb-ctl" }, [el("div", { cls: "pb-head" }, [el("span", { cls: "wk-label", text: c.label }), lab])]);
      if (c.input === "number") {
        sigmaInput = el("input", { type: "text", inputmode: "decimal", id: uid + "-" + c.id, cls: "pb-num", value: S.st[c.id], spellcheck: "false", autocomplete: "off",
          "aria-label": c.label + " (" + c.param + ")" });
        sigmaInput.addEventListener("input", function () { S.st[c.id] = sigmaInput.value.trim(); render(); });
        var pre = el("div", { cls: "wk-seg pb-presets", role: "group", "aria-label": c.label + " presets" });
        (c.presets || []).forEach(function (v) {
          pre.appendChild(el("button", { type: "button", "data-ctl": c.id, "data-v": v, text: v, onclick: function () { S.st[c.id] = v; sigmaInput.value = v; render(); } }));
        });
        box.appendChild(el("div", { cls: "pb-numrow" }, [sigmaInput, pre]));
      } else {
        var seg = el("div", { cls: "wk-seg", role: "group", "aria-label": c.label + " (" + c.param + ")" });
        (c.values || []).forEach(function (v) {
          seg.appendChild(el("button", { type: "button", "data-ctl": c.id, "data-v": v, text: v, onclick: function () { S.st[c.id] = v; render(); } }));
        });
        box.appendChild(seg);
      }
      ctl.appendChild(box);
    });
    root.appendChild(ctl);
    var status = el("div", { cls: "pb-status", "aria-live": "polite" });
    root.appendChild(status);
    var outWrap = el("div", { cls: "wk-parfile pb-out" });
    root.appendChild(outWrap);
    var checks = el("div", { cls: "pb-checks" });
    root.appendChild(checks);

    function quoted(param, v) {
      var t = ((P.params[param] || {}).type || "").toUpperCase();
      return (t === "KEYWORD" || t === "STRING") ? '"' + v + '"' : v;
    }
    function msgBox(r, active) {
      var m = r.tag ? (P.messages[r.tag] || {}) : null;
      var kids = [];
      var head = el("div", { cls: "pb-mhead" });
      head.appendChild(el("span", { cls: "pb-kind k-" + r.kind, text: r.kind === "refusal" ? "Refused" : r.kind === "range" ? "Range error" : r.kind === "warning" ? "Warning" : "Note" }));
      if (r.tag) head.appendChild(m && m.href ? el("a", { href: link(m.href), cls: "pb-tag" }, [brk(r.tag)]) : el("code", { cls: "pb-tag" }, [brk(r.tag)]));
      if (r.file) head.appendChild(el("span", { cls: "pb-where" }, [brk(r.file + ":" + r.line)]));
      kids.push(head);
      kids.push(el("p", { text: r.says }));
      if (m && m.text) kids.push(el("p", { cls: "pb-msg" }, [el("span", { cls: "pb-msgl", text: "The message reads " }), el("q", { text: m.text.replace(/%[-+ #0]*\d*(?:\.\d+)?(?:ll|l|h|z)?[a-zA-Z]/g, "\u2026") })]));
      return el("div", { cls: "pb-m k-" + r.kind + (active ? " is-active" : "") }, kids);
    }

    function render() {
      var st = S.st;
      Array.prototype.forEach.call(ctl.querySelectorAll("button[data-ctl]"), function (b) { b.setAttribute("aria-pressed", String(st[b.getAttribute("data-ctl")] === b.getAttribute("data-v"))); });
      var sv = st.sigma, sx = Number(sv);
      var badNumber = sigmaInput && (sv === "" || !isFinite(sx) || /^[+-]?(inf|nan)/i.test(sv));
      if (sigmaInput) sigmaInput.setAttribute("aria-invalid", String(!!badNumber));
      /* parfile lines */
      var lines = P.lines.filter(function (l) { return test(l.when, st); });
      outWrap.textContent = "";
      outWrap.appendChild(el("div", { cls: "wk-parfile-head" }, [el("span", { text: "Set in the ideal parameter file" }),
        lines.length ? el("button", { type: "button", cls: "wk-btn pb-copy", "aria-label": "Copy the parameter-file lines", text: "Copy",
          onclick: function (e) { copyText(lines.map(function (l) { return l.param + " = " + quoted(l.param, l.value.replace(/^\$(\w+)$/, function (_, k) { return st[k]; })); }).join("\n") + "\n", e.currentTarget); } }) : null]));
      if (!lines.length) outWrap.appendChild(el("p", { cls: "pb-none", text: "Nothing to set: with resistive mode off this is the ideal run." }));
      lines.forEach(function (l, i) {
        var v = quoted(l.param, l.value.replace(/^\$(\w+)$/, function (_, k) { return st[k]; }));
        var prm = P.params[l.param] || {};
        outWrap.appendChild(el("div", { cls: "wk-line pb-line" }, [
          el("span", { cls: "ln", "aria-hidden": "true", text: String(i + 1) }),
          el("span", { cls: "key" }, [prm.href ? el("a", { href: link(prm.href) }, [brk(l.param)]) : brk(l.param), el("span", { cls: "eqs", text: " = " }), el("span", { cls: "pb-v", text: v })]),
          el("span", { cls: "why", text: l.why })
        ]));
      });
      /* rules */
      var fired = [], kept = [];
      P.rules.forEach(function (r) {
        if (r["if"]) { if (test(r["if"], st)) fired.push(r); }
        else if (r.check && test(r.check.when, st)) kept.push(r);
      });
      status.textContent = "";
      var refused = fired.filter(function (r) { return r.kind === "refusal" || r.kind === "range"; });
      var head;
      if (badNumber) head = el("p", { cls: "pb-verdict v-bad" }, [el("b", { text: "Not a number." }), " Cactus reads the conductivity as a real number; write it as 1e6 or 1000000."]);
      else if (st.mode !== "yes") head = el("p", { cls: "pb-verdict v-off" }, [el("b", { text: "Ideal run." }), " Resistive mode is off, so none of its checks run."]);
      else if (refused.length) head = el("p", { cls: "pb-verdict v-bad" }, [el("b", { text: "This combination is refused." }), " The run stops before the first step, with the message below."]);
      else if (fired.some(function (r) { return r.kind === "warning"; })) head = el("p", { cls: "pb-verdict v-warn" }, [el("b", { text: "Accepted, with a warning." }), " The run starts and prints the message below."]);
      else head = el("p", { cls: "pb-verdict v-ok" }, [el("b", { text: "Accepted." }), " These lines pass the start-up checks of resistive mode."]);
      status.appendChild(head);
      if (!badNumber) fired.forEach(function (r) { status.appendChild(msgBox(r, true)); });
      checks.textContent = "";
      if (kept.length && !badNumber) {
        var det = el("details", { cls: "pb-kept" }, [el("summary", { text: "Also checked at start-up for these settings (" + kept.length + ")" })]);
        kept.forEach(function (r) {
          var done = r.check.param && lines.some(function (l) { return l.because === r.id; });
          var note = r.check.param ? (done ? "The builder adds " + r.check.param + " = " + r.check.value + "." : "Keep " + r.check.param + " = " + r.check.value + " in the ideal file.") : "";
          var box = msgBox(r, false);
          if (note) box.appendChild(el("p", { cls: "pb-keep", text: note }));
          det.appendChild(box);
        });
        checks.appendChild(det);
      }
    }
    render();
  };
})();
