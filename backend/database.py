"""
MA Crossover Dashboard - Database Module
=========================================
SQLite database for historical stock data and market events.
Data is refreshed from Yahoo Finance every 12 hours max.
"""

import sqlite3
import os
from datetime import datetime, timedelta
import yfinance as yf
import pandas as pd

DB_PATH = os.path.join(os.path.dirname(__file__), 'ma_data.db')
REFRESH_INTERVAL_HOURS = 12


def get_db_connection():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn


def init_db():
    """Create all tables if they don't exist."""
    conn = get_db_connection()
    cursor = conn.cursor()

    cursor.execute('''
        CREATE TABLE IF NOT EXISTS prices (
            ticker TEXT NOT NULL,
            date TEXT NOT NULL,
            open REAL,
            high REAL,
            low REAL,
            close REAL,
            volume INTEGER,
            PRIMARY KEY (ticker, date)
        )
    ''')

    cursor.execute('''
        CREATE TABLE IF NOT EXISTS analysis (
            ticker TEXT NOT NULL,
            date TEXT NOT NULL,
            ma50 REAL,
            ma200 REAL,
            golden_cross INTEGER DEFAULT 0,
            death_cross INTEGER DEFAULT 0,
            PRIMARY KEY (ticker, date)
        )
    ''')

    cursor.execute('''
        CREATE TABLE IF NOT EXISTS metadata (
            ticker TEXT NOT NULL,
            last_refresh TEXT,
            refresh_count INTEGER DEFAULT 1,
            PRIMARY KEY (ticker)
        )
    ''')

    cursor.execute('''
        CREATE TABLE IF NOT EXISTS market_events (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            date TEXT NOT NULL,
            title TEXT NOT NULL,
            description TEXT NOT NULL,
            type TEXT NOT NULL,
            tickers TEXT NOT NULL,
            impact_dollar REAL,
            impact_pct REAL,
            created_at TEXT DEFAULT CURRENT_TIMESTAMP
        )
    ''')

    # Holdings: tracks shares owned by user for each ticker
    cursor.execute('''
        CREATE TABLE IF NOT EXISTS holdings (
            ticker TEXT NOT NULL PRIMARY KEY,
            shares REAL NOT NULL DEFAULT 0,
            avg_cost REAL NOT NULL DEFAULT 0,
            updated_at TEXT DEFAULT CURRENT_TIMESTAMP,
            history TEXT NOT NULL DEFAULT '[]'
        )
    ''')

    conn.commit()
    conn.close()
    print(f"Database initialized at {DB_PATH}")


# ---------- Market Events CRUD ----------

def add_event(date: str, title: str, description: str, event_type: str, tickers: list, impact_dollar: float = None, impact_pct: float = None) -> int:
    """Add a new market event. Returns event id."""
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute('''
        INSERT INTO market_events (date, title, description, type, tickers, impact_dollar, impact_pct)
        VALUES (?, ?, ?, ?, ?, ?, ?)
    ''', (date, title, description, event_type, ','.join(tickers), impact_dollar, impact_pct))
    event_id = cursor.lastrowid
    conn.commit()
    conn.close()
    return event_id


def get_events(tickers: list = None, months: int = 24) -> list:
    """Get market events, optionally filtered by tickers and time range."""
    conn = get_db_connection()
    cursor = conn.cursor()

    if tickers:
        ticker_conditions = ' OR '.join(["tickers LIKE ?" for _ in tickers])
        cursor.execute(f'''
            SELECT * FROM market_events WHERE ({ticker_conditions})
            ORDER BY date DESC LIMIT ?
        ''', ([f'%{t}%' for t in tickers] + [months * 2]))
    else:
        cursor.execute('SELECT * FROM market_events ORDER BY date DESC LIMIT ?', (months * 2,))

    rows = cursor.fetchall()
    conn.close()

    return [{
        'id': row['id'],
        'date': row['date'],
        'title': row['title'],
        'description': row['description'],
        'type': row['type'],
        'tickers': row['tickers'].split(','),
        'impact_dollar': row['impact_dollar'],
        'impact_pct': row['impact_pct'],
    } for row in rows]


