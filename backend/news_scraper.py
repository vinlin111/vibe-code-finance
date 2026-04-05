"""
News Scraper - Fetches financial news from Google News RSS feed.
No API key required. Fetches headlines and categorizes by tickers.
"""

import feedparser
import re
from datetime import datetime

# Google News RSS URLs for different topics
RSS_FEEDS = {
    'stock_market': 'https://news.google.com/rss/search?q=stock+market+crash+wall+street&hl=en-US&gl=US&ceid=US:en',
    'federal_reserve': 'https://news.google.com/rss/search?q=federal+reserve+interest+rates&hl=en-US&gl=US&ceid=US:en',
    'trade_war': 'https://news.google.com/rss/search?q=trade+war+tariffs+china&hl=en-US&gl=US&ceid=US:en',
    'international': 'https://news.google.com/rss/search?q=international+stock+market+economy&hl=en-US&gl=US&ceid=US:en',
    'earnings': 'https://news.google.com/rss/search?q=earnings+report+quarterly+results&hl=en-US&gl=US&ceid=US:en',
    'geopolitical': 'https://news.google.com/rss/search?q=iran+war+middle+east+military&hl=en-US&gl=US&ceid=US:en',
}

# Keywords to determine bullish/bearish sentiment
BEARISH_KEYWORDS = ['crash', 'drop', 'fall', 'decline', 'fall', 'bearish', 'sell', 'panic', 'recession', 'crisis',
                     'tariff', 'sanction', 'war', 'conflict', 'tension', 'strike', 'attack', 'dead', 'killed',
                     'inflation', 'unemployment', 'layoff', 'bankrupt', 'downgrade', 'down', 'loss', 'risk']
BULLISH_KEYWORDS = ['rally', 'surge', 'gain', 'rise', 'bullish', 'buy', 'record', 'high', 'growth',
                     'deal', 'agreement', 'stimulus', 'cut rate', 'rate cut', 'recovery', 'beat',
                     'strong', 'up', 'profit', 'upgrade', 'positive', 'breakthrough', 'peace']

# Ticker keywords for matching
TICKER_KEYWORDS = {
    'VOO': ['sp 500', 's&p 500', 's&p', 'stock market', 'wall street', 'dow jones', 'dow', 'nasdaq'],
    'VIOV': ['small cap', 'small-cap', 'value stock'],
    'VXUS': ['international', 'china', 'emerging market', 'foreign stock', 'global market', 'europe', 'asia'],
}


def fetch_rss_feed(url, max_entries=20):
    """Fetch and parse an RSS feed."""
    try:
        feed = feedparser.parse(url)
        entries = []
        for entry in feed.entries[:max_entries]:
            entries.append({
                'title': entry.get('title', ''),
                'summary': entry.get('summary', ''),
                'published': entry.get('published', ''),
                'link': entry.get('link', ''),
                'source': entry.get('source', {}).get('title', entry.get('author', 'Unknown'))[:50],
            })
        return entries
    except Exception as e:
        print(f"RSS fetch error for {url}: {e}")
        return []


def classify_sentiment(text):
    """Classify news as bullish or bearish based on keywords."""
    text_lower = text.lower()
    bearish_count = sum(1 for kw in BEARISH_KEYWORDS if kw in text_lower)
    bullish_count = sum(1 for kw in BULLISH_KEYWORDS if kw in text_lower)

    if bearish_count > bullish_count:
        return 'bearish'
    elif bullish_count > bearish_count:
        return 'bullish'
    return None  # Neutral


def extract_date(published_str):
    """Extract YYYY-MM from a published date string."""
    if not published_str:
        return None
    try:
        # Try various common formats
        for fmt in ['%a, %d %b %Y %H:%M:%S %Z', '%Y-%m-%dT%H:%M:%S%z', '%a, %d %b %Y %H:%M:%S GMT', '%d %b %Y %H:%M:%S %Z']:
            try:
                dt = datetime.strptime(published_str.replace('UTC', '').replace('GMT', '').strip(), fmt)
                return dt.strftime('%Y-%m')
            except ValueError:
                continue
        # Fallback: try to find year-month with regex
        match = re.search(r'(\d{4})-(\d{2})-(\d{2})', published_str)
        if match:
            return match.group(1) + '-' + match.group(2)
    except Exception:
        pass
    return None


def match_tickers(text):
    """Find which tickers are mentioned in the news."""
    text_lower = text.lower()
    matched = []
    for ticker, keywords in TICKER_KEYWORDS.items():
        if any(kw in text_lower for kw in keywords):
            matched.append(ticker)
    return matched if matched else ['VOO']  # Default to VOO (broad market)


def fetch_and_categorize_news(max_per_feed=15):
    """
    Fetch all RSS feeds and return categorized news articles.
    Returns list of dicts with: date, title, description, type, tickers, source, link
    """
    all_news = []
    for category, url in RSS_FEEDS.items():
        entries = fetch_rss_feed(url, max_per_feed)
        for entry in entries:
            title = entry.get('title', '')
            summary = entry.get('summary', '')
            combined_text = f"{title} {summary}"

            sentiment = classify_sentiment(combined_text)
            if not sentiment:
                continue  # Skip neutral news

            tickers = match_tickers(combined_text)
            date = extract_date(entry.get('published', ''))
            if not date:
                continue

            all_news.append({
                'date': date,
                'title': title[:200],
                'description': summary[:500] if summary else title,
                'type': sentiment,
                'tickers': tickers,
                'source': entry.get('source', 'Google News'),
                'link': entry.get('link', ''),
                'category': category,
            })

    # Sort by date
    all_news.sort(key=lambda x: x['date'], reverse=True)

    # Remove duplicates (same date + similar title)
    seen = set()
    unique_news = []
    for article in all_news:
        key = f"{article['date']}_{article['title'][:50]}"
        if key not in seen:
            seen.add(key)
            unique_news.append(article)

    return unique_news