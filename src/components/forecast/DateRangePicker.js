import React, { useState } from 'react';
import './DateRangePicker.css';

const PRESETS = [
  { label: '1W', days: 7 },
  { label: '1M', days: 30 },
  { label: '3M', days: 90 },
  { label: '6M', days: 180 },
  { label: '1Y', days: 365 },
  { label: '2Y', days: 730 },
  { label: 'Max', days: null },
];

function formatDate(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

function DateRangeSelector({ ticker, onDataLoad, loading, error }) {
  const [mode, setMode] = useState('preset');
  const [preset, setPreset] = useState('1Y');
  const [startDate, setStartDate] = useState(() => {
    const d = new Date();
    d.setFullYear(d.getFullYear() - 1);
    return formatDate(d);
  });
  const [endDate, setEndDate] = useState(formatDate(new Date()));

  const handlePreset = async (p) => {
    setPreset(p);
    setMode('preset');
    if (p === 'Max') {
      const d = new Date();
      d.setFullYear(d.getFullYear() - 10);
      setStartDate(formatDate(d));
    } else {
      const d = new Date();
      d.setDate(d.getDate() - p.days);
      setStartDate(formatDate(d));
    }
    setEndDate(formatDate(new Date()));
    
    if (onDataLoad) {
      await onDataLoad(ticker, {
        start: formatDate(d),
        end: formatDate(new Date())
      });
    }
  };

  const handleApply = async () => {
    setMode('custom');
    if (onDataLoad) {
      await onDataLoad(ticker, { start: startDate, end: endDate });
    }
  };

  return (
    <div className="date-range-selector">
      <div className="preset-buttons">
        {PRESETS.map(p => (
          <button
            key={p.label}
            className={`preset-btn ${preset === p.label && mode === 'preset' ? 'active' : ''}`}
            onClick={() => handlePreset(p)}
            disabled={loading}
          >
            {p.label}
          </button>
        ))}
      </div>
      
      <div className="custom-range">
        <div className="date-inputs">
          <div className="input-group">
            <label>From</label>
            <input
              type="date"
              value={startDate}
              max={endDate}
              onChange={e => setStartDate(e.target.value)}
            />
          </div>
          <div className="input-group">
            <label>To</label>
            <input
              type="date"
              value={endDate}
              min={startDate}
              max={formatDate(new Date())}
              onChange={e => setEndDate(e.target.value)}
            />
          </div>
        </div>
        <button className="apply-btn" onClick={handleApply} disabled={loading || !startDate || !endDate}>
          {loading ? 'Loading...' : 'Apply Range'}
        </button>
      </div>
      
      {error && <div className="date-range-error">{error}</div>}
    </div>
  );
}

export default DateRangeSelector;