# MA Dashboard - Enhanced with Portfolio Tracking & Risk Analysis

## Project Structure

```
ma-dashboard/
├── src/
│   ├── index.js              # React entry point
│   ├── App.js/.css           # Main app component with tab navigation
│   ├── DataContext.js        # Global data context provider
│   └── components/
│       ├── ui/               # Reusable UI components
│       │   ├── Spinner.js/.css
│       │   └── ErrorBanner.js/.css
│       ├── layout/           # Layout components
│       │   └── AppHeader.js/.css
│       ├── dashboard/        # Dashboard/main view components
│       │   ├── TickerGrid.js/.css
│       │   ├── TickerCard.js/.css
│       │   └── PriceChart.js/.css
│       ├── forecast/         # Forecast & analysis components
│       │   ├── ForecastChart.js/.css
│       │   ├── ForecastSummary.js/.css
│       │   ├── AnalysisPage.js/.css
│       │   └── DateRangePicker.js/.css
│       ├── portfolio/        # Portfolio management components
│       │   ├── PortfolioOverview.js/.css
│       │   └── LimitOrderTable.js/.css
│       ├── risk/             # Risk analysis components
│       │   └── RiskMetrics.js/.css
│       ├── events/           # Market events & news
│       │   └── EventTimeline.js/.css
│       └── ai/               # AI assistant
│           └── AIAssistant.js/.css
└── backend/
```

## Features Added

### 💼 Portfolio Tracking
- Enter your shares and average cost for VOO, VIOV, VXUS
- View real-time portfolio value and gain/loss
- Holdings persist in SQLite database

### ⚖️ Risk Metrics
- **Beta** against S&P 500 (2-year lookback)
- **Alpha** (annualized)
- **Sharpe Ratio** and **Sortino Ratio**
- **Volatility** and **Max Drawdown**

### 🔮 Portfolio Forecast
- 6/12/24-month projections
- Bull / Base / Bear scenarios
- CAPM-based modeling with Sharpe adjustments

### 📊 Fama-French Factor Analysis
- Market beta sensitivity
- SMB (Size factor) - especially relevant for VIOV small caps
- HML (Value factor)
- R-squared showing factor explanatory power

## Quick Start

### 1. Start the Backend
```bash
cd ma-dashboard
chmod +x start-backend.sh
./start-backend.sh
```

Or manually:
```bash
cd ma-dashboard/backend
source ../../ma-agent-venv/bin/activate
python app.py
```

### 2. Start the Frontend
```bash
cd ma-dashboard
npm start
```

### 3. Open in Browser
Navigate to `http://localhost:3000`

## API Endpoints

| Endpoint | Description |
|----------|-------------|
| `/api/analysis` | Current MA crossover signals |
| `/api/history` | Historical price data |
| `/api/holdings` (GET/POST) | Manage your share positions |
| `/api/portfolio` | Portfolio value with live prices |
| `/api/portfolio/forecast?months=12` | Portfolio forecast |
| `/api/risk-metrics` | Beta, Alpha, Sharpe, etc. |
| `/api/fama-french/VOO` | Fama-French 3-factor analysis |
| `/api/events` | Market events |

## Dependencies
- statsmodels 0.14.1 (for Fama-French regression)
- pandas, numpy, scipy, patsy
- flask, flask-cors, yfinance