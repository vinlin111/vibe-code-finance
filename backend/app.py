"""
MA Crossover Dashboard - Flask Backend API
===========================================
Data is stored in SQLite, refreshed from Yahoo Finance every 12 hours.
News is scraped from Google News RSS (free, no API key).
"""

from flask import Flask, jsonify, request
from flask_cors import CORS
import yfinance as yf
import pandas as pd
import numpy as np
from datetime import datetime
from database import (
    init_db, refresh_all_tickers, get_monthly_data,
    fetch_and_store_data, get_last_refresh, needs_refresh,
    get_events, seed_default_events, add_event,
    update_holdings, get_holdings, get_portfolio_value, forecast_portfolio
)
from news_scraper import fetch_and_categorize_news

app = Flask(__name__)
CORS(app)

TICKERS = ["VOO", "VIOV", "VXUS"]
DATA_PERIOD = "1y"
# Technical indicators configuration
TECHNICAL_INDICATORS = {
    'RSI': {'period': 14, 'overbought': 70, 'oversold': 30},
    'MACD': {'fast': 12, 'slow': 26, 'signal': 9},
    'BBANDS': {'period': 20, 'std_dev': 2},
    'STOCHASTIC': {'k_period': 14, 'd_period': 3}
}
BENCHMARK = "^GSPC"  # S&P 500 as market benchmark
LIMIT_ORDER_DISCOUNTS = {"conservative": 0.01, "moderate": 0.02, "aggressive": 0.03}

# Fama-French factor data URL
FF_FACTORS_URL = "https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/F-F_Research_Data_Factors_CSV.zip"
FF_FACTORS_MOMENTUM_URL = "https://mba.tuck.dartmouth.edu/pages/faculty/ken.french/ftp/F-F_Research_Data_Factors_plus_MOM_CSV.zip"


def fetch_and_analyze_live(ticker: str) -> dict:
    try:
        stock = yf.Ticker(ticker)
        df = stock.history(period=DATA_PERIOD)
        if df.empty:
            return {"error": f"No data for {ticker}"}
        df['MA50'] = df['Close'].rolling(window=50, min_periods=1).mean()
        df['MA200'] = df['Close'].rolling(window=200, min_periods=1).mean()
        latest, previous = df.iloc[-1], df.iloc[-2]
        golden_cross = (previous['MA50'] <= previous['MA200']) and (latest['MA50'] > latest['MA200'])
        death_cross = (previous['MA50'] >= previous['MA200']) and (latest['MA50'] < latest['MA200'])
        trend = "BULLISH" if latest['MA50'] > latest['MA200'] else ("BEARISH" if latest['MA50'] < latest['MA200'] else "NEUTRAL")
        ma_spread = ((latest['MA50'] - latest['MA200']) / latest['MA200']) * 100
        limit_orders = {k: round(float(latest['Close']) * (1 - v), 2) for k, v in LIMIT_ORDER_DISCOUNTS.items()}
        return {
            "signal": {
                "current_price": round(float(latest['Close']), 2),
                "ma50": round(float(latest['MA50']), 2),
                "ma200": round(float(latest['MA200']), 2),
                "golden_cross": bool(golden_cross),
                "death_cross": bool(death_cross),
                "trend": trend,
                "ma_spread_pct": round(float(ma_spread), 2)
            },
            "limit_orders": limit_orders
        }
    except Exception as e:
        return {"error": str(e)}


# ---------- API ENDPOINTS ----------

@app.route('/api/analysis')
def get_analysis():
    return jsonify({"status": "success", "timestamp": datetime.now().isoformat(), "tickers": {t: fetch_and_analyze_live(t) for t in TICKERS}})


@app.route('/api/history')
def get_history():
    ticker = request.args.get('ticker', 'VOO').upper()
    if ticker not in TICKERS:
        return jsonify({"error": f"Use: {', '.join(TICKERS)}"}), 400
    refresh_all_tickers(TICKERS)
    monthly_data = get_monthly_data(ticker, months=24)
    if not monthly_data:
        return jsonify({"error": "No data"}), 404
    return jsonify({"status": "success", "timestamp": datetime.now().isoformat(), "ticker": ticker, "monthly_data": monthly_data})


@app.route('/api/events')
def get_events_api():
    """Get market events from the database."""
    ticker = request.args.get('ticker', None)
    months = request.args.get('months', 24, type=int)
    tickers = [ticker] if ticker and ticker.upper() in TICKERS else None
    events = get_events(tickers=tickers, months=months)
    return jsonify({"status": "success", "events": events})


@app.route('/api/events', methods=['POST'])
def add_event_api():
    """Add a new market event. Body: {date, title, description, type, tickers[], impact_dollar, impact_pct}"""
    data = request.get_json()
    if not all(k in data for k in ['date', 'title', 'description', 'type', 'tickers']):
        return jsonify({"error": "Missing required fields"}), 400
    event_id = add_event(
        date=data['date'], title=data['title'], description=data['description'],
        event_type=data['type'], tickers=data['tickers'],
        impact_dollar=data.get('impact_dollar'), impact_pct=data.get('impact_pct')
    )
    return jsonify({"status": "success", "id": event_id}), 201


@app.route('/api/sync-news')
def sync_news():
    """Fetch news from Google News RSS and store events. Returns count of new events."""
    articles = fetch_and_categorize_news()
    new_count = 0
    for article in articles:
        # Check if we already have this event (same date + first 40 chars of title)
        existing = get_events(tickers=None, months=24)
        already_exists = any(
            e['date'] == article['date'] and e['title'][:40] == article['title'][:40]
            for e in existing
        )
        if not already_exists:
            add_event(
                date=article['date'],
                title=article['title'],
                description=article['description'],
                event_type=article['type'],
                tickers=article['tickers'],
            )
            new_count += 1
    return jsonify({"status": "success", "articles_found": len(articles), "new_events_added": new_count})


@app.route('/api/refresh')
def force_refresh():
    return jsonify({"status": "success", "results": [fetch_and_store_data(t) for t in TICKERS]})


@app.route('/api/health')
def health_check():
    return jsonify({"status": "ok", "database_refresh_status": {t: get_last_refresh(t) or "Not fetched" for t in TICKERS}})


