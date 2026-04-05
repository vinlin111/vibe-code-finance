import React, { useState, useEffect } from 'react';
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
  ReferenceLine,
  ComposedChart
} from 'recharts';
import './PriceChart.css';

/**
 * PriceChart Component
 * ========================
 * Displays a 2-year monthly price chart with 50-day and 200-day
 * moving averages, with smart BUY/SELL signals:
 *
 * BUY SIGNALS (at lows):
 * - Price drops significantly below MA50 (oversold condition)
 * - OR: Death cross has happened and price starts recovering
 *   (MA50 is still above MA200 but price crossed back above MA50)
 *
 * SELL SIGNALS (at highs):
 * - Price is significantly above MA50 (overbought condition)
 * - OR: MA50 starts crossing below MA200 (death cross approaching)
 *
 * This is MORE USEFUL than traditional golden/death cross markers
 * because it shows you WHERE to buy low and WHERE to sell high.
 */

const API_BASE_URL = 'http://localhost:5001/api';

const TICKER_NAMES = {
  VOO: 'Vanguard S&P 500 ETF',
  VIOV: 'Vanguard S&P Small-Cap 600 Value ETF',
  VXUS: 'Vanguard Total International Stock ETF'
};

/**
 * Calculate BUY and SELL signals from historical data.
 *
 * Logic:
 * - BUY: Price drops below MA50 by >3% (oversold) OR death cross month with price at local low
 * - SELL: Price rises above MA50 by >5% (overbought) OR golden cross month with price at local high
 */
function calculateSignals(data) {
  const threshold_oversold = 0.03;  // 3% below MA50 = oversold
  const threshold_overbought = 0.05; // 5% above MA50 = overbought

  return data.map((item, index, arr) => {
    const signal = { ...item, buy_signal: false, sell_signal: false };

    if (item.ma50 && item.ma200) {
      // Calculate deviation from MA50
      const deviationFromMA50 = (item.close - item.ma50) / item.ma50;

      // BUY signal: price is oversold (below MA50 by more than threshold)
      // This marks panic dips - good time to buy
      if (deviationFromMA50 < -threshold_oversold) {
        signal.buy_signal = true;
        signal.signal_type = 'oversold';
      }

      // SELL signal: price is overbought (above MA50 by more than threshold)
      // This marks euphoria peaks - good time to take profits
      if (deviationFromMA50 > threshold_overbought) {
        signal.sell_signal = true;
        signal.signal_type = 'overbought';
      }

      // ALSO: Death cross months where price is at a local low
      // This means "the worst of the drop, but trend might stabilize"
      if (item.death_cross && index > 0) {
        const localLows = arr.slice(Math.max(0, index - 3), index + 1)
          .filter(d => d.close)
          .sort((a, b) => a.close - b.close)[0];
        if (localLows && Math.abs(localLows.close - item.close) < item.close * 0.01) {
          signal.buy_signal = true;
          signal.signal_type = 'dip_recovery';
        }
      }

      // ALSO: Golden cross months where price is climbing
      // This means "momentum is building up" but price may be high
      if (item.golden_cross && index > 0) {
        const highs = arr.slice(Math.max(0, index - 3), index + 1)
          .filter(d => d.close)
          .sort((a, b) => b.close - a.close)[0];
        if (highs && Math.abs(highs.close - item.close) < item.close * 0.01) {
          signal.sell_signal = true;
          signal.signal_type = 'momentum_peak';
        }
      }
    }

    return signal;
  });
}

// Custom tooltip for the chart
const CustomTooltip = ({ active, payload, label }) => {
  if (active && payload && payload.length) {
    const data = payload[0]?.payload;
    return (
      <div className="chart-tooltip">
        <p className="tooltip-date">{label}</p>
        <p style={{ color: '#ffffff' }}>Close: ${payload[0].value?.toFixed(2)}</p>
        {payload[1]?.value && (
          <p style={{ color: '#3b82f6' }}>MA50: ${payload[1].value?.toFixed(2)}</p>
        )}
        {payload[2]?.value && (
          <p style={{ color: '#f59e0b' }}>MA200: ${payload[2].value?.toFixed(2)}</p>
        )}
        {data?.buy_signal && (
          <p style={{ color: '#22c55e', fontWeight: 'bold' }}>💰 BUY Signal</p>
        )}
        {data?.sell_signal && (
          <p style={{ color: '#ef4444', fontWeight: 'bold' }}>⚠️ SELL Signal</p>
        )}
      </div>
    );
  }
  return null;
};

