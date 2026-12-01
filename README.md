# Bulk WebP Optimizer & Converter Studio (Windows)

A modern, high-performance web optimization studio and batch converter for Windows, built with **Python 3.14**, **Pillow**, and **Flask**. Designed for local development setups (including XAMPP/WAMP) and web asset pipelines.

---

## 🚀 Quick Launch (Web Studio)

1. Double-click **`run_web_converter.bat`**.
2. It verifies dependencies (**Pillow** & **Flask**) and automatically launches the web interface at **`http://127.0.0.1:5000`** in your default browser.

### Key Web Features:
- **Dual Conversion Modes**:
  - **📁 Batch Folder Mode**: Convert entire web directories and preserve deep subfolder structures.
  - **⚡ Quick Drag & Drop Mode**: Drop 1, 2, 3 or multiple loose images to convert immediately on the fly with individual 1-click downloads or a bundled ZIP download.
- **Source & Output Folder Displays**: Prominently displays full directory paths with live validation and breakdown of non-image files.
- **Native Folder Browser**: Click **"Browse..."** to open the native Windows directory picker dialog directly from the browser.
- **Auto Project Presets**: Auto-discovers local web projects in `C:\xampp\htdocs\` for 1-click folder selection.
- **Live Before & After File Size Analytics**:
  - **Before Conversion Size**: Calculates total disk size and file counts instantly upon selecting a source folder.
  - **After Conversion Size**: Computes the compressed WebP total file size dynamically as each image completes.
  - **Total Disk Space Saved**: Real-time counter showing bytes saved and compression percentage (e.g. `Saved 184.2 MB (-74.5%)`).
- **Interactive Split-Slider Image Comparison**: Click `🔍` on any converted image to open an interactive before/after slider comparing image fidelity vs size reduction side by side.
- **Custom Optimization Settings**:
  - Quality slider (1–100) with quick presets (*65% Max Save*, *80% Balanced*, *90% High Quality*).
  - Optional downscaling / max width constraint (1920px Full HD, 2560px 2K, 1280px mobile).
  - Lossless WebP mode for pixel-perfect graphics and logos.
  - Strip EXIF camera metadata toggle.
  - Overwrite control.
- **Windows Integration**:
  - **"Open in Explorer"** button to jump directly to the output folder.
  - **"Download CSV Report"** button for auditing.
  - Pause, Resume, and Cancel buttons for batch control.

---

## 💻 CLI & Batch Mode (Double-Click Terminal)

If you prefer running directly in the background or terminal:

### 1. Batch File
Double-click **`run_converter.bat`** to execute with your preset directories.

### 2. Manual PowerShell Command
```powershell
C:\Python314\python.exe .\bulk_webp_converter.py "C:\xampp\htdocs\zenvanova.com\images" "C:\xampp\htdocs\zenvanova.com\images\webp-optimized" --quality 80 --overwrite
```

### CLI Flags:
- `--quality [1-100]`: Compression quality (default: `80`).
- `--overwrite`: Replace existing destination WebP files.
- `--lossless`: Pixel-perfect lossless compression.

---

## 📊 Reports & Auditing
- **`conversion-report.csv`**: Saved in the output folder (`utf-8-sig` BOM for Excel compatibility) recording file paths, original size, WebP size, bytes saved, and status.
- **`conversion.log`**: Appends real-time timestamped status entries.

---

## 🛡️ Image Safety & Handling
- **Non-destructive**: Originals are never altered or deleted.
- **Nested Folder Safety**: Automatically detects if the output directory is inside the source folder and skips recursive scanning of output files.
- **Subfolder Mirroring**: Exact directory tree is preserved in the destination.
- **EXIF Auto-Orientation**: Transposes images to match camera orientation metadata.
- **Transparency Preservation**: Retains alpha transparency channels (`RGBA`, `LA`, palette transparency).
- **Supported Formats**: `.jpg`, `.jpeg`, `.png`, `.bmp`, `.tif`, `.tiff`, `.gif`, `.webp`, `.avif`, `.jfif`, `.jpe`, `.dib`.
