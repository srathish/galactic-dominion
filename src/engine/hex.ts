/** Pointy-top hexes in offset rows (odd rows shifted right). Hex size 1 = centre to corner. */
export const SQ3 = Math.sqrt(3);
export const tileId = (col: number, row: number, cols: number) => row * cols + col;
export function tileCenter(col: number, row: number, cols: number, rows: number): [number, number] {
  return [SQ3 * (col + 0.5 * (row & 1)) - (SQ3 * cols) / 2, 1.5 * row - (1.5 * rows) / 2];
}
export function neighbors(id: number, cols: number, rows: number): number[] {
  const row = Math.floor(id / cols), col = id % cols, out: number[] = [];
  const ds = row & 1 ? [[1, 0], [-1, 0], [0, -1], [1, -1], [0, 1], [1, 1]] : [[1, 0], [-1, 0], [-1, -1], [0, -1], [-1, 1], [0, 1]];
  for (const [dc, dr] of ds) { const c = col + dc, r = row + dr; if (c >= 0 && c < cols && r >= 0 && r < rows) out.push(r * cols + c); }
  return out;
}
export function hexDistance(a: number, b: number, cols: number): number {
  const ar = Math.floor(a / cols), br = Math.floor(b / cols), ax = (a % cols) - ((ar - (ar & 1)) >> 1), bx = (b % cols) - ((br - (br & 1)) >> 1), dx = ax - bx, dz = ar - br;
  return Math.max(Math.abs(dx), Math.abs(dz), Math.abs(dx + dz));
}
export function within(center: number, radius: number, cols: number, rows: number): number[] {
  const seen = new Set([center]); let frontier = [center];
  for (let d = 0; d < radius; d++) { const next: number[] = []; for (const u of frontier) for (const v of neighbors(u, cols, rows)) if (!seen.has(v)) { seen.add(v); next.push(v); } frontier = next; }
  return [...seen];
}
/** Top-left of a minimap cell. Odd rows are shifted by half a cell, matching the pointy-top map. */
export function minimapTileOrigin(col: number, row: number, cell: number): [number, number] {
  return [col * cell + (row & 1 ? cell / 2 : 0), row * cell * 0.87];
}
/** Minimap pixel back to a tile id. The half-cell shift on odd rows has to be removed before the column is read. */
export function minimapPick(px: number, py: number, cell: number, cols: number, rows: number): number {
  const row = Math.max(0, Math.min(rows - 1, Math.floor(py / (cell * 0.87))));
  const shift = row & 1 ? cell / 2 : 0;
  const col = Math.max(0, Math.min(cols - 1, Math.floor((px - shift) / cell)));
  return row * cols + col;
}
/** World x,z back to a tile id, or -1 outside the map. */
export function worldToTile(x: number, z: number, cols: number, rows: number): number {
  const px = x + (SQ3 * cols) / 2, pz = z + (1.5 * rows) / 2;
  const qf = (SQ3 / 3) * px - pz / 3, rf = (2 / 3) * pz;
  let rx = Math.round(qf), rz = Math.round(rf); const ry = Math.round(-qf - rf);
  const dx = Math.abs(rx - qf), dy = Math.abs(ry + qf + rf), dz = Math.abs(rz - rf);
  if (dx > dy && dx > dz) rx = -ry - rz; else if (dy > dz) { /* y absorbs the error */ } else rz = -rx - ry;
  const row = rz, col = rx + ((rz - (rz & 1)) >> 1);
  return col >= 0 && col < cols && row >= 0 && row < rows ? row * cols + col : -1;
}
