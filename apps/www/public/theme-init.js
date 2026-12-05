(function () {
  var root = document.documentElement;
  root.classList.add("js");
  var page = root.getAttribute("data-theme-default") || "light";
  var stored = null;
  try { stored = localStorage.getItem("gp-theme"); } catch (e) {}
  var theme = stored === "light" || stored === "dark" ? stored : (window.matchMedia("(prefers-color-scheme: dark)").matches ? "dark" : page);
  root.setAttribute("data-theme", theme);
})();
