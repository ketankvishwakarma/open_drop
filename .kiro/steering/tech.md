# Tech Stack

## Backend
- **Language**: Go 1.21
- **HTTP**: Standard library `net/http` with a custom `http.ServeMux`
- **Logging**: `log/slog` with JSON handler
- **Static files**: Embedded via `//go:embed static/*` (no separate file serving needed)
- **QR code**: `github.com/skip2/go-qrcode`

## Frontend
- Vanilla JavaScript (no frameworks)
- Plain CSS with CSS custom properties
- No build step — files are served directly from the embedded FS

## Infrastructure
- Docker support via `Dockerfile`
- Runs on port `8080` by default
- Uploads stored in `./uploads/`, downloadable files placed in `./toDownload/`
- Stats persisted to `stats.json` on disk

## Common Commands

```bash
# Run locally
go run main.go

# Build binary
go build -o file-transfer

# Production build (stripped)
go build -ldflags="-s -w" -o file-transfer

# Install dependencies
go mod download

# Docker build & run
docker build -t file-transfer .
docker run -p 8080:8080 -v $(pwd)/uploads:/root/uploads file-transfer
```