def seed_default_events():
    """Insert default market events if the table is empty."""
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute('SELECT COUNT(*) FROM market_events')
    count = cursor.fetchone()[0]
    conn.close()

    if count > 0:
        return  # Already has events

    events = [
        # 2024
        ('2024-03', 'Fed Rate Cuts Begin', 'Federal Reserve signals rate cuts ahead, boosting markets', 'bullish', ['VOO', 'VIOV', 'VXUS']),
        ('2024-08', 'Japan Carry Trade Unwind', 'Sharp market drop as yen strengthens and carry trades reverse', 'bearish', ['VOO', 'VIOV']),
        ('2024-11', 'Post-Election Rally', 'Markets rally on expectations of deregulation and tax cuts', 'bullish', ['VOO', 'VIOV']),
        # 2025
        ('2025-02', 'Tariff Announcements', 'New tariffs on China announced, creating trade war fears', 'bearish', ['VOO', 'VXUS']),
        ('2025-04', 'Tariff Implementation & Market Drop', 'Tariffs take effect. S&P drops 15%+ on recession fears', 'bearish', ['VOO', 'VIOV', 'VXUS']),
        ('2025-05', 'Tariff Rollbacks', 'Administration announces tariff exclusions, market rebounds', 'bullish', ['VOO', 'VIOV', 'VXUS']),
        ('2025-06', 'Fed Resumes Rate Cuts', 'Fed cuts rates again in response to trade slowdown', 'bullish', ['VOO', 'VIOV', 'VXUS']),
        ('2025-08', 'Tech Earnings Beat', 'AI-driven earnings surge pushes markets to new highs', 'bullish', ['VOO']),
        ('2025-10', 'Trade Deal Signed', 'US-China trade deal signed, uncertainty lifts', 'bullish', ['VOO', 'VIOV', 'VXUS']),
        # 2026
        ('2026-01', 'Inflation Resurgence', 'CPI spikes above 4%, Fed signals rate pause', 'bearish', ['VOO', 'VIOV']),
        ('2026-03', 'Banking Sector Stress', 'Regional bank concerns resurface, broad market selloff', 'bearish', ['VOO', 'VIOV']),
        ('2026-03', 'China Stimulus Package', 'Massive Chinese stimulus supports international stocks', 'bullish', ['VXUS']),
    ]

    for date, title, desc, etype, tickers in events:
        add_event(date, title, desc, etype, tickers)

    print(f"Seeded {len(events)} default market events")


# ---------- Price Data ----------

def needs_refresh(ticker: str) -> bool:
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT last_refresh FROM metadata WHERE ticker = ?", (ticker,))
    row = cursor.fetchone()
    conn.close()
    if not row:
        return True
    last_refresh = datetime.fromisoformat(row['last_refresh'])
    return (datetime.now() - last_refresh).total_seconds() > (REFRESH_INTERVAL_HOURS * 3600)


def fetch_and_store_data(ticker: str) -> dict:
    """Fetch data from Yahoo Finance and store it."""
    print(f"Fetching {ticker} from Yahoo Finance...")
    try:
        stock = yf.Ticker(ticker)
        df = stock.history(period="25mo")
        if df.empty:
            return {"error": f"No data for {ticker}"}

        df['MA50'] = df['Close'].rolling(window=50, min_periods=1).mean()
        df['MA200'] = df['Close'].rolling(window=200, min_periods=1).mean()
        df['golden_cross'] = ((df['MA50'].shift(1) <= df['MA200'].shift(1)) & (df['MA50'] > df['MA200'])).astype(int)
        df['death_cross'] = ((df['MA50'].shift(1) >= df['MA200'].shift(1)) & (df['MA50'] < df['MA200'])).astype(int)

        conn = get_db_connection()
        cursor = conn.cursor()
        cursor.execute("DELETE FROM prices WHERE ticker = ?", (ticker,))
        cursor.execute("DELETE FROM analysis WHERE ticker = ?", (ticker,))

        for date, row in df.iterrows():
            cursor.execute('''
                INSERT INTO prices (ticker, date, open, high, low, close, volume)
                VALUES (?, ?, ?, ?, ?, ?, ?)
            ''', (ticker, date.strftime('%Y-%m-%d'), float(row['Open']), float(row['High']), float(row['Low']), float(row['Close']), int(row['Volume'])))
            cursor.execute('''
                INSERT INTO analysis (ticker, date, ma50, ma200, golden_cross, death_cross)
                VALUES (?, ?, ?, ?, ?, ?)
            ''', (ticker, date.strftime('%Y-%m-%d'), float(row['MA50']) if not pd.isna(row['MA50']) else None, float(row['MA200']) if not pd.isna(row['MA200']) else None, int(row['golden_cross']), int(row['death_cross'])))

        cursor.execute('''
            INSERT INTO metadata (ticker, last_refresh, refresh_count)
            VALUES (?, ?, 1)
            ON CONFLICT(ticker) DO UPDATE SET last_refresh = excluded.last_refresh, refresh_count = refresh_count + 1
        ''', (ticker, datetime.now().isoformat()))

        conn.commit()
        conn.close()
        print(f"  Stored {len(df)} days for {ticker}")
        return {"ticker": ticker, "days_stored": len(df)}
    except Exception as e:
        return {"error": str(e)}


