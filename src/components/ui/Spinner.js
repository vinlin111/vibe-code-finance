import React from 'react';
import './Spinner.css';

/**
 * Simple loading spinner component
 * Shown while data is being fetched from the backend
 */
function LoadingSpinner() {
  return (
    <div className="loading-spinner">
      <div className="spinner-ring"></div>
    </div>
  );
}

export default LoadingSpinner;