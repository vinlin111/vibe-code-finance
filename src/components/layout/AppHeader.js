import React from 'react';
import './AppHeader.css';

/**
 * Header component displaying the dashboard title and refresh button
 * Shows the last updated time to indicate data freshness
 */
function Header({ lastUpdated, onRefresh, loading }) {
  const formatTime = (date) => {
    if (!date) return 'Not yet updated';
    return date.toLocaleTimeString('en-US', {
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      timeZoneName: 'short'
    });
  };

  return (
    <header className="app-header">
      <div className="header-content">
        <div className="header-left">
          <h1 className="dashboard-title">MA Crossover Dashboard</h1>
          <p className="dashboard-subtitle">
            50/200 Day Moving Average Analysis · VOO · VIOV · VXUS
          </p>
        </div>
        <div className="header-right">
          <span className="last-updated">
            Updated: {formatTime(lastUpdated)}
          </span>
          <button
            className="refresh-btn"
            onClick={onRefresh}
            disabled={loading}
          >
            {loading ? '⟳ Refreshing...' : '⟳ Refresh'}
          </button>
        </div>
      </div>
    </header>
  );
}

export default Header;