def refresh_all_tickers(tickers: list) -> list:
    results = []
    for ticker in tickers:
        if needs_refresh(ticker):
            results.append(fetch_and_store_data(ticker))
        else:
            results.append({"ticker": ticker, "status": "up-to-date"})
    return results


def get_monthly_data(ticker: str, months: int = 24) -> list:
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute('''
        SELECT p.date, p.close, p.open, p.high, p.low, a.ma50, a.ma200, a.golden_cross, a.death_cross
        FROM prices p
        LEFT JOIN analysis a ON p.ticker = a.ticker AND p.date = a.date
        WHERE p.ticker = ?
        ORDER BY p.date DESC LIMIT ?
    ''', (ticker, months * 32))
    rows = cursor.fetchall()
    conn.close()
    if not rows:
        return []

    data = [{'date': pd.to_datetime(r['date']), 'close': r['close'], 'open': r['open'], 'high': r['high'], 'low': r['low'], 'ma50': r['ma50'], 'ma200': r['ma200'], 'golden_cross': r['golden_cross'], 'death_cross': r['death_cross']} for r in rows]
    df = pd.DataFrame(data).sort_values('date')
    monthly = df.resample('ME', on='date').agg({'open': 'first', 'high': 'max', 'low': 'min', 'close': 'last', 'ma50': 'last', 'ma200': 'last', 'golden_cross': 'max', 'death_cross': 'max'}).dropna(subset=['close'])

    return [{
        "date": date.strftime('%Y-%m'),
        "close": round(float(row['close']), 2),
        "high": round(float(row['high']), 2),
        "low": round(float(row['low']), 2),
        "ma50": round(float(row['ma50']), 2) if not pd.isna(row['ma50']) else None,
        "ma200": round(float(row['ma200']), 2) if not pd.isna(row['ma200']) else None,
        "golden_cross": bool(row['golden_cross']),
        "death_cross": bool(row['death_cross'])
    } for date, row in monthly.iterrows()]


def get_last_refresh(ticker: str):
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT last_refresh, refresh_count FROM metadata WHERE ticker = ?", (ticker,))
    row = cursor.fetchone()
    conn.close()
    return {"last_refresh": row['last_refresh'], "refresh_count": row['refresh_count']} if row else None


# ---------- Holdings Management ----------

import json

def update_holdings(ticker: str, shares: float, price: float = 0) -> dict:
    """Update share count for a ticker. Returns updated holdings."""
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT shares, avg_cost, history FROM holdings WHERE ticker = ?", (ticker,))
    row = cursor.fetchone()

    now = datetime.now().isoformat()
    history = json.loads(row['history']) if row and row['history'] else []

    if row and row['shares'] > 0:
        # Calculate new average cost
        old_shares = row['shares']
        old_cost = row['avg_cost']
        old_total = old_shares * old_cost
        new_total = shares * price if price > 0 else old_total  # If no price, assume same cost basis
        new_shares = shares

        if new_shares == 0:
            avg_cost = 0
        else:
            avg_cost = new_total / new_shares
    else:
        avg_cost = price if price > 0 else 0

    history.append({
        "date": now,
        "shares": shares,
        "price": price,
        "avg_cost": round(avg_cost, 2)
    })

    cursor.execute('''
        INSERT INTO holdings (ticker, shares, avg_cost, updated_at, history)
        VALUES (?, ?, ?, ?, ?)
        ON CONFLICT(ticker) DO UPDATE SET shares = excluded.shares, avg_cost = excluded.avg_cost, updated_at = excluded.updated_at, history = excluded.history
    ''', (ticker, shares, round(avg_cost, 2), now, json.dumps(history)))

    conn.commit()
    conn.close()

    return {"ticker": ticker, "shares": shares, "avg_cost": round(avg_cost, 2), "updated_at": now}


def get_holdings() -> list:
    """Get all holdings."""
    conn = get_db_connection()
    cursor = conn.cursor()
    cursor.execute("SELECT ticker, shares, avg_cost, updated_at FROM holdings WHERE shares > 0")
    rows = cursor.fetchall()
    conn.close()
    return [{
        "ticker": row['ticker'],
        "shares": row['shares'],
        "avg_cost": row['avg_cost'],
        "updated_at": row['updated_at']
    } for row in rows]


