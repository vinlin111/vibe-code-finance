import React, { useState, useEffect } from 'react';
import './ForecastSummary.css';

const API_BASE_URL = 'http://localhost:5001/api';

const TICKER_NAMES = {
  VOO: 'S&P 500 ETF',
  VIOV: 'Small-Cap Value ETF',
  VXUS: 'International Stock ETF',
};

/**
 * ForecastPanel - Shows forward-looking monthly recommendations
 * for each ticker: whether to BUY, WAIT, or SELL this month
 */
function ForecastPanel() {
  const [forecasts, setForecasts] = useState({});
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchForecasts();
  }, []);

  const fetchForecasts = async () => {
    setLoading(true);
    try {
      const response = await fetch(`${API_BASE_URL}/analysis`);
      const data = await response.json();
      setForecasts(data.tickers || {});
    } catch (err) {
      console.error('Failed to fetch forecasts:', err);
    } finally {
      setLoading(false);
    }
  };

  const getMonthlyAction = (tickerData) => {
    if (!tickerData || !tickerData.signal) return null;
    const { signal, limit_orders } = tickerData;
    const priceVsMa50 = ((signal.current_price - signal.ma50) / signal.ma50) * 100;

    // Determine action based on price vs MA50
    let action, actionColor, icon;
    if (priceVsMa50 < -5) {
      action = 'STRONG BUY';
      actionColor = '#22c55e';
      icon = '💰';
    } else if (priceVsMa50 < -3) {
      action = 'BUY';
      actionColor = '#4ade80';
      icon = '📈';
    } else if (priceVsMa50 < 0) {
      action = 'WAIT (Watch for Dip)';
      actionColor = '#f59e0b';
      icon = '⏳';
    } else if (priceVsMa50 < 5) {
      action = 'HOLD';
      actionColor = '#3b82f6';
      icon = '✋';
    } else if (priceVsMa50 < 8) {
      action = 'Consider Selling';
      actionColor = '#f97316';
      icon = '⚠️';
    } else {
      action = 'SELL';
      actionColor = '#ef4444';
      icon = '🔻';
    }

    return { action, actionColor, icon, priceVsMa50, signal, limit_orders };
  };

  return (
    <div className="forecast-panel">
      <div className="forecast-header">
        <h2 className="forecast-title">📅 Monthly Trading Recommendations</h2>
        <button className="refresh-btn" onClick={fetchForecasts} disabled={loading}>
          {loading ? 'Updating...' : '↻ Refresh'}
        </button>
      </div>

      {loading && <div className="forecast-loading">Loading forecasts...</div>}

      {!loading && (
        <div className="forecast-grid">
          {Object.entries(forecasts).map(([ticker, data]) => {
            if (data.error) return null;
            const info = getMonthlyAction(data);
            if (!info) return null;

            return (
              <div key={ticker} className="forecast-card" style={{ borderTopColor: info.actionColor }}>
                <div className="forecast-card-header">
                  <div>
                    <span className="forecast-ticker">{ticker}</span>
                    <span className="forecast-name">{TICKER_NAMES[ticker]}</span>
                  </div>
                  <span className="forecast-action-badge" style={{ backgroundColor: `${info.actionColor}20`, color: info.actionColor }}>
                    {info.icon} {info.action}
                  </span>
                </div>

                <div className="forecast-price-row">
                  <div className="forecast-price">
                    <span className="price-label">Current</span>
                    <span className="price-value">${info.signal.current_price.toFixed(2)}</span>
                  </div>
                  <div className="forecast-ma">
                    <span className="ma-label">MA50</span>
                    <span className="ma-value">${info.signal.ma50.toFixed(2)}</span>
                  </div>
                  <div className="forecast-position">
                    <span className="position-label">vs MA50</span>
                    <span className={`position-value ${info.priceVsMa50 >= 0 ? 'positive' : 'negative'}`}>
                      {info.priceVsMa50 >= 0 ? '+' : ''}{info.priceVsMa50.toFixed(1)}%
                    </span>
                  </div>
                </div>

                <div className="forecast-limit-orders">
                  <span className="order-label">Limit Buy Orders:</span>
                  <div className="order-prices">
                    <span className="order-item">
                      <span className="order-strategy">Conservative</span>
                      <span className="order-price">${info.limit_orders.conservative.toFixed(2)}</span>
                    </span>
                    <span className="order-item recommended">
                      <span className="order-strategy">Moderate ⭐</span>
                      <span className="order-price">${info.limit_orders.moderate.toFixed(2)}</span>
                    </span>
                    <span className="order-item">
                      <span className="order-strategy">Aggressive</span>
                      <span className="order-price">${info.limit_orders.aggressive.toFixed(2)}</span>
                    </span>
                  </div>
                </div>

                <div className="forecast-trend">
                  <span className={`trend-badge ${info.signal.trend.toLowerCase()}`}>
                    {info.signal.trend === 'BULLISH' ? '📈' : info.signal.trend === 'BEARISH' ? '📉' : '➡️'} {info.signal.trend}
                  </span>
                  {info.signal.golden_cross && (
                    <span className="signal-badge golden">✦ Golden Cross!</span>
                  )}
                  {info.signal.death_cross && (
                    <span className="signal-badge death">✗ Death Cross!</span>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export default ForecastPanel;