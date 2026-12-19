import React, { useRef, useEffect, useState, useCallback, useMemo } from 'react';
import { Province, Nation, Region, Strait, Army, MapMode } from '../types';
import { Compass } from 'lucide-react';
import { ProvinceSpatialIndex, pointInPolygon } from '../utils/spatialIndex';
import { audioEngine } from '../audio/AudioEngine';

interface MapCanvasProps {
  provinces: Province[];
  nations: Record<string, Nation>;
  regions: Record<string, Region>;
  straits: Record<string, Strait>;
  armies: Army[];
  playerNation: string;
  mapMode: MapMode;
  selectedProvince: Province | null;
  onSelectProvince: (prov: Province | null) => void;
  onSelectStrait: (strait: Strait) => void;
  onSelectArmy: (army: Army) => void;
  onIssueMoveCommand?: (armyId: string, targetPid: number) => void;
}

// Pre-hoisted dash arrays (avoid per-frame allocations)
const SEA_GRID_DASH: number[] = [4, 6];
const SHIPPING_LANE_DASH: number[] = [6, 8];
const INTERNAL_BORDER_DASH: number[] = [4, 3];
const ARMY_MOVE_DASH: number[] = [5, 4];

// Deterministic PRNG for procedural paper grain & terrain stipples
function mulberry32(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Lazily generated seamless 256×256 linen/parchment paper grain tile
let cachedPaperGrainCanvas: HTMLCanvasElement | null = null;
function getPaperGrainCanvas(): HTMLCanvasElement {
  if (cachedPaperGrainCanvas) return cachedPaperGrainCanvas;
  const size = 256;
  const c = document.createElement('canvas');
  c.width = size;
  c.height = size;
  const ctx = c.getContext('2d');
  if (!ctx) return c;

  const img = ctx.createImageData(size, size);
  const data = img.data;
  const rng = mulberry32(18361914);

  // Subtle warm/cool parchment speckle
  for (let i = 0; i < size * size; i++) {
    const idx = i * 4;
    const n = (rng() - 0.5) * 34;
    const warm = (rng() - 0.45) * 10;
    data[idx] = Math.max(0, Math.min(255, 240 + n + warm));
    data[idx + 1] = Math.max(0, Math.min(255, 234 + n + warm * 0.4));
    data[idx + 2] = Math.max(0, Math.min(255, 220 + n - warm * 0.6));
    data[idx + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);

  // Faint wrapped linen fiber stipples (seamless across tile boundaries)
  ctx.lineWidth = 0.75;
  for (let f = 0; f < 420; f++) {
    const x = rng() * size;
    const y = rng() * size;
    const len = 4 + rng() * 14;
    const isHoriz = rng() > 0.45;
    const isDark = rng() > 0.38;
    ctx.strokeStyle = isDark
      ? `rgba(110, 92, 68, ${0.06 + rng() * 0.08})`
      : `rgba(255, 250, 236, ${0.10 + rng() * 0.12})`;

    for (let ox = -size; ox <= size; ox += size) {
      for (let oy = -size; oy <= size; oy += size) {
        const sx = x + ox;
        const sy = y + oy;
        const ex = isHoriz ? sx + len : sx + (rng() - 0.5) * 1.6;
        const ey = isHoriz ? sy + (rng() - 0.5) * 1.6 : sy + len;
        if (ex < -2 || sx > size + 2 || ey < -2 || sy > size + 2) continue;
        ctx.beginPath();
        ctx.moveTo(sx, sy);
        ctx.lineTo(ex, ey);
        ctx.stroke();
      }
    }
  }

  cachedPaperGrainCanvas = c;
  return c;
}

// Matte pigment desaturation: ~20% warm parchment blend + gentle contrast shaping
function toMattePigment(rgb: [number, number, number]): [number, number, number] {
  const parchR = 214;
  const parchG = 204;
  const parchB = 182;
  const blend = 0.21;
  const shape = (v: number) => {
    const n = v / 255;
    // Gentle mid-tone compression so colors feel like matte atlas oil pigment
    const curved = 0.5 + (n - 0.5) * 0.88 + Math.sin((n - 0.5) * Math.PI) * 0.04;
    return Math.max(0, Math.min(255, curved * 255));
  };
  return [
    Math.round(shape(rgb[0] * (1 - blend) + parchR * blend)),
    Math.round(shape(rgb[1] * (1 - blend) + parchG * blend)),
    Math.round(shape(rgb[2] * (1 - blend) + parchB * blend))
  ];
}

// Manual letter-tracked text measurement & rendering for engraved cartography
function measureTrackedText(ctx: CanvasRenderingContext2D, text: string, tracking: number): number {
  if (!text.length) return 0;
  let total = 0;
  for (let i = 0; i < text.length; i++) {
    total += ctx.measureText(text[i]).width;
  }
  return total + tracking * (text.length - 1);
}

function drawTrackedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  cx: number,
  cy: number,
  tracking: number,
  mode: 'fill' | 'stroke'
): void {
  if (!text.length) return;
  const totalW = measureTrackedText(ctx, text, tracking);
  let cursorX = cx - totalW * 0.5;
  const prevAlign = ctx.textAlign;
  ctx.textAlign = 'left';
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    if (mode === 'fill') {
      ctx.fillText(ch, cursorX, cy);
    } else {
      ctx.strokeText(ch, cursorX, cy);
    }
    cursorX += ctx.measureText(ch).width + tracking;
  }
  ctx.textAlign = prevAlign;
}

// Crisp 5-pointed engraved star path
function traceFivePointStar(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  outerR: number,
  innerR: number
): void {
  ctx.beginPath();
  for (let i = 0; i < 10; i++) {
    const r = i % 2 === 0 ? outerR : innerR;
    const angle = -Math.PI / 2 + (i * Math.PI) / 5;
    const x = cx + Math.cos(angle) * r;
    const y = cy + Math.sin(angle) * r;
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  }
  ctx.closePath();
}

// Vector anchor icon for strait medallions
function drawAnchorIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  ctx.beginPath();
  // Ring
  ctx.arc(cx, cy - r * 0.52, r * 0.2, 0, Math.PI * 2);
  // Shank
  ctx.moveTo(cx, cy - r * 0.32);
  ctx.lineTo(cx, cy + r * 0.62);
  // Crossbar
  ctx.moveTo(cx - r * 0.42, cy - r * 0.14);
  ctx.lineTo(cx + r * 0.42, cy - r * 0.14);
  // Flukes curve
  ctx.moveTo(cx - r * 0.52, cy + r * 0.18);
  ctx.quadraticCurveTo(cx - r * 0.42, cy + r * 0.66, cx, cy + r * 0.62);
  ctx.quadraticCurveTo(cx + r * 0.42, cy + r * 0.66, cx + r * 0.52, cy + r * 0.18);
  ctx.stroke();
}

// Vector double-wave icon for river/canal medallions
function drawWaveIcon(ctx: CanvasRenderingContext2D, cx: number, cy: number, r: number): void {
  for (let row = -1; row <= 1; row += 2) {
    const y = cy + row * r * 0.22;
    ctx.beginPath();
    ctx.moveTo(cx - r * 0.55, y);
    ctx.quadraticCurveTo(cx - r * 0.27, y - r * 0.26, cx, y);
    ctx.quadraticCurveTo(cx + r * 0.27, y + r * 0.26, cx + r * 0.55, y);
    ctx.stroke();
  }
}

