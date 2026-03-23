package main

import (
	"embed"
	"encoding/json"
	"fmt"
	"io"
	"log"
	"log/slog"
	"net"
	"net/http"
	"os"
	"path/filepath"
	"strings"
	"time"

	qrcode "github.com/skip2/go-qrcode"
)

//go:embed static/*
var staticFiles embed.FS

const (
	uploadDir   = "./uploads"
	downloadDir = "./toDownload"
	statsFile   = "stats.json"
	port        = "8080"
)

var logger *slog.Logger

type FileInfo struct {
	Name      string `json:"name"`
	Size      int64  `json:"size"`
	Timestamp string `json:"timestamp,omitempty"`
}

type AppStats struct {
	TotalUploads  int64      `json:"totalUploads"`
	UploadHistory []FileInfo `json:"uploadHistory"`
}

func main() {
	// Initialize logger
	logger = slog.New(slog.NewJSONHandler(os.Stdout, &slog.HandlerOptions{
		Level: slog.LevelInfo,
	}))
	slog.SetDefault(logger)

	// Create directories if they don't exist
	dirs := []string{uploadDir, downloadDir}
	for _, dir := range dirs {
		if err := os.MkdirAll(dir, 0755); err != nil {
			logger.Error("Failed to create directory", "dir", dir, "error", err)
			os.Exit(1)
		}
	}

	// Get local IP address
	localIP := getLocalIP()

	// Routes with logging middleware
	mux := http.NewServeMux()
	mux.HandleFunc("/", serveIndex)
	mux.HandleFunc("/upload", handleUpload)
	mux.HandleFunc("/api/uploads", handleListUploads)
	mux.HandleFunc("/api/downloads", handleListDownloads)
	mux.HandleFunc("/download/", handleDownload)
	mux.HandleFunc("/api/stats", handleStats)
	mux.HandleFunc("/qr", handleQRCode)
	mux.HandleFunc("/api/server-info", handleServerInfo)
	mux.Handle("/static/", http.FileServer(http.FS(staticFiles)))

	loggedMux := loggingMiddleware(mux)
	
	// Primary ports

	// Print startup information
	fmt.Println("╔════════════════════════════════════════════════════════════╗")
	fmt.Println("║          File Transfer Tool - HIGH PERFORMANCE             ║")
	fmt.Println("╚════════════════════════════════════════════════════════════╝")
	fmt.Printf("\n📱 Access from your Android device:\n")
	fmt.Printf("   URL: http://%s:%s\n\n", localIP, port)
	fmt.Printf(" Local access:\n")
	fmt.Printf("   http://localhost:%s\n\n", port)
	fmt.Println("────────────────────────────────────────────────────────────")

	// Start HTTP Server
	server := &http.Server{
		Addr:    ":" + port,
		Handler: loggedMux,
	}

	logger.Info("Server starting", "port", port)
	log.Fatal(server.ListenAndServe())
}



func loggingMiddleware(next http.Handler) http.Handler {
	return http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		start := time.Now()
		next.ServeHTTP(w, r)
		logger.Info("Request handled",
			"method", r.Method,
			"path", r.URL.Path,
			"duration", time.Since(start),
			"remote_addr", r.RemoteAddr,
		)
	})
}

// Get local IP address (skip Docker internal IPs)
func getLocalIP() string {
	addrs, err := net.InterfaceAddrs()
	if err != nil {
		return "localhost"
	}

	for _, addr := range addrs {
		if ipnet, ok := addr.(*net.IPNet); ok && !ipnet.IP.IsLoopback() {
			if ipnet.IP.To4() != nil {
				ip := ipnet.IP.String()
				// Skip Docker internal IPs (172.17.x.x range)
				if !strings.HasPrefix(ip, "172.17.") && !strings.HasPrefix(ip, "172.18.") {
					return ip
				}
			}
		}
	}
	return "localhost"
}

