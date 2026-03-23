// DOM Elements
const dropZone = document.getElementById('dropZone');
const fileInput = document.getElementById('fileInput');
const uploadsList = document.getElementById('uploadsList');
const downloadsList = document.getElementById('downloadsList');
const toast = document.getElementById('toast');
const serverUrlElement = document.getElementById('serverUrl');
const copyUrlBtn = document.getElementById('copyUrlBtn');
const selectedFilesSection = document.getElementById('selectedFilesSection');
const selectedFilesList = document.getElementById('selectedFilesList');
const clearAllBtn = document.getElementById('clearAllBtn');
const uploadSelectedBtn = document.getElementById('uploadSelectedBtn');
const uploadingSection = document.getElementById('uploadingSection');
const uploadingList = document.getElementById('uploadingList');
const totalUploadsElem = document.getElementById('totalUploads');
const lastUploadTimeElem = document.getElementById('lastUploadTime');

// Consolidated Progress Elements
const totalProgressFill = document.getElementById('totalProgressFill');
const totalUploadSpeed = document.getElementById('totalUploadSpeed');
const totalUploadCount = document.getElementById('totalUploadCount');
const totalUploadPercent = document.getElementById('totalUploadPercent');
const totalRemainingTime = document.getElementById('totalRemainingTime');

// State
let selectedFiles = [];
let uploadingFiles = new Map();
let batchUploadState = {
    active: false,
    totalBytes: 0,
    bytesUploaded: new Map(), // Track bytes per fileId
    startTime: 0,
    totalFilesCount: 0,
    completedFilesCount: 0,
    speedSamples: [], // Array of { time, bytes } for sliding window
    updateInterval: null
};

// Initialize
init();

async function init() {
    await loadServerInfo();
    refreshAll();
    // Auto-refresh every 5 seconds
    setInterval(refreshAll, 5000);
}

function refreshAll() {
    loadUploads();
    loadDownloadables();
    loadStats();
}

// Load server info (IP and URL)
async function loadServerInfo() {
    try {
        const response = await fetch('/api/server-info');
        const data = await response.json();
        serverUrlElement.textContent = data.url;
        serverUrlElement.dataset.url = data.url;
    } catch (error) {
        console.error('Error loading server info:', error);
        serverUrlElement.textContent = 'http://localhost:8080';
    }
}

// Copy URL to clipboard
copyUrlBtn.addEventListener('click', async () => {
    const url = serverUrlElement.dataset.url || serverUrlElement.textContent;
    try {
        await navigator.clipboard.writeText(url);
        copyUrlBtn.textContent = '✓ Copied!';
        copyUrlBtn.classList.add('copied');
        showToast('✓ URL copied to clipboard!', 'success');
        setTimeout(() => {
            copyUrlBtn.textContent = '📋 Copy URL';
            copyUrlBtn.classList.remove('copied');
        }, 2000);
    } catch (error) {
        // Fallback
        const textArea = document.createElement('textarea');
        textArea.value = url;
        document.body.appendChild(textArea);
        textArea.select();
        document.execCommand('copy');
        document.body.removeChild(textArea);
        showToast('✓ URL copied to clipboard!', 'success');
    }
});

// Click to upload
dropZone.addEventListener('click', () => {
    fileInput.click();
});

// Drag and drop setup
['dragenter', 'dragover', 'dragleave', 'drop'].forEach(eventName => {
    dropZone.addEventListener(eventName, preventDefaults, false);
});

function preventDefaults(e) {
    e.preventDefault();
    e.stopPropagation();
}

['dragenter', 'dragover'].forEach(eventName => {
    dropZone.addEventListener(eventName, () => dropZone.classList.add('drag-over'), false);
});

['dragleave', 'drop'].forEach(eventName => {
    dropZone.addEventListener(eventName, () => dropZone.classList.remove('drag-over'), false);
});

dropZone.addEventListener('drop', (e) => {
    addFilesToSelection(e.dataTransfer.files);
}, false);

fileInput.addEventListener('change', (e) => {
    addFilesToSelection(e.target.files);
    fileInput.value = '';
});

// Stats
async function loadStats() {
    try {
        const response = await fetch('/api/stats');
        const stats = await response.json();
        totalUploadsElem.textContent = stats.totalUploads || 0;
        if (stats.uploadHistory && stats.uploadHistory.length > 0) {
            lastUploadTimeElem.textContent = formatTimestamp(stats.uploadHistory[0].timestamp);
        } else {
            lastUploadTimeElem.textContent = 'Never';
        }
    } catch (error) {
        console.error('Error loading stats:', error);
    }
}

function formatTimestamp(ts) {
    if (!ts) return 'Never';
    try {
        const date = new Date(ts);
        return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
    } catch {
        return ts;
    }
}

// File Selection Logic
function addFilesToSelection(files) {
    for (let file of files) {
        if (!selectedFiles.find(f => f.name === file.name && f.size === file.size)) {
            selectedFiles.push(file);
        }
    }
    renderSelectedFiles();
}

