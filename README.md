# 📁 File Transfer Tool

A lightweight, high-performance file transfer solution for seamless file sharing between Mac and Android devices over your local network.

## ✨ Features

- 🚀 **Fast & Lightweight** - Built with Go for maximum performance
- � **Passcode Connection** - 6-digit passcode + host approval before any device can connect
- �📱 **QR Code Access** - Scan and connect instantly from your Android
- 🎨 **Beautiful UI** - Modern, responsive web interface
- 📤 **Drag & Drop** - Easy file uploads from any device
- 📥 **Simple Downloads** - One-click file downloads
- 🐳 **Docker Ready** - Platform-independent containerized deployment
- � **Local Network** - No internet required, your files stay private
- 💾 **No Size Limits** - Transfer files of any size

## 🚀 Quick Start

### Option 1: Run with Docker (Recommended)

```bash
docker build -t open-drop .
docker run -p 8080:8080 -v $(pwd)/uploads:/root/uploads open-drop
```

### Option 2: Run Directly with Go

```bash
go mod download
go run main.go
```

### Option 3: Build Binary

```bash
go build -o open-drop
./open-drop
```

## 🔐 Connection Flow

The tool uses a passcode handshake to control who can access the file transfer UI.

### From Your Mac (Host):

1. Start the server and open `http://localhost:8080`
2. You'll see the **Host Panel** with a 6-digit passcode and a live list of connection requests
3. Share the passcode verbally or visually with whoever you want to connect
4. Approve or reject incoming connection requests as they appear
5. Manage active sessions — disconnect any device at any time

### From Your Android (Client):

1. Make sure you're on the same WiFi network
2. Scan the QR code shown on the Mac, or navigate to the IP address manually (e.g. `http://192.168.1.100:8080`)
3. Enter the 6-digit passcode shown on the Mac
4. Wait for the host to approve your request
5. Once approved, you'll be taken to the file transfer UI

### Security details:

- The host (localhost) always bypasses the passcode gate
- Up to **3 concurrent sessions** are allowed at once
- After 5 wrong passcode attempts from the same IP, that IP is locked out for 120 seconds
- Pending requests expire automatically after 60 seconds if not acted on
- Refreshing the passcode instantly rejects all pending requests
- Sessions are in-memory only — they don't persist across server restarts

## 📂 Transferring Files

**Upload (Android → Mac):**
- Drag and drop files into the upload zone, or click to browse

**Download (Mac → Android):**
- Place files in the `toDownload/` folder on your Mac
- They'll appear in the downloads list on the Android browser

## 🐳 Docker Commands

```bash
# Run with persistent storage
docker run -d \
  -p 8080:8080 \
  -v $(pwd)/uploads:/root/uploads \
  --name open-drop \
  open-drop

# View logs
docker logs open-drop

# Stop / remove
docker stop open-drop && docker rm open-drop
```

## 📂 Project Structure

```
file-transfer-tool/
├── main.go           # Entire Go backend — routes, handlers, middleware, session manager
├── go.mod            # Go dependencies
├── go.sum            # Dependency checksums
├── Dockerfile        # Docker configuration
├── static/           # Frontend assets (embedded at build time)
│   ├── index.html    # Single-page UI (three views: connect, host, main)
│   ├── app.js        # All client-side logic
│   └── style.css     # All styles
├── uploads/          # Files received from Android (runtime)
└── toDownload/       # Files placed here become downloadable on Android (runtime)
```

## 🛠️ Development

```bash
# Run locally
go run main.go

# Production build (stripped)
go build -ldflags="-s -w" -o open-drop
```

## � Troubleshooting

**Can't connect from Android:**
- Ensure both devices are on the same WiFi network
- Check your Mac's firewall settings
- Try the IP address directly instead of the QR code

**Passcode not working:**
- Check the Host Panel on your Mac for the current passcode — it may have been refreshed
- If locked out, wait 120 seconds before trying again

**Request not appearing on host:**
- Requests expire after 60 seconds — try submitting the passcode again
- Check that the host panel is open and polling (it refreshes every 2 seconds)

**QR code not loading:**
- Make sure the server is running and port 8080 is accessible

## 📝 License

MIT License - feel free to use and modify as needed.

## 🙏 Credits

Built with:
- [Go](https://golang.org/) - Backend server
- [go-qrcode](https://github.com/skip2/go-qrcode) - QR code generation
- Vanilla JavaScript - No frameworks, just pure performance

---

Made with ❤️ for seamless Mac ↔ Android file transfers
