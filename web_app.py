from __future__ import annotations
import os
import io
import sys
import uuid
import json
import zipfile
import tempfile
import mimetypes
import subprocess
import webbrowser
from pathlib import Path
from typing import Dict, Any, Optional, List

from flask import Flask, render_template, request, jsonify, send_file, Response, abort
from PIL import Image, ImageOps
from converter_engine import scan_directory, ConversionJob, format_bytes, SUPPORTED_EXTENSIONS

app = Flask(__name__, template_folder="templates", static_folder="static")
app.config["JSON_AS_ASCII"] = False

# Global reference to current active job and drag-and-drop sessions
active_job: Optional[ConversionJob] = None
UPLOAD_SESSIONS: Dict[str, Dict[str, Any]] = {}

def pick_folder_dialog(initial_dir: str = "", title: str = "Select Folder") -> str:
    """Launch native Windows directory selection dialog in a child process."""
    init_repr = repr(initial_dir) if (initial_dir and Path(initial_dir).is_dir()) else "None"
    py_code = f"""
import tkinter as tk
from tkinter import filedialog
root = tk.Tk()
root.withdraw()
root.attributes('-topmost', True)
selected = filedialog.askdirectory(initialdir={init_repr}, title={repr(title)})
print(selected or "")
root.destroy()
"""
    try:
        proc = subprocess.run(
            [sys.executable, "-c", py_code],
            capture_output=True,
            text=True,
            timeout=180
        )
        return proc.stdout.strip()
    except Exception as e:
        print(f"Error opening folder picker: {e}")
        return ""

def find_common_presets() -> list[Dict[str, str]]:
    """Auto-detect common web projects and htdocs folders on this PC."""
    presets = []
    
    # Check XAMPP htdocs
    xampp_htdocs = Path(r"C:\xampp\htdocs")
    if xampp_htdocs.exists():
        for d in sorted(xampp_htdocs.iterdir()):
            if d.is_dir() and not d.name.startswith("."):
                # Check for images subfolder
                images_sub = d / "images"
                if images_sub.exists() and images_sub.is_dir():
                    presets.append({
                        "label": f"{d.name} (images)",
                        "source": str(images_sub),
                        "output": str(images_sub / "webp-optimized")
                    })
                else:
                    presets.append({
                        "label": d.name,
                        "source": str(d),
                        "output": str(d / "webp-optimized")
                    })

    # Add current workspace as fallback
    current_dir = Path(__file__).resolve().parent
    presets.append({
        "label": "This Converter Folder",
        "source": str(current_dir),
        "output": str(current_dir / "converted_webp")
    })
    
    return presets

@app.route("/")
def index():
    return render_template("index.html")

@app.route("/api/quick-presets", methods=["GET"])
def get_presets():
    try:
        presets = find_common_presets()
        return jsonify({"success": True, "presets": presets[:20]})
    except Exception as e:
        return jsonify({"success": False, "error": str(e), "presets": []})

@app.route("/api/browse-folder", methods=["POST"])
def browse_folder():
    data = request.get_json(silent=True) or {}
    initial_dir = data.get("current_path", "")
    title = data.get("title", "Select Folder")
    selected_path = pick_folder_dialog(initial_dir, title)
    return jsonify({
        "success": bool(selected_path),
        "selected_path": selected_path
    })

@app.route("/api/scan", methods=["POST"])
def scan_folder():
    data = request.get_json(silent=True) or {}
    source = data.get("source", "").strip()
    output = data.get("output", "").strip()

    if not source:
        return jsonify({"valid": False, "error": "Source path cannot be empty."})

    res = scan_directory(source, output)
    return jsonify(res)

