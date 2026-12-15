// the road index uses 560 m cells. keep a margin for segments sampled on
// either side of a cell boundary, then draw each intersecting way just once.
function visibleRoads(index, top, right, bottom, left) {
  const ids = new Set();
  for (let i = Math.floor(top / 560) - 1; i <= Math.floor(bottom / 560) + 1; i++)
    for (let j = Math.floor(right / 560) - 1; j <= Math.floor(left / 560) + 1; j++) {
      const refs = index.chunks.get(i * 4096 + j)?.refs;
      if (refs) for (let n = 0; n < refs.length; n += 2) ids.add(refs[n]);
    }
  return Array.from(ids);
}

const generic = /^(local (road|street)|access road|main road|airport access|ramp|interchange|unnamed road)$/i;
function streetNames(ctx, labels, { w, h, X, Y, scale, pins = [] }) {
  // reserve the actual destination labels before placing streets and buildings.
  const occupied = pins.map(({ start, end, y }) => ({
      u: (start + end) / 2,
      v: y,
      dx: (end - start) / 2,
      dy: 10,
    })),
    used = new Set();
  ctx.font = "500 11px system-ui";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillStyle = "#edf4f8";
  ctx.strokeStyle = "#101e2dee";
  ctx.lineWidth = 3;
  ctx.lineJoin = "round";
  for (const { name, z, x, angle, length } of labels) {
    if (used.has(name)) continue;
    const u = X(z),
      v = Y(x);
    if (u < 4 || v < 16 || u > w - 4 || v > h - 37 || (u > w - 70 && v < 216)) continue;
    const half = ctx.measureText(name).width / 2;
    if (length * scale < half * 1.35) continue;
    const dx = Math.abs(Math.cos(angle)) * half + 14,
      dy = Math.abs(Math.sin(angle)) * half + 12;
    if (u < dx || u > w - dx || v < dy || v > h - dy - 28) continue;
    if (occupied.some((b) => Math.abs(b.u - u) < b.dx + dx && Math.abs(b.v - v) < b.dy + dy)) continue;
    used.add(name);
    occupied.push({ u, v, dx, dy });
    ctx.save();
    ctx.translate(u, v);
    ctx.rotate(angle);
    ctx.strokeText(name, 0, 0);
    ctx.fillText(name, 0, 0);
    ctx.restore();
    if (used.size >= 32) break;
  }
}

// sharing a decoded texture keeps the first pan from decoding a full webp
// synchronously on the main thread. the terrain renderer owns the original.
const textures = new WeakMap();
function mapTexture(image) {
  if (!image?.width || !image.height || image.complete === false || typeof createImageBitmap !== "function")
    return image;
  if (!textures.has(image)) {
    textures.set(image, image);
    const ratio = Math.min(1, 2560 / Math.max(image.width, image.height));
    createImageBitmap(image, {
      resizeWidth: Math.round(image.width * ratio),
      resizeHeight: Math.round(image.height * ratio),
    }).then(
      (bitmap) => textures.set(image, bitmap),
      () => {
        /* keep the original image */
      },
    );
  }
  return textures.get(image);
}

