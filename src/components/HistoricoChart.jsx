import React, { useState, useEffect, useMemo, useRef } from 'react';
import {
  BarChart3,
  TrendingUp,
  TrendingDown,
  Minus,
  RefreshCw,
  RotateCcw,
  Layers,
  Maximize2,
  AlertCircle,
  Calendar,
  Activity,
  LayoutGrid,
  GitCompare,
  ArrowUpRight,
  ArrowDownRight,
  Eye,
  EyeOff,
  SlidersHorizontal
} from 'lucide-react';
import { fetchHistoricoBCV } from '../services/api';
import {
  getCurrencyMeta,
  formatRate,
  calculateSpread,
  formatShortDate
} from '../utils/formatters';
import { FlagIcon } from './FlagIcon';

const CURRENCY_ORDER = { USD: 1, EUR: 2, COP: 3, RUB: 4, CNY: 5, TRY: 6 };

const COMPRA_COLOR = '#28c76f';
const VENTA_COLOR = '#696cff';

const CURRENCY_PALETTE = {
  USD: '#28c76f',
  EUR: '#696cff',
  COP: '#ffab00',
  RUB: '#ff3e1d',
  CNY: '#e83e8c',
  TRY: '#03c3ec'
};

const getSeriesColor = (code, index = 0) => {
  const upper = (code || '').toUpperCase();
  if (CURRENCY_PALETTE[upper]) return CURRENCY_PALETTE[upper];
  const fallback = ['#696cff', '#28c76f', '#ffab00', '#ff3e1d', '#03c3ec', '#8592a3'];
  return fallback[index % fallback.length];
};

const parseNumeric = (val) => {
  if (val === null || val === undefined || val === '') return NaN;
  return parseFloat(String(val).replace(',', '.'));
};

const formatAxisTick = (val, currencyCode = '', isPercent = false) => {
  if (isPercent) {
    const sign = val > 0 ? '+' : '';
    return `${sign}${val.toFixed(1)}%`;
  }
  const abs = Math.abs(val);
  if (currencyCode.toUpperCase() === 'COP' || (abs > 0 && abs < 1)) {
    return val.toLocaleString('es-VE', { minimumFractionDigits: 4, maximumFractionDigits: 4 });
  }
  if (abs < 20) {
    return val.toLocaleString('es-VE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  }
  if (abs >= 1000) {
    return val.toLocaleString('es-VE', { minimumFractionDigits: 0, maximumFractionDigits: 1 });
  }
  return val.toLocaleString('es-VE', { minimumFractionDigits: 1, maximumFractionDigits: 1 });
};

const formatAxisDate = (isoDate) => {
  if (!isoDate) return '';
  const parts = isoDate.split('-');
  if (parts.length !== 3) return isoDate;
  return `${parts[2]}/${parts[1]}`;
};

const formatDelta = (delta, currencyCode) => {
  if (delta === null || delta === undefined || isNaN(delta)) return null;
  const abs = Math.abs(delta);
  const decimals = currencyCode?.toUpperCase() === 'COP' || abs < 0.05 ? 4 : 2;
  const sign = delta > 0 ? '+' : delta < 0 ? '-' : '';
  return `${sign}Bs. ${abs.toLocaleString('es-VE', {
    minimumFractionDigits: decimals,
    maximumFractionDigits: decimals
  })}`;
};

const formatPct = (pct) => {
  if (pct === null || pct === undefined || isNaN(pct)) return '0,00%';
  const sign = pct > 0 ? '+' : '';
  return `${sign}${pct.toFixed(2).replace('.', ',')}%`;
};

/**
 * Custom hook to observe container width for crisp 1:1 SVG rendering
 */
const useContainerWidth = (initialWidth = 720) => {
  const ref = useRef(null);
  const [width, setWidth] = useState(initialWidth);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const update = () => {
      const next = Math.floor(el.getBoundingClientRect().width);
      if (next > 0) setWidth(next);
    };

    update();
    if (typeof ResizeObserver !== 'undefined') {
      const ro = new ResizeObserver(update);
      ro.observe(el);
      return () => ro.disconnect();
    }
    window.addEventListener('resize', update);
    return () => window.removeEventListener('resize', update);
  }, []);

  return [ref, width];
};

/**
 * Single-currency interactive Bar / Line Chart for Compra & Venta
 */