@app.route("/api/start-conversion", methods=["POST"])
def start_conversion():
    global active_job
    data = request.get_json(silent=True) or {}

    source = data.get("source", "").strip()
    output = data.get("output", "").strip()

    if not source or not Path(source).is_dir():
        return jsonify({"success": False, "error": f"Invalid source folder: {source}"}), 400

    if not output:
        return jsonify({"success": False, "error": "Output folder path is required."}), 400

    if active_job and active_job.status in ("running", "paused"):
        return jsonify({"success": False, "error": "A conversion job is already running."}), 409

    config = {
        "source": source,
        "output": output,
        "quality": data.get("quality", 80),
        "overwrite": data.get("overwrite", True),
        "lossless": data.get("lossless", False),
        "max_width": data.get("max_width", 0),
        "strip_exif": data.get("strip_exif", False),
        "compression_method": data.get("compression_method", 4)
    }

    active_job = ConversionJob(config)
    active_job.start()

    return jsonify({"success": True, "message": "Conversion started successfully."})

@app.route("/api/pause-conversion", methods=["POST"])
def pause_conversion():
    global active_job
    if active_job and active_job.status == "running":
        active_job.pause()
        return jsonify({"success": True, "status": "paused"})
    return jsonify({"success": False, "error": "No active running job to pause."})

@app.route("/api/resume-conversion", methods=["POST"])
def resume_conversion():
    global active_job
    if active_job and active_job.status == "paused":
        active_job.resume()
        return jsonify({"success": True, "status": "running"})
    return jsonify({"success": False, "error": "Job is not paused."})

@app.route("/api/cancel-conversion", methods=["POST"])
def cancel_conversion():
    global active_job
    if active_job and active_job.status in ("running", "paused"):
        active_job.cancel()
        return jsonify({"success": True, "status": "cancelled"})
    return jsonify({"success": False, "error": "No running or paused job to cancel."})

@app.route("/api/progress", methods=["GET"])
def get_progress():
    global active_job
    if not active_job:
        return jsonify({
            "status": "idle",
            "is_paused": False,
            "total_files": 0,
            "processed_count": 0,
            "converted_count": 0,
            "skipped_count": 0,
            "failed_count": 0,
            "progress_percent": 0.0,
            "current_file": "",
            "total_source_bytes_all": 0,
            "total_source_size_formatted": "0 B",
            "processed_source_bytes": 0,
            "processed_source_formatted": "0 B",
            "processed_output_bytes": 0,
            "processed_output_formatted": "0 B",
            "saved_bytes": 0,
            "saved_bytes_formatted": "0 B",
            "saved_percent": 0.0,
            "elapsed_seconds": 0.0,
            "remaining_seconds": 0.0,
            "items_count": 0,
            "recent_items": [],
            "recent_logs": []
        })

    return jsonify(active_job.get_progress())

@app.route("/api/all-items", methods=["GET"])
def get_all_items():
    global active_job
    if not active_job:
        return jsonify({"items": []})
    with active_job.lock:
        return jsonify({"items": active_job.items})

@app.route("/api/open-folder", methods=["POST"])
def open_folder():
    data = request.get_json(silent=True) or {}
    folder_path = data.get("folder_path", "").strip()

    if not folder_path or not Path(folder_path).exists():
        return jsonify({"success": False, "error": "Folder does not exist."}), 400

    try:
        p = str(Path(folder_path).resolve())
        os.startfile(p)
        return jsonify({"success": True, "opened": p})
    except Exception as e:
        try:
            subprocess.Popen(["explorer", str(Path(folder_path).resolve())])
            return jsonify({"success": True})
        except Exception as exc:
            return jsonify({"success": False, "error": str(exc)}), 500

@app.route("/api/download-report", methods=["GET"])
def download_report():
    global active_job
    if not active_job:
        return jsonify({"error": "No job has been executed yet."}), 404

    report_path = active_job.output / "conversion-report.csv"
    if not report_path.exists():
        return jsonify({"error": "Report file not found."}), 404

    return send_file(
        str(report_path),
        as_attachment=True,
        download_name="conversion-report.csv",
        mimetype="text/csv"
    )

