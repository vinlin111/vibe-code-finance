import React, { useState, useEffect, useCallback } from 'react';
import './ForecastChart.css';

const API_BASE_URL = 'http://localhost:5001/api';
const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function ForecastChart() {
  const [forecast, setForecast] = useState(null);
  const [holdings, setHoldings] = useState([]);
  const [loading, setLoading] = useState(true);
  const [months, setMonths] = useState(12);

  const fetchData = useCallback(async () => {
    try {
      const [holdingsRes, forecastRes] = await Promise.all([
        fetch(`${API_BASE_URL}/holdings`),
        fetch(`${API_BASE_URL}/portfolio/forecast?months=${months}`)
      ]);

      if (holdingsRes.ok) {
        const data = await holdingsRes.json();
        setHoldings(data.holdings || []);
      }

      if (forecastRes.ok) {
        const data = await forecastRes.json();
        setForecast(data.forecast);
      }
    } catch (error) {
      console.error('Failed to fetch forecast data:', error);
    }
    setLoading(false);
  }, [months]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  const formatMoney = (value) => {
    if (value === null || value === undefined) return '$0';
    if (value >= 1000) {
      return `$${(value / 1000).toFixed(1)}k`;
    }
    return `$${value.toFixed(0)}`;
  };

  if (loading) {
    return <div className="loading-container"><p>Loading forecast...</p></div>;
  }

  if (!forecast || !forecast.holdings_forecast || Object.keys(forecast.holdings_forecast).length === 0) {
    return (
      <div className="forecast-container">
        <h2 className="section-title">🔮 Portfolio Forecast</h2>
        <p style={{ color: '#666', textAlign: 'center', padding: '20px' }}>
          Add holdings first to see portfolio forecasts.
        </p>
      </div>
    );
  }

  const maxForecast = Math.max(...Object.values(forecast.holdings_forecast).map(h => h.forecast_12m));
  const minForecast = Math.min(...Object.values(forecast.holdings_forecast).map(h => h.forecast_12m));
  const range = maxForecast - minForecast || 1;

  return (
    <div className="forecast-container">
      <div className="forecast-header">
        <h2 className="section-title">🔮 Portfolio Forecast</h2>
        <div className="forecast-controls">
          <label>Months:</label>
          <select value={months} onChange={e => setMonths(parseInt(e.target.value))}>
            <option value={6}>6</option>
            <option value={12}>12</option>
            <option value={24}>24</option>
          </select>
        </div>
      </div>

      {/* Summary Cards */}
      <div className="forecast-summary">
        <div className="summary-card">
          <div className="summary-label">Current Value</div>
          <div className="summary-value">{formatMoney(forecast.current_total)}</div>
        </div>
        <div className="summary-card">
          <div className="summary-label">12M Forecast</div>
          <div className="summary-value positive">{formatMoney(forecast.forecast_12m_total)}</div>
        </div>
        <div className="summary-card">
          <div className="summary-label">Expected Return</div>
          <div className={`summary-value ${forecast.expected_return_pct >= 0 ? 'positive' : 'negative'}`}>
            {forecast.expected_return_pct >= 0 ? '+' : ''}{forecast.expected_return_pct.toFixed(1)}%
          </div>
        </div>
      </div>

      {/* Scenario Cards */}
      {forecast.scenario_12m && (
        <div className="scenarios-section">
          <div className="scenario-card bull">
            <h4>📈 Bull Case</h4>
            <div className="value">{formatMoney(forecast.scenario_12m.bull)}</div>
          </div>
          <div className="scenario-card base">
            <h4>📊 Base Case</h4>
            <div className="value">{formatMoney(forecast.scenario_12m.base)}</div>
          </div>
          <div className="scenario-card bear">
            <h4>📉 Bear Case</h4>
            <div className="value">{formatMoney(forecast.scenario_12m.bear)}</div>
          </div>
        </div>
      )}

      {/* Per-Ticker Forecast */}
      <div className="forecast-details">
        <h3>Forecast by Ticker</h3>
        {Object.entries(forecast.holdings_forecast).map(([ticker, f]) => (
          <div key={ticker} className="ticker-forecast">
            <div className="ticker-forecast-header">
              <span className="ticker-badge">{ticker}</span>
              <span className="forecast-return">
                Expected: {f.expected_annual_return_pct >= 0 ? '+' : ''}{f.expected_annual_return_pct.toFixed(1)}%
              </span>
            </div>
            <div className="forecast-values">
              <div className="forecast-label">Current: {formatMoney(f.current_value)}</div>
              <div className="bar-container">
                <div className="bar-fill" style={{ width: '100%', backgroundColor: '#4dabf7' }} />
              </div>
              <div className="forecast-label">12M: {formatMoney(f.forecast_12m)}</div>
            </div>
            <div className="forecast-range">
              <span className="bull-label">Bull: {formatMoney(f.bull_12m)}</span>
              <span className="bear-label">Bear: {formatMoney(f.bear_12m)}</span>
            </div>
          </div>
        ))}
      </div>

      <div className="forecast-disclaimer">
        ⚠️ Forecast is based on historical returns and CAPM modeling. Past performance does not guarantee future results.
      </div>
    </div>
  );
}

export default ForecastChart;