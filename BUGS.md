# BUGS

## Host and client see the same UI

**Status:** Fixed

**Symptom:** Opening `http://<LAN-IP>:8080` on the Mac showed the same connect/file-transfer UI as the Android client, instead of the host panel.

**Root cause:** `localhostBypassMiddleware` only matched `127.0.0.1` and `::1`. When the Mac opened the app via its own LAN IP (e.g. `192.168.x.x`), `isLocalhost` was `false`, so `/api/session-check` returned `role: client` for the host too. Additionally, a stale `sessionToken` in `localStorage` could cause the host to skip the connect screen and land directly on the file-transfer view.

**Fix:**
- `localhostBypassMiddleware` now also matches the server's own LAN IP (resolved once at startup via `getLocalIP()`).
- `init()` in `app.js` clears any stale `sessionToken` from `localStorage` when the session check returns `authenticated: false`, and wraps the check in a try/catch so network failures fall back to the connect screen.