@app.route("/api/serve-image", methods=["GET"])
def serve_image():
    """Safely stream an image file for the Before vs After comparison preview."""
    img_path = request.args.get("path", "").strip()
    if not img_path:
        abort(400, "Missing image path")

    p = Path(img_path).resolve()
    if not p.exists() or not p.is_file():
        abort(404, "Image file not found")

    mime_type, _ = mimetypes.guess_type(str(p))
    if not mime_type or not mime_type.startswith("image/"):
        mime_type = "application/octet-stream"

    return send_file(str(p), mimetype=mime_type)

@app.route("/api/convert-files", methods=["POST"])
def convert_files():
    """Convert 1, 2, 3 or multiple uploaded images directly (drag & drop / file picker)."""
    files = request.files.getlist("files")
    if not files:
        return jsonify({"success": False, "error": "No files uploaded."}), 400

    quality = int(request.form.get("quality", 80))
    lossless = request.form.get("lossless") == "true"
    strip_exif = request.form.get("strip_exif") == "true"
    max_width = int(request.form.get("max_width", 0))

    session_id = str(uuid.uuid4())
    session_dir = Path(tempfile.gettempdir()) / "webp_sessions" / session_id
    session_dir.mkdir(parents=True, exist_ok=True)

    results = []
    total_original_bytes = 0
    total_webp_bytes = 0

    for idx, f in enumerate(files):
        filename = f.filename or f"image_{idx}.jpg"
        orig_bytes = f.read()
        f_size = len(orig_bytes)
        total_original_bytes += f_size

        stem = Path(filename).stem
        webp_name = f"{stem}.webp"

        orig_save_path = session_dir / f"{idx}_orig_{filename}"
        orig_save_path.write_bytes(orig_bytes)

        webp_save_path = session_dir / f"{idx}_out_{webp_name}"

        try:
            with Image.open(io.BytesIO(orig_bytes)) as original:
                animated = bool(getattr(original, "is_animated", False))
                original.seek(0)

                if not strip_exif:
                    im = ImageOps.exif_transpose(original)
                else:
                    im = original

                if max_width > 0 and im.width > max_width:
                    new_w = max_width
                    new_h = int(im.height * (max_width / im.width))
                    im = im.resize((new_w, new_h), Image.Resampling.LANCZOS)

                if im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info):
                    im = im.convert("RGBA")
                else:
                    im = im.convert("RGB")

                opts = {"format": "WEBP", "method": 4}
                if lossless:
                    opts["lossless"] = True
                else:
                    opts["quality"] = quality

                im.save(webp_save_path, **opts)

            out_size = webp_save_path.stat().st_size
            total_webp_bytes += out_size
            saved_bytes = max(0, f_size - out_size)
            saved_pct = round((saved_bytes / f_size) * 100, 1) if f_size > 0 else 0

            results.append({
                "idx": idx,
                "original_name": filename,
                "webp_name": webp_name,
                "original_bytes": f_size,
                "original_formatted": format_bytes(f_size),
                "webp_bytes": out_size,
                "webp_formatted": format_bytes(out_size),
                "saved_bytes": saved_bytes,
                "saved_formatted": format_bytes(saved_bytes),
                "saved_percent": saved_pct,
                "download_url": f"/api/download-file/{session_id}/{idx}",
                "orig_preview_url": f"/api/preview-file/{session_id}/{idx}/orig",
                "webp_preview_url": f"/api/preview-file/{session_id}/{idx}/webp",
                "status": "converted",
                "error": ""
            })
        except Exception as e:
            results.append({
                "idx": idx,
                "original_name": filename,
                "webp_name": webp_name,
                "original_bytes": f_size,
                "original_formatted": format_bytes(f_size),
                "webp_bytes": 0,
                "webp_formatted": "0 B",
                "saved_bytes": 0,
                "saved_formatted": "0 B",
                "saved_percent": 0.0,
                "status": "failed",
                "error": str(e)
            })

    saved_total = max(0, total_original_bytes - total_webp_bytes)
    saved_total_pct = round((saved_total / total_original_bytes) * 100, 1) if total_original_bytes > 0 else 0

    UPLOAD_SESSIONS[session_id] = {
        "dir": session_dir,
        "files": results
    }

    return jsonify({
        "success": True,
        "session_id": session_id,
        "files": results,
        "total_files": len(results),
        "total_original_bytes": total_original_bytes,
        "total_original_formatted": format_bytes(total_original_bytes),
        "total_webp_bytes": total_webp_bytes,
        "total_webp_formatted": format_bytes(total_webp_bytes),
        "saved_bytes": saved_total,
        "saved_formatted": format_bytes(saved_total),
        "saved_percent": saved_total_pct,
        "zip_url": f"/api/download-zip/{session_id}" if len(results) > 1 else None
    })

