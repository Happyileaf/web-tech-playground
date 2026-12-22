import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AppShell } from './components/AppShell';
import { ComparisonPage } from './pages/comparison/ComparisonPage';
import { DashboardPage } from './pages/dashboard/DashboardPage';
import { ExperimentPage } from './pages/experiment/ExperimentPage';
import { ReportsPage } from './pages/reports/ReportsPage';

export const App = () => (
  <BrowserRouter>
    <Routes>
      <Route element={<AppShell />}>
        <Route index element={<DashboardPage />} />
        <Route path="comparison" element={<ComparisonPage />} />
        <Route path="experiment" element={<ExperimentPage />} />
        <Route path="reports" element={<ReportsPage />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  </BrowserRouter>
);