@app.route('/api/risk-metrics')
def get_risk_metrics():
    """Calculate beta, alpha, Sharpe ratio, and other risk metrics for all tickers."""
    try:
        # Fetch data for all tickers and benchmark
        period = "2y"  # Use 2 years for better beta estimation
        data = {}
        for ticker in TICKERS:
            stock = yf.Ticker(ticker)
            df = stock.history(period=period)
            if not df.empty:
                data[ticker] = df['Close']
        
        # Fetch benchmark data
        benchmark = yf.Ticker(BENCHMARK)
        bench_df = benchmark.history(period=period)
        
        if bench_df.empty:
            return jsonify({"error": "Could not fetch benchmark data"}), 500
        
        benchmark_returns = bench_df['Close'].pct_change().dropna()
        
        metrics = {}
        for ticker, prices in data.items():
            returns = prices.pct_change().dropna()
            
            # Align returns with benchmark
            common_index = returns.index.intersection(benchmark_returns.index)
            if len(common_index) < 60:  # Need at least ~3 months of data
                continue
            
            aligned_returns = returns.loc[common_index]
            aligned_benchmark = benchmark_returns.loc[common_index]
            
            # Calculate Beta (covariance / variance)
            covariance = np.cov(aligned_returns, aligned_benchmark)[0][1]
            market_variance = np.var(aligned_benchmark)
            beta = covariance / market_variance if market_variance > 0 else 1.0
            
            # Calculate Alpha (Jensen's alpha)
            excess_returns = aligned_returns - aligned_benchmark.mean()
            alpha = excess_returns.mean() - beta * aligned_benchmark.mean()
            alpha_annualized = alpha * 252 * 100  # Annualized
            
            # Sharpe Ratio (assuming 5% risk-free rate)
            risk_free_rate = 0.05 / 252
            sharpe = (aligned_returns.mean() - risk_free_rate) / aligned_returns.std() * np.sqrt(252)
            
            # Volatility (annualized standard deviation)
            volatility = aligned_returns.std() * np.sqrt(252) * 100
            
            # Max Drawdown
            cumulative = (1 + aligned_returns).cumprod()
            rolling_max = cumulative.expanding().max()
            drawdowns = (cumulative - rolling_max) / rolling_max
            max_drawdown = drawdowns.min() * 100
            
            # Sortino Ratio (downside deviation)
            downside_returns = aligned_returns[aligned_returns < 0]
            downside_std = downside_returns.std() * np.sqrt(252)
            sortino = (aligned_returns.mean() - risk_free_rate) / downside_std * np.sqrt(252) if downside_std > 0 else 0
            
            metrics[ticker] = {
                "beta": round(beta, 3),
                "alpha_annualized_pct": round(alpha_annualized, 2),
                "sharpe_ratio": round(sharpe, 3),
                "sortino_ratio": round(sortino, 3),
                "volatility_annualized_pct": round(volatility, 2),
                "max_drawdown_pct": round(max_drawdown, 2),
                "period_days": len(common_index)
            }
        
        return jsonify({"status": "success", "metrics": metrics, "benchmark": "S&P 500", "period": "2 years"})
    
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


def fetch_fama_french_factors():
    """Fetch Fama-French 3-factor data."""
    try:
        import urllib.request
        import zipfile
        from io import BytesIO
        
        # Fetch F-F 3-factor data
        response = urllib.request.urlopen(FF_FACTORS_URL)
        zip_data = BytesIO(response.read())
        
        with zipfile.ZipFile(zip_data, 'r') as z:
            with z.open(z.namelist()[0]) as f:
                ff_data = f.read().decode('utf-8')
        
        # Parse the data (skip header, convert to DataFrame)
        lines = ff_data.strip().split('\n')
        rows = []
        for line in lines:
            line = line.strip()
            if not line or line.startswith('-') or 'Annual' in line:
                continue
            parts = line.split(',')
            if len(parts) >= 4:
                try:
                    date = str(int(parts[0]))
                    row = {
                        'date': date,
                        'mktrf': float(parts[1]) / 100,  # Market excess return
                        'smb': float(parts[2]) / 100,    # Small minus Big
                        'hml': float(parts[3]) / 100,    # High minus Low (value)
                    }
                    rows.append(row)
                except (ValueError, IndexError):
                    continue
        
        ff_df = pd.DataFrame(rows)
        return ff_df
        
    except Exception as e:
        print(f"Error fetching Fama-French factors: {e}")
        return None


@app.route('/api/fama-french/<ticker>')
def get_fama_french_analysis(ticker):
    """Analyze a ticker using Fama-French 3-factor model."""
    ticker = ticker.upper()
    if ticker not in TICKERS:
        return jsonify({"error": f"Ticker must be one of: {', '.join(TICKERS)}"}), 400
    
    try:
        # Fetch Fama-French factors
        ff_factors = fetch_fama_french_factors()
        if ff_factors is None or ff_factors.empty:
            return jsonify({"error": "Could not fetch Fama-French factor data"}), 500
        
        # Fetch ticker price data
        stock = yf.Ticker(ticker)
        price_df = stock.history(period="3y")
        if price_df.empty:
            return jsonify({"error": f"No data for {ticker}"}), 404
        
        # Calculate monthly returns
        price_df['monthly_return'] = price_df['Close'].pct_change()
        monthly_returns = price_df['monthly_return'].dropna()
        
        # Aggregate to monthly (last day of month)
        monthly_returns = price_df['Close'].resample('ME').last().pct_change().dropna()
        
        # Convert FF factors date column and align
        ff_factors['date'] = pd.to_datetime(ff_factors['date'], format='%Y%m')
        ff_factors = ff_factors.set_index('date')
        ff_factors.index = ff_factors.index.to_period('M')
        
        # Align returns with factors
        ticker_returns = monthly_returns.resample('ME').last()
        
        # Create matching date index
        common_dates = []
        for date in ticker_returns.index:
            period = date.to_period('M')
            if period in ff_factors.index:
                common_dates.append(period)
        
        if len(common_dates) < 36:
            return jsonify({"error": f"Insufficient aligned data (need 36 months, have {len(common_dates)})"}), 400
        
        # Align data
        y = ticker_returns.loc[ticker_returns.index.to_period('M').isin(common_dates)] - 0.005/2  # Subtract risk-free
        
        ff_aligned = ff_factors.loc[[d for d in common_dates if d in ff_factors.index]]
        
        # Fama-French 3-factor regression using numpy
        X = pd.DataFrame({
            'MKT': ff_aligned['mktrf'] if 'mktrf' in ff_aligned.columns else ff_aligned.iloc[:, 0],
            'SMB': ff_aligned['smb'] if 'smb' in ff_aligned.columns else ff_aligned.iloc[:, 1],
            'HML': ff_aligned['hml'] if 'hml' in ff_aligned.columns else ff_aligned.iloc[:, 2],
        }).values
        
        y_vals = y.values.flatten()
        
        # Add constant column
        X_const = np.column_stack((np.ones(X.shape[0]), X))
        
        # OLS: beta = (X'X)^-1 X'y
        XTX = X_const.T @ X_const
        XTy = X_const.T @ y_vals
        params = np.linalg.solve(XTX, XTy)
        
        # Predictions and R-squared
        y_pred = X_const @ params
        ss_res = np.sum((y_vals - y_pred) ** 2)
        ss_tot = np.sum((y_vals - np.mean(y_vals)) ** 2)
        r_squared = 1 - (ss_res / ss_tot) if ss_tot > 0 else 0
        n = len(y_vals)
        k = X.shape[1]  # number of factors (3)
        adj_r_squared = 1 - (1 - r_squared) * (n - 1) / (n - k - 1) if n > k + 1 else r_squared
        
        alpha = params[0] * 12 * 100  # Annualized alpha
        market_beta = params[1]
        smb_beta = params[2]
        hml_beta = params[3]
        
        return jsonify({
            "status": "success",
            "ticker": ticker,
            "factor_loadings": {
                "market_beta": round(float(market_beta), 4),
                "size_effect_smb": round(float(smb_beta), 4),
                "value_effect_hml": round(float(hml_beta), 4),
            },
            "alpha_annualized_pct": round(float(alpha), 2),
            "r_squared": round(float(r_squared), 4),
            "adj_r_squared": round(float(adj_r_squared), 4),
            "observations": n,
            "interpretation": {
                "market_beta": "High" if abs(market_beta) > 1.2 else "Normal" if abs(market_beta) > 0.8 else "Low",
                "size_exposure": f"{'Positive' if smb_beta > 0 else 'Negative'} exposure to small-cap factor ({'favors small caps' if smb_beta > 0.3 else 'favors large caps' if smb_beta < -0.3 else 'neutral'})",
                "value_exposure": f"{'Value-oriented' if hml_beta > 0.2 else 'Growth-oriented' if hml_beta < -0.2 else 'Neutral'} (HML: {hml_beta:.4f})"
            }
        })
        
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


