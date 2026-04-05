import React from 'react';
import TickerCard from './TickerCard';
import PriceChart from './PriceChart';
import './TickerGrid.css';

/**
 * Dashboard component that renders a grid of ticker cards
 * and 2-year historical charts with buy/sell signals
 */
function Dashboard({ data }) {
  // Configuration for each ticker with display names and descriptions
  const tickerInfo = {
    VOO: {
      name: 'Vanguard S&P 500 ETF',
      description: 'Large-cap US stocks tracking the S&P 500 index'
    },
    VIOV: {
      name: 'Vanguard S&P Small-Cap 600 Value ETF',
      description: 'Small-cap US value stocks with dividend focus'
    },
    VXUS: {
      name: 'Vanguard Total International Stock ETF',
      description: 'International stocks across developed and emerging markets'
    }
  };

  // List of tickers for chart ordering
  const chartTickers = ['VOO', 'VIOV', 'VXUS'];

  return (
    <>
      {/* Current Analysis Cards */}
      <div className="dashboard">
        {Object.entries(data).map(([symbol, info]) => (
          <TickerCard
            key={symbol}
            symbol={symbol}
            info={info}
            details={tickerInfo[symbol]}
          />
        ))}
      </div>

      {/* 2-Year Historical Charts Section */}
      <div className="charts-section">
        <h2 className="charts-section-title">2-Year Historical Trends & Signals</h2>
        {chartTickers.map(ticker => (
          <PriceChart key={ticker} ticker={ticker} />
        ))}
      </div>
    </>
  );
}

export default Dashboard;