import React, { useState, useEffect, useCallback } from 'react';
import { DataProvider, useData } from './DataContext';
import Dashboard from './components/dashboard/TickerGrid';
import ForecastPanel from './components/forecast/ForecastSummary';
import MarketEvents from './components/events/EventTimeline';
import Portfolio from './components/portfolio/PortfolioOverview';
import RiskMetrics from './components/risk/RiskMetrics';
import ForecastChart from './components/forecast/ForecastChart';
import ForecastPage from './components/forecast/AnalysisPage';
import Header from './components/layout/AppHeader';
import LoadingSpinner from './components/ui/Spinner';
import ErrorMessage from './components/ui/ErrorBanner';
import AIChat from './components/ai/AIAssistant';
import './App.css';

const API_BASE_URL = 'http://localhost:5001/api';
const TICKERS = ['VOO', 'VIOV', 'VXUS'];

function AppContent() {
  const { dashboardData, setDashboardData } = useData();
  const [activeTab, setActiveTab] = useState('dashboard');
  const [selectedTicker, setSelectedTicker] = useState(TICKERS[0]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [lastUpdated, setLastUpdated] = useState(null);

  const fetchData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const response = await fetch(`${API_BASE_URL}/analysis`);
      if (!response.ok) {
        throw new Error(`HTTP error! status: ${response.status}`);
      }
      const data = await response.json();
      setDashboardData(data);
      setLastUpdated(new Date(data.timestamp));
    } catch (err) {
      console.error('Failed to fetch data:', err);
      setError('Failed to load market data. Make sure the backend server is running on port 5001.');
    } finally {
      setLoading(false);
    }
  }, [setDashboardData]);

  useEffect(() => {
    fetchData();
  }, [fetchData]);

  return (
    <div className="app">
      <Header lastUpdated={lastUpdated} onRefresh={fetchData} loading={loading} />
      <nav className="tab-nav">
        <button className={`tab-btn ${activeTab === 'dashboard' ? 'active' : ''}`} onClick={() => setActiveTab('dashboard')}>📊 Dashboard</button>
        <button className={`tab-btn ${activeTab === 'portfolio' ? 'active' : ''}`} onClick={() => setActiveTab('portfolio')}>💼 Portfolio</button>
        <button className={`tab-btn ${activeTab === 'risk' ? 'active' : ''}`} onClick={() => setActiveTab('risk')}>⚖️ Risk Metrics</button>
        <button className={`tab-btn ${activeTab === 'forecast' ? 'active' : ''}`} onClick={() => setActiveTab('forecast')}>🔮 Forecast</button>
        <button className={`tab-btn ${activeTab === 'analysis' ? 'active' : ''}`} onClick={() => setActiveTab('analysis')}>📈 Analysis</button>
        <button className={`tab-btn ${activeTab === 'events' ? 'active' : ''}`} onClick={() => setActiveTab('events')}>📰 Market Events</button>
      </nav>
      <main className="main-content">
        {loading && !dashboardData && (
          <div className="loading-container">
            <LoadingSpinner />
            <p className="loading-text">Fetching market data...</p>
          </div>
        )}
        {error && <ErrorMessage message={error} onRetry={fetchData} />}
        
        {/* Dashboard Tab */}
        {!loading && dashboardData && activeTab === 'dashboard' && (
          <>
            <ForecastPanel />
            <Dashboard data={dashboardData.tickers} />
          </>
        )}

        {/* Portfolio Tab */}
        {!loading && activeTab === 'portfolio' && (
          <Portfolio />
        )}

        {/* Risk Metrics Tab */}
        {!loading && activeTab === 'risk' && (
          <RiskMetrics />
        )}

        {/* Forecast Tab */}
        {!loading && activeTab === 'forecast' && (
          <ForecastChart />
        )}

        {/* Analysis Tab - New Advanced Forecasting */}
        {!loading && activeTab === 'analysis' && (
          <ForecastPage />
        )}
        
        {/* Market Events Tab */}
        {!loading && activeTab === 'events' && (
          <div className="events-page">
            <div className="ticker-selector">
              {TICKERS.map(ticker => (
                <button key={ticker} className={`ticker-btn ${selectedTicker === ticker ? 'active' : ''}`} onClick={() => setSelectedTicker(ticker)}>{ticker}</button>
              ))}
            </div>
            <MarketEvents ticker={selectedTicker} />
          </div>
        )}
      </main>
      <footer className="app-footer">
        <p>Data from Yahoo Finance · This dashboard is for educational purposes only. Always do your own research before making investment decisions.</p>
      </footer>
      <AIChat />
    </div>
  );
}

function App() {
  return (
    <DataProvider>
      <AppContent />
    </DataProvider>
  );
}

export default App;