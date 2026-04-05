import React, { createContext, useContext, useState, useCallback } from 'react';

const DataContext = createContext(null);

export function DataProvider({ children }) {
  const [dashboardData, setDashboardData] = useState(null);

  const setDashboardDataCallback = useCallback((data) => {
    setDashboardData(data);
  }, []);

  return (
    <DataContext.Provider value={{ dashboardData, setDashboardData: setDashboardDataCallback }}>
      {children}
    </DataContext.Provider>
  );
}

export function useData() {
  return useContext(DataContext);
}