# /// script
# requires-python = ">=3.11"
# dependencies = ["Pillow==12.0.0", "psd-tools==1.10.11"]
# ///
"""Turn Xiao Z's visible source pixels into an editable Cubism preparation PSD."""

import argparse
import json
from pathlib import Path

from PIL import Image, ImageChops, ImageCms, ImageDraw, ImageFont
from psd_tools import PSDImage
from psd_tools.api.layers import PixelLayer
from psd_tools.constants import Compression, Resource
from psd_tools.psd.image_resources import ImageResource

ROOT = Path(__file__).resolve().parents[1]
TEMPLATE = ROOT / "art" / "templates" / "xiaoz"


def split_visible_pixels(source, cuts):
    """Assign each pixel to one editable layer, preserving the original alpha."""
    remaining = Image.new("L", source.size, 255)
    source_alpha = source.getchannel("A")
    layers = []

    for part in cuts:
        region = Image.new("L", source.size)
        brush = ImageDraw.Draw(region)
        brush.polygon(part["outline"], fill=255)
        if "leaveOnBase" in part:
            brush.polygon(part["leaveOnBase"], fill=0)
        assigned = ImageChops.multiply(remaining, region)
        alpha = ImageChops.multiply(source_alpha, assigned)
        layers.append((part["layer"], alpha))
        remaining = ImageChops.subtract(remaining, assigned)

    return [("Body - remaining visible art", ImageChops.multiply(source_alpha, remaining)), *reversed(layers)]


def write_psd(path, source, layers):
    psd = PSDImage.new("RGBA", source.size, color=0, depth=8, compression=Compression.ZIP_WITH_PREDICTION)
    icc = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()
    psd.image_resources[Resource.ICC_PROFILE] = ImageResource(key=Resource.ICC_PROFILE, data=icc)
    for name, alpha in layers:
        if not (bounds := alpha.getbbox()):
            raise ValueError(f"Empty layer: {name}")
        layer_image = source.crop(bounds)
        layer_image.putalpha(alpha.crop(bounds))
        psd.append(PixelLayer.frompil(layer_image, psd, layer_name=name, top=bounds[1], left=bounds[0],
                                      compression=Compression.ZIP_WITH_PREDICTION))
    psd.save(path)


def verify_psd(path, source, expected_layers):
    psd = PSDImage.open(path)
    actual_layers = list(psd)
    if psd.size != source.size or psd.depth != 8 or [layer.name for layer in actual_layers] != expected_layers:
        raise ValueError("PSD canvas or layers differ from the cut file.")
    merged = Image.new("RGBA", source.size)
    pieces = {}
    for layer in actual_layers:
        image = layer.topil().convert("RGBA")
        pieces[layer.name] = image
        merged.alpha_composite(image, (layer.left, layer.top))
    visible_source = Image.new("RGBA", source.size)
    visible_source.alpha_composite(source)
    if merged.tobytes() != visible_source.tobytes():
        raise ValueError("The separated layers did not reproduce the visible source pixels.")
    return merged, pieces


def write_preview(path, source, spec, pieces):
    scale = 0.47
    margin = 24
    gap = 24
    panel_width, panel_height = round(source.width * scale), round(source.height * scale)
    preview = Image.new("RGB", (2 * panel_width + gap + margin * 2, panel_height + 365), "#151a23")
    draw = ImageDraw.Draw(preview)
    headline = ImageFont.load_default(size=27)
    text = ImageFont.load_default(size=14)
    text_color = "#e9edf4"
    graphite = "#343c4c"

    def panel(image, offset):
        background = Image.new("RGBA", image.size, graphite)
        background.alpha_composite(image)
        preview.paste(background.resize((panel_width, panel_height), Image.Resampling.LANCZOS), offset)

    right = margin + panel_width + gap
    top = 61
    panel(source, (margin, top))
    panel(source, (right, top))
    draw.text((margin, 22), "XIAO Z / NEUTRAL SOURCE", fill=text_color, font=headline)
    draw.text((right, 22), "VISIBLE CUTS / v0", fill=text_color, font=headline)
    for part in spec["cuts"]:
        polygon = [(right + round(x * scale), top + round(y * scale)) for x, y in part["outline"]]
        draw.line([*polygon, polygon[0]], fill=part["color"], width=2)
    for guide in spec["paintGuides"]:
        x1, y1, x2, y2 = guide["bounds"]
        box = (right + round(x1 * scale), top + round(y1 * scale),
               right + round(x2 * scale), top + round(y2 * scale))
        draw.rectangle(box, outline=text_color, width=1)
    legend_y = top + panel_height + 14
    legend = [("Mask", "#8265cb"), ("Ear L", "#f6a65d"), ("Ear R", "#54bbcc"),
              ("Bell", "#ffca68"), ("Rod", "#61c896"), ("Face guides", text_color)]
    cursor = right
    for label, color in legend:
        draw.rounded_rectangle((cursor, legend_y + 3, cursor + 9, legend_y + 12), radius=2, fill=color)
        draw.text((cursor + 14, legend_y), label, fill=text_color, font=text)
        cursor += round(text.getlength(label)) + 24
    draw.text((margin, legend_y), "1024 x 1536 / existing WebP", fill="#b6c2d4", font=text)

    section_y = legend_y + 46
    draw.text((margin, section_y), "ISOLATED PIXELS", fill=text_color, font=headline)
    draw.text((margin + 255, section_y + 10),
              "Occlusion paint, eye / mouth layers, and mesh binding are still needed.", fill="#b6c2d4", font=text)
    item_width = (preview.width - margin * 2 - 4 * 12) // 5
    item_top = section_y + 42
    for index, part in enumerate(spec["cuts"]):
        x = margin + index * (item_width + 12)
        draw.rectangle((x, item_top, x + item_width, item_top + 154), fill=graphite)
        tile = pieces[part["layer"]].copy()
        tile.thumbnail((item_width - 16, 112), Image.Resampling.LANCZOS)
        preview.paste(tile, (x + (item_width - tile.width) // 2, item_top + 9 + (112 - tile.height) // 2), tile)
        draw.text((x + 9, item_top + 127), part["layer"], fill=text_color, font=text)
    preview.save(path, quality=90, optimize=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--output-dir", required=True, type=Path)
    options = parser.parse_args()

    spec = json.loads((TEMPLATE / "neutral-cut-v0.json").read_text(encoding="utf-8"))
    with Image.open(ROOT / spec["source"]) as image:
        source = image.convert("RGBA")
    if source.size != tuple(spec["canvas"]):
        raise ValueError(f"The cut file expects {spec['canvas']}; got {source.size}.")
    layers = split_visible_pixels(source, spec["cuts"])
    options.output_dir.mkdir(parents=True, exist_ok=True)
    psd_path = options.output_dir / "xiaoz-neutral-layers-v0.psd"
    write_psd(psd_path, source, layers)
    composite, pieces = verify_psd(psd_path, source, [name for name, _ in layers])
    write_preview(options.output_dir / "xiaoz-neutral-cut-preview.jpg", composite, spec, pieces)
    print(f"{psd_path}: {source.width} x {source.height}, {len(layers)} layers; pixel-exact visible recomposition")


if __name__ == "__main__":
    main()
