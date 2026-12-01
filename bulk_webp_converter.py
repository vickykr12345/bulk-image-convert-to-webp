from __future__ import annotations
import argparse, csv, time, sys
from pathlib import Path

try:
    from PIL import Image, ImageOps
except ImportError:
    print("Pillow is missing for this Python interpreter.")
    print(f"Python used: {sys.executable}")
    print(f'Install with: "{sys.executable}" -m pip install --user --upgrade Pillow')
    input("Press Enter to exit...")
    raise SystemExit(1)

EXTS = {".jpg", ".jpeg", ".png", ".bmp", ".tif", ".tiff", ".gif",
        ".webp", ".avif", ".jfif", ".jpe", ".dib"}

def main():
    ap = argparse.ArgumentParser(description="Recursive bulk image to WebP converter.")
    ap.add_argument("source")
    ap.add_argument("output")
    ap.add_argument("--quality", type=int, default=80)
    ap.add_argument("--overwrite", action="store_true")
    ap.add_argument("--lossless", action="store_true")
    args = ap.parse_args()

    if not 1 <= args.quality <= 100:
        ap.error("--quality must be between 1 and 100")

    source = Path(args.source).expanduser().resolve()
    output = Path(args.output).expanduser().resolve()
    if not source.is_dir():
        print(f"ERROR: Source folder does not exist: {source}")
        return 2
    if source == output:
        print("ERROR: Source and output folders must be different.")
        return 2

    try:
        output.relative_to(source)
        output_is_inside_source = True
    except ValueError:
        output_is_inside_source = False

    print("Scanning all source subfolders...")
    files = []
    for p in source.rglob("*"):
        if not p.is_file() or p.suffix.lower() not in EXTS:
            continue
        if output_is_inside_source:
            try:
                p.resolve().relative_to(output)
                continue
            except ValueError:
                pass
        files.append(p)

    total = len(files)
    print(f"Found {total:,} supported image files.")
    if not total:
        print("No supported image files found. Check the source path and file extensions.")
        return 0

    output.mkdir(parents=True, exist_ok=True)
    report_path = output / "conversion-report.csv"
    log_path = output / "conversion.log"
    fields = ["status", "source_file", "output_file", "source_bytes", "output_bytes", "message"]
    counts = {"converted": 0, "skipped": 0, "failed": 0}
    started = time.time()

    with report_path.open("w", newline="", encoding="utf-8-sig") as report, \
         log_path.open("a", encoding="utf-8") as log:
        writer = csv.DictWriter(report, fieldnames=fields)
        writer.writeheader()
        for i, src in enumerate(files, 1):
            dest = (output / src.relative_to(source)).with_suffix(".webp")
            try:
                dest.parent.mkdir(parents=True, exist_ok=True)
                if dest.exists() and not args.overwrite:
                    status, message = "skipped", "Output already exists"
                    source_bytes = src.stat().st_size
                    output_bytes = dest.stat().st_size
                else:
                    source_bytes = src.stat().st_size
                    with Image.open(src) as original:
                        animated = bool(getattr(original, "is_animated", False))
                        original.seek(0)
                        im = ImageOps.exif_transpose(original)
                        if im.mode in ("RGBA", "LA") or (im.mode == "P" and "transparency" in im.info):
                            im = im.convert("RGBA")
                        else:
                            im = im.convert("RGB")
                        opts = {"format": "WEBP", "method": 4}
                        if args.lossless:
                            opts["lossless"] = True
                        else:
                            opts["quality"] = args.quality
                        im.save(dest, **opts)
                    output_bytes = dest.stat().st_size
                    status = "converted"
                    message = "Converted from first frame only" if animated else "Converted"
                counts[status] += 1
                row = {"status": status, "source_file": str(src), "output_file": str(dest),
                       "source_bytes": source_bytes, "output_bytes": output_bytes, "message": message}
            except Exception as exc:
                counts["failed"] += 1
                row = {"status": "failed", "source_file": str(src), "output_file": str(dest),
                       "source_bytes": src.stat().st_size if src.exists() else 0, "output_bytes": 0,
                       "message": f"{type(exc).__name__}: {exc}"}
            writer.writerow(row)
            report.flush()
            line = f"[{i}/{total}] {row['status'].upper()} {src}"
            if row["status"] == "failed":
                line += " | " + row["message"]
            print(line[:240])
            log.write(line + "\n")
            log.flush()
            if i % 25 == 0 or i == total:
                elapsed = max(time.time() - started, .001)
                print(f"Progress {i:,}/{total:,} ({i/total:.1%}) | Converted {counts['converted']:,} | "
                      f"Skipped {counts['skipped']:,} | Failed {counts['failed']:,} | {elapsed/60:.1f} min elapsed")

    print("\n========== FINISHED ==========")
    print(f"Scanned: {total:,}\nConverted: {counts['converted']:,}\nSkipped: {counts['skipped']:,}\nFailed: {counts['failed']:,}")
    print(f"CSV report: {report_path}\nLog: {log_path}")
    print("Original images were not modified.")
    return 1 if counts["failed"] else 0

if __name__ == "__main__":
    raise SystemExit(main())