const CurrencyHistoryCanvas = ({
  points = [],
  currencyCode = 'USD',
  chartType = 'bar', // 'bar' | 'line'
  showCompra = true,
  showVenta = true,
  yScaleMode = 'auto', // 'auto' | 'zero'
  height = 360,
  compact = false,
  idPrefix = 'main'
}) => {
  const [containerRef, containerWidth] = useContainerWidth(compact ? 420 : 820);
  const [hoveredIdx, setHoveredIdx] = useState(null);
  const [pinnedIdx, setPinnedIdx] = useState(null);

  useEffect(() => {
    setHoveredIdx(null);
    setPinnedIdx(null);
  }, [currencyCode, points.length, chartType]);

  const activeIdx = hoveredIdx !== null ? hoveredIdx : pinnedIdx;
  const activePoint = activeIdx !== null && points[activeIdx] ? points[activeIdx] : null;

  const padding = compact
    ? { top: 14, right: 12, bottom: 32, left: 56 }
    : { top: 20, right: 20, bottom: 42, left: 72 };

  const svgWidth = Math.max(containerWidth, 260);
  const plotW = Math.max(svgWidth - padding.left - padding.right, 100);
  const plotH = Math.max(height - padding.top - padding.bottom, 100);

  // Compute Y domain
  const { yMin, yMax, ticks } = useMemo(() => {
    const vals = [];
    points.forEach((p) => {
      if (showCompra && !isNaN(p.compra)) vals.push(p.compra);
      if (showVenta && !isNaN(p.venta)) vals.push(p.venta);
    });

    if (vals.length === 0) {
      return { yMin: 0, yMax: 100, ticks: [0, 25, 50, 75, 100] };
    }

    let minVal = Math.min(...vals);
    let maxVal = Math.max(...vals);

    if (yScaleMode === 'zero') {
      minVal = 0;
      maxVal = maxVal === 0 ? 1 : maxVal * 1.08;
    } else {
      const span = maxVal - minVal;
      if (span <= 0) {
        const pad = Math.max(maxVal * 0.05, 0.001);
        minVal = Math.max(0, minVal - pad);
        maxVal = maxVal + pad;
      } else {
        minVal = Math.max(0, minVal - span * 0.14);
        maxVal = maxVal + span * 0.1;
      }
    }

    const tickCount = compact ? 4 : 5;
    const step = (maxVal - minVal) / (tickCount - 1);
    const tickList = Array.from({ length: tickCount }, (_, i) => minVal + step * i);

    return { yMin: minVal, yMax: maxVal, ticks: tickList };
  }, [points, showCompra, showVenta, yScaleMode, compact]);

  const mapY = (val) => {
    const denom = yMax - yMin || 1;
    const ratio = (val - yMin) / denom;
    return padding.top + plotH - Math.max(0, Math.min(1, ratio)) * plotH;
  };

  const count = points.length;
  const slotW = count > 0 ? plotW / count : plotW;

  // Determine how many X labels to show so they never overlap
  const minLabelPx = compact ? 52 : 58;
  const maxLabels = Math.max(2, Math.floor(plotW / minLabelPx));
  const labelStep = Math.max(1, Math.ceil(count / maxLabels));

  // Bar geometry
  const activeSeriesCount = (showCompra ? 1 : 0) + (showVenta ? 1 : 0);
  const groupW = Math.min(Math.max(slotW * 0.72, 3), compact ? 28 : 44);
  const barGap = activeSeriesCount === 2 ? Math.min(Math.max(groupW * 0.12, 1), 4) : 0;
  const singleBarW = activeSeriesCount > 0
    ? Math.max((groupW - barGap) / activeSeriesCount, 1.5)
    : 0;

  // Line paths
  const compraPath = useMemo(() => {
    if (chartType !== 'line' || !showCompra || count === 0) return '';
    return points
      .map((p, i) => {
        const x = padding.left + i * slotW + slotW / 2;
        const y = mapY(p.compra);
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`;
      })
      .join(' ');
  }, [chartType, showCompra, points, slotW, yMin, yMax, plotH, padding.left, padding.top]);

  const ventaPath = useMemo(() => {
    if (chartType !== 'line' || !showVenta || count === 0) return '';
    return points
      .map((p, i) => {
        const x = padding.left + i * slotW + slotW / 2;
        const y = mapY(p.venta);
        return `${i === 0 ? 'M' : 'L'} ${x.toFixed(2)} ${y.toFixed(2)}`;
      })
      .join(' ');
  }, [chartType, showVenta, points, slotW, yMin, yMax, plotH, padding.left, padding.top]);

  const buildAreaPath = (linePath) => {
    if (!linePath || count === 0) return '';
    const firstX = (padding.left + slotW / 2).toFixed(2);
    const lastX = (padding.left + (count - 1) * slotW + slotW / 2).toFixed(2);
    const baseY = (padding.top + plotH).toFixed(2);
    return `${linePath} L ${lastX} ${baseY} L ${firstX} ${baseY} Z`;
  };

  if (count === 0) {
    return (
      <div className="chart-empty-state" style={{ height }}>
        <BarChart3 size={30} style={{ opacity: 0.45 }} />
        <span>No hay datos históricos disponibles para los filtros seleccionados.</span>
      </div>
    );
  }

  // Tooltip positioning
  let tooltipLeft = 0;
  let tooltipAlignRight = false;
  if (activeIdx !== null) {
    const cx = padding.left + activeIdx * slotW + slotW / 2;
    tooltipAlignRight = cx > svgWidth * 0.58;
    tooltipLeft = cx;
  }

  const compraGradId = `compraGrad-${idPrefix}-${currencyCode}`;
  const ventaGradId = `ventaGrad-${idPrefix}-${currencyCode}`;
  const compraAreaId = `compraArea-${idPrefix}-${currencyCode}`;
  const ventaAreaId = `ventaArea-${idPrefix}-${currencyCode}`;

  return (
    <div
      ref={containerRef}
      className="chart-canvas-wrapper"
      style={{ position: 'relative', width: '100%', userSelect: 'none' }}
      onMouseLeave={() => setHoveredIdx(null)}
    >
      <svg
        width={svgWidth}
        height={height}
        viewBox={`0 0 ${svgWidth} ${height}`}
        style={{ display: 'block', overflow: 'visible' }}
        role="img"
        aria-label={`Gráfico histórico de compra y venta para ${currencyCode}`}
      >
        <defs>
          <linearGradient id={compraGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={COMPRA_COLOR} stopOpacity="0.95" />
            <stop offset="100%" stopColor={COMPRA_COLOR} stopOpacity="0.62" />
          </linearGradient>
          <linearGradient id={ventaGradId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={VENTA_COLOR} stopOpacity="0.98" />
            <stop offset="100%" stopColor={VENTA_COLOR} stopOpacity="0.68" />
          </linearGradient>
          <linearGradient id={compraAreaId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={COMPRA_COLOR} stopOpacity="0.28" />
            <stop offset="100%" stopColor={COMPRA_COLOR} stopOpacity="0.02" />
          </linearGradient>
          <linearGradient id={ventaAreaId} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={VENTA_COLOR} stopOpacity="0.24" />
            <stop offset="100%" stopColor={VENTA_COLOR} stopOpacity="0.02" />
          </linearGradient>
        </defs>

        {/* Horizontal Gridlines & Y-Axis Labels */}
        {ticks.map((t, idx) => {
          const y = mapY(t);
          return (
            <g key={idx}>
              <line
                x1={padding.left}
                x2={padding.left + plotW}
                y1={y}
                y2={y}
                stroke="var(--bs-border-color)"
                strokeOpacity={idx === 0 ? 0.85 : 0.45}
                strokeDasharray={idx === 0 ? undefined : '4 4'}
              />
              <text
                x={padding.left - 8}
                y={y + 4}
                textAnchor="end"
                fontSize={compact ? '10' : '11'}
                fontWeight="600"
                fill="var(--bs-body-color)"
                opacity="0.85"
              >
                {formatAxisTick(t, currencyCode, false)}
              </text>
            </g>
          );
        })}

        {/* Active hover highlight column */}
        {activeIdx !== null && (
          <rect
            x={padding.left + activeIdx * slotW}
            y={padding.top}
            width={slotW}
            height={plotH}
            fill="var(--bs-primary)"
            fillOpacity="0.08"
            rx="4"
          />
        )}

        {/* BAR / COLUMN MODE */}
        {chartType === 'bar' &&
          points.map((p, i) => {
            const slotCenterX = padding.left + i * slotW + slotW / 2;
            const startX = slotCenterX - groupW / 2;
            const baseY = padding.top + plotH;
            const isActive = activeIdx === i;
            const dimOthers = activeIdx !== null && !isActive;

            const compraY = mapY(p.compra);
            const compraH = Math.max(baseY - compraY, 2);
            const ventaY = mapY(p.venta);
            const ventaH = Math.max(baseY - ventaY, 2);

            const radius = Math.min(singleBarW / 2, 3.5);

            return (
              <g
                key={p.fecha_valor}
                style={{
                  transition: 'opacity 0.15s ease',
                  opacity: dimOthers ? 0.52 : 1
                }}
              >
                {showCompra && (
                  <rect
                    x={startX}
                    y={baseY - compraH}
                    width={singleBarW}
                    height={compraH}
                    rx={radius}
                    fill={`url(#${compraGradId})`}
                    stroke={isActive ? COMPRA_COLOR : 'none'}
                    strokeWidth={isActive ? 1.2 : 0}
                  />
                )}
                {showVenta && (
                  <rect
                    x={showCompra ? startX + singleBarW + barGap : startX}
                    y={baseY - ventaH}
                    width={singleBarW}
                    height={ventaH}
                    rx={radius}
                    fill={`url(#${ventaGradId})`}
                    stroke={isActive ? VENTA_COLOR : 'none'}
                    strokeWidth={isActive ? 1.2 : 0}
                  />
                )}
              </g>
            );
          })}

        {/* LINE / AREA MODE */}
        {chartType === 'line' && (
          <g>
            {showVenta && ventaPath && (
              <>
                <path d={buildAreaPath(ventaPath)} fill={`url(#${ventaAreaId})`} />
                <path
                  d={ventaPath}
                  fill="none"
                  stroke={VENTA_COLOR}
                  strokeWidth={compact ? 2.2 : 2.6}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </>
            )}
            {showCompra && compraPath && (
              <>
                <path d={buildAreaPath(compraPath)} fill={`url(#${compraAreaId})`} />
                <path
                  d={compraPath}
                  fill="none"
                  stroke={COMPRA_COLOR}
                  strokeWidth={compact ? 2.2 : 2.6}
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
              </>
            )}

            {/* Vertical guide + active dots */}
            {activeIdx !== null && activePoint && (
              <g>
                <line
                  x1={padding.left + activeIdx * slotW + slotW / 2}
                  x2={padding.left + activeIdx * slotW + slotW / 2}
                  y1={padding.top}
                  y2={padding.top + plotH}
                  stroke="var(--bs-primary)"
                  strokeWidth="1.2"
                  strokeDasharray="3 3"
                />
                {showCompra && (
                  <circle
                    cx={padding.left + activeIdx * slotW + slotW / 2}
                    cy={mapY(activePoint.compra)}
                    r={compact ? 4 : 5}
                    fill={COMPRA_COLOR}
                    stroke="var(--bs-card-bg)"
                    strokeWidth="2"
                  />
                )}
                {showVenta && (
                  <circle
                    cx={padding.left + activeIdx * slotW + slotW / 2}
                    cy={mapY(activePoint.venta)}
                    r={compact ? 4 : 5}
                    fill={VENTA_COLOR}
                    stroke="var(--bs-card-bg)"
                    strokeWidth="2"
                  />
                )}
              </g>
            )}
          </g>
        )}

        {/* X-Axis Labels */}
        {points.map((p, i) => {
          const isLast = i === count - 1;
          const showLabel = i % labelStep === 0 || (isLast && count - 1 - Math.floor((count - 1) / labelStep) * labelStep > labelStep * 0.45);
          if (!showLabel) return null;
          const x = padding.left + i * slotW + slotW / 2;
          return (
            <text
              key={`lbl-${p.fecha_valor}`}
              x={x}
              y={padding.top + plotH + (compact ? 18 : 22)}
              textAnchor="middle"
              fontSize={compact ? '10' : '11'}
              fontWeight={activeIdx === i ? '800' : '600'}
              fill={activeIdx === i ? 'var(--bs-primary)' : 'var(--bs-body-color)'}
              opacity={activeIdx === i ? 1 : 0.8}
            >
              {formatAxisDate(p.fecha_valor)}
            </text>
          );
        })}

        {/* Invisible Interactive Hit Targets per Date Column */}
        {points.map((p, i) => (
          <rect
            key={`hit-${p.fecha_valor}`}
            x={padding.left + i * slotW}
            y={padding.top}
            width={Math.max(slotW, 2)}
            height={plotH}
            fill="transparent"
            style={{ cursor: 'pointer' }}
            onMouseEnter={() => setHoveredIdx(i)}
            onClick={() => setPinnedIdx((prev) => (prev === i ? null : i))}
          />
        ))}
      </svg>

      {/* Floating Interactive Tooltip */}
      {activePoint && (
        <div
          className="chart-tooltip-card"
          style={{
            position: 'absolute',
            top: compact ? '6px' : '12px',
            left: tooltipAlignRight ? undefined : `${Math.max(4, Math.min(tooltipLeft + 14, svgWidth - 230))}px`,
            right: tooltipAlignRight ? `${Math.max(4, Math.min(svgWidth - tooltipLeft + 14, svgWidth - 230))}px` : undefined,
            pointerEvents: 'none',
            zIndex: 30
          }}
        >
          <div className="chart-tooltip-header">
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
              <FlagIcon code={currencyCode} size={18} />
              <strong>{currencyCode}</strong>
              {pinnedIdx === activeIdx && (
                <span className="badge bg-label-primary" style={{ fontSize: '0.6rem', padding: '0.15rem 0.35rem' }}>
                  Fijado
                </span>
              )}
            </div>
            <span style={{ fontSize: '0.72rem', color: 'var(--bs-primary)', fontWeight: 700 }}>
              Valor: {formatShortDate(activePoint.fecha_valor)}
            </span>
          </div>

          {activePoint.fecha_operacion && (
            <div style={{ fontSize: '0.68rem', color: '#a1acb8', marginBottom: '0.45rem' }}>
              Fecha Operación: <strong style={{ color: 'var(--bs-body-color)' }}>{formatShortDate(activePoint.fecha_operacion)}</strong>
            </div>
          )}

          <div className="chart-tooltip-rows">
            {showCompra && (
              <div className="chart-tooltip-row">
                <span className="chart-tooltip-label">
                  <span className="chart-dot" style={{ backgroundColor: COMPRA_COLOR }} />
                  Compra
                </span>
                <div style={{ textAlign: 'right' }}>
                  <div className="chart-tooltip-val">
                    Bs. {formatRate(activePoint.compra, currencyCode)}
                  </div>
                  {activePoint.deltaCompra !== null && (
                    <div
                      className="chart-tooltip-delta"
                      style={{
                        color:
                          activePoint.deltaCompra > 0
                            ? 'var(--bs-success-dark)'
                            : activePoint.deltaCompra < 0
                            ? 'var(--bs-danger)'
                            : '#a1acb8'
                      }}
                    >
                      {activePoint.deltaCompra > 0 ? '▲' : activePoint.deltaCompra < 0 ? '▼' : '•'}{' '}
                      {formatDelta(activePoint.deltaCompra, currencyCode)} ({formatPct(activePoint.deltaCompraPct)})
                    </div>
                  )}
                </div>
              </div>
            )}

            {showVenta && (
              <div className="chart-tooltip-row">
                <span className="chart-tooltip-label">
                  <span className="chart-dot" style={{ backgroundColor: VENTA_COLOR }} />
                  Venta
                </span>
                <div style={{ textAlign: 'right' }}>
                  <div className="chart-tooltip-val">
                    Bs. {formatRate(activePoint.venta, currencyCode)}
                  </div>
                  {activePoint.deltaVenta !== null && (
                    <div
                      className="chart-tooltip-delta"
                      style={{
                        color:
                          activePoint.deltaVenta > 0
                            ? 'var(--bs-success-dark)'
                            : activePoint.deltaVenta < 0
                            ? 'var(--bs-danger)'
                            : '#a1acb8'
                      }}
                    >
                      {activePoint.deltaVenta > 0 ? '▲' : activePoint.deltaVenta < 0 ? '▼' : '•'}{' '}
                      {formatDelta(activePoint.deltaVenta, currencyCode)} ({formatPct(activePoint.deltaVentaPct)})
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>

          {showCompra && showVenta && (
            <div className="chart-tooltip-footer">
              <span>Spread:</span>
              <strong>
                {calculateSpread(activePoint.compra, activePoint.venta).formatted}
              </strong>
            </div>
          )}
        </div>
      )}
    </div>
  );
};

/**
 * Multi-currency unified interactive comparative chart (Grouped Columns or Lines)
 * Supports % variation (base 0% for apples-to-apples comparison) OR absolute Bs. (linear / log)
 */
const MultiCurrencyComparativeCanvas = ({
  dates = [],
  seriesByCurrency = {},
  activeCurrencies = [],
  rateField = 'venta', // 'venta' | 'compra'
  compareMode = 'pct', // 'pct' | 'abs' | 'log'
  chartType = 'bar', // 'bar' | 'line'
  height = 400
}) => {
  const [containerRef, containerWidth] = useContainerWidth(860);
  const [hoveredIdx, setHoveredIdx] = useState(null);

  const padding = { top: 22, right: 20, bottom: 44, left: 74 };
  const svgWidth = Math.max(containerWidth, 280);
  const plotW = Math.max(svgWidth - padding.left - padding.right, 100);
  const plotH = Math.max(height - padding.top - padding.bottom, 120);

  // Build aligned matrix: for each date, value per active currency
  const { alignedRows, yMin, yMax, ticks, zeroY } = useMemo(() => {
    const baselines = {};
    activeCurrencies.forEach((code) => {
      const map = seriesByCurrency[code] || {};
      for (const d of dates) {
        const pt = map[d];
        if (pt && !isNaN(pt[rateField]) && pt[rateField] > 0) {
          baselines[code] = pt[rateField];
          break;
        }
      }
    });

    const vals = [];
    const rows = dates.map((d) => {
      const entries = {};
      activeCurrencies.forEach((code) => {
        const pt = seriesByCurrency[code]?.[d];
        if (!pt || isNaN(pt[rateField])) return;
        const raw = pt[rateField];
        const base = baselines[code] || raw;
        const pct = base > 0 ? ((raw - base) / base) * 100 : 0;

        let plotted = raw;
        if (compareMode === 'pct') {
          plotted = pct;
        } else if (compareMode === 'log') {
          plotted = Math.log10(Math.max(raw, 0.01));
        }

        entries[code] = {
          raw,
          compra: pt.compra,
          venta: pt.venta,
          fecha_valor: pt.fecha_valor,
          pct,
          plotted
        };
        vals.push(plotted);
      });
      return { date: d, entries };
    });

    if (vals.length === 0) {
      return { alignedRows: [], yMin: 0, yMax: 10, ticks: [0, 5, 10], zeroY: padding.top + plotH };
    }

    let minVal = Math.min(...vals);
    let maxVal = Math.max(...vals);

    if (compareMode === 'pct') {
      minVal = Math.min(0, minVal);
      maxVal = Math.max(0, maxVal);
      const span = maxVal - minVal || 1;
      minVal -= span * 0.1;
      maxVal += span * 0.12;
    } else if (compareMode === 'abs') {
      minVal = 0;
      maxVal = maxVal === 0 ? 1 : maxVal * 1.1;
    } else {
      // log10
      const span = maxVal - minVal || 1;
      minVal = Math.floor((minVal - span * 0.08) * 10) / 10;
      maxVal = Math.ceil((maxVal + span * 0.08) * 10) / 10;
    }

    const tickCount = 5;
    const step = (maxVal - minVal) / (tickCount - 1);
    const tickList = Array.from({ length: tickCount }, (_, i) => minVal + step * i);
    const zRatio = (0 - minVal) / (maxVal - minVal || 1);
    const zY = padding.top + plotH - Math.max(0, Math.min(1, zRatio)) * plotH;

    return { alignedRows: rows, yMin: minVal, yMax: maxVal, ticks: tickList, zeroY: zY };
  }, [dates, seriesByCurrency, activeCurrencies, rateField, compareMode, plotH, padding.top]);

  const mapY = (val) => {
    const denom = yMax - yMin || 1;
    const ratio = (val - yMin) / denom;
    return padding.top + plotH - Math.max(0, Math.min(1, ratio)) * plotH;
  };

  const count = alignedRows.length;
  const slotW = count > 0 ? plotW / count : plotW;
  const maxLabels = Math.max(2, Math.floor(plotW / 58));
  const labelStep = Math.max(1, Math.ceil(count / maxLabels));

  const nCur = Math.max(activeCurrencies.length, 1);
  const groupW = Math.min(Math.max(slotW * 0.78, 4), 56);
  const barGap = nCur > 1 ? Math.min(Math.max(groupW * 0.06, 1), 3) : 0;
  const singleBarW = Math.max((groupW - barGap * (nCur - 1)) / nCur, 1.5);

  const activeRow = hoveredIdx !== null ? alignedRows[hoveredIdx] : null;
  let tooltipLeft = 0;
  let tooltipAlignRight = false;
  if (hoveredIdx !== null) {
    const cx = padding.left + hoveredIdx * slotW + slotW / 2;
    tooltipAlignRight = cx > svgWidth * 0.56;
    tooltipLeft = cx;
  }

  if (count === 0 || activeCurrencies.length === 0) {
    return (
      <div className="chart-empty-state" style={{ height }}>
        <GitCompare size={30} style={{ opacity: 0.45 }} />
        <span>Seleccione al menos una moneda para mostrar la comparativa.</span>
      </div>
    );
  }

  return (
    <div
      ref={containerRef}
      className="chart-canvas-wrapper"
      style={{ position: 'relative', width: '100%', userSelect: 'none' }}
      onMouseLeave={() => setHoveredIdx(null)}
    >
      <svg
        width={svgWidth}
        height={height}
        viewBox={`0 0 ${svgWidth} ${height}`}
        style={{ display: 'block', overflow: 'visible' }}
        role="img"
        aria-label="Gráfico comparativo de monedas BCV"
      >
        {/* Gridlines & Y Labels */}
        {ticks.map((t, idx) => {
          const y = mapY(t);
          const displayLabel =
            compareMode === 'pct'
              ? formatAxisTick(t, '', true)
              : compareMode === 'log'
              ? formatAxisTick(Math.pow(10, t), '', false)
              : formatAxisTick(t, '', false);

          return (
            <g key={idx}>
              <line
                x1={padding.left}
                x2={padding.left + plotW}
                y1={y}
                y2={y}
                stroke="var(--bs-border-color)"
                strokeOpacity={idx === 0 ? 0.85 : 0.45}
                strokeDasharray={idx === 0 ? undefined : '4 4'}
              />
              <text
                x={padding.left - 8}
                y={y + 4}
                textAnchor="end"
                fontSize="11"
                fontWeight="600"
                fill="var(--bs-body-color)"
                opacity="0.85"
              >
                {displayLabel}
              </text>
            </g>
          );
        })}

        {/* Zero baseline in % mode */}
        {compareMode === 'pct' && (
          <line
            x1={padding.left}
            x2={padding.left + plotW}
            y1={zeroY}
            y2={zeroY}
            stroke="var(--bs-heading-color)"
            strokeOpacity="0.45"
            strokeWidth="1.2"
          />
        )}

        {/* Active hover column */}
        {hoveredIdx !== null && (
          <rect
            x={padding.left + hoveredIdx * slotW}
            y={padding.top}
            width={slotW}
            height={plotH}
            fill="var(--bs-primary)"
            fillOpacity="0.08"
            rx="4"
          />
        )}

        {/* Grouped Bars */}
        {chartType === 'bar' &&
          alignedRows.map((row, i) => {
            const cx = padding.left + i * slotW + slotW / 2;
            const startX = cx - groupW / 2;
            const baselineY = compareMode === 'pct' ? zeroY : padding.top + plotH;
            const dimOthers = hoveredIdx !== null && hoveredIdx !== i;

            return (
              <g key={row.date} style={{ opacity: dimOthers ? 0.5 : 1, transition: 'opacity 0.15s ease' }}>
                {activeCurrencies.map((code, cIdx) => {
                  const item = row.entries[code];
                  if (!item) return null;
                  const yVal = mapY(item.plotted);
                  const topY = Math.min(yVal, baselineY);
                  const barH = Math.max(Math.abs(baselineY - yVal), 2);
                  const color = getSeriesColor(code, cIdx);
                  const x = startX + cIdx * (singleBarW + barGap);

                  return (
                    <rect
                      key={code}
                      x={x}
                      y={topY}
                      width={singleBarW}
                      height={barH}
                      rx={Math.min(singleBarW / 2, 3)}
                      fill={color}
                      fillOpacity={hoveredIdx === i ? 1 : 0.85}
                    />
                  );
                })}
              </g>
            );
          })}

        {/* Multi-line mode */}
        {chartType === 'line' &&
          activeCurrencies.map((code, cIdx) => {
            const color = getSeriesColor(code, cIdx);
            let started = false;
            const dAttr = alignedRows
              .map((row, i) => {
                const item = row.entries[code];
                if (!item) return '';
                const x = padding.left + i * slotW + slotW / 2;
                const y = mapY(item.plotted);
                const cmd = started ? 'L' : 'M';
                started = true;
                return `${cmd} ${x.toFixed(2)} ${y.toFixed(2)}`;
              })
              .filter(Boolean)
              .join(' ');

            if (!dAttr) return null;

            return (
              <g key={code}>
                <path
                  d={dAttr}
                  fill="none"
                  stroke={color}
                  strokeWidth="2.5"
                  strokeLinejoin="round"
                  strokeLinecap="round"
                />
                {hoveredIdx !== null && alignedRows[hoveredIdx]?.entries[code] && (
                  <circle
                    cx={padding.left + hoveredIdx * slotW + slotW / 2}
                    cy={mapY(alignedRows[hoveredIdx].entries[code].plotted)}
                    r="4.5"
                    fill={color}
                    stroke="var(--bs-card-bg)"
                    strokeWidth="2"
                  />
                )}
              </g>
            );
          })}

        {/* X Labels */}
        {alignedRows.map((row, i) => {
          const isLast = i === count - 1;
          const showLabel = i % labelStep === 0 || (isLast && count - 1 - Math.floor((count - 1) / labelStep) * labelStep > labelStep * 0.45);
          if (!showLabel) return null;
          return (
            <text
              key={`xl-${row.date}`}
              x={padding.left + i * slotW + slotW / 2}
              y={padding.top + plotH + 22}
              textAnchor="middle"
              fontSize="11"
              fontWeight={hoveredIdx === i ? '800' : '600'}
              fill={hoveredIdx === i ? 'var(--bs-primary)' : 'var(--bs-body-color)'}
              opacity={hoveredIdx === i ? 1 : 0.8}
            >
              {formatAxisDate(row.date)}
            </text>
          );
        })}

        {/* Hover Hit Areas */}
        {alignedRows.map((row, i) => (
          <rect
            key={`mhit-${row.date}`}
            x={padding.left + i * slotW}
            y={padding.top}
            width={Math.max(slotW, 2)}
            height={plotH}
            fill="transparent"
            style={{ cursor: 'pointer' }}
            onMouseEnter={() => setHoveredIdx(i)}
          />
        ))}
      </svg>

      {/* Multi-currency Tooltip */}
      {activeRow && (
        <div
          className="chart-tooltip-card"
          style={{
            position: 'absolute',
            top: '12px',
            left: tooltipAlignRight ? undefined : `${Math.max(4, Math.min(tooltipLeft + 14, svgWidth - 265))}px`,
            right: tooltipAlignRight ? `${Math.max(4, Math.min(svgWidth - tooltipLeft + 14, svgWidth - 265))}px` : undefined,
            minWidth: '245px',
            pointerEvents: 'none',
            zIndex: 30
          }}
        >
          <div className="chart-tooltip-header">
            <strong>Valor: {formatShortDate(activeRow.date)}</strong>
            <span className="badge bg-label-primary" style={{ fontSize: '0.65rem', padding: '0.18rem 0.45rem' }}>
              {rateField === 'venta' ? 'Tasa Venta' : 'Tasa Compra'}
            </span>
          </div>

          <div className="chart-tooltip-rows">
            {activeCurrencies.map((code, cIdx) => {
              const entry = activeRow.entries[code];
              if (!entry) return null;
              const color = getSeriesColor(code, cIdx);
              return (
                <div key={code} className="chart-tooltip-row">
                  <span className="chart-tooltip-label">
                    <span className="chart-dot" style={{ backgroundColor: color }} />
                    <FlagIcon code={code} size={16} />
                    <strong>{code}</strong>
                  </span>
                  <div style={{ textAlign: 'right' }}>
                    <div className="chart-tooltip-val">
                      Bs. {formatRate(entry.raw, code)}
                    </div>
                    <div
                      className="chart-tooltip-delta"
                      style={{
                        color:
                          entry.pct > 0
                            ? 'var(--bs-success-dark)'
                            : entry.pct < 0
                            ? 'var(--bs-danger)'
                            : '#a1acb8'
                      }}
                    >
                      {entry.pct > 0 ? '▲' : entry.pct < 0 ? '▼' : '•'} {formatPct(entry.pct)} vs inicio
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
};

export const HistoricoChart = () => {
  const [rawData, setRawData] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  // Interactive Controls State
  const [selectedMoneda, setSelectedMoneda] = useState('TODAS'); // 'TODAS' | 'USD' | 'EUR' | ...
  const [allViewMode, setAllViewMode] = useState('grid'); // 'grid' | 'compare'
  const [chartType, setChartType] = useState('bar'); // 'bar' | 'line'
  const [rangeLimit, setRangeLimit] = useState('30'); // '7' | '15' | '30' | '60' | 'ALL'
  const [fechaDesde, setFechaDesde] = useState('');
  const [fechaHasta, setFechaHasta] = useState('');
  const [showCompra, setShowCompra] = useState(true);
  const [showVenta, setShowVenta] = useState(true);
  const [yScaleMode, setYScaleMode] = useState('auto'); // 'auto' | 'zero'

  // Unified comparative mode options
  const [compareRateField, setCompareRateField] = useState('venta'); // 'venta' | 'compra'
  const [compareScale, setCompareScale] = useState('pct'); // 'pct' | 'log' | 'abs'
  const [visibleCompareCurrencies, setVisibleCompareCurrencies] = useState({});

  const loadHistorico = async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetchHistoricoBCV({});
      if (res.success && Array.isArray(res.data)) {
        setRawData(res.data);
      } else {
        setError(res.error || 'No se pudieron obtener los datos históricos del servidor.');
      }
    } catch (err) {
      setError(err.message || 'Error al consultar históricos.');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadHistorico();
  }, []);

  // Deduplicate by (moneda, fecha_valor) keeping latest id/create_at, sort chronologically
  const { availableCurrencies, fullSeriesByCurrency, countryByCurrency } = useMemo(() => {
    const dedupMap = new Map();
    const countries = {};

    rawData.forEach((row) => {
      const code = (row.moneda || '').toUpperCase().trim();
      const opDate = row.fecha_operacion ? String(row.fecha_operacion).split('T')[0] : '';
      const valDate = row.fecha_valor ? String(row.fecha_valor).split('T')[0] : opDate;
      if (!code || !valDate) return;

      const compra = parseNumeric(row.compra);
      const venta = parseNumeric(row.venta);
      if (isNaN(compra) || isNaN(venta)) return;

      if (row.codigo_pais || row.pais) {
        countries[code] = row.codigo_pais || row.pais;
      }

      const key = `${code}__${valDate}`;
      const prev = dedupMap.get(key);
      const rowId = parseInt(row.id || '0', 10);
      const prevId = prev ? parseInt(prev.id || '0', 10) : -1;

      if (!prev || rowId >= prevId) {
        dedupMap.set(key, {
          id: row.id,
          moneda: code,
          codigo_pais: row.codigo_pais || row.pais || getCurrencyMeta(code).name,
          compra,
          venta,
          fecha_operacion: opDate,
          fecha_valor: valDate,
          create_at: row.create_at || ''
        });
      }
    });

    const grouped = {};
    dedupMap.forEach((item) => {
      if (!grouped[item.moneda]) grouped[item.moneda] = [];
      grouped[item.moneda].push(item);
    });

    // Sort chronologically by fecha_valor and compute day-over-day deltas
    Object.keys(grouped).forEach((code) => {
      grouped[code].sort((a, b) => a.fecha_valor.localeCompare(b.fecha_valor));
      grouped[code] = grouped[code].map((pt, idx, arr) => {
        if (idx === 0) {
          return {
            ...pt,
            deltaCompra: null,
            deltaCompraPct: null,
            deltaVenta: null,
            deltaVentaPct: null
          };
        }
        const prev = arr[idx - 1];
        const deltaCompra = pt.compra - prev.compra;
        const deltaVenta = pt.venta - prev.venta;
        return {
          ...pt,
          deltaCompra,
          deltaCompraPct: prev.compra > 0 ? (deltaCompra / prev.compra) * 100 : 0,
          deltaVenta,
          deltaVentaPct: prev.venta > 0 ? (deltaVenta / prev.venta) * 100 : 0
        };
      });
    });

    const currencies = Object.keys(grouped).sort((a, b) => {
      const pA = CURRENCY_ORDER[a] || 99;
      const pB = CURRENCY_ORDER[b] || 99;
      if (pA !== pB) return pA - pB;
      return a.localeCompare(b);
    });

    return {
      availableCurrencies: currencies,
      fullSeriesByCurrency: grouped,
      countryByCurrency: countries
    };
  }, [rawData]);

  // Initialize visible compare currencies whenever availableCurrencies changes
  useEffect(() => {
    if (availableCurrencies.length > 0) {
      setVisibleCompareCurrencies((prev) => {
        const next = { ...prev };
        availableCurrencies.forEach((c) => {
          if (next[c] === undefined) next[c] = true;
        });
        return next;
      });
    }
  }, [availableCurrencies]);

  // Filter series by date range / quick period limit
  const filteredSeriesByCurrency = useMemo(() => {
    const out = {};
    const hasCustomDates = Boolean(fechaDesde || fechaHasta);
    const maxPoints = rangeLimit === 'ALL' ? Infinity : parseInt(rangeLimit, 10);

    availableCurrencies.forEach((code) => {
      let arr = fullSeriesByCurrency[code] || [];
      if (fechaDesde) {
        arr = arr.filter((p) => p.fecha_valor >= fechaDesde);
      }
      if (fechaHasta) {
        arr = arr.filter((p) => p.fecha_valor <= fechaHasta);
      }
      if (!hasCustomDates && maxPoints !== Infinity && arr.length > maxPoints) {
        arr = arr.slice(arr.length - maxPoints);
      }
      out[code] = arr;
    });

    return out;
  }, [availableCurrencies, fullSeriesByCurrency, fechaDesde, fechaHasta, rangeLimit]);

  // Build aligned dates & lookup map for comparative multi-currency view
  const { comparativeDates, comparativeLookup } = useMemo(() => {
    const dateSet = new Set();
    const lookup = {};

    availableCurrencies.forEach((code) => {
      const arr = filteredSeriesByCurrency[code] || [];
      lookup[code] = {};
      arr.forEach((p) => {
        dateSet.add(p.fecha_valor);
        lookup[code][p.fecha_valor] = p;
      });
    });

    const sortedDates = Array.from(dateSet).sort((a, b) => a.localeCompare(b));
    return { comparativeDates: sortedDates, comparativeLookup: lookup };
  }, [availableCurrencies, filteredSeriesByCurrency]);

  // Helper to calculate summary stats for a currency series
  const computeStats = (series) => {
    if (!series || series.length === 0) return null;
    const first = series[0];
    const last = series[series.length - 1];

    let maxVenta = -Infinity;
    let maxVentaDate = '';
    let minCompra = Infinity;
    let minCompraDate = '';

    series.forEach((p) => {
      if (p.venta > maxVenta) {
        maxVenta = p.venta;
        maxVentaDate = p.fecha_valor;
      }
      if (p.compra < minCompra) {
        minCompra = p.compra;
        minCompraDate = p.fecha_valor;
      }
    });

    const diffVenta = last.venta - first.venta;
    const pctVenta = first.venta > 0 ? (diffVenta / first.venta) * 100 : 0;
    const diffCompra = last.compra - first.compra;
    const pctCompra = first.compra > 0 ? (diffCompra / first.compra) * 100 : 0;

    return {
      first,
      last,
      maxVenta,
      maxVentaDate,
      minCompra,
      minCompraDate,
      diffVenta,
      pctVenta,
      diffCompra,
      pctCompra,
      count: series.length
    };
  };

  const selectedSeries =
    selectedMoneda !== 'TODAS' ? filteredSeriesByCurrency[selectedMoneda] || [] : [];
  const selectedStats = useMemo(() => computeStats(selectedSeries), [selectedSeries]);

  const activeCompareList = availableCurrencies.filter((c) => visibleCompareCurrencies[c] !== false);

  const handleToggleCompra = () => {
    if (showCompra && !showVenta) return; // keep at least one active
    setShowCompra((prev) => !prev);
  };

  const handleToggleVenta = () => {
    if (showVenta && !showCompra) return; // keep at least one active
    setShowVenta((prev) => !prev);
  };

  const handleResetFilters = () => {
    setRangeLimit('30');
    setFechaDesde('');
    setFechaHasta('');
    setShowCompra(true);
    setShowVenta(true);
    setYScaleMode('auto');
    setChartType('bar');
  };

  const toggleCompareCurrency = (code) => {
    setVisibleCompareCurrencies((prev) => {
      const currentlyOn = prev[code] !== false;
      const onCount = availableCurrencies.filter((c) => prev[c] !== false).length;
      if (currentlyOn && onCount <= 1) return prev; // keep at least 1 active
      return { ...prev, [code]: !currentlyOn };
    });
  };

  const quickRanges = [
    { key: '7', label: 'Últ. 7' },
    { key: '15', label: 'Últ. 15' },
    { key: '30', label: 'Últ. 30' },
    { key: '60', label: 'Últ. 60' },
    { key: 'ALL', label: 'Todo' }
  ];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
      {/* Main Interactive Control Panel Card */}
      <div className="card">
        <div className="card-header" style={{ flexWrap: 'wrap', gap: '1rem' }}>
          <div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <BarChart3 size={20} color="var(--bs-primary)" />
              <h3 className="card-title">Gráfico Histórico de Tasas BCV (Compra y Venta)</h3>
            </div>
            <p className="card-subtitle">
              Analice la evolución histórica de compra y venta por divisa o compare todas las monedas en un período
            </p>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
            {/* Chart Type Toggle (Columnas vs Líneas) */}
            <div className="chart-segmented-group" role="group" aria-label="Tipo de gráfico">
              <button
                type="button"
                className={`chart-seg-btn ${chartType === 'bar' ? 'active' : ''}`}
                onClick={() => setChartType('bar')}
                title="Gráfico de barras / columnas"
              >
                <BarChart3 size={14} />
                <span>Columnas</span>
              </button>
              <button
                type="button"
                className={`chart-seg-btn ${chartType === 'line' ? 'active' : ''}`}
                onClick={() => setChartType('line')}
                title="Gráfico de líneas y tendencia"
              >
                <Activity size={14} />
                <span>Líneas</span>
              </button>
            </div>

            <button
              type="button"
              className="btn btn-outline-primary btn-sm"
              onClick={handleResetFilters}
              title="Restablecer filtros del gráfico"
            >
              <RotateCcw size={14} />
              <span>Restablecer</span>
            </button>

            <button
              type="button"
              className="btn btn-icon btn-sm"
              onClick={loadHistorico}
              disabled={loading}
              title="Actualizar datos desde la API"
            >
              <RefreshCw size={15} className={loading ? 'spin-anim' : ''} />
            </button>
          </div>
        </div>

        <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '1.15rem' }}>
          {/* Row 1: Currency Selector Pills (Todas vs Individual) */}
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
            <span className="field-label">Seleccionar Moneda:</span>
            <div className="currency-pills-scroll" style={{ paddingBottom: '0.25rem' }}>
              <button
                type="button"
                className={`currency-pill-btn ${selectedMoneda === 'TODAS' ? 'active' : ''}`}
                onClick={() => setSelectedMoneda('TODAS')}
              >
                <Layers size={16} />
                <span>Todas las Monedas ({availableCurrencies.length})</span>
              </button>

              {availableCurrencies.map((code) => {
                const stats = computeStats(filteredSeriesByCurrency[code]);
                const isUp = stats && stats.pctVenta > 0;
                const isDown = stats && stats.pctVenta < 0;

                return (
                  <button
                    key={code}
                    type="button"
                    className={`currency-pill-btn ${selectedMoneda === code ? 'active' : ''}`}
                    onClick={() => setSelectedMoneda(code)}
                  >
                    <FlagIcon code={code} size={20} />
                    <span>{code}</span>
                    {stats && (
                      <span
                        style={{
                          fontSize: '0.7rem',
                          fontWeight: 700,
                          color: isUp
                            ? 'var(--bs-success-dark)'
                            : isDown
                            ? 'var(--bs-danger)'
                            : '#a1acb8'
                        }}
                      >
                        {formatPct(stats.pctVenta)}
                      </span>
                    )}
                  </button>
                );
              })}
            </div>
          </div>

          {/* Row 2: Period, Date Range & View Options */}
          <div className="chart-controls-bar">
            {/* Quick Range Buttons */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
              <span className="field-label">Período (Jornadas):</span>
              <div className="chart-segmented-group">
                {quickRanges.map((r) => (
                  <button
                    key={r.key}
                    type="button"
                    className={`chart-seg-btn ${!fechaDesde && !fechaHasta && rangeLimit === r.key ? 'active' : ''}`}
                    onClick={() => {
                      setFechaDesde('');
                      setFechaHasta('');
                      setRangeLimit(r.key);
                    }}
                  >
                    {r.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Custom Dates */}
            <div style={{ display: 'flex', gap: '0.65rem', flexWrap: 'wrap', alignItems: 'flex-end' }}>
              <div>
                <label className="field-label" style={{ display: 'block', marginBottom: '0.3rem' }}>
                  Desde:
                </label>
                <input
                  type="date"
                  value={fechaDesde}
                  onChange={(e) => setFechaDesde(e.target.value)}
                  className="chart-date-input"
                />
              </div>
              <div>
                <label className="field-label" style={{ display: 'block', marginBottom: '0.3rem' }}>
                  Hasta:
                </label>
                <input
                  type="date"
                  value={fechaHasta}
                  onChange={(e) => setFechaHasta(e.target.value)}
                  className="chart-date-input"
                />
              </div>
            </div>

            {/* Contextual Options: Grid vs Compare (when TODAS) OR Series & Scale (when single/grid) */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.75rem', alignItems: 'flex-end', marginLeft: 'auto' }}>
              {selectedMoneda === 'TODAS' && (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  <span className="field-label">Modo de Vista:</span>
                  <div className="chart-segmented-group">
                    <button
                      type="button"
                      className={`chart-seg-btn ${allViewMode === 'grid' ? 'active' : ''}`}
                      onClick={() => setAllViewMode('grid')}
                    >
                      <LayoutGrid size={14} />
                      <span>Por Moneda</span>
                    </button>
                    <button
                      type="button"
                      className={`chart-seg-btn ${allViewMode === 'compare' ? 'active' : ''}`}
                      onClick={() => setAllViewMode('compare')}
                    >
                      <GitCompare size={14} />
                      <span>Comparativa</span>
                    </button>
                  </div>
                </div>
              )}

              {(selectedMoneda !== 'TODAS' || allViewMode === 'grid') && (
                <>
                  {/* Compra / Venta Toggle Buttons */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                    <span className="field-label">Series Visibles:</span>
                    <div style={{ display: 'flex', gap: '0.4rem' }}>
                      <button
                        type="button"
                        className={`chart-series-toggle ${showCompra ? 'active-compra' : ''}`}
                        onClick={handleToggleCompra}
                        title="Mostrar u ocultar barra de Compra"
                      >
                        <span className="chart-dot" style={{ backgroundColor: COMPRA_COLOR }} />
                        <span>Compra</span>
                        {showCompra ? <Eye size={13} /> : <EyeOff size={13} />}
                      </button>
                      <button
                        type="button"
                        className={`chart-series-toggle ${showVenta ? 'active-venta' : ''}`}
                        onClick={handleToggleVenta}
                        title="Mostrar u ocultar barra de Venta"
                      >
                        <span className="chart-dot" style={{ backgroundColor: VENTA_COLOR }} />
                        <span>Venta</span>
                        {showVenta ? <Eye size={13} /> : <EyeOff size={13} />}
                      </button>
                    </div>
                  </div>

                  {/* Y-Axis Scale Toggle */}
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                    <span className="field-label">Escala Eje Y:</span>
                    <div className="chart-segmented-group">
                      <button
                        type="button"
                        className={`chart-seg-btn ${yScaleMode === 'auto' ? 'active' : ''}`}
                        onClick={() => setYScaleMode('auto')}
                        title="Ajusta el eje Y para apreciar mejor las subidas y bajadas diarias"
                      >
                        <SlidersHorizontal size={13} />
                        <span>Ajustada</span>
                      </button>
                      <button
                        type="button"
                        className={`chart-seg-btn ${yScaleMode === 'zero' ? 'active' : ''}`}
                        onClick={() => setYScaleMode('zero')}
                        title="Inicia el eje Y desde 0"
                      >
                        <span>Desde 0</span>
                      </button>
                    </div>
                  </div>
                </>
              )}
            </div>
          </div>

          {/* Error Notice */}
          {error && (
            <div
              className="badge bg-label-warning"
              style={{
                padding: '0.75rem 1rem',
                borderRadius: 'var(--bs-border-radius)',
                width: '100%',
                display: 'flex',
                alignItems: 'center',
                gap: '0.5rem',
                lineHeight: 1.4
              }}
            >
              <AlertCircle size={16} style={{ flexShrink: 0 }} />
              <span>Aviso: {error}</span>
            </div>
          )}
        </div>
      </div>

      {/* Loading State */}
      {loading ? (
        <div className="card">
          <div className="card-body" style={{ textAlign: 'center', padding: '4rem 1.5rem' }}>
            <RefreshCw
              size={28}
              className="spin-anim"
              style={{ margin: '0 auto 0.75rem auto', color: 'var(--bs-primary)', display: 'block' }}
            />
            <div style={{ fontWeight: 700, color: 'var(--bs-heading-color)' }}>
              Cargando histórico de tasas BCV...
            </div>
            <div style={{ fontSize: '0.8rem', color: '#a1acb8', marginTop: '0.25rem' }}>
              Consultando endpoint <code>getHistoricoBCV</code>
            </div>
          </div>
        </div>
      ) : availableCurrencies.length === 0 ? (
        <div className="card">
          <div className="card-body chart-empty-state" style={{ minHeight: '260px' }}>
            <BarChart3 size={36} style={{ opacity: 0.4 }} />
            <strong>No hay registros históricos para graficar.</strong>
            <span style={{ fontSize: '0.82rem' }}>
              Verifique la conexión al servicio API o presione el botón de actualizar.
            </span>
          </div>
        </div>
      ) : selectedMoneda !== 'TODAS' ? (
        /* ==============================================================
           SINGLE CURRENCY DETAILED VIEW
           ============================================================== */
        <>
          {/* KPI Summary Row */}
          {selectedStats && (
            <div className="metrics-row">
              <div className="card metric-card">
                <div
                  className="metric-icon-box"
                  style={{ backgroundColor: 'rgba(40, 199, 111, 0.14)', color: COMPRA_COLOR }}
                >
                  <FlagIcon code={selectedMoneda} size={24} />
                </div>
                <div className="metric-data">
                  <span className="metric-label">Última Compra ({selectedMoneda})</span>
                  <span className="metric-value">
                    Bs. {formatRate(selectedStats.last.compra, selectedMoneda)}
                  </span>
                  <span className="metric-sub">
                    Fecha valor: {formatShortDate(selectedStats.last.fecha_valor)}
                  </span>
                </div>
              </div>

              <div className="card metric-card">
                <div
                  className="metric-icon-box"
                  style={{ backgroundColor: 'var(--bs-primary-light)', color: 'var(--bs-primary)' }}
                >
                  <BarChart3 size={22} />
                </div>
                <div className="metric-data">
                  <span className="metric-label">Última Venta ({selectedMoneda})</span>
                  <span className="metric-value">
                    Bs. {formatRate(selectedStats.last.venta, selectedMoneda)}
                  </span>
                  <span className="metric-sub">
                    Spread: {calculateSpread(selectedStats.last.compra, selectedStats.last.venta).formatted}
                  </span>
                </div>
              </div>

              <div className="card metric-card">
                <div
                  className="metric-icon-box"
                  style={{
                    backgroundColor:
                      selectedStats.diffVenta > 0
                        ? 'var(--bs-success-light)'
                        : selectedStats.diffVenta < 0
                        ? 'var(--bs-danger-light)'
                        : 'var(--bs-secondary-light)',
                    color:
                      selectedStats.diffVenta > 0
                        ? 'var(--bs-success-dark)'
                        : selectedStats.diffVenta < 0
                        ? 'var(--bs-danger)'
                        : 'var(--bs-secondary)'
                  }}
                >
                  {selectedStats.diffVenta > 0 ? (
                    <TrendingUp size={22} />
                  ) : selectedStats.diffVenta < 0 ? (
                    <TrendingDown size={22} />
                  ) : (
                    <Minus size={22} />
                  )}
                </div>
                <div className="metric-data">
                  <span className="metric-label">Variación Período (Venta)</span>
                  <span
                    className="metric-value"
                    style={{
                      color:
                        selectedStats.diffVenta > 0
                          ? 'var(--bs-success-dark)'
                          : selectedStats.diffVenta < 0
                          ? 'var(--bs-danger)'
                          : 'var(--bs-heading-color)'
                    }}
                  >
                    {formatPct(selectedStats.pctVenta)}
                  </span>
                  <span className="metric-sub">
                    {formatDelta(selectedStats.diffVenta, selectedMoneda)} ({selectedStats.count} días)
                  </span>
                </div>
              </div>

              <div className="card metric-card">
                <div
                  className="metric-icon-box"
                  style={{ backgroundColor: 'var(--bs-info-light)', color: 'var(--bs-info-dark)' }}
                >
                  <Calendar size={22} />
                </div>
                <div className="metric-data">
                  <span className="metric-label">Rango del Período</span>
                  <span className="metric-value" style={{ fontSize: '1.02rem' }}>
                    {formatRate(selectedStats.minCompra, selectedMoneda)} –{' '}
                    {formatRate(selectedStats.maxVenta, selectedMoneda)}
                  </span>
                  <span className="metric-sub">
                    Máx: {formatShortDate(selectedStats.maxVentaDate)} • Mín:{' '}
                    {formatShortDate(selectedStats.minCompraDate)}
                  </span>
                </div>
              </div>
            </div>
          )}

          {/* Full-Width Interactive Chart Card */}
          <div className="card">
            <div className="card-header" style={{ flexWrap: 'wrap', gap: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <FlagIcon code={selectedMoneda} size={32} />
                <div>
                  <h3 className="card-title">
                    {selectedMoneda} — {countryByCurrency[selectedMoneda] || getCurrencyMeta(selectedMoneda).name}
                  </h3>
                  <p className="card-subtitle">
                    Evolución de Compra y Venta ({selectedSeries.length} jornadas) • Pase el cursor o haga clic en una barra para fijar el detalle
                  </p>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', fontSize: '0.8rem', fontWeight: 700 }}>
                {showCompra && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: 'var(--bs-heading-color)' }}>
                    <span className="chart-dot" style={{ backgroundColor: COMPRA_COLOR }} />
                    Compra (Bs.)
                  </span>
                )}
                {showVenta && (
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem', color: 'var(--bs-heading-color)' }}>
                    <span className="chart-dot" style={{ backgroundColor: VENTA_COLOR }} />
                    Venta (Bs.)
                  </span>
                )}
              </div>
            </div>

            <div className="card-body">
              <CurrencyHistoryCanvas
                points={selectedSeries}
                currencyCode={selectedMoneda}
                chartType={chartType}
                showCompra={showCompra}
                showVenta={showVenta}
                yScaleMode={yScaleMode}
                height={390}
                idPrefix="single"
              />
            </div>
          </div>
        </>
      ) : allViewMode === 'grid' ? (
        /* ==============================================================
           ALL CURRENCIES: INDIVIDUAL SCALED CARDS GRID
           ============================================================== */
        <div className="charts-grid-2col">
          {availableCurrencies.map((code) => {
            const series = filteredSeriesByCurrency[code] || [];
            const stats = computeStats(series);
            const isUp = stats && stats.diffVenta > 0;
            const isDown = stats && stats.diffVenta < 0;

            return (
              <div key={code} className="card">
                <div className="card-header" style={{ padding: '1rem 1.25rem', gap: '0.75rem', flexWrap: 'wrap' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                    <FlagIcon code={code} size={28} />
                    <div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        <h4 className="card-title" style={{ fontSize: '1rem' }}>
                          {code}
                        </h4>
                        {stats && (
                          <span
                            className={`badge ${
                              isUp
                                ? 'bg-label-success'
                                : isDown
                                ? 'bg-label-danger'
                                : 'bg-label-secondary'
                            }`}
                            style={{ fontSize: '0.7rem', padding: '0.2rem 0.45rem' }}
                          >
                            {isUp ? (
                              <ArrowUpRight size={12} />
                            ) : isDown ? (
                              <ArrowDownRight size={12} />
                            ) : null}
                            {formatPct(stats.pctVenta)}
                          </span>
                        )}
                      </div>
                      <span className="card-subtitle" style={{ display: 'block' }}>
                        {countryByCurrency[code] || getCurrencyMeta(code).name} • {series.length} jornadas
                      </span>
                    </div>
                  </div>

                  <button
                    type="button"
                    className="btn btn-outline-primary btn-sm"
                    onClick={() => setSelectedMoneda(code)}
                    title={`Ver análisis detallado de ${code}`}
                  >
                    <Maximize2 size={13} />
                    <span>Detalle</span>
                  </button>
                </div>

                {/* Compact Latest Compra / Venta Strip */}
                {stats && (
                  <div className="chart-mini-stats-strip">
                    <div>
                      <span className="chart-mini-label">
                        <span className="chart-dot" style={{ backgroundColor: COMPRA_COLOR }} />
                        Compra actual
                      </span>
                      <strong className="chart-mini-val">
                        Bs. {formatRate(stats.last.compra, code)}
                      </strong>
                    </div>
                    <div>
                      <span className="chart-mini-label">
                        <span className="chart-dot" style={{ backgroundColor: VENTA_COLOR }} />
                        Venta actual
                      </span>
                      <strong className="chart-mini-val">
                        Bs. {formatRate(stats.last.venta, code)}
                      </strong>
                    </div>
                    <div>
                      <span className="chart-mini-label">Últ. fecha valor</span>
                      <strong className="chart-mini-val" style={{ fontSize: '0.82rem' }}>
                        {formatShortDate(stats.last.fecha_valor)}
                      </strong>
                    </div>
                  </div>
                )}

                <div className="card-body" style={{ padding: '1rem 1.25rem 1.25rem 1.25rem' }}>
                  <CurrencyHistoryCanvas
                    points={series}
                    currencyCode={code}
                    chartType={chartType}
                    showCompra={showCompra}
                    showVenta={showVenta}
                    yScaleMode={yScaleMode}
                    height={250}
                    compact
                    idPrefix={`grid-${code}`}
                  />
                </div>
              </div>
            );
          })}
        </div>
      ) : (
        /* ==============================================================
           ALL CURRENCIES: UNIFIED COMPARATIVE VIEW
           ============================================================== */
        <div className="card">
          <div className="card-header" style={{ flexWrap: 'wrap', gap: '1rem' }}>
            <div>
              <h3 className="card-title">Comparativa Unificada de Monedas</h3>
              <p className="card-subtitle">
                {compareScale === 'pct'
                  ? 'Variación porcentual acumulada desde el inicio del período seleccionado (Base 0%)'
                  : compareScale === 'log'
                  ? 'Valores oficiales en Bolívares usando escala logarítmica para visualizar divisas de distinta magnitud'
                  : 'Valores absolutos oficiales en Bolívares'}
              </p>
            </div>

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.65rem', alignItems: 'center' }}>
              {/* Compra vs Venta selector for comparative mode */}
              <div className="chart-segmented-group">
                <button
                  type="button"
                  className={`chart-seg-btn ${compareRateField === 'compra' ? 'active' : ''}`}
                  onClick={() => setCompareRateField('compra')}
                >
                  Compra
                </button>
                <button
                  type="button"
                  className={`chart-seg-btn ${compareRateField === 'venta' ? 'active' : ''}`}
                  onClick={() => setCompareRateField('venta')}
                >
                  Venta
                </button>
              </div>

              {/* Comparative scale selector */}
              <div className="chart-segmented-group">
                <button
                  type="button"
                  className={`chart-seg-btn ${compareScale === 'pct' ? 'active' : ''}`}
                  onClick={() => setCompareScale('pct')}
                  title="Compara el porcentaje de subida o bajada de cada moneda"
                >
                  Variación %
                </button>
                <button
                  type="button"
                  className={`chart-seg-btn ${compareScale === 'log' ? 'active' : ''}`}
                  onClick={() => setCompareScale('log')}
                  title="Valores en Bs. con escala logarítmica"
                >
                  Bs. (Log)
                </button>
                <button
                  type="button"
                  className={`chart-seg-btn ${compareScale === 'abs' ? 'active' : ''}`}
                  onClick={() => setCompareScale('abs')}
                  title="Valores absolutos en Bs."
                >
                  Bs. (Lineal)
                </button>
              </div>
            </div>
          </div>

          <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            {/* Interactive Currency Check Chips */}
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem', alignItems: 'center' }}>
              <span className="field-label" style={{ marginRight: '0.25rem' }}>
                Divisas activas:
              </span>
              {availableCurrencies.map((code, idx) => {
                const isOn = visibleCompareCurrencies[code] !== false;
                const color = getSeriesColor(code, idx);
                return (
                  <button
                    key={code}
                    type="button"
                    onClick={() => toggleCompareCurrency(code)}
                    className={`chart-compare-chip ${isOn ? 'active' : ''}`}
                    style={{
                      borderColor: isOn ? color : 'var(--bs-border-color)',
                      backgroundColor: isOn ? `${color}18` : 'var(--bs-body-bg)'
                    }}
                  >
                    <span className="chart-dot" style={{ backgroundColor: isOn ? color : '#a1acb8' }} />
                    <FlagIcon code={code} size={16} />
                    <span>{code}</span>
                    {isOn ? <Eye size={13} /> : <EyeOff size={13} />}
                  </button>
                );
              })}
            </div>

            <MultiCurrencyComparativeCanvas
              dates={comparativeDates}
              seriesByCurrency={comparativeLookup}
              activeCurrencies={activeCompareList}
              rateField={compareRateField}
              compareMode={compareScale}
              chartType={chartType}
              height={410}
            />
          </div>
        </div>
      )}
    </div>
  );
};
