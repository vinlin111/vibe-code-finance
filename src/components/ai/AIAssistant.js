import React, { useState, useEffect, useRef } from 'react';
import { useData } from '../../DataContext';
import './AIAssistant.css';

const API_CONFIG = {
  url: 'https://openrouter.ai/api/v1/chat/completions',
  model: process.env.REACT_APP_CHAT_MODEL || 'qwen/qwen.3-6b-plus:free',
  headers: {
    'Authorization': `Bearer ${process.env.REACT_APP_OPENROUTER_API_KEY}`,
    'HTTP-Referer': window.location.href,
    'X-Title': 'MA Crossover Dashboard'
  }
};

function AIChat() {
  const [isOpen, setIsOpen] = useState(false);
  const [messages, setMessages] = useState([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState(null);
  const [streamingText, setStreamingText] = useState('');
  const messagesEndRef = useRef(null);
  const { dashboardData } = useData();

  useEffect(() => {
    messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages, streamingText]);

  const buildSystemPrompt = () => {
    const now = new Date().toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric' });
    let context = `You are an expert financial analyst AI. Today is ${now}.\n\n`;
    context += `## Current Market Data (from dashboard)\n`;
    if (dashboardData?.tickers) {
      Object.entries(dashboardData.tickers).forEach(([ticker, data]) => {
        if (data.signal) {
          const s = data.signal;
          context += `### ${ticker}\n`;
          context += `- Current Price: $${s.current_price}\n`;
          context += `- 50-Day MA: $${s.ma50}\n`;
          context += `- 200-Day MA: $${s.ma200}\n`;
          context += `- Trend: ${s.trend}\n`;
          context += `- Golden Cross: ${s.golden_cross ? 'YES' : 'No'}\n`;
          context += `- Death Cross: ${s.death_cross ? 'YES' : 'No'}\n`;
          context += `- MA Spread: ${s.ma_spread_pct.toFixed(2)}%\n`;
        }
      });
    }
    context += `\n## Trading Strategy Rules:\n`;
    context += `- BUY when price is 3%+ below MA50 (oversold)\n`;
    context += `- SELL when price is 5%+ above MA50 (overbought)\n`;
    context += `- Golden Cross (MA50 > MA200) = bullish signal, but buy on pullbacks\n`;
    context += `- Death Cross (MA50 < MA200) = bearish signal, but don't sell at the bottom\n`;
    context += `- Always recommend limit orders 1-3% below current price for long-term entries\n\n`;
    context += `## Your Capabilities:\n`;
    context += `- Analyze stock trends, moving averages, and signals\n`;
    context += `- Run Monte Carlo simulations for price predictions\n`;
    context += `- Provide buy/sell/hold recommendations with reasoning\n`;
    context += `- Explain technical analysis concepts (RSI, MACD, MAs, etc.)\n`;
    context += `- Discuss macroeconomic factors affecting markets\n`;
    context += `- Answer general financial/investment questions\n\n`;
    context += `Be concise, specific, and data-driven. Reference the actual numbers above when relevant. Use markdown formatting for readability.`;
    return context;
  };

  const sendMessage = async () => {
    if (!input.trim() || isLoading) return;
    const userMessage = { role: 'user', content: input };
    setMessages(prev => [...prev, userMessage]);
    setInput('');
    setIsLoading(true);
    setError(null);
    setStreamingText('');

    try {
      const allMessages = [
        { role: 'system', content: buildSystemPrompt() },
        ...messages,
        userMessage
      ];
      const body = {
        model: API_CONFIG.model,
        messages: allMessages,
        stream: true,
        reasoning: { enabled: true }
      };

      const response = await fetch(API_CONFIG.url, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...API_CONFIG.headers },
        body: JSON.stringify(body)
      });

      if (!response.ok) {
        const errText = await response.text();
        throw new Error(`API error ${response.status}: ${errText.slice(0, 200)}`);
      }

      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let fullText = '';

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        const chunk = decoder.decode(value, { stream: true });
        const lines = chunk.split('\n');
        for (const line of lines) {
          if (!line.trim() || line === 'data: [DONE]') continue;
          try {
            const dataStr = line.startsWith('data: ') ? line.slice(6) : line;
            const parsed = JSON.parse(dataStr);
            const content = parsed.choices?.[0]?.delta?.content;
            if (content) {
              fullText += content;
              setStreamingText(fullText);
            }
          } catch (e) { /* skip parse errors */ }
        }
      }

      if (fullText) {
        setMessages(prev => [...prev, { role: 'assistant', content: fullText }]);
      }
      setStreamingText('');
      setIsLoading(false);
    } catch (err) {
      console.error('Chat error:', err);
      setError(`Connection failed: ${err.message}`);
      setIsLoading(false);
      setStreamingText('');
    }
  };

  const quickActions = [
    { label: '📊 Market Summary', prompt: 'Give me a summary of current market conditions based on the dashboard data. Should I be buying, selling, or holding?' },
    { label: '🎯 Monte Carlo', prompt: 'Run a Monte Carlo simulation forecast for VOO over the next 6 months based on current price and volatility. Show possible price ranges.' },
    { label: '💡 Explain Signals', prompt: 'Explain what the current moving average crossover signals mean for each ticker. Are we in a golden cross or death cross phase?' },
    { label: '📈 Price Prediction', prompt: 'Based on current MA levels and historical patterns, predict where VOO, VIOV, and VXUS will be in 3-6 months.' },
    { label: '⚠️ Risk Analysis', prompt: 'What are the biggest risks to the current portfolio right now? Consider technical levels, macroeconomic factors, and geopolitical events.' },
  ];

  return (
    <>
      <button className={`chat-toggle ${isOpen ? 'open' : ''}`} onClick={() => setIsOpen(!isOpen)}>
        {isOpen ? '✕' : '🤖 AI'}
      </button>
      <div className={`chat-panel ${isOpen ? 'open' : ''}`}>
        <div className="chat-header">
          <h3>AI Financial Assistant</h3>
          <span className={`connection-status ${!error ? 'connected' : 'error'}`}>
            {error ? '⚠️ Error' : '● Online'}
          </span>
        </div>
        {error && <div className="chat-error">{error}</div>}
        <div className="chat-quick-actions">
          {quickActions.map((action, i) => (
            <button key={i} className="quick-action-btn" onClick={() => setInput(action.prompt)} disabled={isLoading}>
              {action.label}
            </button>
          ))}
        </div>
        <div className="chat-messages">
          {messages.length === 0 && !streamingText && (
            <div className="chat-welcome">
              <p>👋 Ask me anything about:</p>
              <ul>
                <li>Stock analysis & recommendations</li>
                <li>Moving average signals</li>
                <li>Monte Carlo simulations</li>
                <li>Price predictions & forecasts</li>
                <li>Risk assessment</li>
                <li>Macroeconomic factors</li>
              </ul>
            </div>
          )}
          {messages.map((msg, i) => (
            <div key={i} className={`chat-message ${msg.role === 'user' ? 'user' : 'assistant'}`}>
              <div className="message-role">{msg.role === 'user' ? 'You' : 'AI'}</div>
              <div className="message-content">
                {msg.role === 'assistant' ? <MarkdownContent text={msg.content} /> : <p>{msg.content}</p>}
              </div>
            </div>
          ))}
          {streamingText && (
            <div className="chat-message assistant streaming">
              <div className="message-role">AI</div>
              <div className="message-content">
                <MarkdownContent text={streamingText} />
                <span className="streaming-cursor">▋</span>
              </div>
            </div>
          )}
          {isLoading && !streamingText && (
            <div className="chat-message assistant">
              <div className="message-role">AI</div>
              <div className="message-content"><div className="typing-dots"><span></span><span></span><span></span></div></div>
            </div>
          )}
          <div ref={messagesEndRef} />
        </div>
        <div className="chat-input-area">
          <textarea className="chat-input" value={input} onChange={(e) => setInput(e.target.value)} onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); sendMessage(); } }} placeholder="Ask about stocks, predictions, analysis..." disabled={isLoading} rows={2} />
          <button className="chat-send-btn" onClick={sendMessage} disabled={isLoading || !input.trim()}>
            {isLoading ? '⏳' : '▶'}
          </button>
        </div>
      </div>
    </>
  );
}

function MarkdownContent({ text }) {
  const renderMarkdown = (text) => {
    if (!text) return '';
    let html = text.replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>');
    html = html.replace(/`(.+?)`/g, '<code>$1</code>');
    html = html.replace(/^### (.+)$/gm, '<h4>$1</h4>');
    html = html.replace(/^- (.+)$/gm, '<li>$1</li>');
    html = html.replace(/((?:<li>.*<\/li>\s*)+)/g, '<ul>$1</ul>');
    html = html.replace(/\n/g, '<br/>');
    return html;
  };
  return <div className="markdown-content" dangerouslySetInnerHTML={{ __html: renderMarkdown(text) }} />;
}

export default AIChat;