@app.route('/api/fama-french-all')
def get_fama_french_all():
    """Get Fama-French analysis for all tickers."""
    results = {}
    for ticker in TICKERS:
        result = get_fama_french_analysis(ticker)
        data = result.get_json()
        if 'error' not in data:
            results[ticker] = data
        else:
            results[ticker] = {"error": data.get('error')}
    return jsonify({"status": "success", "factors": results})


# ---------- HOLDINGS & PORTFOLIO ENDPOINTS ----------

@app.route('/api/holdings', methods=['GET'])
def get_holdings_api():
    """Get current holdings."""
    try:
        holdings = get_holdings()
        return jsonify({"status": "success", "holdings": holdings})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route('/api/holdings', methods=['POST'])
def update_holdings_api():
    """Update holdings for a ticker. Body: {ticker, shares, price (optional)}"""
    try:
        data = request.get_json()
        if not all(k in data for k in ['ticker', 'shares']):
            return jsonify({"error": "Missing ticker or shares"}), 400
        
        ticker = data['ticker'].upper()
        shares = float(data['shares'])
        price = float(data.get('price', 0))
        
        result = update_holdings(ticker, shares, price)
        return jsonify({"status": "success", "holding": result})
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route('/api/portfolio')
def get_portfolio_api():
    """Get current portfolio value with live prices."""
    try:
        holdings = get_holdings()
        if not holdings:
            return jsonify({"status": "success", "portfolio": {"total_value": 0, "total_cost": 0, "total_gain_loss": 0, "total_gain_loss_pct": 0, "holdings": []}})
        
        # Fetch live prices
        current_prices = {}
        for h in holdings:
            try:
                stock = yf.Ticker(h['ticker'])
                df = stock.history(period='1d')
                if not df.empty:
                    current_prices[h['ticker']] = round(float(df.iloc[-1]['Close']), 2)
            except:
                current_prices[h['ticker']] = h.get('avg_cost', 0)
        
        portfolio = get_portfolio_value(holdings, current_prices)
        return jsonify({"status": "success", "portfolio": portfolio})
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


# ---------- TECHNICAL ANALYSIS & FORECASTING ENDPOINTS ----------

def calculate_technical_indicators(df):
    """Calculate RSI, MACD, Bollinger Bands, Stochastic, and other technical indicators."""
    # RSI
    delta = df['Close'].diff()
    gain = (delta.where(delta > 0, 0)).rolling(window=14).mean()
    loss = (-delta.where(delta < 0, 0)).rolling(window=14).mean()
    rs = gain / loss
    df['RSI'] = 100 - (100 / (1 + rs))
    
    # MACD
    ema_fast = df['Close'].ewm(span=12, adjust=False).mean()
    ema_slow = df['Close'].ewm(span=26, adjust=False).mean()
    df['MACD'] = ema_fast - ema_slow
    df['MACD_Signal'] = df['MACD'].ewm(span=9, adjust=False).mean()
    df['MACD_Hist'] = df['MACD'] - df['MACD_Signal']
    
    # Bollinger Bands
    df['BB_Mid'] = df['Close'].rolling(window=20).mean()
    bb_std = df['Close'].rolling(window=20).std()
    df['BB_Upper'] = df['BB_Mid'] + (2 * bb_std)
    df['BB_Lower'] = df['BB_Mid'] - (2 * bb_std)
    df['BB_Width'] = (df['BB_Upper'] - df['BB_Lower']) / df['BB_Mid'] * 100
    
    # Stochastic Oscillator
    low_14 = df['Low'].rolling(window=14).min()
    high_14 = df['High'].rolling(window=14).max()
    df['%K'] = (df['Close'] - low_14) / (high_14 - low_14) * 100
    df['%D'] = df['%K'].rolling(window=3).mean()
    
    # Volume indicators
    df['Vol_SMA20'] = df['Volume'].rolling(window=20).mean()
    df['Vol_Ratio'] = df['Volume'] / df['Vol_SMA20']
    
    return df


