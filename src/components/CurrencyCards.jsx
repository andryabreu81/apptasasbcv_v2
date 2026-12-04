import React from 'react';
import { Calculator, Calendar } from 'lucide-react';
import { getCurrencyMeta, formatRate, calculateSpread, formatShortDate, formatDateSpanish } from '../utils/formatters';
import { FlagIcon } from './FlagIcon';

// Ordering priority requested: 1. USD, 2. EUR, 3. COP, 4. RUB
const CURRENCY_ORDER = {
  USD: 1,
  EUR: 2,
  COP: 3,
  RUB: 4,
};

export const CurrencyCards = ({ rates = [], fechaValor = '', onSelectForCalc }) => {
  const sortedRates = [...rates].sort((a, b) => {
    const pA = CURRENCY_ORDER[a.moneda?.toUpperCase().trim()] || 99;
    const pB = CURRENCY_ORDER[b.moneda?.toUpperCase().trim()] || 99;
    return pA - pB;
  });

  return (
    <div className="kpi-grid">
      {sortedRates.map((item) => {
        const meta = getCurrencyMeta(item.moneda);
        const spread = calculateSpread(item.compra, item.venta);
        const rawValDate = item.fechaValor || item.fecha_valor || fechaValor;
        const cleanValDate = rawValDate ? String(rawValDate).split('T')[0] : '';

        return (
          <div 
            key={item.moneda} 
            className="card currency-kpi-card"
            style={{ borderTopColor: meta.color }}
          >
            {/* Header */}
            <div className="kpi-header">
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.9rem' }}>
                <FlagIcon code={item.moneda} size={46} />
                <div className="kpi-currency-info">
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <span className="kpi-currency-code">{item.moneda}</span>
                    {meta.popular && (
                      <span className="badge bg-label-success" style={{ fontSize: '0.75rem', padding: '0.3rem 0.6rem' }}>
                        Popular
                      </span>
                    )}
                  </div>
                  <span className="kpi-country-name">{item.pais || meta.name}</span>
                </div>
              </div>

              {/* Spread Badge */}
              <span 
                className={`badge badge-pill ${spread.percentage > 0.5 ? 'bg-label-warning' : 'bg-label-primary'}`}
                style={{ fontSize: '0.85rem', padding: '0.45rem 0.85rem' }}
              >
                {spread.formatted}
              </span>
            </div>

            {/* Fecha Valor Vigente */}
            <div className="kpi-valor-date" title={cleanValDate ? formatDateSpanish(cleanValDate) : ''}>
              <Calendar size={15} />
              <span className="kpi-valor-date-label">Fecha valor vigente:</span>
              <strong className="kpi-valor-date-val">
                {cleanValDate ? formatShortDate(cleanValDate) : '--/--/----'}
              </strong>
            </div>

            {/* Rates Grid: Compra & Venta side-by-side with equal visual weight */}
            <div className="kpi-rates-grid">
              <div className="kpi-rate-box kpi-rate-compra">
                <span className="kpi-rate-label">Compra</span>
                <div className="kpi-rate-number" title={`Bs. ${formatRate(item.compra, item.moneda)}`}>
                  <span className="kpi-rate-currency">Bs.</span>
                  <span className="kpi-rate-amount">{formatRate(item.compra, item.moneda)}</span>
                </div>
              </div>

              <div className="kpi-rate-box kpi-rate-venta">
                <span className="kpi-rate-label">Venta</span>
                <div className="kpi-rate-number" title={`Bs. ${formatRate(item.venta, item.moneda)}`}>
                  <span className="kpi-rate-currency">Bs.</span>
                  <span className="kpi-rate-amount">{formatRate(item.venta, item.moneda)}</span>
                </div>
              </div>
            </div>

            {/* Footer with Spread Diff & Margen */}
            <div className="kpi-footer-row">
              <div>
                <span className="kpi-footer-label">
                  DIFERENCIAL
                </span>
                <span className="kpi-footer-value" style={{ color: 'var(--bs-warning-dark)' }}>
                  Bs. {spread.diffFormatted}
                </span>
              </div>

              <div style={{ textAlign: 'right' }}>
                <span className="kpi-footer-label">
                  MARGEN (SPREAD)
                </span>
                <span className="kpi-footer-value" style={{ color: 'var(--bs-primary)' }}>
                  {spread.formatted}
                </span>
              </div>
            </div>

            {/* Quick Action Button */}
            <button 
              className="btn btn-outline-primary"
              style={{ width: '100%', marginTop: '0.25rem', fontSize: '0.9375rem', padding: '0.6rem 1rem' }}
              onClick={() => onSelectForCalc(item.moneda)}
            >
              <Calculator size={16} />
              <span>Calcular Conversión</span>
            </button>
          </div>
        );
      })}
    </div>
  );
};