// Serve the main HTML page
func serveIndex(w http.ResponseWriter, r *http.Request) {
	if r.URL.Path != "/" {
		http.NotFound(w, r)
		return
	}

	data, err := staticFiles.ReadFile("static/index.html")
	if err != nil {
		logger.Error("Failed to load index page", "error", err)
		http.Error(w, "Failed to load page", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "text/html; charset=utf-8")
	w.Write(data)
}

// Handle file uploads using streaming MultipartReader
func handleUpload(w http.ResponseWriter, r *http.Request) {
	if r.Method != http.MethodPost {
		http.Error(w, "Method not allowed", http.StatusMethodNotAllowed)
		return
	}

	reader, err := r.MultipartReader()
	if err != nil {
		logger.Error("Failed to get multipart reader", "error", err)
		http.Error(w, "Internal server error", http.StatusInternalServerError)
		return
	}

	var finalFilename string
	var totalSize int64
	buf := make([]byte, 1024*1024) // 1MB buffer for high-speed streaming

	for {
		part, err := reader.NextPart()
		if err == io.EOF {
			break
		}
		if err != nil {
			logger.Error("Error reading part", "error", err)
			http.Error(w, "Failed to read upload", http.StatusBadRequest)
			return
		}

		if part.FileName() == "" {
			part.Close()
			continue
		}

		// Security: prevent directory traversal
		filename := filepath.Base(part.FileName())
		destPath := filepath.Join(uploadDir, filename)

		// Handle duplicate filenames
		counter := 1
		for {
			if _, err := os.Stat(destPath); os.IsNotExist(err) {
				break
			}
			ext := filepath.Ext(filename)
			nameWithoutExt := strings.TrimSuffix(filename, ext)
			destPath = filepath.Join(uploadDir, fmt.Sprintf("%s_%d%s", nameWithoutExt, counter, ext))
			counter++
		}

		dest, err := os.Create(destPath)
		if err != nil {
			part.Close()
			logger.Error("Failed to create destination file", "path", destPath, "error", err)
			http.Error(w, "Failed to create file", http.StatusInternalServerError)
			return
		}

		// Stream content directly to disk with optimized buffer
		n, err := io.CopyBuffer(dest, part, buf)
		dest.Close()
		part.Close()
		
		if err != nil {
			logger.Error("Failed to save file part", "error", err)
			http.Error(w, "Failed to save file", http.StatusInternalServerError)
			return
		}

		finalFilename = filepath.Base(destPath)
		totalSize = n
		break // Only expect one file per upload request in this simple form
	}

	if finalFilename == "" {
		http.Error(w, "No file found in request", http.StatusBadRequest)
		return
	}

	logger.Info("File uploaded successfully (streamed)", "filename", finalFilename, "size", totalSize)

	// Update stats
	updateStats(finalFilename, totalSize)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{
		"message":  "File uploaded successfully",
		"filename": finalFilename,
	})
}

func updateStats(filename string, size int64) {
	stats := loadStats()
	stats.TotalUploads++

	newEntry := FileInfo{
		Name:      filename,
		Size:      size,
		Timestamp: time.Now().Format("2006-01-02 15:04:05"),
	}

	stats.UploadHistory = append([]FileInfo{newEntry}, stats.UploadHistory...)
	if len(stats.UploadHistory) > 50 {
		stats.UploadHistory = stats.UploadHistory[:50]
	}

	data, _ := json.MarshalIndent(stats, "", "  ")
	if err := os.WriteFile(statsFile, data, 0644); err != nil {
		logger.Error("Failed to write stats file", "error", err)
	}
}

func loadStats() AppStats {
	var stats AppStats
	data, err := os.ReadFile(statsFile)
	if err == nil {
		json.Unmarshal(data, &stats)
	}
	return stats
}

func handleStats(w http.ResponseWriter, r *http.Request) {
	stats := loadStats()
	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(stats)
}

// List all uploaded files
func handleListUploads(w http.ResponseWriter, r *http.Request) {
	listFiles(uploadDir, w)
}

// List all files available for download
func handleListDownloads(w http.ResponseWriter, r *http.Request) {
	listFiles(downloadDir, w)
}

func listFiles(dir string, w http.ResponseWriter) {
	files, err := os.ReadDir(dir)
	if err != nil {
		logger.Error("Failed to read directory", "dir", dir, "error", err)
		http.Error(w, "Failed to read directory", http.StatusInternalServerError)
		return
	}

	var fileInfos []FileInfo
	for _, file := range files {
		if !file.IsDir() {
			info, err := file.Info()
			if err != nil {
				continue
			}
			fileInfos = append(fileInfos, FileInfo{
				Name: file.Name(),
				Size: info.Size(),
			})
		}
	}

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(fileInfos)
}

// Handle file downloads from toDownload folder
func handleDownload(w http.ResponseWriter, r *http.Request) {
	filename := strings.TrimPrefix(r.URL.Path, "/download/")
	if filename == "" {
		http.Error(w, "Filename required", http.StatusBadRequest)
		return
	}

	// Security: prevent directory traversal
	filename = filepath.Base(filename)
	filePath := filepath.Join(downloadDir, filename)

	// Check if file exists
	if _, err := os.Stat(filePath); os.IsNotExist(err) {
		logger.Warn("Download requested for non-existent file", "filename", filename)
		http.Error(w, "File not found", http.StatusNotFound)
		return
	}

	logger.Info("File download started", "filename", filename)

	w.Header().Set("Content-Disposition", fmt.Sprintf("attachment; filename=%q", filename))
	http.ServeFile(w, r, filePath)
}

// Return server info (IP and URL) for dynamic UI
func handleServerInfo(w http.ResponseWriter, r *http.Request) {
	localIP := getLocalIP()
	// Promotion of standard port 8080 for HTTP
	httpURL := fmt.Sprintf("http://%s:8080", localIP)
	secureURL := fmt.Sprintf("https://%s:8443", localIP)

	w.Header().Set("Content-Type", "application/json")
	json.NewEncoder(w).Encode(map[string]string{
		"ip":          localIP,
		"url":         httpURL,
		"secure_url":  secureURL,
		"http_port":   "8080",
		"https_port":  "8443",
	})
}

// Generate QR code for easy mobile access
func handleQRCode(w http.ResponseWriter, r *http.Request) {
	localIP := getLocalIP()
	serverURL := fmt.Sprintf("http://%s:8080", localIP)

	// Generate QR code
	png, err := qrcode.Encode(serverURL, qrcode.Medium, 256)
	if err != nil {
		http.Error(w, "Failed to generate QR code", http.StatusInternalServerError)
		return
	}

	w.Header().Set("Content-Type", "image/png")
	w.Write(png)
}
