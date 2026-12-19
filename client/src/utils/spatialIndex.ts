import type { Province } from '../types';

/**
 * Fast ray-casting point-in-polygon check.
 * Returns true if (x, y) lies inside the polygon ring defined by `points`.
 */
export function pointInPolygon(
  x: number,
  y: number,
  points: [number, number][]
): boolean {
  const len = points.length;
  if (len < 3) return false;

  let inside = false;
  for (let i = 0, j = len - 1; i < len; j = i++) {
    const xi = points[i][0];
    const yi = points[i][1];
    const xj = points[j][0];
    const yj = points[j][1];

    const intersects =
      yi > y !== yj > y &&
      x < ((xj - xi) * (y - yi)) / (yj - yi) + xi;

    if (intersects) inside = !inside;
  }

  return inside;
}

/**
 * Uniform grid spatial index for Province bounding boxes.
 * Reduces hover/click hit-testing from O(N) to O(1-5) candidates and
 * performs allocation-free deduplication for viewport rectangle queries.
 */
export class ProvinceSpatialIndex {
  private provinces: Province[] = [];
  private cells: (number[] | null)[] = [];
  private cols = 0;
  private rows = 0;
  private minX = 0;
  private minY = 0;
  private maxX = 0;
  private maxY = 0;
  private invCellW = 0;
  private invCellH = 0;
  private seenGen: Uint32Array = new Uint32Array(0);
  private gen = 0;
  private built = false;

  /**
   * Number of indexed provinces.
   */
  get size(): number {
    return this.provinces.length;
  }

  /**
   * Builds or rebuilds the uniform grid index from a list of provinces.
   * Cell size adapts automatically to the world bounding box and province count.
   */
  build(provinces: Province[]): void {
    this.provinces = provinces;
    const count = provinces.length;

    if (count === 0) {
      this.cells = [];
      this.cols = 0;
      this.rows = 0;
      this.minX = 0;
      this.minY = 0;
      this.maxX = 0;
      this.maxY = 0;
      this.invCellW = 0;
      this.invCellH = 0;
      this.seenGen = new Uint32Array(0);
      this.gen = 0;
      this.built = false;
      return;
    }

    let wMinX = Infinity;
    let wMinY = Infinity;
    let wMaxX = -Infinity;
    let wMaxY = -Infinity;

    for (let i = 0; i < count; i++) {
      const b = provinces[i].bbox;
      if (b[0] < wMinX) wMinX = b[0];
      if (b[1] < wMinY) wMinY = b[1];
      if (b[2] > wMaxX) wMaxX = b[2];
      if (b[3] > wMaxY) wMaxY = b[3];
    }

    const worldW = wMaxX - wMinX > 0 ? wMaxX - wMinX : 1;
    const worldH = wMaxY - wMinY > 0 ? wMaxY - wMinY : 1;

    // Adaptive cell size targeting ~2 cells per province overall, clamped for safety.
    const area = worldW * worldH;
    const targetCells = Math.max(256, Math.min(8192, count * 2));
    const idealCellSize = Math.sqrt(area / targetCells) || 1;

    const cols = Math.max(1, Math.min(256, Math.ceil(worldW / idealCellSize)));
    const rows = Math.max(1, Math.min(256, Math.ceil(worldH / idealCellSize)));

    const cellW = worldW / cols;
    const cellH = worldH / rows;
    const invCellW = 1 / cellW;
    const invCellH = 1 / cellH;

    const cells: (number[] | null)[] = new Array<number[] | null>(cols * rows).fill(null);
    const maxCol = cols - 1;
    const maxRow = rows - 1;

    for (let i = 0; i < count; i++) {
      const b = provinces[i].bbox;
      let c0 = Math.floor((b[0] - wMinX) * invCellW);
      let c1 = Math.floor((b[2] - wMinX) * invCellW);
      let r0 = Math.floor((b[1] - wMinY) * invCellH);
      let r1 = Math.floor((b[3] - wMinY) * invCellH);

      if (c0 < 0) c0 = 0;
      else if (c0 > maxCol) c0 = maxCol;
      if (c1 < 0) c1 = 0;
      else if (c1 > maxCol) c1 = maxCol;
      if (r0 < 0) r0 = 0;
      else if (r0 > maxRow) r0 = maxRow;
      if (r1 < 0) r1 = 0;
      else if (r1 > maxRow) r1 = maxRow;

      for (let r = r0; r <= r1; r++) {
        const rowOffset = r * cols;
        for (let c = c0; c <= c1; c++) {
          const cellIdx = rowOffset + c;
          let bucket = cells[cellIdx];
          if (bucket === null) {
            bucket = [i];
            cells[cellIdx] = bucket;
          } else {
            bucket.push(i);
          }
        }
      }
    }

    this.cells = cells;
    this.cols = cols;
    this.rows = rows;
    this.minX = wMinX;
    this.minY = wMinY;
    this.maxX = wMaxX;
    this.maxY = wMaxY;
    this.invCellW = invCellW;
    this.invCellH = invCellH;
    this.seenGen = new Uint32Array(count);
    this.gen = 0;
    this.built = true;
  }

