# Project Structure

```
file-transfer-tool/
├── main.go           # Entire Go backend — routes, handlers, middleware, helpers
├── go.mod            # Go module definition and dependencies
├── go.sum            # Dependency checksums
├── Dockerfile        # Container build config
├── stats.json        # Runtime-generated upload stats (not committed)
├── static/           # Frontend assets (embedded into binary at build time)
│   ├── index.html    # Single-page UI
│   ├── app.js        # All client-side logic
│   └── style.css     # All styles
├── uploads/          # Files received from Android (runtime, gitignored)
└── toDownload/       # Files placed here become downloadable on Android (runtime)
```

## Key Conventions

- All backend logic lives in `main.go` — there are no packages or subdirectories for Go code
- Frontend is a single HTML page with no bundler or framework; keep JS and CSS in their respective files
- Static assets are embedded at compile time — changes to `static/` are picked up on next build/run
- Route handlers follow the pattern `handle<Resource>` (e.g. `handleUpload`, `handleDownload`)
- All handlers use `logger` (slog) for structured JSON logging — avoid `fmt.Println` in handlers
- Directory traversal is prevented in upload/download handlers using `filepath.Base`
- Duplicate uploaded filenames are resolved by appending `_1`, `_2`, etc.
- Stats are kept in memory during a request and flushed to `stats.json`; history is capped at 50 entries