function renderSelectedFiles() {
    if (selectedFiles.length === 0) {
        selectedFilesSection.classList.add('hidden');
        return;
    }
    selectedFilesSection.classList.remove('hidden');
    selectedFilesList.innerHTML = selectedFiles.map((file, index) => `
        <div class="selected-file-item" data-index="${index}">
            <div class="selected-file-info">
                <div class="selected-file-name">📄 ${escapeHtml(file.name)}</div>
                <div class="selected-file-size">${formatFileSize(file.size)}</div>
            </div>
            <button class="remove-file-btn" onclick="removeFile(${index})">✕ Remove</button>
        </div>
    `).join('');
}

function removeFile(index) {
    selectedFiles.splice(index, 1);
    renderSelectedFiles();
}

clearAllBtn.addEventListener('click', () => {
    selectedFiles = [];
    renderSelectedFiles();
});

// Upload Logic
uploadSelectedBtn.addEventListener('click', async () => {
    if (selectedFiles.length === 0) return;

    const filesToUpload = [...selectedFiles];
    selectedFiles = [];
    renderSelectedFiles();

    // Initialize Batch State
    batchUploadState = {
        active: true,
        totalBytes: filesToUpload.reduce((acc, f) => acc + f.size, 0),
        bytesUploaded: new Map(),
        startTime: Date.now(),
        totalFilesCount: filesToUpload.length,
        completedFilesCount: 0,
        speedSamples: [], // FIXED: Reset samples for new batch
        updateInterval: null
    };

    uploadingSection.classList.remove('hidden');
    totalRemainingTime.textContent = 'Calculating time...';

    // Start periodic progress updates (60fps feel)
    batchUploadState.updateInterval = setInterval(updateConsolidatedProgress, 200);

    // Parallel uploads with concurrency limit
    const MAX_CONCURRENT_UPLOADS = 5; // Increased for better batch performance
    const queue = [...filesToUpload];
    const workers = [];

    const worker = async () => {
        while (queue.length > 0) {
            const file = queue.shift();
            await uploadFileWithProgress(file);
        }
    };

    for (let i = 0; i < Math.min(MAX_CONCURRENT_UPLOADS, filesToUpload.length); i++) {
        workers.push(worker());
    }

    await Promise.all(workers);

    // Final update and cleanup
    updateConsolidatedProgress();
    clearInterval(batchUploadState.updateInterval);
    batchUploadState.active = false;

    setTimeout(() => {
        if (uploadingFiles.size === 0) {
            uploadingSection.classList.add('hidden');
        }
    }, 3000);
});

async function uploadFileWithProgress(file) {
    const fileId = Date.now() + '-' + Math.random().toString(36).substr(2, 9) + '-' + file.name;
    uploadingFiles.set(fileId, { file, progress: 0 });
    batchUploadState.bytesUploaded.set(fileId, 0);
    renderUploadingFiles();

    return new Promise((resolve) => {
        const formData = new FormData();
        formData.append('file', file);

        const xhr = new XMLHttpRequest();
        xhr.upload.addEventListener('progress', (e) => {
            if (e.lengthComputable) {
                const percent = (e.loaded / e.total) * 100;
                const data = uploadingFiles.get(fileId);
                if (data) {
                    data.progress = percent;
                    batchUploadState.bytesUploaded.set(fileId, e.loaded);
                    updateFileProgress(fileId, percent);
                    updateConsolidatedProgress();
                }
            }
        });

        xhr.addEventListener('load', () => {
            // Ensure final size is recorded
            batchUploadState.bytesUploaded.set(fileId, file.size);

            if (xhr.status === 200) {
                showToast(`✓ ${file.name} uploaded!`, 'success');
                refreshAll();
            } else {
                showToast(`✗ Upload failed: ${file.name}`, 'error');
            }
            batchUploadState.completedFilesCount++;
            uploadingFiles.delete(fileId);
            renderUploadingFiles();
            resolve();
        });

        xhr.addEventListener('error', () => {
            batchUploadState.bytesUploaded.delete(fileId); // Don't count failed bytes
            showToast(`✗ Network error: ${file.name}`, 'error');
            batchUploadState.completedFilesCount++;
            uploadingFiles.delete(fileId);
            renderUploadingFiles();
            resolve();
        });

        xhr.open('POST', '/upload');
        xhr.send(formData);
    });
}