@app.route("/api/download-file/<session_id>/<int:idx>")
def download_session_file(session_id: str, idx: int):
    session = UPLOAD_SESSIONS.get(session_id)
    if not session:
        abort(404, "Session not found")
    matching = [f for f in session["files"] if f["idx"] == idx]
    if not matching:
        abort(404, "File not found")
    file_info = matching[0]
    webp_path = session["dir"] / f"{idx}_out_{file_info['webp_name']}"
    if not webp_path.exists():
        abort(404, "File not found on disk")
    return send_file(str(webp_path), as_attachment=True, download_name=file_info["webp_name"], mimetype="image/webp")

@app.route("/api/download-zip/<session_id>")
def download_session_zip(session_id: str):
    session = UPLOAD_SESSIONS.get(session_id)
    if not session:
        abort(404, "Session not found")
    zip_path = session["dir"] / "converted_webp_images.zip"
    with zipfile.ZipFile(zip_path, "w", compression=zipfile.ZIP_DEFLATED) as zf:
        for f in session["files"]:
            if f["status"] == "converted":
                f_path = session["dir"] / f"{f['idx']}_out_{f['webp_name']}"
                if f_path.exists():
                    zf.write(f_path, arcname=f["webp_name"])
    return send_file(str(zip_path), as_attachment=True, download_name="converted_webp_images.zip", mimetype="application/zip")

@app.route("/api/preview-file/<session_id>/<int:idx>/<img_type>")
def preview_session_file(session_id: str, idx: int, img_type: str):
    session = UPLOAD_SESSIONS.get(session_id)
    if not session:
        abort(404, "Session not found")
    matching = [f for f in session["files"] if f["idx"] == idx]
    if not matching:
        abort(404, "File not found")
    f_info = matching[0]
    if img_type == "orig":
        f_path = session["dir"] / f"{idx}_orig_{f_info['original_name']}"
    else:
        f_path = session["dir"] / f"{idx}_out_{f_info['webp_name']}"
    if not f_path.exists():
        abort(404, "Preview image not found")
    mime, _ = mimetypes.guess_type(str(f_path))
    return send_file(str(f_path), mimetype=mime or "application/octet-stream")

def main():
    import argparse
    parser = argparse.ArgumentParser(description="Bulk WebP Converter Web Studio")
    parser.add_argument("--port", type=int, default=5000)
    parser.add_argument("--no-browser", action="store_true", help="Do not automatically open browser")
    args = parser.parse_args()

    port = args.port
    url = f"http://127.0.0.1:{port}"
    print(f"\n=======================================================")
    print(f"  BULK WEBP OPTIMIZER - WEB STUDIO RUNNING")
    print(f"  Access UI at: {url}")
    print(f"  Python executable: {sys.executable}")
    print(f"=======================================================\n")

    if not args.no_browser:
        def open_browser():
            import time
            time.sleep(1.2)
            try:
                webbrowser.open(url)
            except Exception:
                pass

        import threading
        threading.Thread(target=open_browser, daemon=True).start()

    app.run(host="127.0.0.1", port=port, debug=False, threaded=True)

if __name__ == "__main__":
    main()

