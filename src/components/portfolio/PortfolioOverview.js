import React, { useState, useEffect, useCallback } from 'react';
import './PortfolioOverview.css';

const TICKERS = ['VOO', 'VIOV', 'VXUS'];
const API_BASE_URL = 'http://localhost:5001/api';

function Portfolio() {
  const [portfolio, setPortfolio] = useState(null);
  const [forecast, setForecast] = useState(null);
  const [holdings, setHoldings] = useState([]);
  const [loading, setLoading] = useState(true);

  // Form state
  const [selectedTicker, setSelectedTicker] = useState(TICKERS[0]);
  const [shares, setShares] = useState('');
  const [avgCost, setAvgCost] = useState('');

  const fetchPortfolio = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/portfolio`);
      if (response.ok) {
        const data = await response.json();
        setPortfolio(data.portfolio);
        setHoldings(data.portfolio.holdings || []);
      }
    } catch (error) {
      console.error('Failed to fetch portfolio:', error);
    }
    setLoading(false);
  }, []);

  const fetchForecast = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/portfolio/forecast`);
      if (response.ok) {
        const data = await response.json();
        setForecast(data.forecast);
      }
    } catch (error) {
      console.error('Failed to fetch forecast:', error);
    }
  }, []);

  const fetchHoldings = useCallback(async () => {
    try {
      const response = await fetch(`${API_BASE_URL}/holdings`);
      if (response.ok) {
        const data = await response.json();
        setHoldings(data.holdings || []);
      }
    } catch (error) {
      console.error('Failed to fetch holdings:', error);
    }
  }, []);

  useEffect(() => {
    fetchHoldings();
    fetchPortfolio();
  }, [fetchHoldings, fetchPortfolio]);

  const handleSubmitShares = async (e) => {
    e.preventDefault();
    if (!shares) return;

    try {
      const response = await fetch(`${API_BASE_URL}/holdings`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ticker: selectedTicker,
          shares: parseFloat(shares),
          price: avgCost ? parseFloat(avgCost) : 0
        })
      });
      if (response.ok) {
        setShares('');
        setAvgCost('');
        fetchPortfolio();
        fetchForecast();
      } else {
        const error = await response.json();
        alert(`Error: ${error.error}`);
      }
    } catch (error) {
      console.error('Failed to update holdings:', error);
      alert('Failed to update holdings');
    }
  };

  const formatMoney = (value) => {
    if (value === null || value === undefined) return '$0.00';
    return new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
  };

  if (loading) {
    return <div className="loading-container"><p>Loading portfolio...</p></div>;
  }

  return (
    <div className="portfolio-container">
      {/* Shares Input Section */}
      <div className="shares-input-section">
        <h3>📝 Update Your Holdings</h3>
        <form className="shares-form" onSubmit={handleSubmitShares}>
          <div className="form-group">
            <label>Ticker</label>
            <select value={selectedTicker} onChange={e => setSelectedTicker(e.target.value)}>
              {TICKERS.map(t => <option key={t} value={t}>{t}</option>)}
            </select>
          </div>
          <div className="form-group">
            <label>Shares</label>
            <input
              type="number"
              value={shares}
              onChange={e => setShares(e.target.value)}
              placeholder="e.g., 50"
              min="0"
              step="0.01"
            />
          </div>
          <div className="form-group">
            <label>Avg Cost/Share (optional)</label>
            <input
              type="number"
              value={avgCost}
              onChange={e => setAvgCost(e.target.value)}
              placeholder="e.g., 450.00"
              min="0"
              step="0.01"
            />
          </div>
          <button type="submit" className="btn-primary">
            Update Shares
          </button>
        </form>
      </div>

      {/* Portfolio Summary */}
      {portfolio && portfolio.total_value > 0 && (
        <>
          <div style={{ marginBottom: '20px' }}>
            <h3 style={{ color: '#fff' }}>Portfolio Value</h3>
          </div>
          <div className="portfolio-summary">
            <div className="summary-card">
              <div className="summary-label">Total Value</div>
              <div className="summary-value">{formatMoney(portfolio.total_value)}</div>
            </div>
            <div className="summary-card">
              <div className="summary-label">Total Cost</div>
              <div className="summary-value">{formatMoney(portfolio.total_cost)}</div>
            </div>
            <div className="summary-card">
              <div className="summary-label">Gain/Loss ($)</div>
              <div className={`summary-value ${portfolio.total_gain_loss >= 0 ? 'positive' : 'negative'}`}>
                {formatMoney(portfolio.total_gain_loss)}
              </div>
            </div>
            <div className="summary-card">
              <div className="summary-label">Gain/Loss (%)</div>
              <div className={`summary-value ${portfolio.total_gain_loss_pct >= 0 ? 'positive' : 'negative'}`}>
                {portfolio.total_gain_loss_pct >= 0 ? '+' : ''}{portfolio.total_gain_loss_pct.toFixed(2)}%
              </div>
            </div>
          </div>

          {/* Holdings Table */}
          <div className="holdings-table">
            <table>
              <thead>
                <tr>
                  <th>Ticker</th>
                  <th>Shares</th>
                  <th>Avg Cost</th>
                  <th>Current Price</th>
                  <th>Value</th>
                  <th>Gain/Loss</th>
                  <th>Return</th>
                </tr>
              </thead>
              <tbody>
                {portfolio.holdings.map((h, i) => (
                  <tr key={i}>
                    <td><span className="ticker-badge">{h.ticker}</span></td>
                    <td>{h.shares}</td>
                    <td>{formatMoney(h.avg_cost)}</td>
                    <td>{formatMoney(h.current_price)}</td>
                    <td>{formatMoney(h.value)}</td>
                    <td className={h.gain_loss >= 0 ? 'positive' : 'negative'}>
                      {formatMoney(h.gain_loss)}
                    </td>
                    <td className={h.gain_loss_pct >= 0 ? 'positive' : 'negative'}>
                      {h.gain_loss_pct >= 0 ? '+' : ''}{h.gain_loss_pct.toFixed(2)}%
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}

      {(!portfolio || portfolio.total_value === 0) && (
        <div style={{ padding: '20px', textAlign: 'center', color: '#666' }}>
          No holdings yet. Enter your shares above to get started.
        </div>
      )}
    </div>
  );
}

export default Portfolio;