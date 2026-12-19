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
const SHIPPING_LANE_DASH: number[] = [5, 7];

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
        entries.push({
          army,
          x: p.cx + offsetX,
          y: p.cy + offsetY,
          totalTroops,
          isPlayer: army.nation === playerNation
        });
      }
    }
    return entries;
  }, [armies, provinceMap, playerNation]);

  // Pre-calculate National Outer Borders, Coastal Borders, Internal Borders, and Nation Paths
  const {
    nationRenderData,
    internalBordersPath,
    landBordersCrispPath,
    coastalBordersPath,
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
      for (let k = 1; k < p.points.length; k++) {
        fPath.lineTo(p.points[k][0], p.points[k][1]);
      }
      fPath.closePath();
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
      let widthPerPx = upperName.length * 0.72;
      if (hitCtx) {
        hitCtx.font = `bold 20px 'Cinzel', serif`;
        widthPerPx = Math.max(1, hitCtx.measureText(upperName).width) / 20;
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

  // Build / refresh offscreen static map canvas (ocean, sea grid, fills, 20-layer taper-fade borders)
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

    // Ocean base
    octx.fillStyle = '#3a6b8f';
    octx.fillRect(originX, originY, worldW, worldH);

    // Sea provinces + faint dashed nautical grid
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
    octx.fillStyle = '#346386';
    octx.fill();
    octx.setLineDash(SEA_GRID_DASH);
    octx.strokeStyle = 'rgba(165, 210, 240, 0.25)';
    octx.lineWidth = 0.75;
    octx.stroke();
    octx.restore();

    // Land layers
    if (mapMode === 'political') {
      const maxGradWidth = 18;
      const numLayers = 20;

      for (let i = 0; i < nationRenderData.length; i++) {
        const item = nationRenderData[i];
        const nat = nations[item.tag];
        const rgb = nat?.rgb || [140, 150, 165];

        // Rich saturated base national color
        const fillR = Math.round(rgb[0] * 0.78 + 32);
        const fillG = Math.round(rgb[1] * 0.78 + 32);
        const fillB = Math.round(rgb[2] * 0.78 + 30);

        octx.fillStyle = `rgb(${fillR}, ${fillG}, ${fillB})`;
        octx.fill(item.fillPath);

        // Deeper border hue (pure national tone, no black/gray shadow)
        const darkR = Math.max(0, Math.min(255, Math.round(rgb[0] * 0.48)));
        const darkG = Math.max(0, Math.min(255, Math.round(rgb[1] * 0.48)));
        const darkB = Math.max(0, Math.min(255, Math.round(rgb[2] * 0.48)));

        octx.save();
        octx.clip(item.fillPath);
        octx.lineJoin = 'round';
        octx.lineCap = 'round';

        for (let step = numLayers; step >= 1; step--) {
          const t = step / numLayers;
          const width = t * maxGradWidth;
          const fadeFactor = Math.pow(1 - t, 1.5);

          const rCur = Math.round(fillR + (darkR - fillR) * fadeFactor);
          const gCur = Math.round(fillG + (darkG - fillG) * fadeFactor);
          const bCur = Math.round(fillB + (darkB - fillB) * fadeFactor);

          octx.strokeStyle = `rgb(${rCur}, ${gCur}, ${bCur})`;
          octx.lineWidth = width * 2;
          octx.stroke(item.landBorderPath);
        }

        octx.restore();
      }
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
          if (p.owner === playerNation) fillColor = '#1d4ed8';
          else if (p.owner && allySet.has(p.owner)) fillColor = '#15803d';
          else if (p.owner && rivalSet.has(p.owner)) fillColor = '#b91c1c';
          else fillColor = '#475569';
        } else if (mapMode === 'infrastructure') {
          fillColor = (p.buildings.railway || 0) > 0 ? '#15803d' : '#475569';
        } else if (mapMode === 'military') {
          fillColor = (p.buildings.fortress || 0) > 0 ? '#701a75' : '#334155';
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
  }, [staticCacheKey, worldBounds, provinces, mapMode, nationRenderData, nations, playerNation, allySet, rivalSet]);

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

          // DPR transform (canvas size managed strictly by ResizeObserver)
          ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

          // Ocean background
          ctx.fillStyle = '#3a6b8f';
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

          // 1. BLIT CACHED STATIC MAP (ocean + sea grid + nation fills + 20-layer taper-fade borders)
          const cache = staticCacheRef.current;
          if (cache) {
            ctx.drawImage(cache.canvas, cache.originX, cache.originY, cache.worldW, cache.worldH);
          }

          // 1b. MARITIME SHIPPING ROUTES
          ctx.save();
          ctx.setLineDash(SHIPPING_LANE_DASH);
          ctx.strokeStyle = 'rgba(175, 220, 250, 0.40)';
          ctx.lineWidth = Math.max(0.9, 1.4 / cam.zoom);
          const waypointR = Math.max(1.5, 2.5 / cam.zoom);
          for (let l = 0; l < SHIPPING_LANES.length; l++) {
            const lane = SHIPPING_LANES[l];
            ctx.beginPath();
            ctx.moveTo(lane[0][0], lane[0][1]);
            for (let k = 1; k < lane.length; k++) {
              ctx.lineTo(lane[k][0], lane[k][1]);
            }
            ctx.stroke();

            ctx.fillStyle = 'rgba(215, 240, 255, 0.65)';
            ctx.beginPath();
            for (let k = 0; k < lane.length; k++) {
              ctx.moveTo(lane[k][0] + waypointR, lane[k][1]);
              ctx.arc(lane[k][0], lane[k][1], waypointR, 0, Math.PI * 2);
            }
            ctx.fill();
          }
          ctx.restore();

          // 1c. SEA REGION LABELS (screen-pixel clamped font size & padded bbox culling)
          ctx.save();
          const seaScreenPx = Math.max(10, Math.min(18, 13 * Math.pow(cam.zoom, 0.32)));
          const seaWorldPx = seaScreenPx / cam.zoom;
          const seaPadX = 160 / cam.zoom;
          const seaPadY = 40 / cam.zoom;
          ctx.font = `italic ${seaWorldPx}px 'Cinzel', serif`;
          ctx.fillStyle = 'rgba(190, 225, 250, 0.50)';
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
              ctx.fillText(sea.name, sea.cx, sea.cy);
            }
          }
          ctx.restore();

          // 2. INTERNAL PROVINCE BORDERS (hidden when zoomed out <= 1.35)
          if (cam.zoom > 1.35) {
            const zoomT = Math.min(1, (cam.zoom - 1.35) / 0.45);
            const internalAlpha = zoomT * 0.28;
            ctx.save();
            ctx.lineJoin = 'round';
            ctx.lineCap = 'round';
            ctx.strokeStyle = `rgba(100, 120, 140, ${internalAlpha})`;
            ctx.lineWidth = Math.max(0.5, 0.75 / cam.zoom);
            ctx.stroke(intPath);
            ctx.restore();
          }

          // 2b. CRISP DIVIDING BOUNDARY LINE (razor-sharp at all zooms, round joins)
          ctx.save();
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(30, 45, 60, 0.50)';
          ctx.lineWidth = Math.max(0.5, 0.85 / cam.zoom);
          ctx.stroke(landCrisp);
          ctx.restore();

          // 2c. DELICATE COASTAL HAIRLINE (round joins)
          ctx.save();
          ctx.lineJoin = 'round';
          ctx.lineCap = 'round';
          ctx.strokeStyle = 'rgba(20, 40, 60, 0.65)';
          ctx.lineWidth = Math.max(0.65, 1.0 / cam.zoom);
          ctx.stroke(coastPath);
          ctx.restore();

          // 2d. HIGHLIGHT HOVERED & SELECTED PROVINCE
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
            ctx.strokeStyle = '#2563eb';
            ctx.lineWidth = 2.5 / cam.zoom;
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
            ctx.strokeStyle = '#b45309';
            ctx.lineWidth = 3.5 / cam.zoom;
            ctx.stroke();
            ctx.restore();
          }

          // 3. DYNAMIC NATION LABELS (smooth cross-fade across zoom 1.20–1.45)
          if (cam.zoom < 1.45) {
            const labelAlpha = cam.zoom <= 1.2 ? 1 : Math.max(0, 1 - (cam.zoom - 1.2) / 0.25);
            if (labelAlpha > 0.01) {
              ctx.save();
              ctx.globalAlpha = labelAlpha;
              ctx.textAlign = 'center';
              ctx.textBaseline = 'middle';
              ctx.lineJoin = 'round';
              ctx.lineCap = 'round';

              const haloColor = isDarkMode
                ? 'rgba(10, 15, 26, 0.85)'
                : 'rgba(255, 250, 235, 0.55)';
              const inkColor = isDarkMode
                ? 'rgba(241, 245, 249, 0.94)'
                : 'rgba(20, 28, 40, 0.92)';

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

                ctx.save();
                ctx.clip(nLab.fillPath);
                ctx.translate(nLab.cx, nLab.cy);
                ctx.rotate(nLab.angle);
                ctx.font = `bold ${nLab.fontSize}px 'Cinzel', serif`;
                ctx.strokeStyle = haloColor;
                ctx.lineWidth = Math.max(1.2, nLab.fontSize * (isDarkMode ? 0.14 : 0.08));
                ctx.strokeText(nLab.name, 0, 0);
                ctx.fillStyle = inkColor;
                ctx.fillText(nLab.name, 0, 0);
                ctx.restore();
              }
              ctx.restore();
            }
          }

          // 4. CAPITAL STARS & MAJOR CITY NAMES (zoom >= 1.45)
          if (cam.zoom >= 1.45) {
            const capAlpha = Math.min(1, (cam.zoom - 1.45) / 0.35);
            const capPad = 120;
            ctx.save();
            ctx.font = `600 11px 'Inter', sans-serif`;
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

              // Star marker circle
              ctx.beginPath();
              ctx.arc(cap.cx, cap.cy, 5, 0, Math.PI * 2);
              ctx.fillStyle = `rgba(245, 158, 11, ${capAlpha})`;
              ctx.fill();
              ctx.strokeStyle = `rgba(255, 255, 255, ${capAlpha})`;
              ctx.lineWidth = 1.5;
              ctx.stroke();

              // Inner white core
              ctx.beginPath();
              ctx.arc(cap.cx, cap.cy, 1.8, 0, Math.PI * 2);
              ctx.fillStyle = `rgba(255, 255, 255, ${capAlpha})`;
              ctx.fill();

              // Pill badge with centered middle baseline
              const textWidth = ctx.measureText(cap.capName).width;
              const pad = 4;
              const pillH = 16;
              const pillY = cap.cy - 8 - pillH;
              ctx.fillStyle = `rgba(10, 15, 26, ${0.78 * capAlpha})`;
              ctx.beginPath();
              ctx.roundRect(cap.cx - textWidth / 2 - pad, pillY, textWidth + pad * 2, pillH, 3);
              ctx.fill();

              ctx.fillStyle = `rgba(254, 243, 199, ${capAlpha})`;
              ctx.fillText(cap.capName, cap.cx, pillY + pillH * 0.5);
            }
            ctx.restore();
          }

          // 5. STRATEGIC CHOKEPOINTS & STRAITS BADGES
          const isDetailedStrait = cam.zoom >= 0.75;
          const badgeRadius = isDetailedStrait ? 12 : 7;
          const straitPad = 90;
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

            ctx.beginPath();
            ctx.arc(sx, sy, badgeRadius, 0, Math.PI * 2);
            ctx.fillStyle = strait.isBlockaded ? '#dc2626' : '#d97706';
            ctx.fill();
            ctx.strokeStyle = '#ffffff';
            ctx.lineWidth = isDetailedStrait ? 2 : 1;
            ctx.stroke();

            if (isDetailedStrait) {
              ctx.font = 'bold 11px sans-serif';
              ctx.fillStyle = '#ffffff';
              ctx.fillText(strait.type === 'strait' ? '⚓' : '🌊', sx, sy);

              // Name pill strictly below circle icon with vertically centered text
              ctx.font = 'bold 11px "Inter", sans-serif';
              const sName = strait.name;
              const sWidth = ctx.measureText(sName).width;
              const pillH = 16;
              const pillY = sy + badgeRadius + 3;
              ctx.fillStyle = 'rgba(10, 15, 26, 0.85)';
              ctx.beginPath();
              ctx.roundRect(sx - sWidth / 2 - 4, pillY, sWidth + 8, pillH, 3);
              ctx.fill();
              ctx.strokeStyle = 'rgba(212, 175, 55, 0.45)';
              ctx.lineWidth = 0.8;
              ctx.stroke();

              ctx.fillStyle = '#fef08a';
              ctx.fillText(sName, sx, pillY + pillH * 0.5);
            }
          }
          ctx.restore();

          // 6. ARMIES (with stacking offsets & pulsing gold selection ring)
          const pulse = hasAnimatedSelection ? 0.5 + 0.5 * Math.sin(timestamp * 0.007) : 0;
          const armyPad = 48;
          ctx.save();
          ctx.font = 'bold 10px "Inter", sans-serif';
          ctx.textBaseline = 'middle';
          for (let i = 0; i < aEntries.length; i++) {
            const { army, x, y, totalTroops, isPlayer } = aEntries[i];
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
              const expand = 3 + pulse * 4;
              ctx.save();
              ctx.strokeStyle = `rgba(251, 191, 36, ${0.55 + pulse * 0.45})`;
              ctx.lineWidth = 2.4;
              ctx.beginPath();
              ctx.roundRect(x - 16 - expand, y - 10 - expand, 32 + expand * 2, 20 + expand * 2, 5);
              ctx.stroke();
              ctx.restore();
            }

            ctx.beginPath();
            ctx.rect(x - 16, y - 10, 32, 20);
            ctx.fillStyle = isPlayer ? '#1d4ed8' : '#374151';
            ctx.fill();
            ctx.strokeStyle = isSelected ? '#fbbf24' : isPlayer ? '#60a5fa' : '#9ca3af';
            ctx.lineWidth = isSelected ? 2 : 1.5;
            ctx.stroke();

            ctx.fillStyle = '#ffffff';
            ctx.textAlign = 'center';
            ctx.fillText(`${Math.round(totalTroops / 1000)}k`, x, y);

            if (army.isMoving) {
              ctx.textAlign = 'left';
              ctx.fillStyle = '#fde047';
              ctx.fillText('➔', x + 20, y);
            }
          }
          ctx.restore();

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

      {/* Floating Hover Tooltip (DOM-driven via refs — zero React re-renders on mousemove) */}
      <div
        ref={tooltipRef}
        className="pointer-events-none fixed left-0 top-0 z-50 imperial-panel p-2.5 rounded shadow-2xl text-xs max-w-xs will-change-transform"
        style={{
          display: 'none',
          borderColor: 'rgba(212, 175, 55, 0.6)'
        }}
      >
        <div className="flex items-center gap-2 mb-1.5 border-b border-amber-500/30 pb-1">
          <img
            ref={tooltipFlagRef}
            alt="Flagge"
            className="w-5 h-3.5 object-cover rounded shadow"
            style={{ display: 'none' }}
            onError={e => {
              (e.target as HTMLElement).style.display = 'none';
            }}
          />
          <span ref={tooltipNameRef} className="font-bold text-amber-300 font-royal text-sm" />
        </div>

        <div className="grid grid-cols-2 gap-x-3 gap-y-1 text-slate-300 font-sans-ui text-[11px]">
          <div className="text-slate-400">Herrscherhaus:</div>
          <div ref={tooltipOwnerRef} className="font-semibold text-slate-100" />

          <div className="text-slate-400">Region:</div>
          <div ref={tooltipRegionRef} className="text-amber-200" />

          <div className="text-slate-400">Bevölkerung:</div>
          <div ref={tooltipPopRef} className="text-slate-100 font-mono" />

          <div className="text-slate-400">Gelände:</div>
          <div ref={tooltipTerrainRef} className="capitalize text-emerald-300" />

          <div className="text-slate-400">Handelsgut:</div>
          <div ref={tooltipResourceRef} className="capitalize text-amber-300" />

          <div className="text-slate-400">Verteidigung:</div>
          <div ref={tooltipDefenseRef} className="text-rose-300 font-mono" />
        </div>
      </div>
    </div>
  );
};

export const MapCanvas = React.memo(MapCanvasInner);
