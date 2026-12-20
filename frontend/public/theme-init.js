/*
 * Theme bootstrap (issue #1151).
 *
 * Loaded as a blocking same-origin script from the document <head> so the
 * chosen theme is applied before first paint. It is deliberately an external
 * file rather than an inline <script>: the production CSP is `script-src
 * 'self'`, which blocks inline scripts. Keeping this file under /public means
 * the CSP does not need `unsafe-inline`, a per-request nonce, or a hash.
 *
 * The storage key must stay in sync with THEME_STORAGE_KEY in
 * frontend/hooks/useTheme.js ("stellarhunts.theme").
 */
(function () {
  try {
    var stored = localStorage.getItem("stellarhunts.theme");
    var theme = stored;
    if (theme !== "light" && theme !== "dark") {
      theme = window.matchMedia("(prefers-color-scheme: dark)").matches
        ? "dark"
        : "light";
    }
    document.documentElement.classList.add(theme);
  } catch (e) {
    // Storage or matchMedia can be unavailable (private mode, embedded
    // webviews). The app falls back to its default theme in that case.
  }
})();
