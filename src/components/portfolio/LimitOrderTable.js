import React from 'react';
import './LimitOrderTable.css';

/**
 * LimitOrders component - displays recommended limit order prices
 * Shows three strategies: Conservative (1%), Moderate (2%), Aggressive (3%)
 *
 * Props:
 * - orders: Object containing limit prices for each strategy
 *   Example: { conservative: 596.96, moderate: 590.93, aggressive: 584.90 }
 */
function LimitOrders({ orders }) {
  if (!orders) return null;

  // Strategy descriptions explaining the risk/reward of each
  const strategyInfo = {
    conservative: {
      label: 'Conservative',
      discount: '1% below',
      description: 'Higher fill chance, smaller discount'
    },
    moderate: {
      label: 'Moderate ⭐',
      discount: '2% below',
      description: 'Balanced price vs fill probability',
      recommended: true
    },
    aggressive: {
      label: 'Aggressive',
      discount: '3% below',
      description: 'Better price, lower fill chance'
    }
  };

  return (
    <div className="limit-orders-section">
      <h4>Recommended Limit Orders (Long-term Entry)</h4>
      <table className="limit-orders-table">
        <tbody>
          {Object.entries(orders).map(([strategy, price]) => {
            const info = strategyInfo[strategy];
            return (
              <tr key={strategy}>
                <td>
                  <div className={`strategy-name ${info.recommended ? 'recommended' : ''}`}>
                    {info.label}
                  </div>
                  <div className="strategy-discount">
                    {info.discount} · {info.description}
                  </div>
                </td>
                <td className={`strategy-price ${info.recommended ? 'recommended' : ''}`}>
                  ${price.toFixed(2)}
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}

export default LimitOrders;