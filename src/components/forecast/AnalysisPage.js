import React, { useState, useEffect, useCallback } from 'react';
import './AnalysisPage.css';
import DateRangePicker from './DateRangePicker';

const API_BASE_URL = 'http://localhost:5001/api';
const TICKERS = ['VOO', 'VIOV', 'VXUS'];

function ForecastPage() {
  const [selectedTicker, setSelectedTicker] = useState(TICKERS[0]);
  const [forecastData, setForecastData] = useState(null);
  const [mcData, setMcData] = useState(null);
  const [sentimentData, setSentimentData] = useState(null);
  const [macroData, setMacroData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [dateError, setDateError] = useState(null);
  const [activeSection, setActiveSection] = useState('overview');

  const fetchData = useCallback(async (ticker, dateRange = null) => {
    setLoading(true);
    setDateError(null);
    try {
      const params = dateRange ? `?start=${dateRange.start}&end=${dateRange.end}` : '?period=1y';
      
      const [forecastRes, mcRes, sentimentRes, macroRes] = await Promise.allSettled([
        fetch(`${API_BASE_URL}/forecast-analysis/${ticker}${params}`),
        fetch(`${API_BASE_URL}/monte-carlo/${ticker}${dateRange ? `?start=${dateRange.start}&end=${dateRange.end}` : '?days=90'}`),
        fetch(`${API_BASE_URL}/sentiment-analysis?ticker=${ticker}`),
        fetch(`${API_BASE_URL}/macro-environment`)
      ]);

      if (forecastRes.status === 'fulfilled' && forecastRes.value.ok) {
        const data = await forecastRes.value.json();
        setForecastData(data);
      } else {
        setForecastData(null);
      }

      if (mcRes.status === 'fulfilled' && mcRes.value.ok) {
        const data = await mcRes.value.json();
        setMcData(data);
      } else {
        setMcData(null);
      }

      if (sentimentRes.status === 'fulfilled' && sentimentRes.value.ok) {
        setSentimentData(await sentimentRes.value.json());
      }

      if (macroRes.status === 'fulfilled' && macroRes.value.ok) {
        setMacroData(await macroRes.value.json());
      }
    } catch (error) {
      console.error('Failed to fetch forecast data:', error);
    }
    setLoading(false);
  }, []);

  useEffect(() => {
    fetchData(selectedTicker);
  }, [selectedTicker, fetchData]);

  const handleDateLoad = async (ticker, dateRange) => {
    await fetchData(ticker, dateRange);
  };

  const getSignalColor = (signal) => {
    if (signal === 'BUY' || signal === 'BULLISH' || signal === 'Positive') return '#51cf66';
    if (signal === 'SELL' || signal === 'BEARISH' || signal === 'Negative') return '#e74c3c';
    return '#a0a0b8';
  };

  const getRecommendationColor = (rec) => {
    if (rec === 'STRONG BUY') return '#51cf66';
    if (rec === 'BUY') return '#69db7c';
    if (rec === 'SELL') return '#e74c3c';
    if (rec === 'CAUTIOUS' || rec === 'HOLD/NEUTRAL') return '#fab005';
    return '#a0a0b8';
  };

  if (loading) {
    return <div className="loading-container"><div className="spinner"></div><p>Loading forecast analysis...</p></div>;
  }

  return (
    <div className="forecast-page">
      {/* Header */}
      <div className="forecast-header">
        <h2>📈 Advanced Forecast Analysis</h2>
        <div className="ticker-selector">
          {TICKERS.map(ticker => (
            <button
              key={ticker}
              className={`ticker-btn ${selectedTicker === ticker ? 'active' : ''}`}
              onClick={() => setSelectedTicker(ticker)}
            >
              {ticker}
            </button>
          ))}
        </div>
      </div>

      {/* Date Range Picker */}
      <DateRangePicker 
        ticker={selectedTicker} 
        onDataLoad={handleDateLoad} 
        loading={loading}
        error={dateError}
      />

      {/* Recommendation Banner */}
      {forecastData && forecastData.recommendation && (
        <div className="rec-banner" style={{ borderColor: getRecommendationColor(forecastData.recommendation.action) }}>
          <div className="rec-action" style={{ color: getRecommendationColor(forecastData.recommendation.action) }}>
            {forecastData.recommendation.action}
          </div>
          <div className="rec-score">Score: {forecastData.recommendation.score > 0 ? '+' : ''}{forecastData.recommendation.score}</div>
          <div className="rec-factors">
            <div className="bull-list">
              <h4>✅ Bullish Factors ({forecastData.recommendation.bullish_factors.length})</h4>
              {forecastData.recommendation.bullish_factors.map((f, i) => (
                <div key={i} className="factor-item">• {f}</div>
              ))}
            </div>
            <div className="bear-list">
              <h4>⚠️ Bearish Factors ({forecastData.recommendation.bearish_factors.length})</h4>
              {forecastData.recommendation.bearish_factors.map((f, i) => (
                <div key={i} className="factor-item">• {f}</div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Section Tabs */}
      <div className="section-tabs">
        {[
          { key: 'overview', label: '📊 Overview' },
          { key: 'montecarlo', label: '🎲 Monte Carlo' },
          { key: 'technical', label: '📐 Technical' },
          { key: 'sentiment', label: '💬 Sentiment' },
          { key: 'macro', label: '🌍 Macro' },
          { key: 'validation', label: '✅ Validation' }
        ].map(tab => (
          <button
            key={tab.key}
            className={`tab-btn ${activeSection === tab.key ? 'active' : ''}`}
            onClick={() => setActiveSection(tab.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* Overview Section */}
      {activeSection === 'overview' && forecastData && (
        <div className="overview-section">
          <div className="summary-grid">
            {/* Tech Signal */}
            <div className="summary-card">
              <h4>Technical Signal</h4>
              <div className="value" style={{ color: getSignalColor(forecastData.technical_analysis?.overall_signal) }}>
                {forecastData.technical_analysis?.overall_signal || 'N/A'}
              </div>
              <div className="sub">{forecastData.technical_analysis?.signal_strength || ''}</div>
            </div>

            {/* Sentiment */}
            <div className="summary-card">
              <h4>News Sentiment</h4>
              <div className="value" style={{ color: getSignalColor(sentimentData?.sentiment?.overall_sentiment) }}>
                {sentimentData?.sentiment?.overall_sentiment || 'N/A'}
              </div>
              <div className="sub">{sentimentData?.sentiment?.positive_pct}% positive, {sentimentData?.sentiment?.negative_pct}% negative</div>
            </div>

            {/* MC Forecast */}
            <div className="summary-card">
              <h4>MC Forecast (90d)</h4>
              <div className="value positive">{forecastData.monte_carlo?.return_forecast?.base_case_pct ?? 0}%</div>
              <div className="sub">Median expected return</div>
            </div>

            {/* Momentum */}
            <div className="summary-card">
              <h4>Momentum</h4>
              <div className="value">
                {forecastData.historical_patterns?.momentum?.trend || 'N/A'}
              </div>
              <div className="sub">
                {forecastData.historical_patterns?.momentum?.['20_day_momentum_pct'] > 0 ? '+' : ''}
                {forecastData.historical_patterns?.momentum?.['20_day_momentum_pct'] ?? 0}%
              </div>
            </div>
          </div>

          {/* VIX + Macro Quick View */}
          {macroData && (
            <div className="macro-quick-view">
              <h3>🌍 Macro Environment</h3>
              <div className="macro-grid">
                <div className="macro-item">
                  <span className="label">VIX</span>
                  <span className="value" style={{ color: macroData.macro_factors?.vix?.signal === 'Caution' ? '#fab005' : '#51cf66' }}>
                    {macroData.macro_factors?.vix?.current}
                  </span>
                  <span className="interp">{macroData.macro_factors?.vix?.interpretation}</span>
                </div>
                <div className="macro-item">
                  <span className="label">10Y Yield</span>
                  <span className="value">{macroData.macro_factors?.treasury_yield_10y?.current}%</span>
                  <span className="interp">{macroData.macro_factors?.treasury_yield_10y?.interpretation}</span>
                </div>
                <div className="macro-item">
                  <span className="label">DXY</span>
                  <span className="value">{macroData.macro_factors?.dollar_index?.current}</span>
                  <span className="interp">{macroData.macro_factors?.dollar_index?.interpretation}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Monte Carlo Section */}
      {activeSection === 'montecarlo' && mcData && mcData.monte_carlo && (
        <div className="monte-carlo-section">
          <div className="mc-header">
            <h3>🎲 Monte Carlo Simulation</h3>
            <div className="mc-params">
              <span>{mcData.simulation_params.simulations.toLocaleString()} simulations</span>
              <span>{mcData.simulation_params.days} day forecast</span>
            </div>
          </div>

          {/* Price Targets */}
          <div className="mc-targets">
            <div className="target-card bear-card">
              <h4>Bear Case (5th %ile)</h4>
              <div className="price">${mcData.monte_carlo.target_prices.bear_case}</div>
              <div className="pct">{mcData.monte_carlo.return_forecast.bear_case_pct}%</div>
            </div>
            <div className="target-card base-card">
              <h4>Base Case (Median)</h4>
              <div className="price">${mcData.monte_carlo.target_prices.base_case}</div>
              <div className="pct">{mcData.monte_carlo.return_forecast.base_case_pct}%</div>
            </div>
            <div className="target-card bull-card">
              <h4>Bull Case (95th %ile)</h4>
              <div className="price">${mcData.monte_carlo.target_prices.bull_case}</div>
              <div className="pct">{mcData.monte_carlo.return_forecast.bull_case_pct}%</div>
            </div>
          </div>

          {/* Risk Metrics */}
          <div className="mc-risk">
            <h4>📊 Risk Analysis</h4>
            <div className="risk-grid">
              <div className="risk-item">
                <span className="label">Prob. of Gain</span>
                <span className="value positive">{mcData.monte_carlo.risk_metrics.probability_of_gain}%</span>
              </div>
              <div className="risk-item">
                <span className="label">Prob. of Loss</span>
                <span className="value negative">{mcData.monte_carlo.risk_metrics.probability_of_loss}%</span>
              </div>
              <div className="risk-item">
                <span className="label">VaR (95%)</span>
                <span className="value negative">{mcData.monte_carlo.risk_metrics.var_95_pct}%</span>
              </div>
              <div className="risk-item">
                <span className="label">CVaR (95%)</span>
                <span className="value negative">{mcData.monte_carlo.risk_metrics.cvar_95_pct}%</span>
              </div>
            </div>
          </div>

          {/* Simulation Band Chart */}
          {mcData.monte_carlo.simulation_path && (
            <div className="mc-chart">
              <h4>📈 Price Distribution Over Time</h4>
              <div className="chart-container">
                <MCPathChart pathData={mcData.monte_carlo.simulation_path} />
              </div>
            </div>
          )}
        </div>
      )}

      {/* Technical Section */}
      {activeSection === 'technical' && forecastData && (
        <div className="technical-section">
          <h3>📐 Technical Analysis</h3>
          
          {/* Technical Signals Table */}
          <div className="signals-table">
            {forecastData.technical_analysis?.indicators?.map((sig, i) => (
              <div key={i} className="signal-row" style={{ borderLeftColor: getSignalColor(sig.signal) }}>
                <div className="indicator-name">{sig.indicator}</div>
                <div className="signal-badge" style={{ backgroundColor: getSignalColor(sig.signal) }}>
                  {sig.signal}
                </div>
                <div className="signal-value">{sig.value}</div>
                <div className="signal-reason">{sig.reason}</div>
              </div>
            ))}
          </div>

          {/* Support/Resistance */}
          <div className="levels-section">
            <h4>📊 Key Levels</h4>
            <div className="levels-grid">
              <div className="level-type">
                <h5>Support</h5>
                {forecastData.price_targets?.support_levels?.map((level, i) => (
                  <div key={i} className="level-item support">${level}</div>
                ))}
              </div>
              <div className="level-type">
                <h5>Resistance</h5>
                {forecastData.price_targets?.resistance_levels?.map((level, i) => (
                  <div key={i} className="level-item resistance">${level}</div>
                ))}
              </div>
            </div>
          </div>

          {/* Price History */}
          <div className="patterns-section">
            <h4>📈 Historical Performance</h4>
            <div className="perf-grid">
              <div className="perf-item">
                <span className="label">1 Month</span>
                <span className={`value ${forecastData.historical_patterns?.recent_performance?.['1_month_pct'] >= 0 ? 'positive' : 'negative'}`}>
                  {forecastData.historical_patterns?.recent_performance?.['1_month_pct'] ?? 0}%
                </span>
              </div>
              <div className="perf-item">
                <span className="label">2 Months</span>
                <span className={`value ${forecastData.historical_patterns?.recent_performance?.['2_month_pct'] >= 0 ? 'positive' : 'negative'}`}>
                  {forecastData.historical_patterns?.recent_performance?.['2_month_pct'] ?? 0}%
                </span>
              </div>
              <div className="perf-item">
                <span className="label">3 Months</span>
                <span className={`value ${forecastData.historical_patterns?.recent_performance?.['3_month_pct'] >= 0 ? 'positive' : 'negative'}`}>
                  {forecastData.historical_patterns?.recent_performance?.['3_month_pct'] ?? 0}%
                </span>
              </div>
            </div>
            <div className="mean-reversion-note">
              <p>{forecastData.historical_patterns?.mean_reversion?.implication}</p>
            </div>
          </div>
        </div>
      )}

      {/* Sentiment Section */}
      {activeSection === 'sentiment' && (
        <div className="sentiment-section">
          <h3>💬 Sentiment Analysis</h3>
          
          {/* Sentiment Gauge */}
          {sentimentData && (
            <div className="sentiment-gauge">
              <div className="gauge-header">
                <h4>Overall Market Sentiment</h4>
                <div className="gauge-value" style={{ color: getSignalColor(sentimentData.sentiment?.overall_sentiment) }}>
                  {sentimentData.sentiment?.overall_sentiment || 'N/A'}
                </div>
              </div>
              <div className="gauge-bar">
                <div className="gauge-fill positive" style={{ width: `${sentimentData.sentiment?.positive_pct || 0}%` }} title="Positive"></div>
                <div className="gauge-fill neutral" style={{ width: `${sentimentData.sentiment?.neutral_pct || 0}%` }} title="Neutral"></div>
                <div className="gauge-fill negative" style={{ width: `${sentimentData.sentiment?.negative_pct || 0}%` }} title="Negative"></div>
              </div>
              <div className="gauge-labels">
                <span className="pos-label">🟢 {sentimentData.sentiment?.positive_pct}% Positive</span>
                <span className="neu-label">🟡 {sentimentData.sentiment?.neutral_pct}% Neutral</span>
                <span className="neg-label">🔴 {sentimentData.sentiment?.negative_pct}% Negative</span>
              </div>
              <p className="events-count">{sentimentData.sentiment?.events_analyzed} news events analyzed</p>
            </div>
          )}

          {/* Recent Events */}
          <div className="recent-events">
            <h4>📰 Recent News</h4>
            {sentimentData?.recent_events?.length > 0 ? (
              sentimentData.recent_events.map((event, i) => (
                <div key={i} className={`event-item type-${event.type?.toLowerCase() || 'general'}`}>
                  <div className="event-date">{event.date}</div>
                  <div className="event-title">{event.title}</div>
                  <div className="event-desc">{event.description}</div>
                  <div className="event-type-badge">{event.type}</div>
                </div>
              ))
            ) : (
              <p className="no-events">No recent news events available</p>
            )}
          </div>
        </div>
      )}

      {/* Validation Section */}
      {activeSection === 'validation' && forecastData && forecastData.validation && (
        <div className="validation-section">
          <h3>✅ Analysis Validation & Backtest Scores</h3>
          
          {/* Overall Grade */}
          <div className="grade-banner">
            <div className="grade-circle" style={{ 
              backgroundColor: ['A', 'B'].includes(forecastData.validation.grade) ? '#51cf66' : 
                              forecastData.validation.grade === 'C' ? '#fab005' : '#e74c3c',
              color: '#fff' 
            }}>
              {forecastData.validation.grade}
            </div>
            <div className="grade-info">
              <div className="confidence-score">
                Confidence Score: {forecastData.validation.overal_confidence}%
              </div>
              <div className="confidence-bar">
                <div className="confidence-fill" style={{ 
                  width: `${forecastData.validation.overal_confidence}%`,
                  backgroundColor: forecastData.validation.overal_confidence >= 65 ? '#51cf66' : 
                                  forecastData.validation.overal_confidence >= 45 ? '#fab005' : '#e74c3c'
                }} />
              </div>
              <p className="grade-description">
                {forecastData.validation.overal_confidence >= 75 ? 'High confidence - strong historical signal accuracy' :
                 forecastData.validation.overal_confidence >= 65 ? 'Good confidence - reliable signals with some noise' :
                 forecastData.validation.overal_confidence >= 55 ? 'Moderate confidence - use signals with caution' :
                 forecastData.validation.overal_confidence >= 45 ? 'Low-moderate confidence - signals may be noisy' :
                 'Low confidence - historical patterns are weak'}
              </p>
            </div>
          </div>

          {/* Accuracy Summary Table */}
          {forecastData.validation.signal_backtest && forecastData.validation.signal_backtest.total > 0 && (
            <div className="backtest-table-section">
              <h4>📊 Signal Accuracy (2-Year Backtest)</h4>
              <table className="backtest-table">
                <thead>
                  <tr>
                    <th>Indicator</th>
                    <th>Signals Detected</th>
                    <th>Correct Predictions</th>
                    <th>Win Rate</th>
                  </tr>
                </thead>
                <tbody>
                  {['RSI', 'MACD', 'Stochastic'].map(indicator => {
                    const data = forecastData.validation.signal_backtest[indicator];
                    if (!data || data.total === 0) return null;
                    return (
                      <tr key={indicator}>
                        <td className="indicator-cell">{indicator}</td>
                        <td>{data.total}</td>
                        <td>{data.correct}</td>
                        <td className={data.win_rate >= 60 ? 'positive' : data.win_rate < 50 ? 'negative' : 'neutral'}>
                          {data.win_rate}%
                        </td>
                      </tr>
                    );
                  })}
                  {forecastData.validation.signal_backtest.overall && (
                    <tr className="summary-row">
                      <td><strong>Overall</strong></td>
                      <td><strong>{forecastData.validation.signal_backtest.overall.total}</strong></td>
                      <td><strong>{forecastData.validation.signal_backtest.overall.correct}</strong></td>
                      <td className={forecastData.validation.signal_backtest.overall.win_rate >= 60 ? 'positive' : 'negative'}>
                        <strong>{forecastData.validation.signal_backtest.overall.win_rate}%</strong>
                      </td>
                    </tr>
                  )}
                </tbody>
              </table>
            </div>
          )}

          {/* Bullish vs Bearish Accuracy */}
          {forecastData.validation.signal_accuracy && (
            <div className="directional-accuracy">
              <h4>🎯 Directional Prediction Accuracy</h4>
              <div className="dir-acc-grid">
                <div className="dir-acc-card bullish">
                  <h5>Bullish Signal Accuracy</h5>
                  <div className="dir-acc-value" style={{ color: '#51cf66' }}>
                    {forecastData.validation.signal_accuracy.bullish_signal_accuracy}%
                  </div>
                  <p>When signals suggested "buy", how often was price higher 10 days later?</p>
                </div>
                <div className="dir-acc-card bearish">
                  <h5>Bearish Signal Accuracy</h5>
                  <div className="dir-acc-value" style={{ color: '#e74c3c' }}>
                    {forecastData.validation.signal_accuracy.bearish_signal_accuracy}%
                  </div>
                  <p>When signals suggested "sell", how often was price lower 10 days later?</p>
                </div>
              </div>
            </div>
          )}

          {/* Monte Carlo Calibration */}
          {forecastData.validation.monte_carlo_backtest && !forecastData.validation.monte_carlo_backtest.error && (
            <div className="mc-calibration-section">
              <h4>🎲 Monte Carlo Model Calibration</h4>
              <div className="mc-calib-grid">
                <div className="mc-calib-card">
                  <h5>Predicted vs Actual</h5>
                  <div className="calib-result">
                    <div className="calib-row">
                      <span className="label">Predicted Median:</span>
                      <span className="value">${forecastData.validation.monte_carlo_backtest.actual_predicted?.predicted_median}</span>
                    </div>
                    <div className="calib-row">
                      <span className="label">Actual End Price:</span>
                      <span className="value">${forecastData.validation.monte_carlo_backtest.actual_predicted?.actual_final_price}</span>
                    </div>
                    <div className="calib-row">
                      <span className="label">Prediction Error:</span>
                      <span className={`value ${Math.abs(forecastData.validation.monte_carlo_backtest.actual_predicted?.error_pct || 0) < 10 ? 'positive' : 'negative'}`}>
                        {forecastData.validation.monte_carlo_backtest.actual_predicted?.error_pct}%
                      </span>
                    </div>
                  </div>
                </div>
                <div className="mc-calib-card">
                  <h5>Model Calibration Score</h5>
                  <div className="calib-score" style={{ 
                    color: forecastData.validation.monte_carlo_backtest.calibration?.accuracy_score > 70 ? '#51cf66' : '#fab005'
                  }}>
                    {forecastData.validation.monte_carlo_backtest.calibration?.accuracy_score}%
                  </div>
                  <p>How well did the model's confidence interval cover the actual outcome?</p>
                </div>
              </div>
            </div>
          )}

          {/* Period Stats */}
          {forecastData.validation.signal_accuracy && (
            <div className="period-stats">
              <h4>📈 Analysis Period Statistics</h4>
              <div className="stats-grid">
                <div className="stat-item">
                  <span className="stat-label">Total Signals Detected</span>
                  <span className="stat-value">{forecastData.validation.signal_accuracy.total_signals}</span>
                </div>
                <div className="stat-item">
                  <span className="stat-label">Buy Signals</span>
                  <span className="stat-value">{forecastData.validation.signal_accuracy.bullish_signals}</span>
                </div>
                <div className="stat-item">
                  <span className="stat-label">Sell Signals</span>
                  <span className="stat-value">{forecastData.validation.signal_accuracy.bearish_signals}</span>
                </div>
                <div className="stat-item">
                  <span className="stat-label">Max Drawdown</span>
                  <span className="stat-value negative">{forecastData.validation.signal_accuracy.max_drawdown_during_period}%</span>
                </div>
                <div className="stat-item">
                  <span className="stat-label">Buy & Hold Return</span>
                  <span className={`stat-value ${forecastData.validation.signal_accuracy.buy_hold_return >= 0 ? 'positive' : 'negative'}`}>
                    {forecastData.validation.signal_accuracy.buy_hold_return}%
                  </span>
                </div>
                <div className="stat-item">
                  <span className="stat-label">Period Sharpe Ratio</span>
                  <span className="stat-value">{forecastData.validation.signal_accuracy.period_sharpe}</span>
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Macro Section */}
      {activeSection === 'macro' && macroData && (
        <div className="macro-section">
          <h3>🌍 Macroeconomic Environment</h3>
          
          <div className="macro-cards">
            <div className="macro-detail-card">
              <h4>📊 VIX - Volatility Index</h4>
              <div className="macro-value">{macroData.macro_factors?.vix?.current}</div>
              <p className="macro-interp">{macroData.macro_factors?.vix?.interpretation}</p>
              <div className="macro-signal" style={{ backgroundColor: macroData.macro_factors?.vix?.signal === 'Caution' ? '#ff6b6b' : '#51cf66' }}>
                {macroData.macro_factors?.vix?.signal || 'Neutral'}
              </div>
            </div>

            <div className="macro-detail-card">
              <h4>🏦 10Y Treasury Yield</h4>
              <div className="macro-value">{macroData.macro_factors?.treasury_yield_10y?.current}%</div>
              <p className="macro-interp">{macroData.macro_factors?.treasury_yield_10y?.interpretation}</p>
              <div className="macro-signal" style={{ backgroundColor: '#4dabf7' }}>
                {macroData.macro_factors?.treasury_yield_10y?.signal || 'Neutral'}
              </div>
            </div>

            <div className="macro-detail-card">
              <h4>💵 US Dollar Index (DXY)</h4>
              <div className="macro-value">{macroData.macro_factors?.dollar_index?.current}</div>
              <p className="macro-interp">{macroData.macro_factors?.dollar_index?.interpretation}</p>
              <div className="macro-signal" style={{ backgroundColor: macroData.macro_factors?.dollar_index?.signal === 'Strong' ? '#ff6b6b' : macroData.macro_factors?.dollar_index?.signal === 'Weak' ? '#51cf66' : '#a0a0b8' }}>
                {macroData.macro_factors?.dollar_index?.signal || 'Neutral'}
              </div>
            </div>
          </div>

          {/* How macro impacts portfolio */}
          <div className="macro-impact">
            <h4>💡 Impact on Your Portfolio</h4>
            <ul className="macro-insights">
              {macroData.macro_factors?.vix?.current > 25 && (
                <li>⚠️ High VIX suggests higher market uncertainty - consider smaller position sizes</li>
              )}
              {macroData.macro_factors?.vix?.current < 20 && (
                <li>📈 Low VIX environment typically supportive of continued market gains</li>
              )}
              {macroData.macro_factors?.dollar_index?.current > 105 && (
                <li>📉 Strong USD creates headwinds for international stocks (VXUS performance may lag)</li>
              )}
              {macroData.macro_factors?.dollar_index?.current < 100 && (
                <li>🌐 Weaker USD typically benefits international and emerging market stocks</li>
              )}
              {macroData.macro_factors?.treasury_yield_10y?.current > 5 && (
                <li>🔺 Rising rates may pressure growth and small cap valuations (VIOV)</li>
              )}
              {macroData.macro_factors?.treasury_yield_10y?.current < 4.5 && (
                <li>✅ Falling rates generally supportive of equity markets</li>
              )}
            </ul>
          </div>
        </div>
      )}
    </div>
  );
}

// Mini chart component for MC simulation paths
function MCPathChart({ pathData }) {
  const allValues = pathData.flatMap(p => [p.p5, p.p25, p.p50, p.p75, p.p95]);
  const minVal = Math.min(...allValues);
  const maxVal = Math.max(...allValues);
  const range = maxVal - minVal || 1;
  const chartHeight = 300;
  const chartWidth = 600;

  if (!pathData.length) return <div>No data</div>;

  const toY = (v) => chartHeight - ((v - minVal) / range) * chartHeight;
  const toX = (i) => (i / Math.max(pathData.length - 1, 1)) * chartWidth;

  // Build polygon for confidence band
  const upperPath = pathData.map((p, i) => `${toX(i)},${toY(p.p95)}`).join(' ');
  const lowerPath = [...pathData].reverse().map((p, i) => `${toX((pathData.length - 1) - i)},${toY(p.p5)}`).join(' ');
  const medianPath = pathData.map((p, i) => `${toX(i)},${toY(p.p50)}`).join(' ');
  const p25Path = pathData.map((p, i) => `${toX(i)},${toY(p.p25)}`).join(' ');
  const p75Path = pathData.map((p, i) => `${toX(i)},${toY(p.p75)}`).join(' ');

  return (
    <svg className="mc-svg" viewBox={`0 0 ${chartWidth} ${chartHeight}`} preserveAspectRatio="none">
      <defs>
        <linearGradient id="bandGrad" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="#4dabf7" stopOpacity="0.4" />
          <stop offset="100%" stopColor="#4dabf7" stopOpacity="0.1" />
        </linearGradient>
      </defs>
      <polygon points={`${upperPath} ${lowerPath}`} fill="url(#bandGrad)" />
      <polyline points={medianPath} stroke="#51cf66" strokeWidth="2" fill="none" />
      <polyline points={p25Path} stroke="#ffd43b" strokeWidth="1" fill="none" strokeDasharray="4,4" />
      <polyline points={p75Path} stroke="#ffd43b" strokeWidth="1" fill="none" strokeDasharray="4,4" />
      
      {/* Labels */}
      <text x={chartWidth - 5} y={toY(pathData[pathData.length-1].p95) - 5} fill="#e74c3c" fontSize="10">90%</text>
      <text x={chartWidth - 5} y={toY(pathData[pathData.length-1].p75) - 5} fill="#ffd43b" fontSize="10">75%</text>
      <text x={chartWidth - 5} y={toY(pathData[pathData.length-1].p50) - 5} fill="#51cf66" fontSize="10">50%</text>
      <text x={chartWidth - 5} y={toY(pathData[pathData.length-1].p25) - 5} fill="#ffd43b" fontSize="10">25%</text>
      <text x={chartWidth - 5} y={toY(pathData[pathData.length-1].p5) + 12} fill="#e74c3c" fontSize="10">10%</text>
    </svg>
  );
}

export default ForecastPage;