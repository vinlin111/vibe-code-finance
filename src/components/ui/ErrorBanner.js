import React from 'react';
import './ErrorBanner.css';

/**
 * Error message component
 * Displays error information with a retry button
 *
 * Props:
 * - message: The error message to display
 * - onRetry: Callback function for the retry button
 */
function ErrorBanner({ message, onRetry }) {
  return (
    <div className="error-container">
      <div className="error-icon">⚠️</div>
      <h3 className="error-title">Connection Error</h3>
      <p className="error-description">{message}</p>
      <button className="error-retry-btn" onClick={onRetry}>
        Retry
      </button>
    </div>
  );
}

export default ErrorBanner;