def generate_technical_signals(df):
    """Generate buy/sell signals from technical indicators."""
    signals = []
    latest = df.iloc[-1]
    
    # RSI signals
    rsi = latest.get('RSI', 50)
    if not np.isnan(rsi):
        if rsi < 30:
            signals.append({"indicator": "RSI", "signal": "BUY", "value": round(rsi, 1), 
                          "reason": f"RSI at {rsi:.1f} indicates oversold conditions - potential bounce"})
        elif rsi > 70:
            signals.append({"indicator": "RSI", "signal": "SELL", "value": round(rsi, 1),
                          "reason": f"RSI at {rsi:.1f} indicates overbought conditions - potential pullback"})
        else:
            signals.append({"indicator": "RSI", "signal": "NEUTRAL", "value": round(rsi, 1),
                          "reason": f"RSI at {rsi:.1f} is in neutral territory"})
    
    # MACD signals
    macd = latest.get('MACD', 0)
    macd_signal = latest.get('MACD_Signal', 0)
    if not np.isnan(macd) and not np.isnan(macd_signal):
        if macd > macd_signal:
            signals.append({"indicator": "MACD", "signal": "BUY", "value": round(macd - macd_signal, 3),
                          "reason": "MACD line above signal line - bullish momentum"})
        else:
            signals.append({"indicator": "MACD", "signal": "SELL", "value": round(macd - macd_signal, 3),
                          "reason": "MACD line below signal line - bearish momentum"})
    
    # Bollinger Bands signals
    bb_upper = latest.get('BB_Upper', 0)
    bb_lower = latest.get('BB_Lower', 0)
    if not np.isnan(bb_upper) and not np.isnan(bb_lower) and bb_upper != 0:
        price = latest['Close']
        if price >= bb_upper:
            signals.append({"indicator": "Bollinger Bands", "signal": "SELL", "value": round(price, 2),
                          "reason": "Price at upper Bollinger Band - potential reversal down"})
        elif price <= bb_lower:
            signals.append({"indicator": "Bollinger Bands", "signal": "BUY", "value": round(price, 2),
                          "reason": "Price at lower Bollinger Band - potential reversal up"})
    
    # Stochastic signals
    k = latest.get('%K', 50)
    d = latest.get('%D', 50)
    if not np.isnan(k) and not np.isnan(d):
        if k > 80 and d > 80:
            signals.append({"indicator": "Stochastic", "signal": "SELL", "value": round(k, 1),
                          "reason": f"Stochastic overbought (%K={k:.1f}, %D={d:.1f})"})
        elif k < 20 and d < 20:
            signals.append({"indicator": "Stochastic", "signal": "BUY", "value": round(k, 1),
                          "reason": f"Stochastic oversold (%K={k:.1f}, %D={d:.1f})"})
    
    # Volume signal
    vol_ratio = latest.get('Vol_Ratio', 1)
    if not np.isnan(vol_ratio):
        if vol_ratio > 1.5:
            signals.append({"indicator": "Volume", "signal": "STRONG", "value": round(vol_ratio, 2),
                          "reason": f"Abnormal volume ({vol_ratio:.1f}x average) - potential breakout"})
    
    # Consolidate overall signal
    buy_count = sum(1 for s in signals if s['signal'] in ['BUY', 'STRONG'])
    sell_count = sum(1 for s in signals if s['signal'] == 'SELL')
    
    if buy_count > sell_count:
        overall = "BULLISH"
    elif sell_count > buy_count:
        overall = "BEARISH"
    else:
        overall = "NEUTRAL"
    
    return {
        "overall_signal": overall,
        "signal_strength": f"{buy_count} bullish, {sell_count} bearish",
        "indicators": signals
    }


