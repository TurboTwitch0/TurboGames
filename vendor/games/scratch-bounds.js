/* The exported SVG renderer normally measures a sanitized costume in a nested
   same-origin iframe. In an isolated game that iframe has no contentDocument.
   Rebuild only its geometry in an invisible, short-lived shadow tree instead.
   Never mount the supplied markup, stylesheets or external resources. */
function turboScratchBounds(sanitized) {
  const svgNS = "http://www.w3.org/2000/svg";
  const shapes = new Set(["svg", "g", "defs", "symbol", "use", "path", "circle", "rect", "ellipse",
    "image", "line", "polyline", "polygon", "text", "tspan", "textPath"]);
  const geometry = new Set(["id", "x", "y", "dx", "dy", "x1", "x2", "y1", "y2", "cx", "cy", "r", "rx",
    "ry", "d", "points", "transform", "viewBox", "width", "height", "preserveAspectRatio", "rotate",
    "text-anchor", "font-family", "font-size", "font-style", "font-weight", "textLength", "letter-spacing"]);
  if (typeof sanitized === "string") {
    const template = document.createElement("template");
    template.innerHTML = sanitized;
    sanitized = template.content.querySelector("svg");
  }

  function copy(element) {
    if (!element) return null;
    const tag = element.localName;
    if (element.namespaceURI !== svgNS || !shapes.has(tag)) return null;
    const result = document.createElementNS(svgNS, tag === "image" ? "rect" : tag);
    for (const { name, value } of element.attributes) {
      if (geometry.has(name)) result.setAttribute(name, value);
      if (tag === "use" && (name === "href" || name === "xlink:href") && /^#[\w.-]+$/.test(value)) {
        result.setAttribute("href", value);
      }
    }
    for (const node of element.childNodes) {
      if (node.nodeType === Node.TEXT_NODE) result.append(node.data);
      if (node.nodeType === Node.ELEMENT_NODE) {
        const shape = copy(node);
        if (shape) result.append(shape);
      }
    }
    return result;
  }

  const svg = copy(sanitized);
  if (!svg) return new DOMRect();
  const host = document.createElement("div");
  host.setAttribute("aria-hidden", "true");
  host.style.cssText = "position:absolute;top:-10000px;left:-10000px;visibility:hidden;pointer-events:none";
  host.attachShadow({ mode: "closed" }).append(svg);
  document.body.append(host);
  try { return svg.getBBox(); }
  finally { host.remove(); }
}
