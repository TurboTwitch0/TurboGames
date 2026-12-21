#!/usr/bin/env python3
"""Build compact 360px catalog covers beside the originals; keep originals unchanged."""
import io
import json
from pathlib import Path
from PIL import Image, ImageOps

ROOT = Path(__file__).resolve().parent.parent
EDGE = 360
QUALITY = 68
RASTER = (".webp", ".jpg", ".jpeg", ".png")


def main():
    raw = (ROOT / "catalog.js").read_text(encoding="utf8")
    items = json.loads(raw.split("=", 1)[1].strip().rstrip(";"))
    images = []
    seen = set()
    for item in items:
        path = item.get("image")
        if path and path.lower().endswith(RASTER) and path not in seen:
            seen.add(path)
            images.append(path)
    brand = "assets/brand/orbit-preview.webp"
    if (ROOT / brand).is_file() and brand not in seen:
        images.append(brand)
    before = after = 0
    missing = []
    for index, relative in enumerate(images, 1):
        source = ROOT / relative
        if not source.is_file():
            missing.append(relative)
            continue
        original = source.read_bytes()
        before += len(original)
        target = source.with_name(source.stem + "-360.webp")
        with Image.open(io.BytesIO(original)) as image:
            picture = ImageOps.exif_transpose(image).convert("RGBA" if "A" in image.getbands() else "RGB")
            picture.thumbnail((EDGE, EDGE), Image.Resampling.LANCZOS)
            buffer = io.BytesIO()
            picture.save(buffer, format="WEBP", quality=QUALITY, method=4)
        target.write_bytes(buffer.getvalue())
        after += len(buffer.getvalue())
        if index % 400 == 0:
            print("processed", index, "/", len(images), flush=True)
    report = {
        "images": len(images),
        "missing": missing,
        "original_bytes": before,
        "compact_bytes": after,
        "reduction_percent": round((1 - after / before) * 100, 1) if before else 0,
        "edge": EDGE,
        "quality": QUALITY,
        "method": "360px max edge, WebP68; catalog originals unchanged; used with srcset, sizes and lazy loading",
    }
    (ROOT / "reports/mobile-covers.json").write_text(json.dumps(report, indent=2) + "\n")
    print(json.dumps({k: v for k, v in report.items() if k != "method"}))
    if missing:
        raise SystemExit("Missing cover sources: " + str(missing[:5]))


if __name__ == "__main__":
    main()
