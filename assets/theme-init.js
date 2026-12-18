/* Runs in <head> before first paint: theme choice, safe storage, widget registry, error log. */
(function () {
  var mem = {};
  var store = {
    get: function (k) { try { var v = window.localStorage.getItem(k); return v === null ? (mem[k] || null) : v; } catch (e) { return mem[k] || null; } },
    set: function (k, v) { mem[k] = v; try { window.localStorage.setItem(k, v); } catch (e) { /* sandboxed frame: keep in memory */ } }
  };
  window.AsterXStore = store;
  window.AsterXWidgets = window.AsterXWidgets || {};
  window.__asterxErrors = [];
  window.addEventListener("error", function (e) { window.__asterxErrors.push(String(e.message || e)); });
  var t = store.get("asterx-docs-theme");
  if (t !== "dark" && t !== "light") {
    t = (window.matchMedia && window.matchMedia("(prefers-color-scheme: dark)").matches) ? "dark" : "light";
  }
  document.documentElement.setAttribute("data-theme", t);
})();