function PriceChart({ ticker }) {
  const [rawData, setRawData] = useState(null);
  const [chartData, setChartData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const fetchData = async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`${API_BASE_URL}/history?ticker=${ticker}`);
      if (!response.ok) {
        throw new Error(`Failed to fetch history for ${ticker}`);
      }
      const result = await response.json();
      setRawData(result.monthly_data);

      // Calculate signals on the data
      const dataWithSignals = calculateSignals(result.monthly_data);
      setChartData(dataWithSignals.slice(-24));
    } catch (err) {
      console.error(`Failed to fetch history for ${ticker}:`, err);
      setError('Failed to load historical data');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    fetchData();
  }, [ticker]);

  if (loading) {
    return (
      <div className="chart-container chart-loading">
        <p>Loading 2-year chart...</p>
      </div>
    );
  }

  if (error) {
    return (
      <div className="chart-container chart-error">
        <p>⚠️ {error}</p>
        <button onClick={fetchData}>Retry</button>
      </div>
    );
  }

  if (!chartData || chartData.length === 0) {
    return (
      <div className="chart-container chart-error">
        <p>No historical data available for {ticker}</p>
      </div>
    );
  }

  // Find min/max for Y-axis domain
  const allValues = chartData.flatMap(d => [d.close, d.ma50, d.ma200].filter(v => v !== null));
  const minVal = Math.min(...allValues) * 0.93;
  const maxVal = Math.max(...allValues) * 1.07;

  return (
    <div className="chart-container">
      <div className="chart-header">
        <div>
          <h3 className="chart-title">{ticker} - 2 Year Monthly Trend</h3>
          <p className="chart-subtitle">{TICKER_NAMES[ticker]}</p>
        </div>
        <button className="refresh-chart-btn" onClick={fetchData}>
          Refresh Data
        </button>
      </div>

      {/* Signal explanation */}
      <div className="signal-explanation">
        <span className="signal-tip">💡 </span>
        <span className="signal-tip-text">
          <strong>BUY markers</strong> = Price dropped too low (oversold) — good entry point.
          <strong>SELL markers</strong> = Price rose too high (overbought) — consider taking profits.
        </span>
      </div>

      <ResponsiveContainer width="100%" height={400}>
        <ComposedChart data={chartData}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />

          <XAxis
            dataKey="date"
            stroke="#666"
            tick={{ fill: '#888', fontSize: 11 }}
            tickFormatter={(value) => {
              const month = new Date(value + '-01').toLocaleDateString('en-US', { month: 'short' });
              return month;
            }}
          />

          <YAxis
            stroke="#666"
            tick={{ fill: '#888', fontSize: 11 }}
            domain={[minVal, maxVal]}
            tickFormatter={(value) => `$${value.toFixed(0)}`}
          />

          <Tooltip content={<CustomTooltip />} />

          <Legend wrapperStyle={{ fontSize: '12px', paddingTop: '12px' }} />

          {/* Price line - white */}
          <Line
            type="monotone"
            dataKey="close"
            name="Close"
            stroke="#ffffff"
            strokeWidth={2}
            dot={false}
            connectNulls
          />

          {/* 50-day MA line - blue dashed */}
          <Line
            type="monotone"
            dataKey="ma50"
            name="50-Day MA"
            stroke="#3b82f6"
            strokeWidth={1.5}
            strokeDasharray="5 5"
            dot={false}
            connectNulls
          />

          {/* 200-day MA line - orange dashed */}
          <Line
            type="monotone"
            dataKey="ma200"
            name="200-Day MA"
            stroke="#f59e0b"
            strokeWidth={1.5}
            strokeDasharray="3 3"
            dot={false}
            connectNulls
          />

          {/* BUY signal markers - Green lines at oversold/dip points */}
          {chartData.map((entry, index) =>
            entry.buy_signal ? (
              <ReferenceLine
                key={`buy-${index}`}
                x={entry.date}
                stroke="#22c55e"
                strokeWidth={2}
                strokeDasharray="4 2"
                opacity={0.7}
                label={{
                  position: 'insideBottom',
                  value: '▼ BUY',
                  fill: '#22c55e',
                  fontSize: 10,
                  fontWeight: 'bold'
                }}
              />
            ) : null
          )}

          {/* SELL signal markers - Red lines at overbought/peak points */}
          {chartData.map((entry, index) =>
            entry.sell_signal ? (
              <ReferenceLine
                key={`sell-${index}`}
                x={entry.date}
                stroke="#ef4444"
                strokeWidth={2}
                strokeDasharray="4 2"
                opacity={0.7}
                label={{
                  position: 'insideTop',
                  value: '▲ SELL',
                  fill: '#ef4444',
                  fontSize: 10,
                  fontWeight: 'bold'
                }}
              />
            ) : null
          )}
        </ComposedChart>
      </ResponsiveContainer>

      {/* Chart legend */}
      <div className="chart-legend">
        <div className="legend-item">
          <span className="legend-line white"></span>
          <span className="legend-label">Close Price</span>
        </div>
        <div className="legend-item">
          <span className="legend-line blue"></span>
          <span className="legend-label">50-Day MA</span>
        </div>
        <div className="legend-item">
          <span className="legend-line orange"></span>
          <span className="legend-label">200-Day MA</span>
        </div>
        <div className="legend-item">
          <span className="legend-marker green" style={{ color: '#22c55e' }}>▼</span>
          <span className="legend-label">Buy (Oversold/Dip)</span>
        </div>
        <div className="legend-item">
          <span className="legend-marker red" style={{ color: '#ef4444' }}>▲</span>
          <span className="legend-label">Sell (Overbought/Peak)</span>
        </div>
      </div>
    </div>
  );
}

export default PriceChart;