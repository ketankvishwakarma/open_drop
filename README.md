# 📁 File Transfer Tool

A lightweight, high-performance file transfer solution for seamless file sharing between Mac and Android devices over your local network.

## ✨ Features

- 🚀 **Fast & Lightweight** - Built with Go for maximum performance
- 📱 **QR Code Access** - Scan and connect instantly from your Android
- 🎨 **Beautiful UI** - Modern, responsive web interface
- 📤 **Drag & Drop** - Easy file uploads from any device
- 📥 **Simple Downloads** - One-click file downloads
- 🐳 **Docker Ready** - Platform-independent containerized deployment
- 🔒 **Local Network** - No internet required, your files stay private
- 💾 **No Size Limits** - Transfer files of any size

## 🚀 Quick Start

### Option 1: Run with Docker (Recommended)

```bash
# Build the Docker image
docker build -t file-transfer .

# Run the container
docker run -p 8080:8080 -v $(pwd)/uploads:/root/uploads file-transfer
```

### Option 2: Run Directly with Go

```bash
# Install dependencies
go mod download

# Run the server
go run main.go
```

### Option 3: Build and Run Binary

```bash
# Build the binary
go build -o file-transfer

# Run it
./file-transfer
```

## 📱 How to Use

### From Your Mac:

1. Start the server using one of the methods above
2. Open your browser at `http://localhost:8080`
3. The server will display your local IP address and QR code

### From Your Android:

**Method 1: QR Code (Easiest)**
1. Open your camera app
2. Scan the QR code displayed on your Mac's browser
3. Tap the notification to open in browser

**Method 2: Manual**
1. Make sure you're on the same WiFi network as your Mac
2. Open your browser and enter the IP address shown (e.g., `http://192.168.1.100:8080`)

### Transferring Files:

**Upload (Android → Mac):**
- Drag and drop files into the upload zone, or
- Click the upload zone to browse and select files

**Download (Mac → Android):**
- Click the download button next to any file in the list

## 🐳 Docker Commands

```bash
# Build the image
docker build -t file-transfer .

# Run with persistent storage
docker run -d \
  -p 8080:8080 \
  -v $(pwd)/uploads:/root/uploads \
  --name file-transfer \
  file-transfer

# View logs
docker logs file-transfer

# Stop the container
docker stop file-transfer

# Remove the container
docker rm file-transfer
```

## 🛠️ Configuration

- **Port**: Default is `8080`. Change in `main.go` or use Docker port mapping
- **Upload Directory**: Files are saved to `./uploads` by default
- **Max Upload Size**: Currently set to 100MB, configurable in `main.go`

## 🔧 Development

```bash
# Install dependencies
go mod download

# Run with auto-reload (requires air)
go install github.com/cosmtrek/air@latest
air

# Build for production
go build -ldflags="-s -w" -o file-transfer
```

## 📂 Project Structure

```
file-transfer-tool/
├── main.go           # Go backend server
├── go.mod            # Go dependencies
├── Dockerfile        # Docker configuration
├── static/           # Frontend files (embedded)
│   ├── index.html    # Web interface
│   ├── style.css     # Styling
│   └── app.js        # Client-side logic
├── uploads/          # Uploaded files storage
└── README.md         # This file
```

## 🔒 Security Notes

- This tool is designed for **local network use only**
- Do not expose to the internet without proper security measures
- Files are stored unencrypted in the uploads directory
- No authentication is implemented by default

## 🐛 Troubleshooting

**Can't connect from Android:**
- Ensure both devices are on the same WiFi network
- Check your Mac's firewall settings
- Try accessing using the IP address directly

**QR code not loading:**
- Make sure the server is running
- Check that port 8080 is not blocked

**Upload fails:**
- Check available disk space
- Verify file size is under the limit
- Check uploads directory permissions

## 📝 License

MIT License - feel free to use and modify as needed!

## 🙏 Credits

Built with:
- [Go](https://golang.org/) - Backend server
- [go-qrcode](https://github.com/skip2/go-qrcode) - QR code generation
- Vanilla JavaScript - No frameworks, just pure performance!

---

Made with ❤️ for seamless Mac ↔ Android file transfers