export function createMapLayer(data, roads, image) {
  mapTexture(image);
  const [north, east, south, west] = data.bounds;
  const [top, right, bottom, left] = data.imageBounds || data.bounds;
  const extent = Math.max(west - east, south - north);
  const country = extent > 100000;
  const arterial = country ? 8 : 11;
  let overview, detail;

  // cache the regional overview once. for closer views, batch by road width
  // into a single overscanned tile, replacing it only after a pan or zoom.
  function render(x, z, width, height, scale, whole) {
    const canvas = document.createElement("canvas");
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    const pen = canvas.getContext("2d");
    const paths = new Map(),
      labels = [];
    if (!whole) roads.neighborhoods?.drawMap?.(pen, x, z, width, height, scale, labels);
    const minWidth = whole ? arterial : scale < 0.11 ? (country ? 6.4 : 7) : 0;
    const ids = whole ? null : visibleRoads(roads, x, z - width, x + height, z);
    const count = ids ? ids.length : data.roads.length;
    for (let i = 0; i < count; i++) {
      const road = data.roads[ids ? ids[i] : i];
      const size = road[1];
      if (size < minWidth) continue;
      const name = road[0],
        layer = road[2],
        line = road[4];
      const key = whole ? 1 : layer < 0 ? 0 : Math.round(size);
      if (!paths.has(key)) paths.set(key, new Path2D());
      const path = paths.get(key);
      let a = (z - line[1]) * scale,
        b = (line[0] - x) * scale;
      path.moveTo(a, b);
      const named = !whole && scale >= 0.27 && name && !generic.test(name);
      for (let k = 2; k < line.length; k += 2) {
        const u = (z - line[k + 1]) * scale,
          v = (line[k] - x) * scale;
        path.lineTo(u, v);
        if (named) {
          const dx = u - a,
            dy = v - b,
            span = Math.hypot(dx, dy);
          if (span > 26) {
            const angle = dx < 0 ? Math.atan2(-dy, -dx) : Math.atan2(dy, dx);
            const count = Math.ceil(span / 320);
            for (let j = 0; j < count; j++) {
              const t = (j + 0.5) / count;
              const across = a + t * dx,
                down = b + t * dy;
              if (across < 0 || across > canvas.width || down < 0 || down > canvas.height) continue;
              labels.push({
                name,
                z: z - across / scale,
                x: x + down / scale,
                angle,
                length: span / scale,
                priority: size * Math.min(170, span),
              });
            }
          }
        }
        a = u;
        b = v;
      }
    }
    pen.lineJoin = pen.lineCap = "round";
    const widths = [...paths.keys()].sort((a, b) => a - b);
    if (!whole && scale >= 0.16) {
      pen.strokeStyle = "#102338";
      for (const size of widths) {
        if (!size) continue;
        pen.lineWidth = Math.max(1.4, size * scale) + 2.2;
        pen.stroke(paths.get(size));
      }
    }
    for (const size of widths) {
      pen.lineWidth = whole ? (country ? 3.8 : 2.5) : Math.max(1.1, (size || 5) * scale);
      pen.strokeStyle = whole ? "#ffe2a6a6" : !size ? "#98abba88" : size >= arterial ? "#d1b586" : "#879cae";
      pen.setLineDash(size ? [] : [6, 5]);
      pen.stroke(paths.get(size));
    }
    labels.sort((a, b) => b.priority - a.priority);
    return { canvas, x, z, width, height, scale, labels };
  }

  return function drawBase(ctx, view) {
    const { w, h, scale, X, Y } = view;
    if (!(scale > 0 && w > 0 && h > 0)) return;
    ctx.save();
    ctx.fillStyle = "#0d2230";
    ctx.fillRect(0, 0, w, h);
    if (image?.width && image.complete !== false) {
      ctx.drawImage(mapTexture(image), X(left), Y(top), (left - right) * scale, (bottom - top) * scale);
      ctx.fillStyle = "rgba(6,21,36," + Math.min(0.75, 0.43 + scale * 1.3) + ")";
      ctx.fillRect(0, 0, w, h);
    }
    let tile;
    if (scale < (country ? 0.02 : 0.04)) {
      overview ??= render(north, west, west - east, south - north, 1850 / extent, true);
      tile = overview;
    } else {
      const ratio = Math.min(1.6, 2200 / Math.max(w, h));
      const desired = scale * ratio;
      if (
        !detail ||
        detail.scale < desired * 0.8 ||
        detail.scale > desired * 1.35 ||
        X(detail.z) > 0 ||
        Y(detail.x) > 0 ||
        X(detail.z - detail.width) < w ||
        Y(detail.x + detail.height) < h
      ) {
        const x = (-Y(0) - h * 0.2) / scale,
          z = (X(0) + w * 0.2) / scale;
        detail = render(x, z, (w * 1.4) / scale, (h * 1.4) / scale, desired, false);
      }
      tile = detail;
    }
    ctx.drawImage(
      tile.canvas,
      X(tile.z),
      Y(tile.x),
      (tile.canvas.width * scale) / tile.scale,
      (tile.canvas.height * scale) / tile.scale,
    );
    if (scale >= 0.22) streetNames(ctx, tile.labels, view);
    ctx.restore();
  };
}
