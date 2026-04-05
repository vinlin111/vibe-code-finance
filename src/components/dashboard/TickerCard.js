import React from 'react';
import LimitOrderTable from '../portfolio/LimitOrderTable';
import './TickerCard.css';

/**
 * TickerCard component - displays analysis for a single stock/ETF
 * Shows current price, moving averages, signals, and limit order recommendations
 *
 * Props:
 * - symbol: The ticker symbol (e.g., "VOO")
 * - info: Analysis data from the backend
 * - details: Display information (name, description)
 */
function TickerCard({ symbol, info, details }) {
  const { signal, limit_orders } = info;

  /**
   * Determine the signal badge type and text
   * - "Golden Cross" = fresh buy signal (MA50 just crossed above MA200)
   * - "Death Cross" = fresh sell signal (MA50 just crossed below MA200)
   * - Otherwise show current trend (Bullish/Bearish)
   */
  const getSignalBadge = () => {
    if (signal.golden_cross) {
      return { type: 'buy', text: 'BUY Signal' };
    }
    if (signal.death_cross) {
      return { type: 'sell', text: 'SELL Signal' };
    }
    if (signal.trend === 'BULLISH') {
      return { type: 'bullish', text: 'Bullish Trend' };
    }
    return { type: 'bearish', text: 'Bearish Trend' };
  };

  const badge = getSignalBadge();

  /**
   * Format the action recommendation text
   * This provides a simple, readable summary of what to do
   */
  const getActionText = () => {
    if (signal.golden_cross) {
      return 'Golden Cross detected! Consider placing a limit order to buy.';
    }
    if (signal.death_cross) {
      return 'Death Cross detected! Wait for better entry conditions.';
    }
    if (signal.trend === 'BULLISH') {
      return 'Confirmed uptrend. Buy on pullbacks for best long-term entry.';
    }
    return 'In downtrend. Wait for trend reversal before entering.';
  };

  return (
    <div className="ticker-card">
      {/* Card Header: Ticker symbol and signal badge */}
      <div className="card-header">
        <div>
          <div className="ticker-symbol">{symbol}</div>
          <div className="ticker-full-name">{details?.name}</div>
        </div>
        <span className={`signal-badge ${badge.type}`}>{badge.text}</span>
      </div>

      {/* Current Price Display */}
      <div className="price-section">
        <div className="current-price">${signal.current_price.toFixed(2)}</div>
      </div>

      {/* Moving Averages: MA50 and MA200 side by side */}
      <div className="ma-section">
        <div className="ma-label">Moving Averages</div>
        <div className="ma-values">
          <div className="ma-value-item">
            <div className="ma-value-label">50-Day MA</div>
            <div className={`ma-value-number ${signal.ma50 >= signal.ma200 ? 'ma-bullish' : 'ma-bearish'}`}>
              ${signal.ma50.toFixed(2)}
            </div>
          </div>
          <div className="ma-value-item">
            <div className="ma-value-label">200-Day MA</div>
            <div className={`ma-value-number ${signal.ma50 >= signal.ma200 ? 'ma-bullish' : 'ma-bearish'}`}>
              ${signal.ma200.toFixed(2)}
            </div>
          </div>
        </div>
      </div>

      {/* MA Spread bar showing the distance between MAs */}
      <div className="ma-spread-bar">
        <div className="spread-bar-container">
          <div
            className={`spread-bar-fill ${signal.ma_spread_pct >= 0 ? 'positive' : 'negative'}`}
            style={{ width: `${Math.min(Math.abs(signal.ma_spread_pct) * 5, 50)}%` }}
          />
        </div>
        <div className="spread-value-text">
          MA Spread: {signal.ma_spread_pct >= 0 ? '+' : ''}{signal.ma_spread_pct.toFixed(2)}%
        </div>
      </div>

      {/* Limit Order Recommendations */}
      <LimitOrderTable orders={limit_orders} />

      {/* Action recommendation */}
      <div className="action-recommendation">
        <p className="action-text">📝 {getActionText()}</p>
      </div>
    </div>
  );
}

export default TickerCard;