// Subtle translucent terrain relief hints for Political Mode (static cache only)
function drawTerrainHintsInPoliticalMode(ctx: CanvasRenderingContext2D, provinces: Province[]): void {
  for (let i = 0; i < provinces.length; i++) {
    const p = provinces[i];
    if (p.isSea || !p.points || p.points.length < 3) continue;
    const t = p.terrain;
    if (
      t !== 'mountains' &&
      t !== 'hills' &&
      t !== 'forest' &&
      t !== 'marsh' &&
      t !== 'desert' &&
      t !== 'drylands'
    ) {
      continue;
    }

    const bw = p.bbox[2] - p.bbox[0];
    const bh = p.bbox[3] - p.bbox[1];
    if (bw < 10 || bh < 10) continue;

    ctx.save();
    ctx.beginPath();
    ctx.moveTo(p.points[0][0], p.points[0][1]);
    for (let k = 1; k < p.points.length; k++) {
      ctx.lineTo(p.points[k][0], p.points[k][1]);
    }
    ctx.closePath();
    ctx.clip();

    const rng = mulberry32(p.id * 7919 + 42);
    const area = bw * bh;
    const count = Math.max(2, Math.min(28, Math.round(area / 950)));

    if (t === 'mountains') {
      ctx.strokeStyle = 'rgba(28, 22, 16, 0.14)';
      ctx.lineWidth = 1.1;
      for (let m = 0; m < count; m++) {
        const mx = p.bbox[0] + rng() * bw;
        const my = p.bbox[1] + rng() * bh;
        const mw = 5 + rng() * 6;
        const mh = 4 + rng() * 4.5;
        ctx.beginPath();
        ctx.moveTo(mx - mw, my + mh * 0.5);
        ctx.lineTo(mx, my - mh * 0.5);
        ctx.lineTo(mx + mw, my + mh * 0.5);
        ctx.stroke();
        // Tiny sunlit right-slope hachure
        ctx.strokeStyle = 'rgba(255, 246, 224, 0.09)';
        ctx.beginPath();
        ctx.moveTo(mx + 0.6, my - mh * 0.42);
        ctx.lineTo(mx + mw * 0.72, my + mh * 0.42);
        ctx.stroke();
        ctx.strokeStyle = 'rgba(28, 22, 16, 0.14)';
      }
    } else if (t === 'hills') {
      ctx.strokeStyle = 'rgba(42, 33, 22, 0.10)';
      ctx.lineWidth = 0.9;
      for (let m = 0; m < count; m++) {
        const mx = p.bbox[0] + rng() * bw;
        const my = p.bbox[1] + rng() * bh;
        const r = 4 + rng() * 5;
        ctx.beginPath();
        ctx.arc(mx, my + r * 0.35, r, Math.PI * 1.15, Math.PI * 1.85);
        ctx.stroke();
      }
    } else if (t === 'forest') {
      ctx.fillStyle = 'rgba(26, 48, 22, 0.11)';
      for (let m = 0; m < Math.min(40, count * 2); m++) {
        const mx = p.bbox[0] + rng() * bw;
        const my = p.bbox[1] + rng() * bh;
        const r = 1.4 + rng() * 2.1;
        ctx.beginPath();
        ctx.arc(mx, my, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (t === 'desert' || t === 'drylands') {
      ctx.fillStyle = t === 'desert' ? 'rgba(176, 134, 62, 0.12)' : 'rgba(148, 120, 68, 0.09)';
      for (let m = 0; m < Math.min(46, count * 2.2); m++) {
        const mx = p.bbox[0] + rng() * bw;
        const my = p.bbox[1] + rng() * bh;
        const r = 0.9 + rng() * 1.2;
        ctx.beginPath();
        ctx.arc(mx, my, r, 0, Math.PI * 2);
        ctx.fill();
      }
    } else if (t === 'marsh') {
      ctx.strokeStyle = 'rgba(26, 56, 58, 0.10)';
      ctx.lineWidth = 0.85;
      for (let m = 0; m < count; m++) {
        const mx = p.bbox[0] + rng() * bw;
        const my = p.bbox[1] + rng() * bh;
        const len = 6 + rng() * 9;
        ctx.beginPath();
        ctx.moveTo(mx - len * 0.5, my);
        ctx.lineTo(mx + len * 0.5, my);
        ctx.stroke();
      }
    }

    ctx.restore();
  }
}

// Safe GPU dimension cap for offscreen static map cache
const MAX_CACHE_DIM = 4096;

// Zoom limits
const MIN_ZOOM = 0.25;
const MAX_ZOOM = 3.5;

// Colors for Terrain Mode
const TERRAIN_COLORS: Record<string, string> = {
  sea: '#0c1d2e',
  plains: '#455938',
  forest: '#1e3820',
  hills: '#5c5243',
  mountains: '#423d47',
  marsh: '#25444a',
  desert: '#786e40',
  drylands: '#6b663b',
  steppes: '#566336'
};

// Colors for Resource Mode
const RESOURCE_COLORS: Record<string, string> = {
  grain: '#d4af37',
  wheat: '#d4af37',
  fish: '#3b82f6',
  wood: '#854d0e',
  iron: '#64748b',
  coal: '#1e293b',
  cloth: '#6366f1',
  wine: '#831843',
  livestock: '#a16207',
  horses: '#ca8a04',
  salt: '#e2e8f0',
  silver: '#cbd5e1',
  gold: '#fbbf24',
  tobacco: '#78350f',
  spices: '#ea580c'
};

// Authentic Victoria 3 Sea Regions & Strategic Shipping Lanes
const SEA_REGIONS = [
  { name: 'Nordatlantik', cx: 700, cy: 1400 },
  { name: 'Keltische See', cx: 1120, cy: 1880 },
  { name: 'Nordsee', cx: 1720, cy: 1350 },
  { name: 'Norwegische See', cx: 1950, cy: 650 },
  { name: 'Barentssee', cx: 3400, cy: 400 },
  { name: 'Ostsee', cx: 2450, cy: 1180 },
  { name: 'Mittelmeer', cx: 2350, cy: 2950 },
  { name: 'Schwarzes Meer', cx: 3500, cy: 2280 },
  { name: 'Kaspisches Meer', cx: 4380, cy: 2320 }
];

const SHIPPING_LANES: [number, number][][] = [
  // Atlantic - Biscay - Gibraltar - Mediterranean - Levant
  [
    [950, 1150], [1080, 1620], [1180, 2180], [1400, 2600],
    [1420, 2810], [1950, 2900], [2500, 3100], [3300, 3150], [3450, 2950]
  ],
  // North Sea - Skagerrak - Baltic Sea
  [
    [1080, 1620], [1450, 1640], [1720, 1450], [1980, 1280],
    [2150, 1160], [2450, 1150], [2850, 1080]
  ],
  // Mediterranean - Aegean - Black Sea
  [
    [2500, 3100], [2850, 2900], [3150, 2650], [3280, 2420],
    [3460, 2260], [3700, 2150]
  ]
];

interface CameraState {
  x: number;
  y: number;
  zoom: number;
}

interface StaticCache {
  canvas: HTMLCanvasElement;
  originX: number;
  originY: number;
  worldW: number;
  worldH: number;
  scale: number;
}

interface ArmyRenderEntry {
  army: Army;
  x: number;
  y: number;
  totalTroops: number;
  isPlayer: boolean;
  rgb: [number, number, number];
  targetX: number | null;
  targetY: number | null;
}

interface StraitRenderEntry {
  strait: Strait;
  sx: number;
  sy: number;
}

const MapCanvasInner: React.FC<MapCanvasProps> = ({
  provinces,
  nations,
  regions,
  straits,
  armies,
  playerNation,
  mapMode,
  selectedProvince,
  onSelectProvince,
  onSelectStrait,
  onSelectArmy,
  onIssueMoveCommand
}) => {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);

  // Camera & viewport refs (zero React re-renders during pan/zoom/hover)
  const cameraRef = useRef<CameraState>({ x: -450, y: -300, zoom: 0.55 });
  const viewportRef = useRef({ width: 1280, height: 720, dpr: 1 });
  const dirtyRef = useRef(true);

  // Interaction refs
  const isDraggingRef = useRef(false);
  const mouseDownButtonRef = useRef<number>(-1);
  const mouseDownPosRef = useRef({ x: 0, y: 0 });
  const dragOffsetRef = useRef({ x: 0, y: 0 });
  const hoveredProvinceRef = useRef<Province | null>(null);

  // Direct DOM tooltip refs (zero React re-renders on mousemove)
  const tooltipRef = useRef<HTMLDivElement | null>(null);
  const tooltipFlagRef = useRef<HTMLImageElement | null>(null);
  const tooltipNameRef = useRef<HTMLSpanElement | null>(null);
  const tooltipOwnerRef = useRef<HTMLDivElement | null>(null);
  const tooltipRegionRef = useRef<HTMLDivElement | null>(null);
  const tooltipPopRef = useRef<HTMLDivElement | null>(null);
  const tooltipTerrainRef = useRef<HTMLDivElement | null>(null);
  const tooltipResourceRef = useRef<HTMLDivElement | null>(null);
  const tooltipDefenseRef = useRef<HTMLDivElement | null>(null);

  // Touch & Gesture state for iPad / mobile touchscreens
  const touchStateRef = useRef({
    startX: 0,
    startY: 0,
    startTime: 0,
    initialCamX: 0,
    initialCamY: 0,
    moved: false,
    isPinch: false,
    initialPinchDist: 0,
    initialPinchZoom: 1,
    wMidX: 0,
    wMidY: 0
  });

  // Selected Army for movement orders
  const [selectedArmyId, setSelectedArmyId] = useState<string | null>(null);
  const selectedArmyIdRef = useRef<string | null>(null);
  selectedArmyIdRef.current = selectedArmyId;

  // Offscreen static map cache
  const staticCacheRef = useRef<StaticCache | null>(null);
  const staticCacheKeyRef = useRef<string>('');

  // Keep latest props available in the single RAF loop without restarting it
  const selectedProvinceRef = useRef<Province | null>(selectedProvince);
  selectedProvinceRef.current = selectedProvince;
  const mapModeRef = useRef<MapMode>(mapMode);
  mapModeRef.current = mapMode;

  // Play SFX on mapMode change (skip initial mount)
  const mapModeMountedRef = useRef(false);
  useEffect(() => {
    if (!mapModeMountedRef.current) {
      mapModeMountedRef.current = true;
      return;
    }
    audioEngine.playSfx('panelOpen');
  }, [mapMode]);

  // Fast O(1) Province Lookup Map
  const provinceMap = useMemo(() => {
    const map = new Map<number, Province>();
    for (let i = 0; i < provinces.length; i++) {
      map.set(provinces[i].id, provinces[i]);
    }
    return map;
  }, [provinces]);

  // World bounding box for offscreen cache & pan clamping
  const worldBounds = useMemo(() => {
    if (provinces.length === 0) {
      return { minX: 0, minY: 0, maxX: 4800, maxY: 3600, width: 4800, height: 3600 };
    }
    let minX = Infinity;
    let minY = Infinity;
    let maxX = -Infinity;
    let maxY = -Infinity;
    for (let i = 0; i < provinces.length; i++) {
      const b = provinces[i].bbox;
      if (b[0] < minX) minX = b[0];
      if (b[1] < minY) minY = b[1];
      if (b[2] > maxX) maxX = b[2];
      if (b[3] > maxY) maxY = b[3];
    }
    if (!Number.isFinite(minX)) {
      return { minX: 0, minY: 0, maxX: 4800, maxY: 3600, width: 4800, height: 3600 };
    }
    return {
      minX,
      minY,
      maxX,
      maxY,
      width: Math.max(1, maxX - minX),
      height: Math.max(1, maxY - minY)
    };
  }, [provinces]);
  const worldBoundsRef = useRef(worldBounds);
  worldBoundsRef.current = worldBounds;

  // Spatial index for O(1-5) hover & click hit testing
  const spatialIndex = useMemo(() => {
    const idx = new ProvinceSpatialIndex();
    idx.build(provinces);
    return idx;
  }, [provinces]);

  // Precomputed Sets for allies & rivals (avoid .includes() inside render loops)
  const { allySet, rivalSet } = useMemo(() => {
    const pNation = nations[playerNation];
    return {
      allySet: new Set<string>(pNation?.allies ?? []),
      rivalSet: new Set<string>(pNation?.rivals ?? [])
    };
  }, [nations, playerNation]);

  // Pre-calculate capital positions
  const capitalMarkers = useMemo(() => {
    const list: { capName: string; cx: number; cy: number }[] = [];
    for (const n of Object.values(nations)) {
      const cap = provinceMap.get(n.capital);
      if (cap) {
        list.push({ capName: cap.name, cx: cap.cx, cy: cap.cy });
      }
    }
    return list;
  }, [nations, provinceMap]);

  // Pre-calculate strait render entries (avoid per-frame Object.values(straits))
  const straitEntries = useMemo<StraitRenderEntry[]>(() => {
    const list: StraitRenderEntry[] = [];
    const values = Object.values(straits);
    for (let i = 0; i < values.length; i++) {
      const strait = values[i];
      const p0 = strait.provinces && strait.provinces.length > 0 ? provinceMap.get(strait.provinces[0]) : null;
      const sx = strait.cx ?? (p0 ? p0.cx : null);
      const sy = strait.cy ?? (p0 ? p0.cy : null);
      if (sx !== null && sy !== null) {
        list.push({ strait, sx, sy });
      }
    }
    return list;
  }, [straits, provinceMap]);

  // Pre-calculate army render entries with stacking offsets for armies in the same province
  const armyEntries = useMemo<ArmyRenderEntry[]>(() => {
    const byPid = new Map<number, Army[]>();
    for (let i = 0; i < armies.length; i++) {
      const a = armies[i];
      let bucket = byPid.get(a.pid);
      if (!bucket) {
        bucket = [];
        byPid.set(a.pid, bucket);
      }
      bucket.push(a);
    }

    const entries: ArmyRenderEntry[] = [];
    for (const [pid, list] of byPid.entries()) {
      const p = provinceMap.get(pid);
      if (!p) continue;
      const count = list.length;
      for (let i = 0; i < count; i++) {
        const army = list[i];
        const totalTroops =
          (army.units.line_infantry || 0) +
          (army.units.cavalry || 0) +
          (army.units.artillery || 0) * 10;
        // Spread stacked armies horizontally / slightly staggered so every army is visible & clickable
        const offsetX = count > 1 ? (i - (count - 1) * 0.5) * 38 : 0;
        const offsetY = count > 1 ? (i % 2 === 0 ? -4 : 4) : 0;
        const natRgb: [number, number, number] = nations[army.nation]?.rgb ?? [102, 92, 78];
        const targetProv =
          army.isMoving && army.targetPid != null ? provinceMap.get(army.targetPid) : undefined;
        entries.push({
          army,
          x: p.cx + offsetX,
          y: p.cy + offsetY,
          totalTroops,
          isPlayer: army.nation === playerNation,
          rgb: natRgb,
          targetX: targetProv ? targetProv.cx : null,
          targetY: targetProv ? targetProv.cy : null
        });
      }
    }
    return entries;
  }, [armies, provinceMap, playerNation, nations]);

  // Pre-calculate National Outer Borders, Coastal Borders, Internal Borders, and Nation Paths
  const {
    nationRenderData,
    internalBordersPath,
    landBordersCrispPath,
    coastalBordersPath,
    allLandPath,
    nationFillPaths,
    sameOwnerAdj
  } = useMemo(() => {
    const edgeMap = new Map<
      bigint,
      { p1: [number, number]; p2: [number, number]; o1: string; o2: string | null; pid1: number; pid2: number | null }
    >();

    for (let i = 0; i < provinces.length; i++) {
      const p = provinces[i];
      if (p.isSea || !p.points || p.points.length < 3) continue;
      const pts = p.points;
      const n = pts.length;
      const owner = p.owner || 'neutral';

      for (let j = 0; j < n; j++) {
        const pt1 = pts[j];
        const pt2 = pts[(j + 1) % n];
        const id1 = pt1[0] * 65536 + pt1[1];
        const id2 = pt2[0] * 65536 + pt2[1];
        const k =
          id1 < id2
            ? BigInt(id1) * 4294967296n + BigInt(id2)
            : BigInt(id2) * 4294967296n + BigInt(id1);

        const existing = edgeMap.get(k);
        if (!existing) {
          edgeMap.set(k, { p1: pt1, p2: pt2, o1: owner, o2: null, pid1: p.id, pid2: null });
        } else {
          existing.o2 = owner;
          existing.pid2 = p.id;
        }
      }
    }

    const fillPaths = new Map<string, Path2D>();
    const landBorderPaths = new Map<string, Path2D>();
    const adjMap = new Map<number, number[]>();
    const internalPath = new Path2D();
    const landCrispPath = new Path2D();
    const coastalPath = new Path2D();
    const combinedLandPath = new Path2D();

    for (let i = 0; i < provinces.length; i++) {
      const p = provinces[i];
      if (p.isSea || !p.points || p.points.length < 3) continue;
      const owner = p.owner || 'neutral';
      let fPath = fillPaths.get(owner);
      if (!fPath) {
        fPath = new Path2D();
        fillPaths.set(owner, fPath);
      }
      fPath.moveTo(p.points[0][0], p.points[0][1]);
      combinedLandPath.moveTo(p.points[0][0], p.points[0][1]);
      for (let k = 1; k < p.points.length; k++) {
        fPath.lineTo(p.points[k][0], p.points[k][1]);
        combinedLandPath.lineTo(p.points[k][0], p.points[k][1]);
      }
      fPath.closePath();
      combinedLandPath.closePath();
    }

    for (const e of edgeMap.values()) {
      if (e.o2 === null) {
        // Coastline edge: strictly separating land from ocean (NO inner dark shadow!)
        coastalPath.moveTo(e.p1[0], e.p1[1]);
        coastalPath.lineTo(e.p2[0], e.p2[1]);
      } else if (e.o1 !== e.o2) {
        // Sovereign land border between two DIFFERENT nations (where Victoria 3 inner gradient goes!)
        let b1 = landBorderPaths.get(e.o1);
        if (!b1) {
          b1 = new Path2D();
          landBorderPaths.set(e.o1, b1);
        }
        b1.moveTo(e.p1[0], e.p1[1]);
        b1.lineTo(e.p2[0], e.p2[1]);

        let b2 = landBorderPaths.get(e.o2);
        if (!b2) {
          b2 = new Path2D();
          landBorderPaths.set(e.o2, b2);
        }
        b2.moveTo(e.p1[0], e.p1[1]);
        b2.lineTo(e.p2[0], e.p2[1]);

        landCrispPath.moveTo(e.p1[0], e.p1[1]);
        landCrispPath.lineTo(e.p2[0], e.p2[1]);
      } else {
        // Internal provincial border within the same sovereign nation
        internalPath.moveTo(e.p1[0], e.p1[1]);
        internalPath.lineTo(e.p2[0], e.p2[1]);
        if (e.pid2 !== null) {
          let list1 = adjMap.get(e.pid1);
          if (!list1) {
            list1 = [];
            adjMap.set(e.pid1, list1);
          }
          list1.push(e.pid2);
          let list2 = adjMap.get(e.pid2);
          if (!list2) {
            list2 = [];
            adjMap.set(e.pid2, list2);
          }
          list2.push(e.pid1);
        }
      }
    }

    // Precalculate bounding box per nation
    const nationProvsMap = new Map<string, Province[]>();
    for (let i = 0; i < provinces.length; i++) {
      const p = provinces[i];
      if (p.isSea || !p.owner) continue;
      let list = nationProvsMap.get(p.owner);
      if (!list) {
        list = [];
        nationProvsMap.set(p.owner, list);
      }
      list.push(p);
    }

    const dataList: {
      tag: string;
      fillPath: Path2D;
      landBorderPath: Path2D;
      bbox: [number, number, number, number];
    }[] = [];

    for (const [tag, fPath] of fillPaths.entries()) {
      const bPath = landBorderPaths.get(tag) || new Path2D();
      const pList = nationProvsMap.get(tag) || [];
      let minX = Infinity;
      let minY = Infinity;
      let maxX = -Infinity;
      let maxY = -Infinity;
      for (let k = 0; k < pList.length; k++) {
        const p = pList[k];
        if (p.bbox[0] < minX) minX = p.bbox[0];
        if (p.bbox[2] > maxX) maxX = p.bbox[2];
        if (p.bbox[1] < minY) minY = p.bbox[1];
        if (p.bbox[3] > maxY) maxY = p.bbox[3];
      }
      dataList.push({
        tag,
        fillPath: fPath,
        landBorderPath: bPath,
        bbox: [minX, minY, maxX, maxY]
      });
    }

    return {
      nationRenderData: dataList,
      internalBordersPath: internalPath,
      landBordersCrispPath: landCrispPath,
      coastalBordersPath: coastalPath,
      allLandPath: combinedLandPath,
      nationFillPaths: fillPaths,
      sameOwnerAdj: adjMap
    };
  }, [provinces]);

  // Pre-calculate Sovereign Nation Labels: Largest Contiguous Landmass, PCA Shape Angle & Interior Fit
  const nationLabels = useMemo(() => {
    const nationProvs = new Map<string, Province[]>();
    for (let i = 0; i < provinces.length; i++) {
      const p = provinces[i];
      if (p.isSea || !p.owner) continue;
      let list = nationProvs.get(p.owner);
      if (!list) {
        list = [];
        nationProvs.set(p.owner, list);
      }
      list.push(p);
    }

    const hitCanvas = document.createElement('canvas');
    const hitCtx = hitCanvas.getContext('2d');

    const labels: {
      tag: string;
      name: string;
      cx: number;
      cy: number;
      angle: number;
      fontSize: number;
      textWidth: number;
      halfW: number;
      halfH: number;
      area: number;
      fillPath: Path2D;
    }[] = [];

    for (const [tag, provList] of nationProvs.entries()) {
      const nat = nations[tag];
      const fPath = nationFillPaths.get(tag);
      if (!nat || !fPath || provList.length === 0) continue;

      // 1. Find largest contiguous landmass (connected component)
      const visited = new Set<number>();
      let bestComp: Province[] = [];
      let bestCompArea = -1;

      for (let i = 0; i < provList.length; i++) {
        const startP = provList[i];
        if (visited.has(startP.id)) continue;

        const queue: Province[] = [startP];
        visited.add(startP.id);
        const comp: Province[] = [];
        let compArea = 0;

        while (queue.length > 0) {
          const cur = queue.shift()!;
          comp.push(cur);
          const pw = Math.max(1, cur.bbox[2] - cur.bbox[0]);
          const ph = Math.max(1, cur.bbox[3] - cur.bbox[1]);
          compArea += pw * ph;

          const neighbors = sameOwnerAdj.get(cur.id);
          if (neighbors) {
            for (let j = 0; j < neighbors.length; j++) {
              const nid = neighbors[j];
              if (!visited.has(nid)) {
                const np = provinceMap.get(nid);
                if (np && np.owner === tag) {
                  visited.add(nid);
                  queue.push(np);
                }
              }
            }
          }
        }

        if (compArea > bestCompArea) {
          bestCompArea = compArea;
          bestComp = comp;
        }
      }

      if (bestComp.length === 0) continue;

      // 2. Area-weighted centroid and 2x2 PCA covariance of largest landmass
      let sumW = 0;
      let sumX = 0;
      let sumY = 0;
      for (let k = 0; k < bestComp.length; k++) {
        const p = bestComp[k];
        const w = Math.max(1, (p.bbox[2] - p.bbox[0]) * (p.bbox[3] - p.bbox[1]));
        sumW += w;
        sumX += p.cx * w;
        sumY += p.cy * w;
      }
      const meanX = sumX / sumW;
      const meanY = sumY / sumW;

      let cxx = 0;
      let cyy = 0;
      let cxy = 0;
      for (let k = 0; k < bestComp.length; k++) {
        const p = bestComp[k];
        const w = Math.max(1, (p.bbox[2] - p.bbox[0]) * (p.bbox[3] - p.bbox[1]));
        const dx = p.cx - meanX;
        const dy = p.cy - meanY;
        cxx += w * dx * dx;
        cyy += w * dy * dy;
        cxy += w * dx * dy;
      }

      const anisotropy = cxx + cyy > 0 ? Math.hypot(cxx - cyy, 2 * cxy) / (cxx + cyy) : 0;
      let pcaAngle =
        bestComp.length > 1 && anisotropy > 0.18 ? 0.5 * Math.atan2(2 * cxy, cxx - cyy) : 0;
      if (pcaAngle > Math.PI / 2) pcaAngle -= Math.PI;
      if (pcaAngle < -Math.PI / 2) pcaAngle += Math.PI;
      const maxAngle = (72 * Math.PI) / 180;
      if (pcaAngle > maxAngle) pcaAngle = maxAngle;
      if (pcaAngle < -maxAngle) pcaAngle = -maxAngle;

      const upperName = nat.name.toUpperCase();
      let widthPerPx = upperName.length * 0.84;
      if (hitCtx) {
        hitCtx.font = `bold 20px 'Cinzel', serif`;
        const tracking20 = 20 * 0.12;
        widthPerPx = Math.max(1, measureTrackedText(hitCtx, upperName, tracking20)) / 20;
      }

      const allCornersInside = (cx: number, cy: number, ang: number, tw: number, fh: number) => {
        if (!hitCtx) return true;
        const ux = Math.cos(ang);
        const uy = Math.sin(ang);
        const vx = -uy;
        const vy = ux;
        const hx = tw * 0.48;
        const hy = fh * 0.36;
        const pts: [number, number][] = [
          [cx - ux * hx - vx * hy, cy - uy * hx - vy * hy],
          [cx + ux * hx - vx * hy, cy + uy * hx - vy * hy],
          [cx - ux * hx + vx * hy, cy - uy * hx + vy * hy],
          [cx + ux * hx + vx * hy, cy + uy * hx + vy * hy],
          [cx - ux * hx, cy - uy * hx],
          [cx + ux * hx, cy + uy * hx]
        ];
        for (let i = 0; i < pts.length; i++) {
          if (!hitCtx.isPointInPath(fPath, pts[i][0], pts[i][1])) return false;
        }
        return true;
      };

      const evaluateCandidate = (candX: number, candY: number, testAngle: number) => {
        if (!hitCtx || !hitCtx.isPointInPath(fPath, candX, candY)) {
          return { cx: candX, cy: candY, angle: testAngle, fontSize: 0, cleanFit: false };
        }
        const ux = Math.cos(testAngle);
        const uy = Math.sin(testAngle);
        const vx = -uy;
        const vy = ux;
        const step = 10;
        const maxScan = 2400;

        let posU = 0;
        let negU = 0;
        let posV = 0;
        let negV = 0;
        while (posU < maxScan && hitCtx.isPointInPath(fPath, candX + ux * (posU + step), candY + uy * (posU + step))) posU += step;
        while (negU < maxScan && hitCtx.isPointInPath(fPath, candX - ux * (negU + step), candY - uy * (negU + step))) negU += step;
        while (posV < 800 && hitCtx.isPointInPath(fPath, candX + vx * (posV + step), candY + vy * (posV + step))) posV += step;
        while (negV < 800 && hitCtx.isPointInPath(fPath, candX - vx * (negV + step), candY - vy * (negV + step))) negV += step;

        const shiftU = (posU - negU) * 0.48;
        const shiftV = (posV - negV) * 0.42;
        let finalX = candX + ux * shiftU + vx * shiftV;
        let finalY = candY + uy * shiftU + vy * shiftV;
        if (!hitCtx.isPointInPath(fPath, finalX, finalY)) {
          finalX = candX;
          finalY = candY;
        } else {
          posU = 0;
          negU = 0;
          posV = 0;
          negV = 0;
          while (posU < maxScan && hitCtx.isPointInPath(fPath, finalX + ux * (posU + step), finalY + uy * (posU + step))) posU += step;
          while (negU < maxScan && hitCtx.isPointInPath(fPath, finalX - ux * (negU + step), finalY - uy * (negU + step))) negU += step;
          while (posV < 800 && hitCtx.isPointInPath(fPath, finalX + vx * (posV + step), finalY + vy * (posV + step))) posV += step;
          while (negV < 800 && hitCtx.isPointInPath(fPath, finalX - vx * (negV + step), finalY - vy * (negV + step))) negV += step;
        }

        const chordU = Math.max(16, posU + negU);
        const chordV = Math.max(10, posV + negV);
        let fSize = Math.min(54, (chordU * 0.78) / widthPerPx, chordV * 0.46);

        let cleanFit = allCornersInside(finalX, finalY, testAngle, fSize * widthPerPx, fSize);
        let shrinkIter = 0;
        while (!cleanFit && fSize > 7 && shrinkIter < 5) {
          fSize *= 0.84;
          cleanFit = allCornersInside(finalX, finalY, testAngle, fSize * widthPerPx, fSize);
          shrinkIter++;
        }

        return { cx: finalX, cy: finalY, angle: testAngle, fontSize: fSize, cleanFit };
      };

      let bestFit = evaluateCandidate(meanX, meanY, pcaAngle);

      if (hitCtx && bestComp.length >= 3 && (!bestFit.cleanFit || bestFit.fontSize < 16)) {
        const sortedProvs = [...bestComp].sort((a, b) => {
          const areaA = (a.bbox[2] - a.bbox[0]) * (a.bbox[3] - a.bbox[1]);
          const areaB = (b.bbox[2] - b.bbox[0]) * (b.bbox[3] - b.bbox[1]);
          return areaB - areaA;
        });
        const sampleCount = Math.min(16, sortedProvs.length);
        const candidateAngles = [pcaAngle, 0, -Math.PI / 3, Math.PI / 3];

        for (let s = 0; s < sampleCount; s++) {
          const sp = sortedProvs[s];
          for (let a = 0; a < candidateAngles.length; a++) {
            const res = evaluateCandidate(sp.cx, sp.cy, candidateAngles[a]);
            const resScore = res.fontSize * (res.cleanFit ? 1.5 : 0.7);
            const bestScore = bestFit.fontSize * (bestFit.cleanFit ? 1.5 : 0.7);
            if (resScore > bestScore) {
              bestFit = res;
            }
          }
        }
      }

      const fontSize = bestFit.fontSize > 0 ? bestFit.fontSize : 8;
      const textWidth = fontSize * widthPerPx;
      const cosA = Math.abs(Math.cos(bestFit.angle));
      const sinA = Math.abs(Math.sin(bestFit.angle));
      const halfW = (textWidth * cosA + fontSize * sinA) * 0.5;
      const halfH = (textWidth * sinA + fontSize * cosA) * 0.5;

      labels.push({
        tag,
        name: upperName,
        cx: Math.round(bestFit.cx),
        cy: Math.round(bestFit.cy),
        angle: bestFit.angle,
        fontSize,
        textWidth,
        halfW,
        halfH,
        area: bestCompArea,
        fillPath: fPath
      });
    }

    labels.sort((a, b) => b.area - a.area);
    return labels;
  }, [provinces, nations, nationFillPaths, sameOwnerAdj, provinceMap]);

  // Signature for ownership / alliance / mode changes to rebuild offscreen static cache
  const staticCacheKey = useMemo(() => {
    const parts: string[] = [mapMode, playerNation, String(provinces.length)];
    for (let i = 0; i < nationRenderData.length; i++) {
      const tag = nationRenderData[i].tag;
      const rgb = nations[tag]?.rgb;
      parts.push(tag, rgb ? `${rgb[0]},${rgb[1]},${rgb[2]}` : 'd');
    }
    if (mapMode === 'diplomacy') {
      const pNation = nations[playerNation];
      parts.push('A:', (pNation?.allies ?? []).join(','));
      parts.push('R:', (pNation?.rivals ?? []).join(','));
    } else if (mapMode === 'infrastructure' || mapMode === 'military') {
      let hash = 0;
      for (let i = 0; i < provinces.length; i++) {
        const p = provinces[i];
        if (p.isSea) continue;
        const v = mapMode === 'infrastructure' ? p.buildings.railway || 0 : p.buildings.fortress || 0;
        if (v > 0) hash = (hash * 31 + p.id * 7 + v) | 0;
      }
      parts.push('H:', String(hash));
    }
    return parts.join('|');
  }, [mapMode, playerNation, provinces, nationRenderData, nations]);

  // Build / refresh offscreen static map canvas
  // (Prussian-slate ocean, coastal bathymetry, land drop shadow, matte pigment fills,
  //  terrain relief hints, 8-pass warm sepia-ink borders, coastal bevel, paper grain)
  useEffect(() => {
    if (staticCacheKeyRef.current === staticCacheKey && staticCacheRef.current) {
      return;
    }

    const pad = 40;
    const originX = worldBounds.minX - pad;
    const originY = worldBounds.minY - pad;
    const worldW = worldBounds.width + pad * 2;
    const worldH = worldBounds.height + pad * 2;
    const maxDim = Math.max(worldW, worldH);
    const scale = Math.min(1, MAX_CACHE_DIM / maxDim);
    const cacheW = Math.max(1, Math.round(worldW * scale));
    const cacheH = Math.max(1, Math.round(worldH * scale));

    let offCanvas = staticCacheRef.current?.canvas;
    if (!offCanvas) {
      offCanvas = document.createElement('canvas');
    }
    if (offCanvas.width !== cacheW) offCanvas.width = cacheW;
    if (offCanvas.height !== cacheH) offCanvas.height = cacheH;

    const octx = offCanvas.getContext('2d');
    if (!octx) return;

    octx.setTransform(scale, 0, 0, scale, -originX * scale, -originY * scale);
    octx.lineJoin = 'round';
    octx.lineCap = 'round';

    // 1. Antique Prussian-slate radial ocean gradient
    const oceanCx = originX + worldW * 0.5;
    const oceanCy = originY + worldH * 0.48;
    const oceanR = Math.hypot(worldW, worldH) * 0.56;
    const oceanGrad = octx.createRadialGradient(oceanCx, oceanCy, oceanR * 0.08, oceanCx, oceanCy, oceanR);
    oceanGrad.addColorStop(0, '#365970');
    oceanGrad.addColorStop(0.55, '#274458');
    oceanGrad.addColorStop(1, '#1b2f40');
    octx.fillStyle = oceanGrad;
    octx.fillRect(originX, originY, worldW, worldH);

    // 2. Sea provinces + faint engraved dashed nautical grid
    octx.save();
    octx.beginPath();
    for (let i = 0; i < provinces.length; i++) {
      const p = provinces[i];
      if (!p.isSea || !p.points || p.points.length < 3) continue;
      octx.moveTo(p.points[0][0], p.points[0][1]);
      for (let k = 1; k < p.points.length; k++) {
        octx.lineTo(p.points[k][0], p.points[k][1]);
      }
      octx.closePath();
    }
    octx.fillStyle = 'rgba(26, 48, 66, 0.22)';
    octx.fill();
    octx.setLineDash(SEA_GRID_DASH);
    octx.strokeStyle = 'rgba(195, 220, 234, 0.14)';
    octx.lineWidth = 0.7;
    octx.stroke();
    octx.restore();

    // 3. Multi-band coastal bathymetry (shallow-water shelf bands BEFORE land fills)
    octx.save();
    octx.lineJoin = 'round';
    octx.lineCap = 'round';
    const bathyBands: [number, string][] = [
      [68, 'rgba(98, 148, 174, 0.09)'],
      [42, 'rgba(116, 166, 190, 0.11)'],
      [22, 'rgba(142, 188, 208, 0.13)'],
      [10, 'rgba(176, 212, 226, 0.16)']
    ];
    for (let b = 0; b < bathyBands.length; b++) {
      octx.lineWidth = bathyBands[b][0];
      octx.strokeStyle = bathyBands[b][1];
      octx.stroke(coastalBordersPath);
    }
    // Faint engraved nautical contour hairline around coastlines
    octx.lineWidth = 0.9;
    octx.strokeStyle = 'rgba(215, 234, 244, 0.13)';
    octx.stroke(coastalBordersPath);
    octx.restore();

    // 4. Offset land-onto-ocean drop shadow (softly elevates continents off the sea)
    octx.save();
    octx.translate(2.2, 2.8);
    octx.fillStyle = 'rgba(10, 18, 28, 0.34)';
    octx.fill(allLandPath);
    octx.restore();

    // 5. Land layers
    if (mapMode === 'political') {
      // 8 smooth alpha-layered translucent sepia-ink border widths (38px -> 5px, zero banding!)
      const borderPasses: [number, number][] = [
        [38, 0.08],
        [31, 0.09],
        [25, 0.10],
        [19, 0.11],
        [14, 0.12],
        [10, 0.13],
        [7, 0.14],
        [5, 0.14]
      ];
      // 3-pass tight inner coastal bevel
      const coastalBevelPasses: [number, number][] = [
        [16, 0.06],
        [8, 0.085],
        [3, 0.11]
      ];

      for (let i = 0; i < nationRenderData.length; i++) {
        const item = nationRenderData[i];
        const nat = nations[item.tag];
        const rawRgb: [number, number, number] = nat?.rgb || [140, 150, 165];
        const [fillR, fillG, fillB] = toMattePigment(rawRgb);

        octx.fillStyle = `rgb(${fillR}, ${fillG}, ${fillB})`;
        octx.fill(item.fillPath);

        // Warm sepia-darkened national pigment for smooth border wash
        const darkR = Math.max(0, Math.min(255, Math.round(fillR * 0.34 + 14)));
        const darkG = Math.max(0, Math.min(255, Math.round(fillG * 0.30 + 10)));
        const darkB = Math.max(0, Math.min(255, Math.round(fillB * 0.25 + 6)));

        octx.save();
        octx.clip(item.fillPath);
        octx.lineJoin = 'round';
        octx.lineCap = 'round';

        for (let step = 0; step < borderPasses.length; step++) {
          const [lw, alpha] = borderPasses[step];
          octx.strokeStyle = `rgba(${darkR}, ${darkG}, ${darkB}, ${alpha})`;
          octx.lineWidth = lw;
          octx.stroke(item.landBorderPath);
        }

        // Tight inner coastal bevel so coastlines feel grounded like EU4/Vic3
        for (let step = 0; step < coastalBevelPasses.length; step++) {
          const [lw, alpha] = coastalBevelPasses[step];
          octx.strokeStyle = `rgba(28, 24, 18, ${alpha})`;
          octx.lineWidth = lw;
          octx.stroke(coastalBordersPath);
        }

        octx.restore();
      }

      // Subtle translucent terrain relief hints clipped to land
      octx.save();
      octx.clip(allLandPath);
      drawTerrainHintsInPoliticalMode(octx, provinces);
      octx.restore();
    } else {
      for (let i = 0; i < provinces.length; i++) {
        const p = provinces[i];
        if (p.isSea || !p.points || p.points.length < 3) continue;

        let fillColor = '#475569';
        if (mapMode === 'terrain') {
          fillColor = TERRAIN_COLORS[p.terrain] || '#455938';
        } else if (mapMode === 'economy') {
          fillColor = (p.resource && RESOURCE_COLORS[p.resource]) || '#475569';
        } else if (mapMode === 'diplomacy') {
          if (p.owner === playerNation) fillColor = '#28527a';
          else if (p.owner && allySet.has(p.owner)) fillColor = '#2c6b48';
          else if (p.owner && rivalSet.has(p.owner)) fillColor = '#8c2d2d';
          else fillColor = '#4b4741';
        } else if (mapMode === 'infrastructure') {
          fillColor = (p.buildings.railway || 0) > 0 ? '#2e6a47' : '#4a4742';
        } else if (mapMode === 'military') {
          fillColor = (p.buildings.fortress || 0) > 0 ? '#652d5c' : '#33363b';
        }

        octx.beginPath();
        octx.moveTo(p.points[0][0], p.points[0][1]);
        for (let k = 1; k < p.points.length; k++) {
          octx.lineTo(p.points[k][0], p.points[k][1]);
        }
        octx.closePath();
        octx.fillStyle = fillColor;
        octx.fill();
      }

      // Lighter inner bevel pass on non-political map modes so they never look flat
      octx.save();
      octx.clip(allLandPath);
      octx.lineJoin = 'round';
      octx.lineCap = 'round';
      const lightBevel: [number, number][] = [
        [20, 0.06],
        [10, 0.08],
        [4, 0.11]
      ];
      for (let step = 0; step < lightBevel.length; step++) {
        octx.strokeStyle = `rgba(18, 15, 12, ${lightBevel[step][1]})`;
        octx.lineWidth = lightBevel[step][0];
        octx.stroke(landBordersCrispPath);
        octx.stroke(coastalBordersPath);
      }
      octx.restore();
    }

    // 6. Composite procedural seamless 256×256 linen parchment paper grain over static cache
    const paperPattern = octx.createPattern(getPaperGrainCanvas(), 'repeat');
    if (paperPattern) {
      octx.save();
      octx.globalCompositeOperation = 'multiply';
      octx.globalAlpha = 0.22;
      octx.fillStyle = paperPattern;
      octx.fillRect(originX, originY, worldW, worldH);
      octx.restore();
    }

    staticCacheRef.current = {
      canvas: offCanvas,
      originX,
      originY,
      worldW,
      worldH,
      scale
    };
    staticCacheKeyRef.current = staticCacheKey;
    dirtyRef.current = true;
  }, [
    staticCacheKey,
    worldBounds,
    provinces,
    mapMode,
    nationRenderData,
    nations,
    playerNation,
    allySet,
    rivalSet,
    coastalBordersPath,
    landBordersCrispPath,
    allLandPath
  ]);

  // Clamp camera so the user cannot pan Europe completely off-screen
  const clampCamera = useCallback((x: number, y: number, zoom: number): CameraState => {
    const z = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, zoom));
    const { width, height } = viewportRef.current;
    const wb = worldBoundsRef.current;
    const minVisibleX = Math.min(width * 0.25, 220);
    const minVisibleY = Math.min(height * 0.25, 180);

    const minX = minVisibleX - wb.maxX * z;
    const maxX = width - minVisibleX - wb.minX * z;
    const minY = minVisibleY - wb.maxY * z;
    const maxY = height - minVisibleY - wb.minY * z;

    const clampedX = minX <= maxX ? Math.max(minX, Math.min(maxX, x)) : (minX + maxX) * 0.5;
    const clampedY = minY <= maxY ? Math.max(minY, Math.min(maxY, y)) : (minY + maxY) * 0.5;

    return { x: clampedX, y: clampedY, zoom: z };
  }, []);

  // Direct DOM tooltip updater (0 React re-renders)
  const updateTooltip = useCallback(
    (prov: Province | null, clientX: number, clientY: number) => {
      const el = tooltipRef.current;
      if (!el) return;

      if (
        !prov ||
        prov.isSea ||
        isDraggingRef.current ||
        selectedProvinceRef.current !== null
      ) {
        el.style.display = 'none';
        return;
      }

      const ownerNat = prov.owner ? nations[prov.owner] : undefined;

      if (tooltipFlagRef.current) {
        if (ownerNat?.flag) {
          if (tooltipFlagRef.current.getAttribute('src') !== ownerNat.flag) {
            tooltipFlagRef.current.setAttribute('src', ownerNat.flag);
          }
          tooltipFlagRef.current.style.display = 'block';
        } else {
          tooltipFlagRef.current.style.display = 'none';
        }
      }
      if (tooltipNameRef.current) tooltipNameRef.current.textContent = prov.name;
      if (tooltipOwnerRef.current) tooltipOwnerRef.current.textContent = ownerNat ? ownerNat.name : 'Neutral';
      if (tooltipRegionRef.current) {
        tooltipRegionRef.current.textContent =
          prov.region && regions[prov.region] ? regions[prov.region].name : 'Europäisches Territorium';
      }
      if (tooltipPopRef.current) {
        tooltipPopRef.current.textContent = prov.population.toLocaleString('de-DE');
      }
      if (tooltipTerrainRef.current) tooltipTerrainRef.current.textContent = prov.terrain;
      if (tooltipResourceRef.current) tooltipResourceRef.current.textContent = prov.resource || 'Getreide';
      if (tooltipDefenseRef.current) tooltipDefenseRef.current.textContent = `+${prov.defense}%`;

      el.style.display = 'block';

      // Clamp tooltip position inside viewport so it never clips off right/bottom edges
      const tipW = el.offsetWidth || 240;
      const tipH = el.offsetHeight || 160;
      const vw = window.innerWidth;
      const vh = window.innerHeight;
      let tx = clientX + 16;
      let ty = clientY + 16;
      if (tx + tipW + 10 > vw) tx = Math.max(8, clientX - tipW - 14);
      if (ty + tipH + 10 > vh) ty = Math.max(8, clientY - tipH - 14);

      el.style.transform = `translate3d(${Math.round(tx)}px, ${Math.round(ty)}px, 0)`;
    },
    [nations, regions]
  );

  // Hide tooltip when a province drawer opens
  useEffect(() => {
    if (selectedProvince && tooltipRef.current) {
      tooltipRef.current.style.display = 'none';
    }
    dirtyRef.current = true;
  }, [selectedProvince]);

  // Helper: convert client coordinates to canvas-local CSS pixels
  const clientToLocal = useCallback((clientX: number, clientY: number): [number, number] => {
    const canvas = canvasRef.current;
    if (!canvas) return [clientX, clientY];
    const rect = canvas.getBoundingClientRect();
    return [clientX - rect.left, clientY - rect.top];
  }, []);

  // Transform canvas-local screen coordinates to world coordinates
  const screenToWorld = useCallback((localX: number, localY: number): [number, number] => {
    const cam = cameraRef.current;
    return [(localX - cam.x) / cam.zoom, (localY - cam.y) / cam.zoom];
  }, []);

  // Spatial-index province hit test (O(1-5) candidates)
  const hitTestProvince = useCallback(
    (wx: number, wy: number, includeSea: boolean): Province | null => {
      const candidates = spatialIndex.queryPoint(wx, wy);
      if (candidates.length === 0) return null;

      // Land first (reverse order matches draw order)
      for (let i = candidates.length - 1; i >= 0; i--) {
        const p = candidates[i];
        if (p.isSea || !p.points) continue;
        if (pointInPolygon(wx, wy, p.points)) {
          return p;
        }
      }

      if (includeSea) {
        for (let i = candidates.length - 1; i >= 0; i--) {
          const p = candidates[i];
          if (!p.isSea || !p.points) continue;
          if (pointInPolygon(wx, wy, p.points)) {
            return p;
          }
        }
      }

      return null;
    },
    [spatialIndex]
  );

  // Unified Interaction / Click / Tap Handler (Desktop Mouse & iPad Touch)
  const handleInteractionAt = useCallback(
    (localX: number, localY: number, isRightClick = false) => {
      const [wx, wy] = screenToWorld(localX, localY);
      const zoom = cameraRef.current.zoom;

      // 1. Strait Badges Click (exact geographic cx/cy)
      for (let i = 0; i < straitEntries.length; i++) {
        const entry = straitEntries[i];
        if (Math.hypot(wx - entry.sx, wy - entry.sy) < 35 / zoom) {
          audioEngine.playSfx('straitToll');
          onSelectStrait(entry.strait);
          return;
        }
      }

      // 2. Army Click (matches stacked render positions)
      if (!isRightClick) {
        for (let i = 0; i < armyEntries.length; i++) {
          const entry = armyEntries[i];
          if (Math.hypot(wx - entry.x, wy - entry.y) < 25 / zoom) {
            setSelectedArmyId(entry.army.id);
            audioEngine.playSfx('armySelect');
            dirtyRef.current = true;
            onSelectArmy(entry.army);
            return;
          }
        }
      }

      // 3. Clicked Province (Land first, then Sea)
      const found = hitTestProvince(wx, wy, true);

      // Right-click move order when an army is selected
      if (isRightClick && selectedArmyIdRef.current && onIssueMoveCommand && found) {
        audioEngine.playSfx('armyMove');
        onIssueMoveCommand(selectedArmyIdRef.current, found.id);
        setSelectedArmyId(null);
        dirtyRef.current = true;
        return;
      }

      if (found) {
        audioEngine.playSfx(found.isSea ? 'clickSecondary' : 'click');
      } else {
        audioEngine.playSfx('clickSecondary');
      }
      onSelectProvince(found);
      dirtyRef.current = true;
    },
    [
      screenToWorld,
      straitEntries,
      armyEntries,
      hitTestProvince,
      onIssueMoveCommand,
      onSelectProvince,
      onSelectStrait,
      onSelectArmy
    ]
  );

  // Keep latest handleInteractionAt in a ref so touch listeners never re-bind mid-gesture
  const handleInteractionAtRef = useRef(handleInteractionAt);
  handleInteractionAtRef.current = handleInteractionAt;

  // ResizeObserver for DPR-correct canvas sizing (never resize canvas inside render loop!)
  useEffect(() => {
    const container = containerRef.current;
    const canvas = canvasRef.current;
    if (!container || !canvas) return;

    const applySize = () => {
      const rect = container.getBoundingClientRect();
      const width = Math.max(1, Math.round(rect.width));
      const height = Math.max(1, Math.round(rect.height));
      const dpr = Math.max(1, Math.min(2, window.devicePixelRatio || 1));

      canvas.width = Math.round(width * dpr);
      canvas.height = Math.round(height * dpr);
      viewportRef.current = { width, height, dpr };
      cameraRef.current = clampCamera(cameraRef.current.x, cameraRef.current.y, cameraRef.current.zoom);
      dirtyRef.current = true;
    };

    applySize();

    let ro: ResizeObserver | null = null;
    if (typeof ResizeObserver !== 'undefined') {
      ro = new ResizeObserver(applySize);
      ro.observe(container);
    }
    window.addEventListener('resize', applySize);

    return () => {
      if (ro) ro.disconnect();
      window.removeEventListener('resize', applySize);
    };
  }, [clampCamera]);

  // Native { passive: false } wheel listener with getBoundingClientRect() offset
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const onWheel = (e: WheelEvent) => {
      e.preventDefault();
      const rect = canvas.getBoundingClientRect();
      const mouseX = e.clientX - rect.left;
      const mouseY = e.clientY - rect.top;

      const cam = cameraRef.current;
      const zoomFactor = e.deltaY < 0 ? 1.15 : 0.85;
      const newZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, cam.zoom * zoomFactor));
      const worldX = (mouseX - cam.x) / cam.zoom;
      const worldY = (mouseY - cam.y) / cam.zoom;

      cameraRef.current = clampCamera(mouseX - worldX * newZoom, mouseY - worldY * newZoom, newZoom);
      dirtyRef.current = true;
    };

    canvas.addEventListener('wheel', onWheel, { passive: false });
    return () => {
      canvas.removeEventListener('wheel', onWheel);
    };
  }, [clampCamera]);

  // Mouse handlers (zero React state updates!)
  const handleMouseDown = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const [localX, localY] = clientToLocal(e.clientX, e.clientY);
      mouseDownButtonRef.current = e.button;
      mouseDownPosRef.current = { x: localX, y: localY };

      // Only pan on left or middle mouse button (right-click reserved for army move orders)
      if (e.button === 0 || e.button === 1) {
        isDraggingRef.current = true;
        dragOffsetRef.current = {
          x: localX - cameraRef.current.x,
          y: localY - cameraRef.current.y
        };
        if (tooltipRef.current) tooltipRef.current.style.display = 'none';
      }
    },
    [clientToLocal]
  );

  const handleMouseMove = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const [localX, localY] = clientToLocal(e.clientX, e.clientY);

      if (isDraggingRef.current) {
        cameraRef.current = clampCamera(
          localX - dragOffsetRef.current.x,
          localY - dragOffsetRef.current.y,
          cameraRef.current.zoom
        );
        dirtyRef.current = true;
        if (tooltipRef.current) tooltipRef.current.style.display = 'none';
        return;
      }

      const [wx, wy] = screenToWorld(localX, localY);
      const found = hitTestProvince(wx, wy, false);

      if (found?.id !== hoveredProvinceRef.current?.id) {
        hoveredProvinceRef.current = found;
        dirtyRef.current = true;
      }

      updateTooltip(found, e.clientX, e.clientY);
    },
    [clientToLocal, clampCamera, screenToWorld, hitTestProvince, updateTooltip]
  );

  const handleMouseUp = useCallback(
    (e: React.MouseEvent<HTMLCanvasElement>) => {
      const [localX, localY] = clientToLocal(e.clientX, e.clientY);
      const dist = Math.hypot(
        localX - mouseDownPosRef.current.x,
        localY - mouseDownPosRef.current.y
      );

      if (e.button === 2 && mouseDownButtonRef.current === 2) {
        if (dist < 10) {
          handleInteractionAtRef.current(localX, localY, true);
        }
        mouseDownButtonRef.current = -1;
        return;
      }

      if (isDraggingRef.current) {
        isDraggingRef.current = false;
        mouseDownButtonRef.current = -1;

        if (dist < 6) {
          handleInteractionAtRef.current(localX, localY, false);
        } else {
          updateTooltip(hoveredProvinceRef.current, e.clientX, e.clientY);
        }
      }
    },
    [clientToLocal, updateTooltip]
  );

  const handleMouseLeave = useCallback(() => {
    isDraggingRef.current = false;
    mouseDownButtonRef.current = -1;
    if (hoveredProvinceRef.current !== null) {
      hoveredProvinceRef.current = null;
      dirtyRef.current = true;
    }
    if (tooltipRef.current) tooltipRef.current.style.display = 'none';
  }, []);

  // iPad & Tablet Native Touch Event Listeners (stable binding via handleInteractionAtRef)
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const getLocal = (clientX: number, clientY: number): [number, number] => {
      const rect = canvas.getBoundingClientRect();
      return [clientX - rect.left, clientY - rect.top];
    };

    const onTouchStart = (e: TouchEvent) => {
      e.preventDefault();

      if (e.touches.length === 1) {
        const t = e.touches[0];
        const [lx, ly] = getLocal(t.clientX, t.clientY);
        touchStateRef.current = {
          startX: lx,
          startY: ly,
          startTime: Date.now(),
          initialCamX: cameraRef.current.x,
          initialCamY: cameraRef.current.y,
          moved: false,
          isPinch: false,
          initialPinchDist: 0,
          initialPinchZoom: cameraRef.current.zoom,
          wMidX: 0,
          wMidY: 0
        };
      } else if (e.touches.length === 2) {
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const [x1, y1] = getLocal(t1.clientX, t1.clientY);
        const [x2, y2] = getLocal(t2.clientX, t2.clientY);
        const dist = Math.hypot(x1 - x2, y1 - y2);
        const midX = (x1 + x2) / 2;
        const midY = (y1 + y2) / 2;
        const cam = cameraRef.current;

        touchStateRef.current = {
          startX: midX,
          startY: midY,
          startTime: Date.now(),
          initialCamX: cam.x,
          initialCamY: cam.y,
          moved: true,
          isPinch: true,
          initialPinchDist: Math.max(10, dist),
          initialPinchZoom: cam.zoom,
          wMidX: (midX - cam.x) / cam.zoom,
          wMidY: (midY - cam.y) / cam.zoom
        };
        hoveredProvinceRef.current = null;
        if (tooltipRef.current) tooltipRef.current.style.display = 'none';
        dirtyRef.current = true;
      }
    };

    const onTouchMove = (e: TouchEvent) => {
      e.preventDefault();

      if (e.touches.length === 1 && !touchStateRef.current.isPinch) {
        const t = e.touches[0];
        const [lx, ly] = getLocal(t.clientX, t.clientY);
        const dx = lx - touchStateRef.current.startX;
        const dy = ly - touchStateRef.current.startY;

        if (Math.hypot(dx, dy) > 5) {
          touchStateRef.current.moved = true;
          hoveredProvinceRef.current = null;
          if (tooltipRef.current) tooltipRef.current.style.display = 'none';
          cameraRef.current = clampCamera(
            touchStateRef.current.initialCamX + dx,
            touchStateRef.current.initialCamY + dy,
            cameraRef.current.zoom
          );
          dirtyRef.current = true;
        }
      } else if (e.touches.length === 2) {
        const t1 = e.touches[0];
        const t2 = e.touches[1];
        const [x1, y1] = getLocal(t1.clientX, t1.clientY);
        const [x2, y2] = getLocal(t2.clientX, t2.clientY);
        const dist = Math.hypot(x1 - x2, y1 - y2);
        const midX = (x1 + x2) / 2;
        const midY = (y1 + y2) / 2;

        const ts = touchStateRef.current;
        if (ts.initialPinchDist > 5) {
          const scale = dist / ts.initialPinchDist;
          const newZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, ts.initialPinchZoom * scale));
          cameraRef.current = clampCamera(
            midX - ts.wMidX * newZoom,
            midY - ts.wMidY * newZoom,
            newZoom
          );
          dirtyRef.current = true;
        }
      }
    };

    const onTouchEnd = (e: TouchEvent) => {
      e.preventDefault();

      if (e.touches.length === 0) {
        const ts = touchStateRef.current;
        if (!ts.moved && !ts.isPinch) {
          const duration = Date.now() - ts.startTime;
          if (duration < 500) {
            handleInteractionAtRef.current(ts.startX, ts.startY, false);
          }
        }
        ts.isPinch = false;
        ts.moved = false;
      } else if (e.touches.length === 1) {
        const t = e.touches[0];
        const [lx, ly] = getLocal(t.clientX, t.clientY);
        touchStateRef.current.startX = lx;
        touchStateRef.current.startY = ly;
        touchStateRef.current.initialCamX = cameraRef.current.x;
        touchStateRef.current.initialCamY = cameraRef.current.y;
        touchStateRef.current.isPinch = false;
        touchStateRef.current.moved = true;
      }
    };

    canvas.addEventListener('touchstart', onTouchStart, { passive: false });
    canvas.addEventListener('touchmove', onTouchMove, { passive: false });
    canvas.addEventListener('touchend', onTouchEnd, { passive: false });
    canvas.addEventListener('touchcancel', onTouchEnd, { passive: false });

    return () => {
      canvas.removeEventListener('touchstart', onTouchStart);
      canvas.removeEventListener('touchmove', onTouchMove);
      canvas.removeEventListener('touchend', onTouchEnd);
      canvas.removeEventListener('touchcancel', onTouchEnd);
    };
  }, [clampCamera]);

  // UI Zoom & Reset Buttons
  const handleZoomBy = useCallback(
    (factor: number) => {
      audioEngine.playSfx('clickSecondary');
      const cam = cameraRef.current;
      const newZoom = Math.max(MIN_ZOOM, Math.min(MAX_ZOOM, cam.zoom * factor));
      const { width, height } = viewportRef.current;
      const cx = width / 2;
      const cy = height / 2;
      const wx = (cx - cam.x) / cam.zoom;
      const wy = (cy - cam.y) / cam.zoom;
      cameraRef.current = clampCamera(cx - wx * newZoom, cy - wy * newZoom, newZoom);
      dirtyRef.current = true;
    },
    [clampCamera]
  );

  const handleResetCamera = useCallback(() => {
    audioEngine.playSfx('clickSecondary');
    const { width, height } = viewportRef.current;
    const zoom = 0.55;
    cameraRef.current = clampCamera(width / 2 - 2400 * zoom, height / 2 - 2400 * zoom, zoom);
    dirtyRef.current = true;
  }, [clampCamera]);

  // Mark dirty whenever dynamic render data changes
  const renderDataRef = useRef({
    internalBordersPath,
    landBordersCrispPath,
    coastalBordersPath,
    nationLabels,
    capitalMarkers,
    straitEntries,
    armyEntries
  });
  renderDataRef.current = {
    internalBordersPath,
    landBordersCrispPath,
    coastalBordersPath,
    nationLabels,
    capitalMarkers,
    straitEntries,
    armyEntries
  };

  useEffect(() => {
    dirtyRef.current = true;
  }, [
    internalBordersPath,
    landBordersCrispPath,
    coastalBordersPath,
    nationLabels,
    capitalMarkers,
    straitEntries,
    armyEntries,
    selectedArmyId,
    mapMode
  ]);

  // Single persistent requestAnimationFrame render loop
  // Only draws when dirtyRef.current is true OR an army is actively selected (for the pulsing gold ring)
  useEffect(() => {
    let animId = 0;
    let screenPaperPattern: CanvasPattern | null = null;
    const scaledInternalDash: number[] = [4, 3];
    const scaledMoveDash: number[] = [5, 4];

    const renderFrame = (timestamp: number) => {
      const selArmyId = selectedArmyIdRef.current;
      const hasAnimatedSelection = selArmyId !== null;

      if (dirtyRef.current || hasAnimatedSelection) {
        dirtyRef.current = false;

        const canvas = canvasRef.current;
        const ctx = canvas?.getContext('2d');
        if (canvas && ctx) {
          const { width, height, dpr } = viewportRef.current;
          const cam = cameraRef.current;
          const {
            internalBordersPath: intPath,
            landBordersCrispPath: landCrisp,
            coastalBordersPath: coastPath,
            nationLabels: nLabels,
            capitalMarkers: caps,
            straitEntries: sEntries,
            armyEntries: aEntries
          } = renderDataRef.current;
          const currentMode = mapModeRef.current;
          const isDarkMode = currentMode === 'diplomacy' || currentMode === 'military';

          if (!screenPaperPattern) {
            screenPaperPattern = ctx.createPattern(getPaperGrainCanvas(), 'repeat');
          }

          // DPR transform (canvas size managed strictly by ResizeObserver)
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

          // Antique Prussian-slate radial ocean background (screen-space fallback beyond map bounds)
          const bgGrad = ctx.createRadialGradient(
            width * 0.5,
            height * 0.48,
            Math.min(width, height) * 0.08,
            width * 0.5,
            height * 0.5,
            Math.hypot(width, height) * 0.62
          );
          bgGrad.addColorStop(0, '#365970');
          bgGrad.addColorStop(0.6, '#264256');
          bgGrad.addColorStop(1, '#1b2f40');
          ctx.fillStyle = bgGrad;
          ctx.fillRect(0, 0, width, height);

          ctx.save();
          ctx.translate(cam.x, cam.y);
          ctx.scale(cam.zoom, cam.zoom);
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';

          // Viewport culling bounds in world space
          const viewLeft = -cam.x / cam.zoom;
          const viewTop = -cam.y / cam.zoom;
          const viewRight = (width - cam.x) / cam.zoom;
          const viewBottom = (height - cam.y) / cam.zoom;

          // 1. BLIT CACHED STATIC MAP
          const cache = staticCacheRef.current;
          if (cache) {
            ctx.drawImage(cache.canvas, cache.originX, cache.originY, cache.worldW, cache.worldH);
          }

          // 1b. SMOOTH MARITIME SHIPPING ROUTES (quadratic midpoint curves, sepia-ivory dashes)
          ctx.save();
          ctx.setLineDash(SHIPPING_LANE_DASH);
          ctx.strokeStyle = 'rgba(222, 212, 186, 0.34)';
          ctx.lineWidth = Math.max(0.85, 1.3 / cam.zoom);
          const waypointR = Math.max(1.4, 2.2 / cam.zoom);
          for (let l = 0; l < SHIPPING_LANES.length; l++) {
            const lane = SHIPPING_LANES[l];
            if (lane.length < 2) continue;
            ctx.beginPath();
            ctx.moveTo(lane[0][0], lane[0][1]);
            for (let k = 1; k < lane.length - 1; k++) {
              const midX = (lane[k][0] + lane[k + 1][0]) * 0.5;
              const midY = (lane[k][1] + lane[k + 1][1]) * 0.5;
              ctx.quadraticCurveTo(lane[k][0], lane[k][1], midX, midY);
            }
            const last = lane[lane.length - 1];
            ctx.lineTo(last[0], last[1]);
            ctx.stroke();

            ctx.fillStyle = 'rgba(228, 218, 192, 0.48)';
            ctx.beginPath();
            for (let k = 0; k < lane.length; k++) {
              ctx.moveTo(lane[k][0] + waypointR, lane[k][1]);
              ctx.arc(lane[k][0], lane[k][1], waypointR, 0, Math.PI * 2);
            }
            ctx.fill();
          }
          ctx.restore();

          // 1c. SEA REGION LABELS (italic EB Garamond with generous letter tracking)
          ctx.save();
          const seaScreenPx = Math.max(11, Math.min(20, 14 * Math.pow(cam.zoom, 0.32)));
          const seaWorldPx = seaScreenPx / cam.zoom;
          const seaTracking = seaWorldPx * 0.14;
          const seaPadX = 200 / cam.zoom;
          const seaPadY = 48 / cam.zoom;
          ctx.font = `italic 400 ${seaWorldPx}px 'EB Garamond', Georgia, serif`;
          ctx.fillStyle = 'rgba(218, 232, 238, 0.44)';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          for (let s = 0; s < SEA_REGIONS.length; s++) {
            const sea = SEA_REGIONS[s];
            if (
              sea.cx + seaPadX >= viewLeft &&
              sea.cx - seaPadX <= viewRight &&
              sea.cy + seaPadY >= viewTop &&
              sea.cy - seaPadY <= viewBottom
            ) {
              drawTrackedText(ctx, sea.name, sea.cx, sea.cy, seaTracking, 'fill');
            }
          }
          ctx.restore();

          // 2. INTERNAL PROVINCE BORDERS (smooth fade-in from zoom > 0.65 to alpha ~0.26 at 1.45)
          if (cam.zoom > 0.65) {
            const zoomT = Math.min(1, (cam.zoom - 0.65) / 0.8);
            const internalAlpha = zoomT * 0.26;
            const invZ = 1 / cam.zoom;
            scaledInternalDash[0] = INTERNAL_BORDER_DASH[0] * invZ;
            scaledInternalDash[1] = INTERNAL_BORDER_DASH[1] * invZ;
            ctx.save();
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            ctx.setLineDash(scaledInternalDash);
            ctx.strokeStyle = `rgba(30, 24, 18, ${internalAlpha})`;
            ctx.lineWidth = Math.max(0.45, 0.72 * invZ);
            ctx.stroke(intPath);
            ctx.restore();
          }

          // 2b. DIVIDING NATIONAL BOUNDARY LINE (double-stroke warm sepia ink)
          ctx.save();
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(24, 18, 12, 0.20)';
          ctx.lineWidth = Math.max(1.4, 2.3 / cam.zoom);
          ctx.stroke(landCrisp);
          ctx.strokeStyle = 'rgba(24, 19, 14, 0.78)';
          ctx.lineWidth = Math.max(0.55, 0.9 / cam.zoom);
          ctx.stroke(landCrisp);
          ctx.restore();

          // 2c. COASTAL INK (subtle ivory inner shore highlight + warm crisp coastal ink)
          ctx.save();
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(235, 228, 206, 0.18)';
          ctx.lineWidth = Math.max(1.5, 2.4 / cam.zoom);
          ctx.stroke(coastPath);
          ctx.strokeStyle = 'rgba(18, 24, 28, 0.84)';
          ctx.lineWidth = Math.max(0.65, 1.05 / cam.zoom);
          ctx.stroke(coastPath);
          ctx.restore();

          // 2d. HIGHLIGHT HOVERED & SELECTED PROVINCE (warm parchment wash + double-stroke antique brass)
          const hov = hoveredProvinceRef.current;
          if (hov && !hov.isSea && hov.points && hov.points.length >= 3) {
            ctx.save();
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(hov.points[0][0], hov.points[0][1]);
            for (let k = 1; k < hov.points.length; k++) {
              ctx.lineTo(hov.points[k][0], hov.points[k][1]);
            }
            ctx.closePath();
            ctx.fillStyle = 'rgba(255, 242, 200, 0.14)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(20, 16, 12, 0.72)';
            ctx.lineWidth = 3.2 / cam.zoom;
            ctx.stroke();
            ctx.strokeStyle = 'rgba(218, 186, 112, 0.92)';
            ctx.lineWidth = 1.4 / cam.zoom;
            ctx.stroke();
            ctx.restore();
          }

          const sel = selectedProvinceRef.current;
          if (sel && !sel.isSea && sel.points && sel.points.length >= 3) {
            ctx.save();
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            ctx.beginPath();
            ctx.moveTo(sel.points[0][0], sel.points[0][1]);
            for (let k = 1; k < sel.points.length; k++) {
              ctx.lineTo(sel.points[k][0], sel.points[k][1]);
            }
            ctx.closePath();
            ctx.fillStyle = 'rgba(255, 242, 200, 0.20)';
            ctx.fill();
            ctx.strokeStyle = 'rgba(20, 14, 10, 0.84)';
            ctx.lineWidth = 4.4 / cam.zoom;
            ctx.stroke();
            ctx.strokeStyle = '#d4af57';
            ctx.lineWidth = 2.0 / cam.zoom;
            ctx.stroke();
            ctx.restore();
          }

          // 3. ENGRAVED NATION LABELS (tracked Cinzel, etched highlight + multiply sepia ink, 0.15 watermark on zoom-in)
          const labelAlpha =
            cam.zoom <= 1.2
              ? 1
              : Math.max(0.15, 1 - ((cam.zoom - 1.2) / 0.55) * 0.85);
          if (labelAlpha > 0.01) {
            ctx.save();
            ctx.globalAlpha = labelAlpha;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';

            const placedBoxes: { x1: number; y1: number; x2: number; y2: number }[] = [];

            for (let i = 0; i < nLabels.length; i++) {
              const nLab = nLabels[i];
              const pad = 6;
              const boxX1 = nLab.cx - nLab.halfW - pad;
              const boxY1 = nLab.cy - nLab.halfH - pad;
              const boxX2 = nLab.cx + nLab.halfW + pad;
              const boxY2 = nLab.cy + nLab.halfH + pad;

              // Padded bbox culling
              if (boxX2 < viewLeft || boxX1 > viewRight || boxY2 < viewTop || boxY1 > viewBottom) {
                continue;
              }

              if (nLab.fontSize * cam.zoom < 6.5) continue;

              let collides = false;
              for (let b = 0; b < placedBoxes.length; b++) {
                const pb = placedBoxes[b];
                if (boxX1 < pb.x2 && boxX2 > pb.x1 && boxY1 < pb.y2 && boxY2 > pb.y1) {
                  collides = true;
                  break;
                }
              }
              if (collides) continue;

              placedBoxes.push({ x1: boxX1, y1: boxY1, x2: boxX2, y2: boxY2 });

              const tracking = nLab.fontSize * 0.12;
              ctx.save();
              ctx.clip(nLab.fillPath);
              ctx.translate(nLab.cx, nLab.cy);
              ctx.rotate(nLab.angle);
              ctx.font = `700 ${nLab.fontSize}px 'Cinzel', Georgia, serif`;

              if (isDarkMode) {
                ctx.strokeStyle = 'rgba(12, 10, 8, 0.78)';
                ctx.lineWidth = Math.max(1.2, nLab.fontSize * 0.13);
                drawTrackedText(ctx, nLab.name, 0, 0, tracking, 'stroke');
                ctx.fillStyle = 'rgba(238, 228, 206, 0.90)';
                drawTrackedText(ctx, nLab.name, 0, 0, tracking, 'fill');
              } else {
                // Faint etched light highlight offset +0.7px down
                ctx.fillStyle = 'rgba(255, 248, 230, 0.38)';
                drawTrackedText(ctx, nLab.name, 0, 0.7, tracking, 'fill');
                // Engraved dark sepia ink blended into paper grain
                ctx.globalCompositeOperation = 'multiply';
                ctx.fillStyle = 'rgba(24, 19, 14, 0.80)';
                drawTrackedText(ctx, nLab.name, 0, 0, tracking, 'fill');
              }
              ctx.restore();
            }
            ctx.restore();
          }

          // 4. CAPITAL MARKERS (engraved 5-pointed brass star in concentric ring; tiny stars >= 0.75, labels >= 1.25)
          if (cam.zoom >= 0.75) {
            const showLabel = cam.zoom >= 1.25;
            const capLabelAlpha = showLabel ? Math.min(1, (cam.zoom - 1.25) / 0.35) : 0;
            const starAlpha = showLabel ? 1 : 0.45 + 0.55 * ((cam.zoom - 0.75) / 0.5);
            const capPad = 130;
            const starOuter = showLabel ? 5.6 : 3.8;
            const starInner = starOuter * 0.42;
            const ringR = showLabel ? 7.8 : 5.2;

            ctx.save();
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            for (let i = 0; i < caps.length; i++) {
              const cap = caps[i];
              if (
                cap.cx + capPad < viewLeft ||
                cap.cx - capPad > viewRight ||
                cap.cy + capPad < viewTop ||
                cap.cy - capPad > viewBottom
              ) {
                continue;
              }

              // Subtle ground shadow
              ctx.beginPath();
              ctx.arc(cap.cx + 0.8, cap.cy + 1.1, ringR, 0, Math.PI * 2);
              ctx.fillStyle = `rgba(14, 10, 6, ${0.38 * starAlpha})`;
              ctx.fill();

              // Concentric fine dark/brass ring
              ctx.beginPath();
              ctx.arc(cap.cx, cap.cy, ringR, 0, Math.PI * 2);
              ctx.fillStyle = `rgba(28, 22, 16, ${0.58 * starAlpha})`;
              ctx.fill();
              ctx.strokeStyle = `rgba(218, 184, 106, ${0.85 * starAlpha})`;
              ctx.lineWidth = showLabel ? 1.1 : 0.8;
              ctx.stroke();

              // 5-pointed engraved brass star
              traceFivePointStar(ctx, cap.cx, cap.cy, starOuter, starInner);
              ctx.fillStyle = `rgba(228, 192, 108, ${starAlpha})`;
              ctx.fill();
              ctx.strokeStyle = `rgba(48, 34, 16, ${0.75 * starAlpha})`;
              ctx.lineWidth = 0.7;
              ctx.stroke();

              // Engraved parchment city label on soft dark halo (NO pill box!)
              if (showLabel && capLabelAlpha > 0.02) {
                ctx.font = `600 12px 'EB Garamond', Georgia, serif`;
                const ly = cap.cy - ringR - 8;
                ctx.lineJoin = 'round';
                ctx.strokeStyle = `rgba(18, 14, 10, ${0.78 * capLabelAlpha})`;
                ctx.lineWidth = 3.0;
                ctx.strokeText(cap.capName, cap.cx, ly);
                ctx.fillStyle = `rgba(244, 232, 200, ${capLabelAlpha})`;
                ctx.fillText(cap.capName, cap.cx, ly);
              }
            }
            ctx.restore();
          }

          // 5. STRATEGIC CHOKEPOINTS & STRAITS (custom brass medallion / crimson wax-seal when blockaded)
          const isDetailedStrait = cam.zoom >= 0.75;
          const badgeRadius = isDetailedStrait ? 12.5 : 7.5;
          const straitPad = 96;
          ctx.save();
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          for (let i = 0; i < sEntries.length; i++) {
            const { strait, sx, sy } = sEntries[i];
            if (
              sx + straitPad < viewLeft ||
              sx - straitPad > viewRight ||
              sy + straitPad < viewTop ||
              sy - straitPad > viewBottom
            ) {
              continue;
            }

            // Medallion drop shadow
            ctx.beginPath();
            ctx.arc(sx + 1, sy + 1.6, badgeRadius + 0.5, 0, Math.PI * 2);
            ctx.fillStyle = 'rgba(10, 12, 16, 0.48)';
            ctx.fill();

            // Radial metallic brass gradient (or crimson wax-seal if blockaded)
            const medGrad = ctx.createRadialGradient(
              sx - badgeRadius * 0.3,
              sy - badgeRadius * 0.3,
              badgeRadius * 0.1,
              sx,
              sy,
              badgeRadius
            );
            if (strait.isBlockaded) {
              medGrad.addColorStop(0, '#a8342d');
              medGrad.addColorStop(0.65, '#7a1f1a');
              medGrad.addColorStop(1, '#47100d');
            } else {
              medGrad.addColorStop(0, '#e8cf88');
              medGrad.addColorStop(0.55, '#b89242');
              medGrad.addColorStop(1, '#6e521e');
            }

            ctx.beginPath();
            ctx.arc(sx, sy, badgeRadius, 0, Math.PI * 2);
            ctx.fillStyle = medGrad;
            ctx.fill();

            // Double rim
            ctx.strokeStyle = strait.isBlockaded ? '#d9a48f' : '#2a2014';
            ctx.lineWidth = isDetailedStrait ? 1.8 : 1.1;
            ctx.stroke();

            if (isDetailedStrait) {
              ctx.beginPath();
              ctx.arc(sx, sy, badgeRadius - 2.4, 0, Math.PI * 2);
              ctx.strokeStyle = strait.isBlockaded
                ? 'rgba(250, 212, 198, 0.45)'
                : 'rgba(255, 244, 204, 0.55)';
              ctx.lineWidth = 0.8;
              ctx.stroke();

              // Vector anchor or wave icon
              ctx.strokeStyle = strait.isBlockaded ? '#fde2d8' : '#241a0d';
              ctx.lineWidth = 1.45;
              ctx.lineCap = 'round';
              ctx.lineJoin = 'round';
              if (strait.type === 'strait') {
                drawAnchorIcon(ctx, sx, sy, badgeRadius * 0.62);
              } else {
                drawWaveIcon(ctx, sx, sy, badgeRadius * 0.62);
              }

              // Small-caps EB Garamond label on soft halo (NO pill box)
              ctx.font = 'small-caps 600 12px "EB Garamond", Georgia, serif';
              const ly = sy + badgeRadius + 10;
              ctx.strokeStyle = 'rgba(14, 18, 22, 0.82)';
              ctx.lineWidth = 3.0;
              ctx.strokeText(strait.name, sx, ly);
              ctx.fillStyle = strait.isBlockaded ? '#f6d2c6' : '#f0e2be';
              ctx.fillText(strait.name, sx, ly);
            }
          }
          ctx.restore();

          // 6. ARMIES (beveled brass-framed military chit tinted with actual nation pigment + vector movement line)
          const pulse = hasAnimatedSelection ? 0.5 + 0.5 * Math.sin(timestamp * 0.0065) : 0;
          const armyPad = 56;

          // Pass 6a: movement order vectors behind chits
          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          for (let i = 0; i < aEntries.length; i++) {
            const { army, x, y, targetX, targetY } = aEntries[i];
            if (!army.isMoving || targetX === null || targetY === null) continue;
            const dx = targetX - x;
            const dy = targetY - y;
            const dist = Math.hypot(dx, dy);
            if (dist < 18) continue;

            const ux = dx / dist;
            const uy = dy / dist;
            const endX = targetX - ux * 12;
            const endY = targetY - uy * 12;

            scaledMoveDash[0] = ARMY_MOVE_DASH[0] / cam.zoom;
            scaledMoveDash[1] = ARMY_MOVE_DASH[1] / cam.zoom;
            ctx.setLineDash(scaledMoveDash);
            ctx.strokeStyle = 'rgba(228, 198, 120, 0.78)';
            ctx.lineWidth = Math.max(1.2, 1.8 / cam.zoom);
            ctx.beginPath();
            ctx.moveTo(x, y);
            ctx.lineTo(endX, endY);
            ctx.stroke();

            // Clean vector arrowhead
            ctx.setLineDash([]);
            const headLen = Math.max(6, 9 / cam.zoom);
            ctx.fillStyle = '#e4c678';
            ctx.beginPath();
            ctx.moveTo(targetX - ux * 6, targetY - uy * 6);
            ctx.lineTo(
              targetX - ux * (6 + headLen) - uy * headLen * 0.48,
              targetY - uy * (6 + headLen) + ux * headLen * 0.48
            );
            ctx.lineTo(
              targetX - ux * (6 + headLen) + uy * headLen * 0.48,
              targetY - uy * (6 + headLen) - ux * headLen * 0.48
            );
            ctx.closePath();
            ctx.fill();
          }
          ctx.restore();

          // Pass 6b: military chits
          ctx.save();
          ctx.font = '600 10px "Inter", sans-serif';
          ctx.textBaseline = 'middle';
          ctx.textAlign = 'center';
          const chitW = 34;
          const chitH = 21;
          const halfW = chitW * 0.5;
          const halfH = chitH * 0.5;

          for (let i = 0; i < aEntries.length; i++) {
            const { army, x, y, totalTroops, isPlayer, rgb } = aEntries[i];
            if (
              x + armyPad < viewLeft ||
              x - armyPad > viewRight ||
              y + armyPad < viewTop ||
              y - armyPad > viewBottom
            ) {
              continue;
            }

            const isSelected = army.id === selArmyId;
            if (isSelected) {
              const expand = 3.5 + pulse * 3.5;
              ctx.save();
              ctx.strokeStyle = `rgba(218, 180, 92, ${0.45 + pulse * 0.45})`;
              ctx.lineWidth = 2.0;
              ctx.beginPath();
              ctx.roundRect(
                x - halfW - expand,
                y - halfH - expand,
                chitW + expand * 2,
                chitH + expand * 2,
                3
              );
              ctx.stroke();
              ctx.restore();
            }

            // Grounded offset drop shadow
            ctx.fillStyle = 'rgba(12, 9, 6, 0.46)';
            ctx.beginPath();
            ctx.roundRect(x - halfW + 1.6, y - halfH + 2.2, chitW, chitH, 2);
            ctx.fill();

            // Nation-pigment tinted military chit body
            const [mr, mg, mb] = toMattePigment(rgb);
            const bodyR = Math.max(24, Math.round(mr * 0.72));
            const bodyG = Math.max(22, Math.round(mg * 0.72));
            const bodyB = Math.max(20, Math.round(mb * 0.72));
            const chitGrad = ctx.createLinearGradient(x, y - halfH, x, y + halfH);
            chitGrad.addColorStop(0, `rgb(${Math.min(255, bodyR + 28)}, ${Math.min(255, bodyG + 26)}, ${Math.min(255, bodyB + 22)})`);
            chitGrad.addColorStop(1, `rgb(${Math.max(0, bodyR - 18)}, ${Math.max(0, bodyG - 18)}, ${Math.max(0, bodyB - 18)})`);

            ctx.fillStyle = chitGrad;
            ctx.beginPath();
            ctx.roundRect(x - halfW, y - halfH, chitW, chitH, 2);
            ctx.fill();

            // Player-exclusive subtle gold crown/ribbon top stripe
            if (isPlayer) {
              ctx.fillStyle = 'rgba(222, 184, 88, 0.92)';
              ctx.fillRect(x - halfW + 1, y - halfH + 1, chitW - 2, 3);
            }

            // Beveled brass frame
            ctx.strokeStyle = isSelected ? '#e8c468' : isPlayer ? '#c8a14c' : '#8a7a5c';
            ctx.lineWidth = isSelected ? 1.8 : 1.3;
            ctx.beginPath();
            ctx.roundRect(x - halfW, y - halfH, chitW, chitH, 2);
            ctx.stroke();

            // Inner dark bevel line
            ctx.strokeStyle = 'rgba(20, 14, 8, 0.55)';
            ctx.lineWidth = 0.7;
            ctx.strokeRect(x - halfW + 1.5, y - halfH + 1.5, chitW - 3, chitH - 3);

            // Crisp tabular count with subtle dark shadow
            const countLabel = `${Math.round(totalTroops / 1000)}k`;
            const ty = isPlayer ? y + 1.5 : y + 0.5;
            ctx.fillStyle = 'rgba(12, 8, 4, 0.75)';
            ctx.fillText(countLabel, x, ty + 0.8);
            ctx.fillStyle = '#f5eedc';
            ctx.fillText(countLabel, x, ty);
          }
          ctx.restore();

          // Exit world transform for screen-space paper grain & radial vignette
          ctx.restore();

          // 7. SUBTLE SCREEN-SPACE PAPER GRAIN PASS (printed linen parchment at every zoom)
          if (screenPaperPattern) {
            ctx.save();
            ctx.globalCompositeOperation = 'multiply';
            ctx.globalAlpha = 0.07;
            ctx.fillStyle = screenPaperPattern;
            ctx.fillRect(0, 0, width, height);
            ctx.restore();
          }

          // 8. SCREEN-SPACE RADIAL VIGNETTE (physical museum atlas table framing)
          ctx.save();
          const vigGrad = ctx.createRadialGradient(
            width * 0.5,
            height * 0.5,
            Math.min(width, height) * 0.34,
            width * 0.5,
            height * 0.5,
            Math.hypot(width, height) * 0.56
          );
          vigGrad.addColorStop(0, 'rgba(14, 11, 8, 0)');
          vigGrad.addColorStop(0.75, 'rgba(14, 11, 8, 0.14)');
          vigGrad.addColorStop(1, 'rgba(14, 11, 8, 0.40)');
          ctx.fillStyle = vigGrad;
          ctx.fillRect(0, 0, width, height);
          ctx.restore();
        }
      }

      animId = requestAnimationFrame(renderFrame);
    };

    animId = requestAnimationFrame(renderFrame);
    return () => cancelAnimationFrame(animId);
  }, []);

  return (
    <div
      ref={containerRef}
      className="relative w-full h-full overflow-hidden touch-none select-none"
      onContextMenu={e => e.preventDefault()}
    >
      <canvas
        ref={canvasRef}
        className="w-full h-full cursor-grab active:cursor-grabbing touch-none select-none block"
        onMouseDown={handleMouseDown}
        onMouseMove={handleMouseMove}
        onMouseUp={handleMouseUp}
        onMouseLeave={handleMouseLeave}
      />

      {/* Floating Cartographic Zoom & Pan Controls (Docked Safely on the Left) */}
      <div className="fixed bottom-14 left-4 z-30 flex flex-col gap-1.5 select-none pointer-events-auto">
        <button
          type="button"
          onClick={() => handleZoomBy(1.3)}
          className="w-9 h-9 rounded imperial-btn text-amber-300 hover:text-amber-100 flex items-center justify-center text-xl font-bold shadow-xl transition active:scale-95"
          title="Karte vergrößern (+)"
          aria-label="Zoom In"
        >
          +
        </button>
        <button
          type="button"
          onClick={() => handleZoomBy(0.77)}
          className="w-9 h-9 rounded imperial-btn text-amber-300 hover:text-amber-100 flex items-center justify-center text-xl font-bold shadow-xl transition active:scale-95"
          title="Karte verkleinern (−)"
          aria-label="Zoom Out"
        >
          −
        </button>
        <button
          type="button"
          onClick={handleResetCamera}
          className="w-9 h-9 rounded imperial-btn text-amber-300 hover:text-amber-100 flex items-center justify-center text-xs shadow-xl transition active:scale-95"
          title="Europa zentrieren"
          aria-label="Reset View"
        >
          <Compass size={14} />
        </button>
      </div>

      {/* Floating Hover Tooltip (matte antique atlas card, zero React re-renders on mousemove) */}
      <div
        ref={tooltipRef}
        className="pointer-events-none fixed left-0 top-0 z-50 p-2.5 rounded-[2px] shadow-2xl text-xs max-w-xs will-change-transform"
        style={{
          display: 'none',
          backgroundColor: '#191512',
          border: '1px solid #6e5932',
          boxShadow: '0 8px 24px rgba(0, 0, 0, 0.58), inset 0 1px 0 rgba(232, 207, 136, 0.14)'
        }}
      >
        <div className="flex items-center gap-2 mb-1.5 pb-1" style={{ borderBottom: '1px solid rgba(110, 89, 50, 0.45)' }}>
          <img
            ref={tooltipFlagRef}
            alt="Flagge"
            className="w-5 h-3.5 object-cover rounded-[1px]"
            style={{ display: 'none', border: '1px solid rgba(110, 89, 50, 0.55)' }}
            onError={e => {
              (e.target as HTMLElement).style.display = 'none';
            }}
          />
          <span
            ref={tooltipNameRef}
            className="font-semibold text-[13px] tracking-wide"
            style={{ color: '#e6cf98', fontFamily: "'Cinzel', Georgia, serif" }}
          />
        </div>

        <div
          className="grid grid-cols-2 gap-x-3 gap-y-1 text-[11px]"
          style={{ fontFamily: "'Inter', sans-serif", fontVariantNumeric: 'tabular-nums' }}
        >
          <div style={{ color: '#9c8f78' }}>Herrscherhaus:</div>
          <div ref={tooltipOwnerRef} className="font-semibold" style={{ color: '#ece3cf' }} />

          <div style={{ color: '#9c8f78' }}>Region:</div>
          <div ref={tooltipRegionRef} style={{ color: '#d9c38e' }} />

          <div style={{ color: '#9c8f78' }}>Bevölkerung:</div>
          <div ref={tooltipPopRef} className="tabular-nums" style={{ color: '#ece3cf' }} />

          <div style={{ color: '#9c8f78' }}>Gelände:</div>
          <div ref={tooltipTerrainRef} className="capitalize" style={{ color: '#9cb591' }} />

          <div style={{ color: '#9c8f78' }}>Handelsgut:</div>
          <div ref={tooltipResourceRef} className="capitalize" style={{ color: '#d4b468' }} />

          <div style={{ color: '#9c8f78' }}>Verteidigung:</div>
          <div ref={tooltipDefenseRef} className="tabular-nums" style={{ color: '#c9897c' }} />
        </div>
      </div>
    </div>
  );
};

export const MapCanvas = React.memo(MapCanvasInner);
