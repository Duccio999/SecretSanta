export type Crop = { x: number; y: number; zoom: number };
export type Size = { width: number; height: number };
export type Point = { x: number; y: number };

export const initialCrop: Crop = { x: 50, y: 50, zoom: 1 };
export const maxZoom = 4;
export const cropPixels = 512;

const clamp = (n: number, max: number) => Math.max(0, Math.min(max, n));

export function sourceRegion(size: Size, crop: Crop) {
  const side = Math.min(size.width, size.height) / crop.zoom;
  return {
    side,
    x: ((size.width - side) * crop.x) / 100,
    y: ((size.height - side) * crop.y) / 100,
  };
}

// Keep the source point under the fingers while the crop moves or zooms.
export function moveCrop(
  size: Size,
  crop: Crop,
  from: Point,
  to: Point,
  scale: number,
): Crop {
  const old = sourceRegion(size, crop);
  const zoom = Math.max(1, Math.min(maxZoom, crop.zoom * scale));
  const side = Math.min(size.width, size.height) / zoom;
  const maxX = size.width - side;
  const maxY = size.height - side;
  const x = clamp(old.x + from.x * old.side - to.x * side, maxX);
  const y = clamp(old.y + from.y * old.side - to.y * side, maxY);
  return {
    x: maxX > 0 ? (x / maxX) * 100 : crop.x,
    y: maxY > 0 ? (y / maxY) * 100 : crop.y,
    zoom,
  };
}
