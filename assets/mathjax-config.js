/* MathJax 3, SVG output, no network: nothing outside this folder is loaded. */
window.MathJax = {
  tex: { inlineMath: [["$", "$"], ["\\(", "\\)"]], displayMath: [["$$", "$$"], ["\\[", "\\]"]], processEscapes: true, tags: "none" },
  svg: { fontCache: "global" },
  options: { enableMenu: false, skipHtmlTags: ["script", "noscript", "style", "textarea", "pre", "code"] },
  loader: { load: [] },
  startup: {
    pageReady: function () {
      var done = function (state) { document.documentElement.setAttribute("data-mathjax", state); };
      return MathJax.startup.defaultPageReady().then(function () {
        var bad = document.querySelectorAll('[data-mml-node="merror"]').length;
        if (window.AsterXSite) window.AsterXSite.fitMath(document);
        done(bad ? "error:" + bad : "ok");
      }, function (err) { window.__asterxErrors.push("MathJax: " + err); done("error:typeset"); });
    }
  }
};
