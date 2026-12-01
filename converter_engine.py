from __future__ import annotations
import os
import csv
import time
import threading
from pathlib import Path
from typing import Dict, List, Optional, Any

try:
    from PIL import Image, ImageOps
except ImportError:
    Image = None
    ImageOps = None

SUPPORTED_EXTENSIONS = {
    ".jpg", ".jpeg", ".png", ".bmp", ".tif", ".tiff", ".gif",
    ".webp", ".avif", ".jfif", ".jpe", ".dib"
}

def format_bytes(size: int | float) -> str:
    """Format bytes to human readable format (KB, MB, GB)."""
    if size < 0:
        return "0 B"
    for unit in ["B", "KB", "MB", "GB", "TB"]:
        if abs(size) < 1024.0:
            return f"{size:.2f} {unit}" if unit != "B" else f"{int(size)} B"
        size /= 1024.0
    return f"{size:.2f} PB"

def scan_directory(source_path: str, output_path: Optional[str] = None) -> Dict[str, Any]:
    """Scan source folder and return stats on eligible image files, non-image files, and existing output."""
    src = Path(source_path).expanduser().resolve()
    if not src.exists() or not src.is_dir():
        return {
            "valid": False,
            "error": f"Folder does not exist or is not a directory: {source_path}",
            "files_count": 0,
            "total_bytes": 0,
            "total_size_formatted": "0 B",
            "folder_total_files": 0,
            "folder_total_bytes": 0,
            "folder_total_size_formatted": "0 B",
            "skipped_files_count": 0,
            "skipped_bytes": 0,
            "skipped_size_formatted": "0 B",
            "skipped_extensions": {},
            "extensions": {},
            "subfolders_count": 0,
            "sample_files": []
        }

    out = Path(output_path).expanduser().resolve() if output_path else None
    output_is_inside_source = False
    if out:
        try:
            out.relative_to(src)
            output_is_inside_source = True
        except ValueError:
            output_is_inside_source = False

    files = []
    total_bytes = 0
    ext_counts: Dict[str, int] = {}
    subfolders = set()

    folder_total_files = 0
    folder_total_bytes = 0
    skipped_ext_stats: Dict[str, Dict[str, Any]] = {}
    skipped_bytes = 0
    skipped_count = 0

    for p in src.rglob("*"):
        if output_is_inside_source and out:
            try:
                p.resolve().relative_to(out)
                continue
            except ValueError:
                pass

        if p.is_dir():
            subfolders.add(p)
            continue

        try:
            f_size = p.stat().st_size
        except Exception:
            continue

        folder_total_files += 1
        folder_total_bytes += f_size

        ext = p.suffix.lower() if p.suffix else "(no extension)"
        if ext in SUPPORTED_EXTENSIONS:
            total_bytes += f_size
            ext_counts[ext] = ext_counts.get(ext, 0) + 1
            files.append({
                "path": str(p),
                "rel_path": str(p.relative_to(src)),
                "name": p.name,
                "size_bytes": f_size,
                "size_formatted": format_bytes(f_size),
                "ext": ext
            })
        else:
            skipped_count += 1
            skipped_bytes += f_size
            if ext not in skipped_ext_stats:
                skipped_ext_stats[ext] = {"count": 0, "bytes": 0}
            skipped_ext_stats[ext]["count"] += 1
            skipped_ext_stats[ext]["bytes"] += f_size

    # Format skipped extensions
    skipped_formatted = {}
    for ext, stats in sorted(skipped_ext_stats.items(), key=lambda x: x[1]["bytes"], reverse=True):
        skipped_formatted[ext] = {
            "count": stats["count"],
            "bytes": stats["bytes"],
            "size_formatted": format_bytes(stats["bytes"])
        }

    # Sample preview of first 15 files
    sample_files = files[:15]

    # Check already converted count if output folder is given
    already_converted = 0
    output_bytes = 0
    if out and out.exists():
        for f in files:
            dest_file = (out / f["rel_path"]).with_suffix(".webp")
            if dest_file.exists():
                already_converted += 1
                try:
                    output_bytes += dest_file.stat().st_size
                except Exception:
                    pass

    return {
        "valid": True,
        "source_path": str(src),
        "output_path": str(out) if out else "",
        "files_count": len(files),
        "total_bytes": total_bytes,
        "total_size_formatted": format_bytes(total_bytes),
        "folder_total_files": folder_total_files,
        "folder_total_bytes": folder_total_bytes,
        "folder_total_size_formatted": format_bytes(folder_total_bytes),
        "skipped_files_count": skipped_count,
        "skipped_bytes": skipped_bytes,
        "skipped_size_formatted": format_bytes(skipped_bytes),
        "skipped_extensions": skipped_formatted,
        "extensions": ext_counts,
        "subfolders_count": len(subfolders),
        "sample_files": sample_files,
        "already_converted_count": already_converted,
        "output_existing_bytes": output_bytes,
        "output_existing_size_formatted": format_bytes(output_bytes)
    }