  /**
   * Returns all candidate provinces whose bbox contains (x, y).
   */
  queryPoint(x: number, y: number): Province[] {
    if (!this.built || x < this.minX || x > this.maxX || y < this.minY || y > this.maxY) {
      return [];
    }

    let c = Math.floor((x - this.minX) * this.invCellW);
    let r = Math.floor((y - this.minY) * this.invCellH);

    if (c < 0) c = 0;
    else if (c >= this.cols) c = this.cols - 1;
    if (r < 0) r = 0;
    else if (r >= this.rows) r = this.rows - 1;

    const bucket = this.cells[r * this.cols + c];
    if (bucket === null) return [];

    const result: Province[] = [];
    const provinces = this.provinces;
    for (let i = 0; i < bucket.length; i++) {
      const p = provinces[bucket[i]];
      const b = p.bbox;
      if (x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3]) {
        result.push(p);
      }
    }

    return result;
  }

  /**
   * Returns unique provinces whose bbox intersects the given rectangle.
   * Uses a generation stamp array for deduplication (zero Set allocations per frame).
   */
  queryRect(minX: number, minY: number, maxX: number, maxY: number): Province[] {
    if (
      !this.built ||
      maxX < this.minX ||
      minX > this.maxX ||
      maxY < this.minY ||
      minY > this.maxY
    ) {
      return [];
    }

    // Advance generation stamp; handle uint32 wraparound cleanly.
    this.gen = (this.gen + 1) >>> 0;
    if (this.gen === 0) {
      this.seenGen.fill(0);
      this.gen = 1;
    }

    const gen = this.gen;
    const seenGen = this.seenGen;
    const cols = this.cols;
    const maxCol = cols - 1;
    const maxRow = this.rows - 1;

    let c0 = Math.floor((minX - this.minX) * this.invCellW);
    let c1 = Math.floor((maxX - this.minX) * this.invCellW);
    let r0 = Math.floor((minY - this.minY) * this.invCellH);
    let r1 = Math.floor((maxY - this.minY) * this.invCellH);

    if (c0 < 0) c0 = 0;
    else if (c0 > maxCol) c0 = maxCol;
    if (c1 < 0) c1 = 0;
    else if (c1 > maxCol) c1 = maxCol;
    if (r0 < 0) r0 = 0;
    else if (r0 > maxRow) r0 = maxRow;
    if (r1 < 0) r1 = 0;
    else if (r1 > maxRow) r1 = maxRow;

    const result: Province[] = [];
    const cells = this.cells;
    const provinces = this.provinces;

    for (let r = r0; r <= r1; r++) {
      const rowOffset = r * cols;
      for (let c = c0; c <= c1; c++) {
        const bucket = cells[rowOffset + c];
        if (bucket === null) continue;

        for (let i = 0; i < bucket.length; i++) {
          const idx = bucket[i];
          if (seenGen[idx] === gen) continue;
          seenGen[idx] = gen;

          const p = provinces[idx];
          const b = p.bbox;
          if (b[2] >= minX && b[0] <= maxX && b[3] >= minY && b[1] <= maxY) {
            result.push(p);
          }
        }
      }
    }

    return result;
  }
}
