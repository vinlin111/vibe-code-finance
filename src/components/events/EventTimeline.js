import React, { useState, useEffect } from 'react';
import { LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ReferenceLine, ComposedChart, ResponsiveContainer } from 'recharts';
import './EventTimeline.css';

const API_BASE_URL = 'http://localhost:5001/api';
const TICKER_NAMES = { VOO: 'Vanguard S&P 500 ETF', VIOV: 'Vanguard S&P Small-Cap 600 Value ETF', VXUS: 'Vanguard Total International Stock ETF' };

/**
 * MarketEvents - Shows price chart with event annotations.
 * Events come from the SQLite database and impact ($/% change) is calculated from price data.
 */
function MarketEvents({ ticker }) {
  const [priceData, setPriceData] = useState(null);
  const [events, setEvents] = useState([]);
  const [loading, setLoading] = useState(true);
  const [selectedEvent, setSelectedEvent] = useState(null);
  const [timeFilter, setTimeFilter] = useState('1y');

  useEffect(() => { fetchData(); }, [ticker]);

  const syncNews = async () => {
    try {
      const res = await fetch(`${API_BASE_URL}/sync-news`);
      const data = await res.json();
      alert(`News synced: Found ${data.articles_found} articles, added ${data.new_events_added} new events.`);
      fetchData(); // Reload events
    } catch (err) {
      console.error('Failed to sync news:', err);
      alert('Failed to sync news. Check the backend server.');
    }
  };

  const fetchData = async () => {
    setLoading(true);
    try {
      const [priceRes, eventsRes] = await Promise.all([
        fetch(`${API_BASE_URL}/history?ticker=${ticker}`),
        fetch(`${API_BASE_URL}/events?ticker=${ticker}`),
      ]);
      const priceResult = await priceRes.json();
      const eventsResult = await eventsRes.json();

      if (priceResult.monthly_data) {
        const data = priceResult.monthly_data.map((month, idx) => {
          let impact = null;
          if (idx > 0) {
            const dollarChange = month.close - priceResult.monthly_data[idx - 1].close;
            const pctChange = (dollarChange / priceResult.monthly_data[idx - 1].close) * 100;
            impact = { dollarChange: parseFloat(dollarChange.toFixed(2)), pctChange: parseFloat(pctChange.toFixed(2)), direction: pctChange >= 0 ? 'up' : 'down' };
          }
          const monthEvents = (eventsResult.events || []).filter(e => e.date === month.date);
          return { ...month, events: monthEvents, impact };
        });
        setPriceData(data);
        setEvents(eventsResult.events || []);
      }
    } catch (err) { console.error('Failed:', err); }
    finally { setLoading(false); }
  };

  if (loading) return <div className="events-container events-loading"><p>Loading events...</p></div>;
  if (!priceData) return <div className="events-container events-error"><p>No data</p></div>;

  const now = new Date();
  const filterDate = timeFilter === '1m' ? new Date(now.getFullYear(), now.getMonth() - 1, 1) : new Date(now.getFullYear() - 1, now.getMonth(), 1);
  const filteredData = priceData.filter(m => new Date(m.date + '-01') >= filterDate);
  const relevantEvents = filteredData.filter(m => m.events.length > 0).flatMap(m => m.events);

  return (
    <div className="events-container">
      <div className="events-header">
        <div>
          <h2 className="events-title">Market Events & Price Movements</h2>
          <p className="events-subtitle">{TICKER_NAMES[ticker]} - Why prices moved up or down</p>
        </div>
        <div className="events-actions">
          <button className="sync-news-btn" onClick={syncNews}>🔄 Sync News</button>
          <div className="time-filters">
            <button className={`time-filter-btn ${timeFilter === '1m' ? 'active' : ''}`} onClick={() => setTimeFilter('1m')}>1 Month</button>
            <button className={`time-filter-btn ${timeFilter === '1y' ? 'active' : ''}`} onClick={() => setTimeFilter('1y')}>1 Year</button>
          </div>
        </div>
      </div>

      <ResponsiveContainer width="100%" height={450}>
        <ComposedChart data={filteredData}>
          <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.06)" />
          <XAxis dataKey="date" stroke="#666" tick={{ fill: '#888', fontSize: 11 }} tickFormatter={(v) => new Date(v + '-01').toLocaleDateString('en-US', { month: 'short', year: '2-digit' })} />
          <YAxis stroke="#666" tick={{ fill: '#888', fontSize: 11 }} tickFormatter={(v) => `$${v.toFixed(0)}`} />
          <Tooltip content={<EventsTooltip />} />
          <Legend wrapperStyle={{ fontSize: '12px' }} />
          <Line type="monotone" dataKey="close" name="Price" stroke="#fff" strokeWidth={2} dot={false} />
          <Line type="monotone" dataKey="ma50" name="MA50" stroke="#3b82f6" strokeWidth={1.5} strokeDasharray="5 5" dot={false} />
          <Line type="monotone" dataKey="ma200" name="MA200" stroke="#f59e0b" strokeWidth={1.5} strokeDasharray="3 3" dot={false} />
          {relevantEvents.map((ev, i) => (
            <ReferenceLine key={i} x={ev.date} stroke={ev.type === 'bullish' ? '#22c55e' : '#ef4444'} strokeWidth={1} strokeDasharray="3 3" opacity={0.6} label={{ value: ev.type === 'bullish' ? '+' : '-', position: ev.type === 'bullish' ? 'insideBottom' : 'insideTop', fill: ev.type === 'bullish' ? '#22c55e' : '#ef4444', fontSize: 14, fontWeight: 'bold' }} />
          ))}
        </ComposedChart>
      </ResponsiveContainer>

      <div className="events-timeline">
        <h3 className="timeline-title">Monthly Price Impact</h3>
        <p className="timeline-description">Click any event to see details. Green = prices rose, Red = prices fell.</p>
        <div className="events-list">
          {filteredData.filter(m => m.impact).sort((a, b) => b.date.localeCompare(a.date)).map((md, idx) => (
            <div key={idx} className={`impact-card ${md.impact.direction}`}>
              <div className="impact-header">
                <div className="impact-date">{new Date(md.date + '-01').toLocaleDateString('en-US', { month: 'long', year: 'numeric' })}</div>
                <div className={`impact-badge ${md.impact.direction}`}>
                  <span>{md.impact.dollarChange >= 0 ? '+' : ''}${Math.abs(md.impact.dollarChange).toFixed(2)}</span>
                  <span>{md.impact.pctChange >= 0 ? '+' : ''}{md.impact.pctChange.toFixed(2)}%</span>
                </div>
              </div>
              <div className="impact-close">Close: ${md.close.toFixed(2)}</div>
              {md.events.length > 0 ? (
                <div className="impact-events">
                  {md.events.map((evt, eidx) => (
                    <div key={eidx} className={`event-tag ${evt.type}`} onClick={() => setSelectedEvent(selectedEvent === `${md.date}-${eidx}` ? null : `${md.date}-${eidx}`)}>
                      <span>{evt.type === 'bullish' ? '+' : '-'}</span>
                      <span>{evt.title}</span>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="no-events">No major events</div>
              )}
              {selectedEvent !== null && selectedEvent.startsWith(md.date) && md.events.map((evt, eidx) => {
                if (`${md.date}-${eidx}` !== selectedEvent) return null;
                return (
                  <div key={eidx} className="event-detail">
                    <p><strong>Description:</strong> {evt.description}</p>
                    <p><strong>Impact:</strong> {md.impact.direction === 'up' ? 'Drove price up' : 'Pushed price down'} by {Math.abs(md.impact.pctChange).toFixed(2)}%</p>
                  </div>
                );
              })}
            </div>
          ))}
        </div>
      </div>

      <div className="events-legend">
        <span className="legend-marker bullish">+</span> <span>Bullish event</span>
        <span className="legend-marker bearish">-</span> <span>Bearish event</span>
      </div>
    </div>
  );
}

function EventsTooltip({ active, payload, label }) {
  if (!active || !payload.length) return null;
  const data = payload[0]?.payload;
  return (
    <div className="chart-tooltip events-tooltip">
      <p className="tooltip-date">{label}</p>
      {payload.map((e, i) => <p key={i} style={{ color: e.color }}>{e.name}: ${e.value?.toFixed(2)}</p>)}
      {data?.impact && <p style={{ color: data.impact.direction === 'up' ? '#22c55e' : '#ef4444'}}>MoM: {data.impact.dollarChange >= 0 ? '+' : ''}${Math.abs(data.impact.dollarChange).toFixed(2)} ({data.impact.pctChange >= 0 ? '+' : ''}{data.impact.pctChange.toFixed(2)}%)</p>}
      {data?.events?.length > 0 && data.events.map((ev, i) => <p key={i} style={{fontSize:11,color: ev.type==='bullish'?'#22c55e':'#ef4444'}}>{ev.type==='bullish'?'':'-' } {ev.title}</p>)}
    </div>
  );
}

export default MarketEvents;