;(function () {
  var key = "opencode-theme-id"
  var themeId = localStorage.getItem(key) || "oc-2"

  var scheme = localStorage.getItem("opencode-color-scheme") || "system"
  var isDark = scheme === "dark" || (scheme === "system" && matchMedia("(prefers-color-scheme: dark)").matches)
  var mode = isDark ? "dark" : "light"

  // A style theme shows in a mode it supports, with its own colors when it has them.
  var style = localStorage.getItem("nyx-style-id")
  var modes = (localStorage.getItem("nyx-style-modes") || "").split(",")
  if (style && modes[0] && modes.indexOf(mode) < 0) {
    mode = modes[0]
    isDark = mode === "dark"
  }
  if (style) document.documentElement.dataset.nyxStyle = style

  document.documentElement.dataset.theme = themeId
  document.documentElement.dataset.colorScheme = mode
  document.documentElement.style.backgroundColor = isDark ? "#080808" : "#fafafa"

  // Update theme-color meta tag to match app color scheme
  var metas = document.querySelectorAll("meta[name='theme-color']")
  if (metas.length > 0) metas[0].setAttribute("content", isDark ? "#080808" : "#fafafa")

  var styleCss = style && localStorage.getItem("nyx-style-css-" + mode)
  if (themeId === "oc-2" && !styleCss) return

  var css = styleCss || localStorage.getItem("opencode-theme-css-" + mode)
  if (css) {
    var style = document.createElement("style")
    style.id = "oc-theme-preload"
    style.textContent =
      ":root{color-scheme:" +
      mode +
      ";--text-mix-blend-mode:" +
      (isDark ? "plus-lighter" : "multiply") +
      ";" +
      css +
      "}"
    document.head.appendChild(style)
  }
})()