class ConversionJob:
    """Manages an ongoing or completed conversion batch in a background thread."""

    def __init__(self, config: Dict[str, Any]):
        self.config = config
        self.source = Path(config["source"]).expanduser().resolve()
        self.output = Path(config["output"]).expanduser().resolve()
        self.quality = int(config.get("quality", 80))
        self.overwrite = bool(config.get("overwrite", True))
        self.lossless = bool(config.get("lossless", False))
        self.max_width = int(config.get("max_width", 0))  # 0 = keep original
        self.strip_exif = bool(config.get("strip_exif", False))
        self.compression_method = int(config.get("compression_method", 4))

        self.lock = threading.Lock()
        self.status = "idle"  # idle, running, paused, completed, cancelled, failed
        self.is_paused = False
        self.stop_requested = False
        self.error_message = ""

        self.total_files = 0
        self.processed_count = 0
        self.converted_count = 0
        self.skipped_count = 0
        self.failed_count = 0

        self.total_source_bytes_all = 0
        self.processed_source_bytes = 0
        self.processed_output_bytes = 0

        self.current_file = ""
        self.start_time = 0.0
        self.end_time = 0.0
        self.logs: List[str] = []
        self.items: List[Dict[str, Any]] = []

        self._thread: Optional[threading.Thread] = None

    def start(self):
        """Start conversion in a background worker thread."""
        with self.lock:
            if self.status == "running":
                return
            self.status = "running"
            self.is_paused = False
            self.stop_requested = False
            self.start_time = time.time()
            self._thread = threading.Thread(target=self._run, daemon=True)
            self._thread.start()

    def pause(self):
        """Pause the ongoing conversion."""
        with self.lock:
            if self.status == "running":
                self.is_paused = True
                self.status = "paused"

    def resume(self):
        """Resume paused conversion."""
        with self.lock:
            if self.status == "paused":
                self.is_paused = False
                self.status = "running"

    def cancel(self):
        """Cancel the ongoing conversion."""
        with self.lock:
            self.stop_requested = True
            if self.status in ("running", "paused"):
                self.status = "cancelled"

    def get_progress(self) -> Dict[str, Any]:
        """Thread-safe snapshot of conversion progress."""
        with self.lock:
            elapsed = 0.0
            if self.start_time:
                end = self.end_time if self.end_time else time.time()
                elapsed = max(0.0, end - self.start_time)

            rate = (self.processed_count / elapsed) if elapsed > 0 and self.processed_count > 0 else 0
            remaining_secs = 0.0
            if rate > 0 and self.total_files > self.processed_count:
                remaining_secs = (self.total_files - self.processed_count) / rate

            saved_bytes = max(0, self.processed_source_bytes - self.processed_output_bytes)
            saved_percent = 0.0
            if self.processed_source_bytes > 0:
                saved_percent = round((saved_bytes / self.processed_source_bytes) * 100, 1)

            progress_percent = 0.0
            if self.total_files > 0:
                progress_percent = round((self.processed_count / self.total_files) * 100, 1)

            return {
                "status": self.status,
                "is_paused": self.is_paused,
                "total_files": self.total_files,
                "processed_count": self.processed_count,
                "converted_count": self.converted_count,
                "skipped_count": self.skipped_count,
                "failed_count": self.failed_count,
                "progress_percent": progress_percent,
                "current_file": self.current_file,
                "total_source_bytes_all": self.total_source_bytes_all,
                "total_source_size_formatted": format_bytes(self.total_source_bytes_all),
                "processed_source_bytes": self.processed_source_bytes,
                "processed_source_formatted": format_bytes(self.processed_source_bytes),
                "processed_output_bytes": self.processed_output_bytes,
                "processed_output_formatted": format_bytes(self.processed_output_bytes),
                "saved_bytes": saved_bytes,
                "saved_bytes_formatted": format_bytes(saved_bytes),
                "saved_percent": saved_percent,
                "elapsed_seconds": round(elapsed, 1),
                "remaining_seconds": round(remaining_secs, 1),
                "error_message": self.error_message,
                "items_count": len(self.items),
                # Send the latest 100 items for live table updates
                "recent_items": self.items[-60:],
                "recent_logs": self.logs[-20:]
            }

    def _log(self, text: str):
        self.logs.append(f"[{time.strftime('%H:%M:%S')}] {text}")
        if len(self.logs) > 500:
            self.logs = self.logs[-400:]

    def _run(self):
        """Worker thread executing the conversion."""
        try:
            if not Image:
                raise RuntimeError("Pillow is not installed or importable.")

            if not self.source.is_dir():
                raise FileNotFoundError(f"Source folder does not exist: {self.source}")

            if self.source == self.output:
                raise ValueError("Source and Output folders cannot be the same.")

            try:
                self.output.relative_to(self.source)
                output_inside_source = True
            except ValueError:
                output_inside_source = False

            # Scan files
            self._log(f"Scanning '{self.source}'...")
            file_list: List[Path] = []
            total_source_bytes = 0

            for p in self.source.rglob("*"):
                if self.stop_requested:
                    with self.lock:
                        self.status = "cancelled"
                    return

                if not p.is_file() or p.suffix.lower() not in SUPPORTED_EXTENSIONS:
                    continue

                if output_inside_source:
                    try:
                        p.resolve().relative_to(self.output)
                        continue
                    except ValueError:
                        pass

                file_list.append(p)
                try:
                    total_source_bytes += p.stat().st_size
                except Exception:
                    pass

            with self.lock:
                self.total_files = len(file_list)
                self.total_source_bytes_all = total_source_bytes

            if not file_list:
                with self.lock:
                    self.status = "completed"
                    self.end_time = time.time()
                self._log("No eligible image files found.")
                return

            self._log(f"Found {len(file_list)} files ({format_bytes(total_source_bytes)}). Starting conversion...")
            self.output.mkdir(parents=True, exist_ok=True)

            report_path = self.output / "conversion-report.csv"
            log_path = self.output / "conversion.log"
            csv_fields = ["status", "source_file", "output_file", "source_bytes", "output_bytes", "saved_bytes", "saved_percent", "message"]

            with report_path.open("w", newline="", encoding="utf-8-sig") as rep_file, \
                 log_path.open("a", encoding="utf-8") as file_logger:
                writer = csv.DictWriter(rep_file, fieldnames=csv_fields)
                writer.writeheader()

                for i, src_path in enumerate(file_list, 1):
                    # Handle cancel
                    if self.stop_requested:
                        with self.lock:
                            self.status = "cancelled"
                            self.end_time = time.time()
                        self._log("Batch conversion cancelled by user.")
                        return

                    # Handle pause
                    while self.is_paused and not self.stop_requested:
                        time.sleep(0.2)

                    rel_path = src_path.relative_to(self.source)
                    dest_path = (self.output / rel_path).with_suffix(".webp")

                    with self.lock:
                        self.current_file = str(rel_path)

                    src_size = 0
                    out_size = 0
                    status = "converted"
                    msg = "Converted"

                    try:
                        src_size = src_path.stat().st_size
                        dest_path.parent.mkdir(parents=True, exist_ok=True)

                        if dest_path.exists() and not self.overwrite:
                            status = "skipped"
                            msg = "Output already exists"
                            out_size = dest_path.stat().st_size
                        else:
                            with Image.open(src_path) as original:
                                animated = bool(getattr(original, "is_animated", False))
                                original.seek(0)

                                if not self.strip_exif:
                                    im = ImageOps.exif_transpose(original)
                                else:
                                    im = original

                                # Handle resizing if max_width is set and exceeds
                                if self.max_width > 0 and im.width > self.max_width:
                                    new_w = self.max_width
                                    new_h = int(im.height * (self.max_width / im.width))
                                    im = im.resize((new_w, new_h), Image.Resampling.LANCZOS)
                                    msg += f" (Resized to {new_w}x{new_h})"

                                # Mode conversions
                                if im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info):
                                    im = im.convert("RGBA")
                                else:
                                    im = im.convert("RGB")

                                opts = {
                                    "format": "WEBP",
                                    "method": self.compression_method
                                }
                                if self.lossless:
                                    opts["lossless"] = True
                                else:
                                    opts["quality"] = self.quality

                                im.save(dest_path, **opts)

                            out_size = dest_path.stat().st_size
                            if animated:
                                msg += " (First frame of animated)"

                        saved_item_bytes = max(0, src_size - out_size)
                        saved_item_percent = round((saved_item_bytes / src_size * 100), 1) if src_size > 0 else 0.0

                        with self.lock:
                            self.processed_count += 1
                            if status == "converted":
                                self.converted_count += 1
                            elif status == "skipped":
                                self.skipped_count += 1
                            self.processed_source_bytes += src_size
                            self.processed_output_bytes += out_size

                    except Exception as exc:
                        status = "failed"
                        msg = f"{type(exc).__name__}: {exc}"
                        out_size = 0
                        saved_item_bytes = 0
                        saved_item_percent = 0.0

                        with self.lock:
                            self.processed_count += 1
                            self.failed_count += 1
                            if src_path.exists():
                                try:
                                    self.processed_source_bytes += src_path.stat().st_size
                                except Exception:
                                    pass

                    # Record item
                    item_data = {
                        "index": i,
                        "rel_path": str(rel_path),
                        "source_file": str(src_path),
                        "output_file": str(dest_path),
                        "source_bytes": src_size,
                        "source_size_formatted": format_bytes(src_size),
                        "output_bytes": out_size,
                        "output_size_formatted": format_bytes(out_size),
                        "saved_bytes": saved_item_bytes,
                        "saved_bytes_formatted": format_bytes(saved_item_bytes),
                        "saved_percent": saved_item_percent,
                        "status": status,
                        "message": msg
                    }

                    with self.lock:
                        self.items.append(item_data)

                    # Write CSV row
                    writer.writerow({
                        "status": status,
                        "source_file": str(src_path),
                        "output_file": str(dest_path),
                        "source_bytes": src_size,
                        "output_bytes": out_size,
                        "saved_bytes": saved_item_bytes,
                        "saved_percent": f"{saved_item_percent}%",
                        "message": msg
                    })
                    rep_file.flush()

                    log_line = f"[{i}/{self.total_files}] {status.upper()}: {rel_path} ({format_bytes(src_size)} -> {format_bytes(out_size)}, -{saved_item_percent}%)"
                    file_logger.write(log_line + "\n")
                    file_logger.flush()
                    self._log(log_line)

            with self.lock:
                self.status = "completed"
                self.end_time = time.time()
                self.current_file = ""

            self._log(f"Batch completed! Processed: {self.processed_count}, Converted: {self.converted_count}, Skipped: {self.skipped_count}, Failed: {self.failed_count}")

        except Exception as e:
            with self.lock:
                self.status = "failed"
                self.error_message = str(e)
                self.end_time = time.time()
            self._log(f"FATAL ERROR: {e}")

