"""Restrict model-authored SVG to inert drawings and same-document references."""

import re
from xml.etree import ElementTree as ET

_SVG = "http://www.w3.org/2000/svg"
_XLINK_HREF = "{http://www.w3.org/1999/xlink}href"
ET.register_namespace("", _SVG)
_TAGS = frozenset("""
    svg g defs symbol use title desc text tspan path rect circle ellipse line polyline polygon
    marker clipPath mask pattern linearGradient radialGradient stop
""".split())
_ATTRS = frozenset("""
    id data-board-id viewBox preserveAspectRatio width height x y x1 x2 y1 y2 cx cy r rx ry
    fx fy fr dx dy d points transform opacity fill fill-rule fill-opacity stroke stroke-width
    stroke-opacity stroke-dasharray stroke-dashoffset stroke-linecap stroke-linejoin stroke-miterlimit
    font-size font-weight font-family text-anchor dominant-baseline textLength lengthAdjust
    clip-path clip-rule mask marker-start marker-mid marker-end markerWidth markerHeight
    markerUnits refX refY orient gradientUnits gradientTransform spreadMethod offset stop-color
    stop-opacity patternUnits patternContentUnits patternTransform clipPathUnits maskUnits maskContentUnits
    vector-effect
""".split())
_FRAGMENT = re.compile(r"#[\w.:-]+")
_PAINT_REFERENCE = re.compile(r"""url\(\s*(['"]?)(#[\w.:-]+)\1\s*\)""", re.IGNORECASE)


def sanitize_svg(svg: str) -> str:
    if re.search(r"<!DOCTYPE|<!ENTITY", svg, re.IGNORECASE):
        raise ValueError("SVG 不支持 DTD 或实体声明。")
    try:
        root = ET.fromstring(svg.replace("&nbsp;", "&#160;"))
    except ET.ParseError as exc:
        raise ValueError(f"SVG 格式有误：{exc}") from exc
    if root.tag not in ("svg", f"{{{_SVG}}}svg"):
        raise ValueError("白板 SVG 必须以 <svg> 为根元素。")

    pending = [root]
    while pending:
        element = pending.pop()
        tag = element.tag.removeprefix(f"{{{_SVG}}}")
        element.tag = f"{{{_SVG}}}{tag}"
        for child in list(element):
            if child.tag.removeprefix(f"{{{_SVG}}}") in _TAGS:
                pending.append(child)
            else:
                element.remove(child)
        attributes = dict(element.attrib)
        element.attrib.clear()
        for name, value in attributes.items():
            if name in ("href", _XLINK_HREF):
                if _FRAGMENT.fullmatch(value.strip()):
                    element.set("href", value.strip())
            elif name in _ATTRS:
                if name not in {"id", "data-board-id"}:
                    if "\\" in value or "/*" in value:
                        continue
                    if "url" in value.casefold() and not _PAINT_REFERENCE.fullmatch(value.strip()):
                        continue
                element.set(name, value)
    return ET.tostring(root, encoding="unicode")
