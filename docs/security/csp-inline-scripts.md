# Content-Security-Policy and inline scripts

The frontend serves a strict Content-Security-Policy built by `buildCsp()` in
[`frontend/next.config.mjs`](../../frontend/next.config.mjs). Its script
directive is:

```text
script-src 'self'
```

The CSP deliberately avoids `'unsafe-inline'` and `'unsafe-eval'` for scripts.
A consequence is that **any inline `<script>` block is blocked by the browser**
unless the policy is weakened or the script is allow-listed with a nonce or a
hash.

## What changed (issue #1151)

The root layout used `dangerouslySetInnerHTML` to inject the theme bootstrap
inline:

```jsx
<script
  dangerouslySetInnerHTML={{
    __html: `(function(){ ... localStorage.getItem("stellarhunts.theme") ... })();`,
  }}
/>
```

That script set the `dark` or `light` class on `<html>` before first paint, but
under the enforced `script-src 'self'` policy the browser refused to run it.
The result was a flash of the wrong theme (or no persisted theme at all) in
production.

The bootstrap now lives in [`frontend/public/theme-init.js`](../../frontend/public/theme-init.js)
and is loaded as a blocking same-origin script from `<head>` in
[`frontend/app/layout.js`](../../frontend/app/layout.js):

```jsx
<script src={`${process.env.NEXT_PUBLIC_BASE_PATH || ""}/theme-init.js`} />
```

Because the file is served from the same origin, `script-src 'self'` allows it
without loosening the policy. `NEXT_PUBLIC_BASE_PATH` keeps the URL correct for
PR preview deployments mounted under a sub-path. The script still runs before
the body paints, so the persisted theme is applied without a flash.

## Why not a nonce or a hash?

| Option                            | Trade-off                                                                                                                                                                                                                                                                                           |
| --------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `'unsafe-inline'` in `script-src` | Rejected: it weakens the policy for every script on every page and would also allow injected inline scripts.                                                                                                                                                                                        |
| Per-request nonce                 | A nonce must be generated per response and added to both the CSP header and the script tag. That requires middleware and dynamic rendering; it does not work for the static-export preview builds documented in [`static-preview-headers.md`](./static-preview-headers.md), which emit a fixed CSP. |
| Script hash                       | A hash works for static HTML, but the CSP header must be updated whenever the script text changes, and the hash has to be kept in sync in `next.config.mjs`, `_headers`, `vercel.json`, and the `<meta>` tags. An external same-origin file needs none of that.                                     |
| External same-origin script       | Chosen: keeps `script-src 'self'`, works for the Node server and static exports, and is covered by `frontend/tests/theme-script-csp.test.js`.                                                                                                                                                       |

## Guidance for future scripts

- Prefer a module in `frontend/` (or a file in `frontend/public/`) loaded by
  `<script src>`, `next/script`, or the bundler. Bundled modules are served
  from the same origin and already satisfy `script-src 'self'`.
- Do not add `dangerouslySetInnerHTML` script blocks to the layout or pages.
  If a third-party snippet truly requires inline execution, use a nonce-based
  CSP with middleware (and keep static previews on a compatible policy), or a
  documented hash in `buildCsp()`. Update this document and the tests in
  `frontend/tests/theme-script-csp.test.js` in the same change.
- Run `npm --prefix frontend run check:security-headers` after any CSP edit.
