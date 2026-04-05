import React, { useState, useEffect } from 'react';
import './RiskMetrics.css';

const API_BASE_URL = 'http://localhost:5001/api';
const TICKERS = ['VOO', 'VIOV', 'VXUS'];

function RiskMetrics() {
  const [metrics, setMetrics] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const fetchMetrics = async () => {
      try {
        const response = await fetch(`${API_BASE_URL}/risk-metrics`);
        if (response.ok) {
          const data = await response.json();
          setMetrics(data.metrics);
        }
      } catch (error) {
        console.error('Failed to fetch risk metrics:', error);
      }
      setLoading(false);
    };
    fetchMetrics();
  }, []);

  const getBetaColor = (beta) => {
    if (beta < 0.8) return '#4dabf7';
    if (beta > 1.2) return '#e74c3c';
    return '#51cf66';
  };

  const getSharpeQuality = (sharpe) => {
    if (sharpe > 1) return { label: 'Excellent', color: '#51cf66' };
    if (sharpe > 0.5) return { label: 'Good', color: '#4dabf7' };
    if (sharpe > 0) return { label: 'Fair', color: '#ffd43b' };
    return { label: 'Poor', color: '#e74c3c' };
  };

  if (loading) {
    return <div className="loading-container"><p>Loading risk metrics...</p></div>;
  }

  return (
    <div className="risk-metrics-container">
      <h2 className="section-title">📈 Risk Metrics & Beta Analysis</h2>
      <p className="section-description">
        2-year risk metrics calculated against the S&P 500 benchmark
      </p>
      
      <div className="metrics-grid">
        {metrics && Object.entries(metrics).map(([ticker, m]) => {
          const sharpeQuality = getSharpeQuality(m.sharpe_ratio);
          return (
            <div key={ticker} className="metric-card">
              <div className="metric-header">
                <span className="metric-ticker">{ticker}</span>
                <span className="metric-beta" style={{ color: getBetaColor(m.beta) }}>
                  β = {m.beta}
                </span>
              </div>
              
              <div className="metric-details">
                <div className="detail-row">
                  <span className="detail-label">Annualized Alpha</span>
                  <span className={`detail-value ${m.alpha_annualized_pct >= 0 ? 'positive' : 'negative'}`}>
                    {m.alpha_annualized_pct >= 0 ? '+' : ''}{m.alpha_annualized_pct.toFixed(2)}%
                  </span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">Sharpe Ratio</span>
                  <span className="detail-value" style={{ color: sharpeQuality.color }}>
                    {m.sharpe_ratio} ({sharpeQuality.label})
                  </span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">Sortino Ratio</span>
                  <span className="detail-value">{m.sortino_ratio}</span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">Volatility (Ann.)</span>
                  <span className="detail-value">{m.volatility_annualized_pct}%</span>
                </div>
                <div className="detail-row">
                  <span className="detail-label">Max Drawdown</span>
                  <span className="detail-value negative">{m.max_drawdown_pct}%</span>
                </div>
              </div>
            </div>
          );
        })}
      </div>

      {/* Beta Interpretation Guide */}
      <div className="beta-guide">
        <h3>📖 Beta Interpretation</h3>
        <div className="beta-tiers">
          <div className="tier">
            <span className="tier-value" style={{ color: '#4dabf7' }}>β {'<'} 0.8</span>
            <span className="tier-description">Low volatility - Moves less than market</span>
          </div>
          <div className="tier">
            <span className="tier-value" style={{ color: '#51cf66' }}>0.8 - 1.2</span>
            <span className="tier-description">Market-like - Moves with the market</span>
          </div>
          <div className="tier">
            <span className="tier-value" style={{ color: '#e74c3c' }}>β {'>'} 1.2</span>
            <span className="tier-description">High volatility - Amplifies market moves</span>
          </div>
        </div>
      </div>
    </div>
  );
}

export default RiskMetrics;