def run_monte_carlo(df, days=90, simulations=10000, confidence_levels=[5, 25, 50, 75, 95]):
    """Run Monte Carlo simulation for price prediction."""
    returns = df['Close'].pct_change().dropna()
    daily_mu = returns.mean()
    daily_sigma = returns.std()
    
    # Geometric Brownian Motion parameters
    S0 = df['Close'].iloc[-1]
    mu = daily_mu * 252  # Annualized
    sigma = daily_sigma * np.sqrt(252)
    
    dt = 1 / 252
    simulations_array = np.zeros((simulations, days + 1))
    simulations_array[:, 0] = S0
    
    # Run Monte Carlo
    for t in range(1, days + 1):
        z = np.random.standard_normal(simulations)
        simulations_array[:, t] = simulations_array[:, t-1] * np.exp(
            (mu - sigma**2 / 2) * dt + sigma * np.sqrt(dt) * z
        )
    
    # Calculate statistics
    results = {}
    for level in confidence_levels:
        pctile = np.percentile(simulations_array[:, -1], level)
        results[f'p{level}'] = round(float(pctile), 2)
    
    # Percentile bands
    median = np.median(simulations_array[:, -1])
    p5 = np.percentile(simulations_array[:, -1], 5)
    p25 = np.percentile(simulations_array[:, -1], 25)
    p75 = np.percentile(simulations_array[:, -1], 75)
    p95 = np.percentile(simulations_array[:, -1], 95)
    
    # Calculate VaR
    var_95 = np.percentile(simulations_array[:, -1] / S0 - 1, 5) * 100
    cvar_95 = np.mean(simulations_array[:, -1][simulations_array[:, -1] / S0 - 1 <= var_95/100]) / S0 - 1
    
    # Path data for charting (sample percentiles over time)
    path_data = []
    for i in range(0, days + 1, max(1, days // 30)):
        day_data = {
            "day": i,
            "p5": round(float(np.percentile(simulations_array[:, i], 5)), 2),
            "p25": round(float(np.percentile(simulations_array[:, i], 25)), 2),
            "p50": round(float(np.percentile(simulations_array[:, i], 50)), 2),
            "p75": round(float(np.percentile(simulations_array[:, i], 75)), 2),
            "p95": round(float(np.percentile(simulations_array[:, i], 95)), 2)
        }
        path_data.append(day_data)
    
    return {
        "current_price": round(float(S0), 2),
        "expected_return_90d": round(float(np.exp(mu * dt * days) - 1) * 100, 2),
        "scenarios": {
            "bear": {"p5": p5, "p25": p25},
            "base": {"median": median, "p25": p25, "p75": p75},
            "bull": {"p75": p75, "p95": p95}
        },
        "target_prices": {
            "bear_case": round(p5, 2),
            "base_case": round(median, 2),
            "bull_case": round(p95, 2)
        },
        "return_forecast": {
            "bear_case_pct": round((p5 - S0) / S0 * 100, 2),
            "base_case_pct": round((median - S0) / S0 * 100, 2),
            "bull_case_pct": round((p95 - S0) / S0 * 100, 2)
        },
        "risk_metrics": {
            "var_95_pct": round(var_95, 2),
            "cvar_95_pct": round(cvar_95 * 100, 2),
            "probability_of_loss": round(float(np.mean(simulations_array[:, -1] < S0) * 100), 1),
            "probability_of_gain": round(float(np.mean(simulations_array[:, -1] > S0) * 100), 1),
        },
        "simulation_path": path_data
    }


def analyze_sentiment(events, ticker=None):
    """Analyze sentiment from recent events/news."""
    sentiment_scores = {"positive": 0, "negative": 0, "neutral": 0}
    relevant_events = events
    if ticker:
        relevant_events = [e for e in events if ticker in e.get('tickers', []) or not e.get('tickers')]
    
    for event in relevant_events[:50]:  # Analyze last 50 events
        event_type = event.get('type', '').lower()
        if 'positive' in event_type or 'bullish' in event_type or 'growth' in event_type:
            sentiment_scores['positive'] += 1
        elif 'negative' in event_type or 'bearish' in event_type or 'decline' in event_type:
            sentiment_scores['negative'] += 1
        else:
            sentiment_scores['neutral'] += 1
    
    total = sum(sentiment_scores.values()) or 1
    if sentiment_scores['positive'] > sentiment_scores['negative']:
        sentiment = "Positive"
    elif sentiment_scores['negative'] > sentiment_scores['positive']:
        sentiment = "Negative"
    else:
        sentiment = "Neutral"
    
    return {
        "overall_sentiment": sentiment,
        "scores": sentiment_scores,
        "positive_pct": round(sentiment_scores['positive'] / total * 100, 1),
        "negative_pct": round(sentiment_scores['negative'] / total * 100, 1),
        "neutral_pct": round(sentiment_scores['neutral'] / total * 100, 1),
        "events_analyzed": min(len(relevant_events), 50)
    }


def get_price_predictions(ticker, df):
    """Generate price predictions based on historical patterns and seasonality."""
    returns = df['Close'].pct_change().dropna()
    current_price = df['Close'].iloc[-1]
    
    # Historical monthly returns
    df_monthly = df['Close'].resample('ME').last().pct_change().dropna()
    
    # Seasonal patterns (last 3 years same month)
    current_month = datetime.now().month
    seasonal_returns = []
    
    # Calculate forward returns
    forward_30 = df['Close'].pct_change(30).iloc[-1]
    forward_60 = df['Close'].pct_change(60).iloc[-1]
    forward_90 = df['Close'].pct_change(90).iloc[-1]
    
    # Mean reversion signal
    ma50 = df['Close'].rolling(window=50).mean().iloc[-1]
    z_score = (current_price - ma50) / df['Close'].rolling(window=50).std().iloc[-1]
    
    mean_reversion = "Above average" if z_score > 1 else "Below average" if z_score < -1 else "Normal"
    
    # Momentum
    momentum_20 = (current_price / df['Close'].iloc[-20] - 1) * 100 if len(df) > 20 else 0
    momentum_50 = (current_price / df['Close'].iloc[-50] - 1) * 100 if len(df) > 50 else 0
    
    return {
        "current_price": round(float(current_price), 2),
        "recent_performance": {
            "1_month_pct": round(float(forward_30) * 100, 2),
            "2_month_pct": round(float(forward_60) * 100, 2),
            "3_month_pct": round(float(forward_90) * 100, 2),
        },
        "momentum": {
            "20_day_momentum_pct": round(float(momentum_20), 2),
            "50_day_momentum_pct": round(float(momentum_50), 2),
            "trend": "Strong up" if momentum_20 > 5 else "Strong down" if momentum_20 < -5 else "Sideways"
        },
        "mean_reversion": {
            "z_score_50": round(float(z_score), 2),
            "position": mean_reversion,
            "implication": f"Price is {mean_reversion.lower()} relative to 50-day MA - {'potential pullback' if z_score > 1.5 else 'potential bounce' if z_score < -1.5 else 'stable'}"
        }
    }


# ---------- BACKTESTING & VALIDATION ----------

def backtest_signals(df):
    """Test how accurate each technical indicator's signals would have been historically."""
    df = calculate_technical_indicators(df)
    results = {
        'RSI': {'correct': 0, 'total': 0, 'win_rate': 0, 'avg_return_on_signal': 0},
        'MACD': {'correct': 0, 'total': 0, 'win_rate': 0, 'avg_return_on_signal': 0},
        'Stochastic': {'correct': 0, 'total': 0, 'win_rate': 0, 'avg_return_on_signal': 0},
        'Bollinger Bands': {'correct': 0, 'total': 0, 'win_rate': 0, 'avg_return_on_signal': 0},
        'overall': {'correct': 0, 'total': 0, 'win_rate': 0}
    }
    
    forward_window = 5  # 5-day forward return
    
    for i in range(len(df) - forward_window):
        row = df.iloc[i]
        future_return = (df['Close'].iloc[i + forward_window] - row['Close']) / row['Close']
        
        # RSI backtest
        rsi = row.get('RSI')
        if not np.isnan(rsi):
            if rsi < 30:  # Should buy
                results['RSI']['total'] += 1
                if future_return > 0:
                    results['RSI']['correct'] += 1
            elif rsi > 70:  # Should sell
                results['RSI']['total'] += 1
                if future_return < 0:
                    results['RSI']['correct'] += 1
        
        # MACD backtest
        macd = row.get('MACD')
        macd_signal = row.get('MACD_Signal')
        if not np.isnan(macd) and not np.isnan(macd_signal):
            if macd > macd_signal:  # Bullish
                results['MACD']['total'] += 1
                if future_return > 0:
                    results['MACD']['correct'] += 1
            else:
                results['MACD']['total'] += 1
                if future_return < 0:
                    results['MACD']['correct'] += 1
        
        # Stochastic backtest
        k = row.get('%K')
        if not np.isnan(k):
            if k < 20:  # Oversold buy
                results['Stochastic']['total'] += 1
                if future_return > 0:
                    results['Stochastic']['correct'] += 1
            elif k > 80:  # Overbought sell
                results['Stochastic']['total'] += 1
                if future_return < 0:
                    results['Stochastic']['correct'] += 1
    
    # Calculate win rates
    for indicator in results:
        if indicator == 'overall':
            continue
        if results[indicator]['total'] > 0:
            results[indicator]['win_rate'] = round(results[indicator]['correct'] / results[indicator]['total'] * 100, 1)
    
    # Overall
    total_correct = sum(results[k]['correct'] for k in results if k != 'overall')
    total_signals = sum(results[k]['total'] for k in results if k != 'overall')
    if total_signals > 0:
        results['overall']['correct'] = total_correct
        results['overall']['total'] = total_signals
        results['overall']['win_rate'] = round(total_correct / total_signals * 100, 1)
    
    return results


def backtest_monte_carlo(df, lookback_years=2):
    """Test Monte Carlo calibration by comparing predicted vs actual outcomes historically."""
    # Split data: use first portion for training parameters, second for validation
    min_rows = lookback_years * 252
    if len(df) < min_rows:
        return {"error": f"Need at least {lookback_years} years of data for backtest"}
    
    train_end = int(len(df) * 0.7)
    train_data = df.iloc[:train_end]
    test_data = df.iloc[train_end:]
    
    # Calculate parameters from training
    train_returns = train_data['Close'].pct_change().dropna()
    mu = train_returns.mean() * 252
    sigma = train_returns.std() * np.sqrt(252)
    S0 = test_data['Close'].iloc[0]
    
    # Simulate paths for the test period length
    test_days = len(test_data) - 1
    simulations = 5000
    
    sim_final = []
    for t in range(simulations):
        daily_returns = np.random.normal(mu/252, sigma/np.sqrt(252), test_days)
        final_price = S0 * np.prod(1 + daily_returns)
        sim_final.append(final_price)
    
    actual_final = test_data['Close'].iloc[-1]
    
    # Check how well actual falls within predicted range
    p5 = np.percentile(sim_final, 5)
    p25 = np.percentile(sim_final, 25)
    p50 = np.percentile(sim_final, 50)
    p75 = np.percentile(sim_final, 75)
    p95 = np.percentile(sim_final, 95)
    
    within_range = p5 <= actual_final <= p95
    within_iqr = p25 <= actual_final <= p75
    
    # Accuracy score (0-100)
    dist_from_median = abs(actual_final - p50) / S0
    accuracy = max(0, 100 - dist_from_median * 100)
    
    return {
        "test_period": f"{test_data.index[0].date()} to {test_data.index[-1].date()}",
        "test_days": test_days,
        "actual_predicted": {
            "actual_final_price": round(float(actual_final), 2),
            "predicted_median": round(float(p50), 2),
            "error_pct": round(float((actual_final - p50) / S0 * 100), 2)
        },
        "calibration": {
            "predicted_range": {"p5": round(p5, 2), "p95": round(p95, 2)},
            "actual_within_range": bool(within_range),
            "actual_within_iqr": bool(within_iqr),
            "accuracy_score": round(accuracy, 1)
        },
        "parameters": {
            "trained_mu": round(float(mu), 4),
            "trained_sigma": round(float(sigma), 4)
        }
    }


def calculate_signal_consecutive_accuracy(df):
    """Calculate longest winning streak and consistency of signals."""
    df = calculate_technical_indicators(df)
    forward_return_10 = df['Close'].shift(-10) / df['Close'] - 1
    
    bullish_periods = (df['RSI'] < 35) | ((df['MACD'] > df['MACD_Signal']) & (df['MACD'] > 0))
    bearish_periods = (df['RSI'] > 65) | ((df['MACD'] < df['MACD_Signal']) & (df['MACD'] < 0))
    
    # How often were bullish signals followed by positive returns?
    bullish_correct = (forward_return_10[bullish_periods] > 0).sum()
    bullish_total = bullish_periods.sum()
    bullish_accuracy = bullish_correct / max(bullish_total, 1) * 100
    
    # How often were bearish signals followed by negative returns?
    bearish_correct = (forward_return_10[bearish_periods] < 0).sum()
    bearish_total = bearish_periods.sum()
    bearish_accuracy = bearish_correct / max(bearish_total, 1) * 100
    
    # Find max drawdown during signal periods
    max_dd = 0
    peak = df['Close'].iloc[0]
    for price in df['Close']:
        if price > peak:
            peak = price
        dd = (peak - price) / peak * 100
        if dd > max_dd:
            max_dd = dd
    
    # Sharpe ratio of buy-and-hold in this period
    total_return = (df['Close'].iloc[-1] / df['Close'].iloc[0] - 1) * 100
    daily_returns = df['Close'].pct_change().dropna()
    sharpe = (daily_returns.mean() / daily_returns.std() * np.sqrt(252)) if daily_returns.std() > 0 else 0
    
    return {
        "bullish_signal_accuracy": round(float(bullish_accuracy), 1),
        "bearish_signal_accuracy": round(float(bearish_accuracy), 1),
        "total_signals": int(bullish_total + bearish_total),
        "bullish_signals": int(bullish_total),
        "bearish_signals": int(bearish_total),
        "max_drawdown_during_period": round(float(max_dd), 1),
        "buy_hold_return": round(float(total_return), 1),
        "period_sharpe": round(float(sharpe), 2)
    }


@app.route('/api/backtest/<ticker>')
def backtest_ticker(ticker):
    """Backtest analysis accuracy for a ticker."""
    ticker = ticker.upper()
    if ticker not in TICKERS:
        return jsonify({"error": f"Ticker must be one of: {', '.join(TICKERS)}"}), 400
    
    try:
        period = request.args.get('period', '2y')  # Use 2 years for meaningful backtest
        start = request.args.get('start')
        end = request.args.get('end')
        
        stock = yf.Ticker(ticker)
        if start and end:
            df = stock.history(start=start, end=end)
        else:
            df = stock.history(period=period)
        
        if len(df) < 60:
            return jsonify({"error": f"Need at least 60 data points, have {len(df)}"}), 400
        
        # Run all backtests
        signal_backtest = backtest_signals(df)
        mc_backtest = backtest_monte_carlo(df)
        signal_accuracy = calculate_signal_consecutive_accuracy(df)
        
        # Overall confidence score (0-100)
        components = []
        if signal_backtest['overall']['total'] > 10:
            components.append(signal_backtest['overall']['win_rate'])
        components.append(signal_accuracy['bullish_signal_accuracy'] if signal_accuracy['bullish_signal_accuracy'] > 0 else 50)
        components.append(signal_accuracy['bearish_signal_accuracy'] if signal_accuracy['bearish_signal_accuracy'] > 0 else 50)
        if isinstance(mc_backtest, dict) and 'calibration' in mc_backtest:
            components.append(mc_backtest['calibration']['accuracy_score'])
        
        overall_confidence = sum(components) / len(components) if components else 50
        
        # Grade
        if overall_confidence >= 75:
            grade = "A"
        elif overall_confidence >= 65:
            grade = "B"
        elif overall_confidence >= 55:
            grade = "C"
        elif overall_confidence >= 45:
            grade = "D"
        else:
            grade = "F"
        
        return jsonify({
            "status": "success",
            "ticker": ticker,
            "analysis_period": {
                "start": df.index[0].date(),
                "end": df.index[-1].date(),
                "trading_days": len(df)
            },
            "overall_confidence": round(overall_confidence, 1),
            "grade": grade,
            "signal_backtest": signal_backtest,
            "monte_carlo_backtest": mc_backtest,
            "signal_accuracy_detail": signal_accuracy,
            "confidence_factors": {
                "signal_win_rate": signal_backtest['overall']['win_rate'] if signal_backtest['overall']['total'] > 0 else "N/A",
                "bullish_accuracy": signal_accuracy['bullish_signal_accuracy'],
                "bearish_accuracy": signal_accuracy['bearish_signal_accuracy'],
                "mc_calibration": mc_backtest.get('calibration', {}).get('accuracy_score', 'N/A') if isinstance(mc_backtest, dict) else 'N/A'
            }
        })
        
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


@app.route('/api/backtest-all')
def backtest_all():
    """Backtest all tickers."""
    results = {}
    for ticker in TICKERS:
        resp = backtest_ticker(ticker)
        data = resp.get_json()
        results[ticker] = data
    return jsonify({"status": "success", "backtest_results": results})


def analyze_macro_factors():
    """Analyze macroeconomic factors affecting the portfolio."""
    try:
        vix = yf.Ticker("^VIX")
        vix_data = vix.history(period="5d")
        current_vix = float(vix_data['Close'].iloc[-1]) if not vix_data.empty else 20
    except:
        current_vix = 20
    
    try:
        tn10y = yf.Ticker("^TNX")
        tn10_data = tn10y.history(period="5d")
        current_yield = float(tn10_data['Close'].iloc[-1]) / 10 if not tn10_data.empty else 4.0
    except:
        current_yield = 4.0
    
    try:
        dxy = yf.Ticker("DX-Y.NYB")
        dxy_data = dxy.history(period="5d")
        current_dxy = float(dxy_data['Close'].iloc[-1]) if not dxy_data.empty else 100
    except:
        current_dxy = 100
    
    macro_factors = {
        "vix": {
            "current": round(current_vix, 2),
            "interpretation": "Low volatility environment" if current_vix < 20 else "Elevated volatility - caution advised" if current_vix < 30 else "High volatility - expect large swings",
            "signal": "Neutral" if current_vix < 25 else "Caution"
        },
        "treasury_yield_10y": {
            "current": round(current_yield, 2),
            "interpretation": "Falling rates bullish for equities" if current_yield < 4 else "Rising rates may pressure valuations" if current_yield > 5 else "Moderate rate environment",
            "signal": "Positive" if current_yield < 4.5 else "Neutral"
        },
        "dollar_index": {
            "current": round(current_dxy, 2),
            "interpretation": "Strong dollar - headwinds for international (VXUS)" if current_dxy > 105 else "Weak dollar - supportive for international" if current_dxy < 100 else "Neutral dollar impact",
            "signal": "Strong" if current_dxy > 105 else "Weak" if current_dxy < 100 else "Neutral"
        }
    }
    
    return macro_factors


@app.route('/api/technical-analysis/<ticker>')
def get_technical_analysis(ticker):
    """Get comprehensive technical analysis for a ticker."""
    ticker = ticker.upper()
    if ticker not in TICKERS:
        return jsonify({"error": f"Ticker must be one of: {', '.join(TICKERS)}"}), 400
    
    try:
        stock = yf.Ticker(ticker)
        # Support date ranges
        start = request.args.get('start')
        end = request.args.get('end')
        period = request.args.get('period', '1y')
        
        if start and end:
            df = stock.history(start=start, end=end)
        else:
            df = stock.history(period=period)
        
        if df.empty:
            return jsonify({"error": "No data for date range"}), 404
        
        df = calculate_technical_indicators(df)
        signals = generate_technical_signals(df)
        predictions = get_price_predictions(ticker, df)
        
        # Get last 20 candles for charting
        chart_data = []
        for date, row in df.tail(100).iterrows():
            chart_data.append({
                "date": date.strftime('%Y-%m-%d'),
                "close": round(float(row['Close']), 2),
                "open": round(float(row['Open']), 2),
                "high": round(float(row['High']), 2),
                "low": round(float(row['Low']), 2),
                "volume": int(row['Volume']),
                "rsi": round(float(row.get('RSI', 50)), 1),
                "macd": round(float(row.get('MACD', 0)), 3),
                "bb_upper": round(float(row.get('BB_Upper', 0)), 2),
                "bb_lower": round(float(row.get('BB_Lower', 0)), 2)
            })
        
        return jsonify({
            "status": "success",
            "ticker": ticker,
            "period": f"{df.index[0].date()} to {df.index[-1].date()}",
            "technical_signals": signals,
            "price_predictions": predictions,
            "chart_data": chart_data,
            "current_levels": {
                "support": [round(float(df['Low'].rolling(window=20).min().tail(3).min()), 2),
                           round(float(df['Close'].rolling(window=50).quantile(0.1).iloc[-1]), 2)],
                "resistance": [round(float(df['High'].rolling(window=20).max().tail(3).max()), 2),
                              round(float(df['Close'].rolling(window=50).quantile(0.9).iloc[-1]), 2)]
            }
        })
        
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


@app.route('/api/monte-carlo/<ticker>')
def get_monte_carlo(ticker):
    """Run Monte Carlo simulation for price prediction."""
    ticker = ticker.upper()
    if ticker not in TICKERS:
        return jsonify({"error": f"Ticker must be one of: {', '.join(TICKERS)}"}), 400
    
    try:
        days = request.args.get('days', 90, type=int)
        simulations = request.args.get('simulations', 10000, type=int)
        period = request.args.get('period', '2y')  # More data for simulation
        
        # Support date ranges
        start = request.args.get('start')
        end = request.args.get('end')
        
        stock = yf.Ticker(ticker)
        if start and end:
            df = stock.history(start=start, end=end)
        else:
            df = stock.history(period=period)
        
        if df.empty:
            return jsonify({"error": "No data for date range"}), 404
        
        result = run_monte_carlo(df, days=days, simulations=simulations)
        
        return jsonify({
            "status": "success",
            "ticker": ticker,
            "simulation_params": {
                "days": days,
                "simulations": simulations,
                "data_period": period,
                "trading_days": days
            },
            "monte_carlo": result
        })
        
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


@app.route('/api/forecast-analysis/<ticker>')
def get_forecast_analysis(ticker):
    """Comprehensive forecast analysis combining all factors."""
    ticker = ticker.upper()
    if ticker not in TICKERS:
        return jsonify({"error": f"Ticker must be one of: {', '.join(TICKERS)}"}), 400
    
    try:
        # Get technical analysis
        stock = yf.Ticker(ticker)
        period = request.args.get('period', '1y')
        df = stock.history(period=period)
        
        if df.empty:
            return jsonify({"error": "No data"}), 404
        
        df = calculate_technical_indicators(df)
        tech_signals = generate_technical_signals(df)
        
        # Get Monte Carlo predictions
        mc_result = run_monte_carlo(df, days=90, simulations=5000)
        
        # Get sentiment analysis
        events = get_events(tickers=[ticker], months=3)
        sentiment = analyze_sentiment(events, ticker)
        
        # Get macro factors
        macro = analyze_macro_factors()
        
        # Historical patterns
        predictions = get_price_predictions(ticker, df)
        
        # Consolidated recommendation
        bullish_factors = []
        bearish_factors = []
        reasons = []
        
        # Tech signals
        if tech_signals['overall_signal'] == 'BULLISH':
            bullish_factors.append("Technical indicators show bullish setup")
        elif tech_signals['overall_signal'] == 'BEARISH':
            bearish_factors.append("Technical indicators show bearish setup")
        
        # Sentiment
        if sentiment['overall_sentiment'] == 'Positive':
            bullish_factors.append("Recent news sentiment is positive")
        elif sentiment['overall_sentiment'] == 'Negative':
            bearish_factors.append("Recent news sentiment is negative")
        
        # MC prediction
        if mc_result['return_forecast']['base_case_pct'] > 0:
            bullish_factors.append(f"Monte Carlo shows {mc_result['return_forecast']['base_case_pct']:.1f}% expected return (median)")
        else:
            bearish_factors.append(f"Monte Carlo shows {abs(mc_result['return_forecast']['base_case_pct']):.1f}% expected decline (median)")
        
        # Momentum
        if predictions['momentum']['20_day_momentum_pct'] > 0:
            bullish_factors.append(f"Positive 20-day momentum (+{predictions['momentum']['20_day_momentum_pct']:.1f}%)")
        else:
            bearish_factors.append(f"Negative 20-day momentum ({predictions['momentum']['20_day_momentum_pct']:.1f}%)")
        
        # Mean reversion
        if predictions['mean_reversion']['z_score_50'] < -1:
            bullish_factors.append("Price below 50-MA - potential oversold bounce")
        elif predictions['mean_reversion']['z_score_50'] > 1:
            bearish_factors.append("Price above 50-MA - potential pullback")
        
        # VIX factor
        if macro['vix']['current'] > 30:
            bearish_factors.append("High VIX suggests increased market risk")
        elif macro['vix']['current'] < 15:
            bullish_factors.append("Low VIX suggests complacent market environment")
        
        overall_score = len(bullish_factors) - len(bearish_factors)
        if overall_score > 2:
            recommendation = "STRONG BUY"
        elif overall_score > 0:
            recommendation = "BUY"
        elif overall_score == 0:
            recommendation = "HOLD/NEUTRAL"
        elif overall_score > -2:
            recommendation = "CAUTIOUS"
        else:
            recommendation = "SELL"
        
        # Get backtest/validation data
        try:
            longer_df = stock.history(period='2y')
            if len(longer_df) >= 60:
                signal_backtest = backtest_signals(longer_df)
                mc_backtest = backtest_monte_carlo(longer_df)
                signal_accuracy = calculate_signal_consecutive_accuracy(longer_df)
                components = []
                if signal_backtest['overall']['total'] > 10:
                    components.append(signal_backtest['overall']['win_rate'])
                components.append(signal_accuracy['bullish_signal_accuracy'] if signal_accuracy['bullish_signal_accuracy'] > 0 else 50)
                components.append(signal_accuracy['bearish_signal_accuracy'] if signal_accuracy['bearish_signal_accuracy'] > 0 else 50)
                if isinstance(mc_backtest, dict) and 'calibration' in mc_backtest:
                    components.append(mc_backtest['calibration']['accuracy_score'])
                overall_confidence = sum(components) / len(components) if components else 50
                grade = "A" if overall_confidence >= 75 else "B" if overall_confidence >= 65 else "C" if overall_confidence >= 55 else "D" if overall_confidence >= 45 else "F"
            else:
                overall_confidence = 50
                grade = "C"
                signal_backtest = None
                mc_backtest = None
                signal_accuracy = None
        except:
            overall_confidence = 50
            grade = "C"
            signal_backtest = None
            mc_backtest = None
            signal_accuracy = None

        return jsonify({
            "status": "success",
            "ticker": ticker,
            "timestamp": datetime.now().isoformat(),
            "recommendation": {
                "action": recommendation,
                "score": overall_score,
                "bullish_factors": bullish_factors,
                "bearish_factors": bearish_factors
            },
            "technical_analysis": tech_signals,
            "monte_carlo": mc_result,
            "sentiment_analysis": sentiment,
            "macro_environment": macro,
            "historical_patterns": predictions,
            "validation": {
                "overal_confidence": round(overall_confidence, 1),
                "grade": grade,
                "signal_backtest": signal_backtest,
                "monte_carlo_backtest": mc_backtest,
                "signal_accuracy": signal_accuracy
            },
            "price_targets": {
                "support_levels": [
                    round(float(df['Close'].rolling(window=20).min().tail(1).iloc[-1]), 2),
                    round(float(df['BB_Lower'].tail(1).iloc[-1]), 2)
                ],
                "resistance_levels": [
                    round(float(df['Close'].rolling(window=20).max().tail(1).iloc[-1]), 2),
                    round(float(df['BB_Upper'].tail(1).iloc[-1]), 2)
                ]
            }
        })
        
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


@app.route('/api/history-range/<ticker>')
def get_history_range(ticker):
    """Get historical data for a custom date range."""
    ticker = ticker.upper()
    if ticker not in TICKERS:
        return jsonify({"error": f"Ticker must be one of: {', '.join(TICKERS)}"}), 400
    
    try:
        start = request.args.get('start')
        end = request.args.get('end')
        
        if not start or not end:
            return jsonify({"error": "Both start and end dates required"}), 400
        
        stock = yf.Ticker(ticker)
        df = stock.history(start=start, end=end)
        
        if df.empty:
            return jsonify({"error": "No data for date range"}), 404
        
        df = calculate_technical_indicators(df)
        
        data = []
        for date, row in df.iterrows():
            data.append({
                "date": date.strftime('%Y-%m-%d'),
                "close": round(float(row['Close']), 2),
                "open": round(float(row['Open']), 2),
                "high": round(float(row['High']), 2),
                "low": round(float(row['Low']), 2),
                "volume": int(row['Volume']),
                "rsi": round(float(row.get('RSI', 50)) if not np.isnan(row.get('RSI')) else 50, 1),
                "macd": round(float(row.get('MACD', 0)) if not np.isnan(row.get('MACD')) else 0, 3),
            })
        
        period_returns = (df['Close'].iloc[-1] / df['Close'].iloc[0] - 1) * 100
        max_price = round(float(df['Close'].max()), 2)
        min_price = round(float(df['Close'].min()), 2)
        
        return jsonify({
            "status": "success",
            "ticker": ticker,
            "start_date": start,
            "end_date": end,
            "data_points": len(data),
            "period_return_pct": round(float(period_returns), 2),
            "max_price": max_price,
            "min_price": min_price,
            "price_data": data
        })
        
    except Exception as e:
        return jsonify({"error": str(e)}), 500


@app.route('/api/sentiment-analysis')
def get_sentiment_analysis():
    """Get sentiment analysis from news and events."""
    ticker = request.args.get('ticker', None)
    tickers = [ticker.upper()] if ticker and ticker.upper() in TICKERS else None
    
    events = get_events(tickers=tickers, months=3)
    sentiment = analyze_sentiment(events, ticker)
    
    # Get recent events
    recent_events = sorted(events, key=lambda x: x.get('date', ''), reverse=True)[:20]
    
    return jsonify({
        "status": "success",
        "sentiment": sentiment,
        "recent_events": recent_events
    })


@app.route('/api/macro-environment')
def get_macro_environment():
    """Get current macroeconomic environment analysis."""
    macro = analyze_macro_factors()
    return jsonify({"status": "success", "macro_factors": macro})


# ---------- ORIGINAL PORTFOLIO FORECAST ----------
@app.route('/api/portfolio/forecast')
def forecast_portfolio_api():
    """Forecast portfolio value over time."""
    try:
        months = request.args.get('months', 12, type=int)
        
        holdings = get_holdings()
        if not holdings:
            return jsonify({"error": "No holdings found. Add holdings first."}), 404
        
        # Fetch live prices
        current_prices = {}
        for h in holdings:
            try:
                stock = yf.Ticker(h['ticker'])
                df = stock.history(period='1d')
                if not df.empty:
                    current_prices[h['ticker']] = round(float(df.iloc[-1]['Close']), 2)
            except:
                current_prices[h['ticker']] = h.get('avg_cost', 0)
        
        # Fetch risk metrics
        risk_response = get_risk_metrics()
        risk_data = risk_response.get_json()
        risk_metrics = risk_data.get('metrics', {})
        
        forecast = forecast_portfolio(holdings, current_prices, risk_metrics, months=months)
        return jsonify({"status": "success", "forecast": forecast})
    except Exception as e:
        import traceback
        traceback.print_exc()
        return jsonify({"error": str(e)}), 500


# ---------- INIT ----------

init_db()
seed_default_events()

if __name__ == '__main__':
    refresh_all_tickers(TICKERS)
    app.run(host='0.0.0.0', port=5001, debug=True)