def get_portfolio_value(holdings: list, current_prices: dict) -> dict:
    """Calculate total portfolio value and per-holding breakdown."""
    total_value = 0
    total_cost = 0
    breakdown = []

    for h in holdings:
        ticker = h['ticker']
        price = current_prices.get(ticker, 0)
        value = h['shares'] * price
        cost = h['shares'] * h['avg_cost']
        gain = value - cost
        gain_pct = (gain / cost * 100) if cost > 0 else 0

        total_value += value
        total_cost += cost

        breakdown.append({
            "ticker": ticker,
            "shares": h['shares'],
            "avg_cost": h['avg_cost'],
            "current_price": price,
            "value": round(value, 2),
            "gain_loss": round(gain, 2),
            "gain_loss_pct": round(gain_pct, 2)
        })

    return {
        "total_value": round(total_value, 2),
        "total_cost": round(total_cost, 2),
        "total_gain_loss": round(total_value - total_cost, 2),
        "total_gain_loss_pct": round(((total_value - total_cost) / total_cost * 100) if total_cost > 0 else 0, 2),
        "holdings": breakdown
    }


def forecast_portfolio(holdings: list, current_prices: dict, risk_metrics: dict, months: int = 12) -> dict:
    """Forecast portfolio value based on historical returns and factor analysis."""
    import numpy as np

    forecasts = {}
    total_current = 0
    total_forecast_12m = 0
    scenarios = {"bull": [], "base": [], "bear": []}

    for h in holdings:
        ticker = h['ticker']
        shares = h['shares']
        current_price = current_prices.get(ticker, h['avg_cost'])
        current_value = shares * current_price
        total_current += current_value

        # Get metrics for this ticker
        metrics = risk_metrics.get(ticker, {})
        beta = metrics.get('beta', 1.0)
        volatility = metrics.get('volatility_annualized_pct', 15) / 100
        sharpe = metrics.get('sharpe_ratio', 0.5)

        # Expected annual return (CAPM-based with Sharpe adjustment)
        market_return = 0.10  # 10% expected market return
        risk_free = 0.05
        expected_return = risk_free + beta * (market_return - risk_free)

        # Adjust by historical Sharpe ratio
        if sharpe > 0:
            expected_return = expected_return * (0.7 + 0.3 * min(sharpe / 1.5, 1.0))

        # Monthly expected return
        monthly_return = expected_return / 12

        # Generate forecast for each month
        forecast_values = [current_value]
        for m in range(1, months + 1):
            # Base case
            forecast_values.append(current_value * (1 + monthly_return) ** m)

        # Bull case: +50% variance to expected return
        bull_values = [current_value * (1 + monthly_return * 1.5) ** m for m in range(months + 1)]
        # Bear case: -50% variance
        bear_values = [current_value * (1 + monthly_return * 0.5) ** m for m in range(months + 1)]

        forecasts[ticker] = {
            "current_value": round(current_value, 2),
            "expected_annual_return_pct": round(expected_return * 100, 2),
            "forecast_12m": round(forecast_values[-1], 2),
            "forecast_6m": round(forecast_values[6], 2) if len(forecast_values) > 6 else None,
            "monthly_values": [round(v, 2) for v in forecast_values],
            "bull_12m": round(bull_values[-1], 2),
            "bear_12m": round(bear_values[-1], 2)
        }

        total_forecast_12m += forecast_values[-1]
        scenarios["bull"].append(round(bull_values[-1], 2))
        scenarios["base"].append(round(forecast_values[-1], 2))
        scenarios["bear"].append(round(bear_values[-1], 2))

    return {
        "current_total": round(total_current, 2),
        "forecast_12m_total": round(total_forecast_12m, 2),
        "expected_return_pct": round(((total_forecast_12m - total_current) / total_current * 100) if total_current > 0 else 0, 2),
        "scenario_12m": {
            "bull": round(sum(scenarios["bull"]), 2),
            "base": round(sum(scenarios["base"]), 2),
            "bear": round(sum(scenarios["bear"]), 2)
        },
        "holdings_forecast": forecasts,
        "forecast_months": months,
        "assumptions": {
            "market_return_pct": 10,
            "risk_free_rate_pct": 5,
            "methodology": "CAPM with Sharpe ratio adjustment"
        }
    }
