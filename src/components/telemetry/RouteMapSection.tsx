import { useEffect, useMemo, useRef, useState } from 'react';
import { FileUp, Map as MapIcon, Minus, Plus, RotateCcw } from 'lucide-react';
import type { LapSplit, TrackPoint } from '../../types/meteo';
import { calculateTrainingZones } from '../../utils/runnerMath';
import {
  TILE_SIZE,
  getOsmTileUrl,
  getZoneForHr,
  haversineKmLocal,
  interpolateHeatColor,
  latToWorldY,
  lonToWorldX,
} from './telemetryUtils';

type MapColorMode = 'solid' | 'hr' | 'ele';

interface RouteMapSectionProps {
  trackPoints: TrackPoint[];
  splits: LapSplit[];
  zones: ReturnType<typeof calculateTrainingZones>;
  totalKm: number;
  inspectedKm: number | null;
  onInspectKm: (km: number | null) => void;
  onOpenImport: () => void;
}

export function RouteMapSection({
  trackPoints,
  splits,
  zones,
  totalKm,
  inspectedKm,
  onInspectKm,
  onOpenImport,
}: RouteMapSectionProps) {
  const validPoints = useMemo(
    () =>
      trackPoints.filter(
        (p) =>
          Number.isFinite(p.lat) &&
          Number.isFinite(p.lon) &&
          Math.abs(p.lat) <= 90 &&
          Math.abs(p.lon) <= 180 &&
          (Math.abs(p.lat) > 0.001 || Math.abs(p.lon) > 0.001)
      ),
    [trackPoints]
  );

  const hasHr = validPoints.some((p) => p.hr && p.hr > 30);
  const hasEle = validPoints.some((p) => p.ele !== undefined);

  const [colorMode, setColorMode] = useState<MapColorMode>('solid');
  const [zoom, setZoom] = useState(1);
  const [pan, setPan] = useState({ x: 0, y: 0 });
  const [localHoverIdx, setLocalHoverIdx] = useState<number | null>(null);
  const dragRef = useRef<{ startX: number; startY: number; origX: number; origY: number } | null>(null);

  useEffect(() => {
    setZoom(1);
    setPan({ x: 0, y: 0 });
    setLocalHoverIdx(null);
    setColorMode(hasHr ? 'hr' : 'solid');
  }, [trackPoints, hasHr]);

  const projection = useMemo(() => {
    if (validPoints.length < 2) return null;

    const viewW = 540;
    const viewH = 340;

    let minLat = Infinity;
    let maxLat = -Infinity;
    let minLon = Infinity;
    let maxLon = -Infinity;

    for (const p of validPoints) {
      if (p.lat < minLat) minLat = p.lat;
      if (p.lat > maxLat) maxLat = p.lat;
      if (p.lon < minLon) minLon = p.lon;
      if (p.lon > maxLon) maxLon = p.lon;
    }

    let baseZoom = 13;
    for (let z = 17; z >= 9; z--) {
      const spanWX = lonToWorldX(maxLon, z) - lonToWorldX(minLon, z);
      const spanWY = latToWorldY(minLat, z) - latToWorldY(maxLat, z);
      if (spanWX <= viewW - 84 && spanWY <= viewH - 72) {
        baseZoom = z;
        break;
      }
      baseZoom = z;
    }

    const minWX = lonToWorldX(minLon, baseZoom);
    const maxWX = lonToWorldX(maxLon, baseZoom);
    const minWY = latToWorldY(maxLat, baseZoom);
    const maxWY = latToWorldY(minLat, baseZoom);

    const spanWX = Math.max(maxWX - minWX, 12);
    const spanWY = Math.max(maxWY - minWY, 12);
    const centerWX = (minWX + maxWX) / 2;
    const centerWY = (minWY + maxWY) / 2;

    const fitScale = Math.min((viewW - 76) / spanWX, (viewH - 68) / spanWY, 1.6);

    const toSvg = (lat: number, lon: number) => ({
      x: (lonToWorldX(lon, baseZoom) - centerWX) * fitScale + viewW / 2,
      y: (latToWorldY(lat, baseZoom) - centerWY) * fitScale + viewH / 2,
    });

    let cumKm = 0;
    const svgPts = validPoints.map((p, idx) => {
      if (idx > 0) {
        cumKm += haversineKmLocal(validPoints[idx - 1].lat, validPoints[idx - 1].lon, p.lat, p.lon);
      }
      const pos = toSvg(p.lat, p.lon);
      return {
        x: pos.x,
        y: pos.y,
        km: p.distKm !== undefined ? p.distKm : cumKm,
        raw: p,
      };
    });

    const marginPx = 120;
    const wxLeft = centerWX + (-marginPx - viewW / 2) / fitScale;
    const wxRight = centerWX + (viewW + marginPx - viewW / 2) / fitScale;
    const wyTop = centerWY + (-marginPx - viewH / 2) / fitScale;
    const wyBottom = centerWY + (viewH + marginPx - viewH / 2) / fitScale;

    const numTiles = Math.pow(2, baseZoom);
    const txMin = Math.floor(wxLeft / TILE_SIZE);
    const txMax = Math.floor(wxRight / TILE_SIZE);
    const tyMin = Math.max(0, Math.floor(wyTop / TILE_SIZE));
    const tyMax = Math.min(numTiles - 1, Math.floor(wyBottom / TILE_SIZE));

    const tiles: { tx: number; ty: number; wrappedX: number; x: number; y: number; size: number }[] = [];
    for (let tx = txMin; tx <= txMax; tx++) {
      const wrappedX = ((tx % numTiles) + numTiles) % numTiles;
      for (let ty = tyMin; ty <= tyMax; ty++) {
        tiles.push({
          tx,
          ty,
          wrappedX,
          x: (tx * TILE_SIZE - centerWX) * fitScale + viewW / 2,
          y: (ty * TILE_SIZE - centerWY) * fitScale + viewH / 2,
          size: TILE_SIZE * fitScale,
        });
      }
    }

    const routeMaxKm = Math.max(svgPts[svgPts.length - 1].km, totalKm);
    const stepKm = routeMaxKm > 25 ? 5 : routeMaxKm > 12 ? 2 : 1;
    const kmPins: { km: number; x: number; y: number }[] = [];
    let targetKm = stepKm;
    for (let i = 1; i < svgPts.length; i++) {
      while (svgPts[i].km >= targetKm && targetKm < routeMaxKm - 0.15) {
        const spanD = svgPts[i].km - svgPts[i - 1].km;
        const r = spanD > 0 ? Math.max(0, Math.min(1, (targetKm - svgPts[i - 1].km) / spanD)) : 1;
        kmPins.push({
          km: targetKm,
          x: svgPts[i - 1].x + r * (svgPts[i].x - svgPts[i - 1].x),
          y: svgPts[i - 1].y + r * (svgPts[i].y - svgPts[i - 1].y),
        });
        targetKm += stepKm;
      }
    }

    const avgLat = (minLat + maxLat) / 2;
    const metersPerWorldPx = (156543.03392 * Math.cos((avgLat * Math.PI) / 180)) / Math.pow(2, baseZoom);
    const basePxPerKm = (1000 / Math.max(metersPerWorldPx, 0.05)) * fitScale;

    const hrs = svgPts.map((p) => p.raw.hr).filter((v): v is number => Boolean(v && v > 30));
    const minHr = hrs.length ? Math.min(...hrs) : 120;
    const maxHr = hrs.length ? Math.max(...hrs) : 180;

    const eles = svgPts.map((p) => p.raw.ele).filter((v): v is number => v !== undefined);
    const minEle = eles.length ? Math.min(...eles) : 0;
    const maxEle = eles.length ? Math.max(...eles) : 100;

    return {
      viewW,
      viewH,
      baseZoom,
      tiles,
      svgPts,
      kmPins,
      basePxPerKm,
      minHr,
      maxHr,
      minEle,
      maxEle,
    };
  }, [validPoints, totalKm]);

  if (!projection || validPoints.length < 2) {
    return (
      <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-4">
        <div className="mb-2 flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
          <MapIcon className="h-3.5 w-3.5 text-[var(--accent)]" />
          Mapa trasy GPS
        </div>
        <div className="flex flex-col items-start gap-2.5 py-4 text-xs text-[var(--text-muted)]">
          <span>Brak zapisanego śladu GPS dla tego treningu (np. trening na bieżni mechanicznej lub brak pliku GPS).</span>
          <button
            type="button"
            onClick={onOpenImport}
            className="inline-flex items-center gap-1.5 rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)] px-3 py-1.5 font-semibold text-[var(--text-primary)] hover:border-[var(--border-strong)]"
          >
            <FileUp className="h-3.5 w-3.5 text-[var(--accent)]" />
            Importuj .GPX / .TCX / .FIT
          </button>
        </div>
      </div>
    );
  }

  const { viewW, viewH, baseZoom, tiles, svgPts, kmPins, basePxPerKm, minHr, maxHr, minEle, maxEle } = projection;
  const fullPathD = svgPts
    .map((p, i) => `${i === 0 ? 'M' : 'L'} ${p.x.toFixed(1)} ${p.y.toFixed(1)}`)
    .join(' ');

  const effectivePxPerKm = basePxPerKm * zoom;
  const candidateKm = [0.05, 0.1, 0.2, 0.5, 1, 2, 5, 10, 20];
  let scaleKm = 1;
  for (const c of candidateKm) {
    if (c * effectivePxPerKm >= 44 && c * effectivePxPerKm <= 125) {
      scaleKm = c;
      break;
    }
  }
  const scalePx = Math.min(130, Math.max(36, scaleKm * effectivePxPerKm));
  const scaleLabel = scaleKm < 1 ? `${Math.round(scaleKm * 1000)} m` : `${scaleKm} km`;

  // Sync hovered marker from either direct map pointer OR external inspectedKm (Chart / Splits)
  let resolvedIdx = localHoverIdx;
  if (resolvedIdx === null && inspectedKm !== null) {
    let bestD = Infinity;
    for (let i = 0; i < svgPts.length; i++) {
      const d = Math.abs(svgPts[i].km - inspectedKm);
      if (d < bestD) {
        bestD = d;
        resolvedIdx = i;
      }
    }
  }

  const hovered = resolvedIdx !== null ? svgPts[resolvedIdx] : null;
  const startPt = svgPts[0];
  const endPt = svgPts[svgPts.length - 1];
  const haloColor = '#ffffff';

  const handleInspectRoute = (clientX: number, clientY: number, rect: DOMRect) => {
    const rawX = ((clientX - rect.left) / Math.max(rect.width, 1)) * viewW;
    const rawY = ((clientY - rect.top) / Math.max(rect.height, 1)) * viewH;
    const cx = viewW / 2;
    const cy = viewH / 2;
    const mapX = (rawX - cx - pan.x) / zoom + cx;
    const mapY = (rawY - cy - pan.y) / zoom + cy;

    let best = 0;
    let bestD = Infinity;
    for (let i = 0; i < svgPts.length; i++) {
      const dx = svgPts[i].x - mapX;
      const dy = svgPts[i].y - mapY;
      const d = dx * dx + dy * dy;
      if (d < bestD) {
        bestD = d;
        best = i;
      }
    }
    setLocalHoverIdx(best);
    onInspectKm(svgPts[best]?.km ?? null);
  };

  return (
    <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--surface-muted)] p-4">
      <div className="mb-2.5 flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
          <MapIcon className="h-3.5 w-3.5 text-[var(--accent)]" />
          Mapa trasy GPS
        </div>

        <div className="flex flex-wrap items-center gap-1.5">
          {(hasHr || hasEle) && (
            <div className="inline-flex rounded-md border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-0.5 text-xs">
              <button
                type="button"
                onClick={() => setColorMode('solid')}
                className={`rounded px-2 py-0.5 font-semibold whitespace-nowrap ${
                  colorMode === 'solid'
                    ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                Trasa
              </button>
              {hasHr && (
                <button
                  type="button"
                  onClick={() => setColorMode('hr')}
                  className={`rounded px-2 py-0.5 font-semibold whitespace-nowrap ${
                    colorMode === 'hr'
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  Wg HR
                </button>
              )}
              {hasEle && (
                <button
                  type="button"
                  onClick={() => setColorMode('ele')}
                  className={`rounded px-2 py-0.5 font-semibold whitespace-nowrap ${
                    colorMode === 'ele'
                      ? 'bg-[var(--accent)] text-[var(--accent-contrast)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  Wg wys.
                </button>
              )}
            </div>
          )}

          <div className="inline-flex items-center rounded-md border border-[var(--border-subtle)] bg-[var(--surface-solid)] p-0.5">
            <button
              type="button"
              onClick={() => setZoom((z) => Math.max(1, Math.round((z - 0.5) * 10) / 10))}
              aria-label="Oddal trasę"
              className="rounded p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <Minus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => setZoom((z) => Math.min(4, Math.round((z + 0.5) * 10) / 10))}
              aria-label="Przybliż trasę"
              className="rounded p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <Plus className="h-3.5 w-3.5" />
            </button>
            <button
              type="button"
              onClick={() => {
                setZoom(1);
                setPan({ x: 0, y: 0 });
              }}
              aria-label="Dopasuj widok mapy"
              title="Resetuj powiększenie"
              className="rounded p-1 text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
            >
              <RotateCcw className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      <div className="relative overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--surface-solid)]">
        <div className="relative">
          <svg
            viewBox={`0 0 ${viewW} ${viewH}`}
            className="h-[290px] w-full cursor-crosshair touch-none select-none"
            onPointerDown={(e) => {
              if (zoom > 1) {
                dragRef.current = {
                  startX: e.clientX,
                  startY: e.clientY,
                  origX: pan.x,
                  origY: pan.y,
                };
              }
            }}
            onPointerMove={(e) => {
              if (dragRef.current) {
                const dx = e.clientX - dragRef.current.startX;
                const dy = e.clientY - dragRef.current.startY;
                setPan({ x: dragRef.current.origX + dx, y: dragRef.current.origY + dy });
                return;
              }
              handleInspectRoute(e.clientX, e.clientY, e.currentTarget.getBoundingClientRect());
            }}
            onPointerUp={() => {
              dragRef.current = null;
            }}
            onPointerLeave={() => {
              dragRef.current = null;
              setLocalHoverIdx(null);
              onInspectKm(null);
            }}
            role="img"
            aria-label="Mapa śladu GPS biegu"
          >
            <defs>
              <pattern id="routeFallbackGrid" width="32" height="32" patternUnits="userSpaceOnUse">
                <path d="M 32 0 L 0 0 0 32" fill="none" stroke="var(--border-subtle)" strokeWidth="0.7" />
              </pattern>
            </defs>
            <rect width={viewW} height={viewH} fill="#eef2f6" />
            <rect width={viewW} height={viewH} fill="url(#routeFallbackGrid)" />

            <g
              transform={`translate(${pan.x} ${pan.y}) translate(${viewW / 2} ${viewH / 2}) scale(${zoom}) translate(${
                -viewW / 2
              } ${-viewH / 2})`}
            >
              {tiles.map((t) => (
                <image
                  key={`osm_${baseZoom}_${t.tx}_${t.ty}`}
                  href={getOsmTileUrl(baseZoom, t.wrappedX, t.ty)}
                  x={t.x}
                  y={t.y}
                  width={t.size + 0.7}
                  height={t.size + 0.7}
                  preserveAspectRatio="none"
                />
              ))}

              <path
                d={fullPathD}
                fill="none"
                stroke={haloColor}
                strokeWidth={6.5 / Math.sqrt(zoom)}
                strokeLinecap="round"
                strokeLinejoin="round"
                opacity="0.92"
              />

              {colorMode === 'solid' ? (
                <path
                  d={fullPathD}
                  fill="none"
                  stroke="var(--accent)"
                  strokeWidth={3.6 / Math.sqrt(zoom)}
                  strokeLinecap="round"
                  strokeLinejoin="round"
                />
              ) : (
                svgPts.slice(1).map((pt, i) => {
                  const prev = svgPts[i];
                  let segColor = 'var(--accent)';
                  if (colorMode === 'hr') {
                    const val = pt.raw.hr ?? prev.raw.hr;
                    if (val !== undefined && val > 30) {
                      segColor = getZoneForHr(val, zones).color;
                    } else if (maxHr > minHr) {
                      segColor = interpolateHeatColor(0.5);
                    }
                  } else if (colorMode === 'ele') {
                    const val = pt.raw.ele ?? prev.raw.ele;
                    const ratio = val !== undefined && maxEle > minEle ? (val - minEle) / (maxEle - minEle) : 0.5;
                    segColor = interpolateHeatColor(ratio);
                  }
                  return (
                    <line
                      key={i}
                      x1={prev.x}
                      y1={prev.y}
                      x2={pt.x}
                      y2={pt.y}
                      stroke={segColor}
                      strokeWidth={3.6 / Math.sqrt(zoom)}
                      strokeLinecap="round"
                    />
                  );
                })
              )}

              {kmPins.map((pin) => (
                <g key={pin.km} transform={`translate(${pin.x} ${pin.y})`}>
                  <circle
                    r={7.5 / Math.sqrt(zoom)}
                    fill={haloColor}
                    stroke="var(--accent)"
                    strokeWidth={1.4 / Math.sqrt(zoom)}
                  />
                  <text
                    textAnchor="middle"
                    dy={2.8 / Math.sqrt(zoom)}
                    fontSize={7.5 / Math.sqrt(zoom)}
                    fontWeight="700"
                    fill="#0f172a"
                    fontFamily="var(--font-mono)"
                  >
                    {pin.km}
                  </text>
                </g>
              ))}

              <g transform={`translate(${endPt.x} ${endPt.y})`}>
                <circle r={8.5 / Math.sqrt(zoom)} fill="#dc2626" stroke="#ffffff" strokeWidth={1.6 / Math.sqrt(zoom)} />
                <text
                  textAnchor="middle"
                  dy={3 / Math.sqrt(zoom)}
                  fontSize={8 / Math.sqrt(zoom)}
                  fontWeight="700"
                  fill="#ffffff"
                  fontFamily="var(--font-sans)"
                >
                  M
                </text>
              </g>

              <g transform={`translate(${startPt.x} ${startPt.y})`}>
                <circle r={8.5 / Math.sqrt(zoom)} fill="#16a34a" stroke="#ffffff" strokeWidth={1.6 / Math.sqrt(zoom)} />
                <text
                  textAnchor="middle"
                  dy={3 / Math.sqrt(zoom)}
                  fontSize={8 / Math.sqrt(zoom)}
                  fontWeight="700"
                  fill="#ffffff"
                  fontFamily="var(--font-sans)"
                >
                  S
                </text>
              </g>

              {hovered && (
                <g>
                  <circle
                    cx={hovered.x}
                    cy={hovered.y}
                    r={9 / Math.sqrt(zoom)}
                    fill="var(--accent)"
                    fillOpacity="0.25"
                  />
                  <circle
                    cx={hovered.x}
                    cy={hovered.y}
                    r={5.8 / Math.sqrt(zoom)}
                    fill="var(--accent)"
                    stroke="#ffffff"
                    strokeWidth={2 / Math.sqrt(zoom)}
                  />
                </g>
              )}
            </g>
          </svg>

          <div className="pointer-events-none absolute bottom-2 left-2 rounded-md border border-[var(--border-subtle)] bg-[var(--surface-solid)]/88 px-2 py-1 backdrop-blur-xs">
            <div className="font-mono-num text-center text-xs font-semibold text-[var(--text-primary)]">
              {scaleLabel}
            </div>
            <div
              className="mt-0.5 h-1 border-x-2 border-b-2 border-[var(--text-primary)]"
              style={{ width: `${Math.round(scalePx)}px` }}
            />
          </div>

          <div className="pointer-events-none absolute top-2 right-2 flex h-7 w-7 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--surface-solid)]/88 font-mono-num text-xs font-bold text-[var(--text-primary)] backdrop-blur-xs">
            N
          </div>
          <div className="pointer-events-none absolute right-2 bottom-2 rounded bg-[var(--surface-solid)]/85 px-1.5 py-0.5 text-xs text-[var(--text-muted)] backdrop-blur-xs">
            © OpenStreetMap
          </div>
        </div>

        <div className="font-mono-num flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] bg-[var(--surface-muted)] px-3 py-1.5 text-xs text-[var(--text-secondary)]">
          {hovered ? (
            <span>
              Dystans: <strong className="text-[var(--text-primary)]">{hovered.km.toFixed(2)} km</strong>
              {hovered.raw.hr ? ` · HR: ${hovered.raw.hr} bpm` : ''}
              {hovered.raw.ele !== undefined ? ` · Wys.: ${Math.round(hovered.raw.ele)} m` : ''}
            </span>
          ) : (
            <span>
              Start ({startPt.raw.lat.toFixed(4)}°, {startPt.raw.lon.toFixed(4)}°) · S = Start · M = Meta
              {splits.length > 0 ? ' · Numery = km' : ''}
            </span>
          )}
          <span className="text-[var(--text-muted)]">
            {validPoints.length} pkt GPS {zoom > 1 ? `· ${zoom.toFixed(1)}×` : ''}
          </span>
        </div>
      </div>
    </div>
  );
}