function updateConsolidatedProgress() {
    if (!batchUploadState.active && uploadingFiles.size === 0) return;

    let totalUploaded = 0;
    for (const bytes of batchUploadState.bytesUploaded.values()) {
        totalUploaded += bytes;
    }

    // Cap at totalBytes to avoid > 100% due to padding/metadata
    const percent = batchUploadState.totalBytes > 0
        ? Math.min(100, (totalUploaded / batchUploadState.totalBytes) * 100)
        : 100;

    totalProgressFill.style.width = percent + '%';
    totalUploadPercent.textContent = Math.round(percent) + '%';
    totalUploadCount.textContent = `${batchUploadState.completedFilesCount} of ${batchUploadState.totalFilesCount} files`;

    // Speed calculation using Sliding Window (last 2 seconds for more responsiveness)
    const now = Date.now();
    batchUploadState.speedSamples.push({ time: now, bytes: totalUploaded });

    const windowSize = 2000;
    batchUploadState.speedSamples = batchUploadState.speedSamples.filter(s => now - s.time <= windowSize);

    if (batchUploadState.speedSamples.length > 1) {
        const oldest = batchUploadState.speedSamples[0];
        const latest = batchUploadState.speedSamples[batchUploadState.speedSamples.length - 1];

        const bytesDiff = latest.bytes - oldest.bytes;
        const timeDiff = (latest.time - oldest.time) / 1000;

        if (timeDiff > 0.1) { // Min 100ms for stable div
            const currentSpeed = bytesDiff / timeDiff;
            totalUploadSpeed.textContent = formatSpeed(currentSpeed);

            if (currentSpeed > 0) {
                const remainingBytes = batchUploadState.totalBytes - totalUploaded;
                const remainingTime = remainingBytes / currentSpeed;
                totalRemainingTime.textContent = formatRemainingTime(remainingTime);
            } else if (percent < 100) {
                totalRemainingTime.textContent = "Stalled...";
            } else {
                totalRemainingTime.textContent = "Finishing up...";
            }
        }
    } else {
        totalUploadSpeed.textContent = "Calculating...";
        totalRemainingTime.textContent = "Estimating...";
    }
}

function formatSpeed(bytesPerSec) {
    if (bytesPerSec < 1024) return Math.round(bytesPerSec) + ' B/s';
    if (bytesPerSec < 1024 * 1024) return (bytesPerSec / 1024).toFixed(1) + ' KB/s';
    return (bytesPerSec / (1024 * 1024)).toFixed(1) + ' MB/s';
}

function formatRemainingTime(seconds) {
    if (seconds <= 0) return 'Almost done...';
    if (seconds < 60) return Math.round(seconds) + 's remaining';
    const mins = Math.floor(seconds / 60);
    const secs = Math.round(seconds % 60);
    return `${mins}m ${secs}s remaining`;
}

function renderUploadingFiles() {
    uploadingList.innerHTML = Array.from(uploadingFiles.entries()).map(([fileId, data]) => `
        <div class="uploading-file-item">
            <div class="uploading-file-header">
                <div class="uploading-file-name">📤 ${escapeHtml(data.file.name)}</div>
                <div class="file-progress-text" id="progress-text-${fileId}">${Math.round(data.progress)}%</div>
            </div>
            <div class="file-progress-bar">
                <div class="file-progress-fill" id="progress-${fileId}" style="width: ${data.progress}%"></div>
            </div>
        </div>
    `).join('');
}

function updateFileProgress(fileId, progress) {
    const bar = document.getElementById(`progress-${fileId}`);
    const text = document.getElementById(`progress-text-${fileId}`);
    if (bar) bar.style.width = progress + '%';
    if (text) text.textContent = Math.round(progress) + '%';
}

// List Management
async function loadUploads() {
    try {
        const response = await fetch('/api/uploads');
        const files = await response.json();
        renderFileList(uploadsList, files, false, 'No files received yet');
    } catch (error) {
        console.error('Error loading uploads:', error);
    }
}

async function loadDownloadables() {
    try {
        const response = await fetch('/api/downloads');
        const files = await response.json();
        renderFileList(downloadsList, files, true, 'Add files to toDownload folder on Mac');
    } catch (error) {
        console.error('Error loading downloads:', error);
    }
}

function renderFileList(element, files, canDownload, emptyMsg) {
    if (!files || files.length === 0) {
        element.innerHTML = `<p class="empty-state">${emptyMsg}</p>`;
        return;
    }
    element.innerHTML = files.map(file => `
        <div class="file-item">
            <div class="file-info">
                <div class="file-name">📄 ${escapeHtml(file.name)}</div>
                <div class="file-size">${formatFileSize(file.size)}</div>
            </div>
            ${canDownload ? `
                <button class="download-btn" onclick="downloadFile('${escapeHtml(file.name)}')">
                    ⬇ Download
                </button>
            ` : ''}
        </div>
    `).join('');
}

function downloadFile(name) {
    window.location.href = `/download/${encodeURIComponent(name)}`;
}

// Helpers
function formatFileSize(bytes) {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
}

function showToast(msg, type = '') {
    toast.textContent = msg;
    toast.className = `toast ${type}`;
    setTimeout(() => {
        if (toast.textContent === msg) toast.classList.add('hidden');
    }, 3000);
}

function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}
