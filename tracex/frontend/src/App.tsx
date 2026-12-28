import { lazy, Suspense } from 'react';
import { BrowserRouter, Navigate, Route, Routes } from 'react-router-dom';
import { AuthProvider, ProtectedRoute } from '@/hooks/useAuth';
import { CopilotProvider } from '@/hooks/useCopilot';
import { AppLayout } from '@/components/layout/AppLayout';
import { LoadingSkeleton } from '@/components/common/UI';
import { LoginPage } from '@/pages/LoginPage';
import { DashboardPage } from '@/pages/DashboardPage';

const TransactionsPage = lazy(() =>
  import('@/pages/TransactionsPage').then((m) => ({ default: m.TransactionsPage }))
);
const AccountsPage = lazy(() =>
  import('@/pages/AccountsPage').then((m) => ({ default: m.AccountsPage }))
);
const NetworkPage = lazy(() =>
  import('@/pages/NetworkPage').then((m) => ({ default: m.NetworkPage }))
);
const RiskAnalyticsPage = lazy(() =>
  import('@/pages/RiskAnalyticsPage').then((m) => ({ default: m.RiskAnalyticsPage }))
);
const AlertsPage = lazy(() =>
  import('@/pages/AlertsPage').then((m) => ({ default: m.AlertsPage }))
);
const InvestigationsPage = lazy(() =>
  import('@/pages/InvestigationsPage').then((m) => ({ default: m.InvestigationsPage }))
);
const CopilotPage = lazy(() =>
  import('@/pages/CopilotPage').then((m) => ({ default: m.CopilotPage }))
);
const DataImportPage = lazy(() =>
  import('@/pages/DataImportPage').then((m) => ({ default: m.DataImportPage }))
);
const ReportsAuditPage = lazy(() =>
  import('@/pages/ReportsAuditPage').then((m) => ({ default: m.ReportsAuditPage }))
);
const UsersPage = lazy(() =>
  import('@/pages/UsersPage').then((m) => ({ default: m.UsersPage }))
);

function RouteFallback() {
  return <LoadingSkeleton rows={4} />;
}

export function App() {
  return (
    <AuthProvider>
      <CopilotProvider>
        <BrowserRouter future={{ v7_startTransition: true, v7_relativeSplatPath: true }}>
        <Routes>
          <Route path="/login" element={<LoginPage />} />
          <Route
            path="/"
            element={
              <ProtectedRoute>
                <AppLayout />
              </ProtectedRoute>
            }
          >
            <Route index element={<DashboardPage />} />
            <Route
              path="transactions"
              element={
                <Suspense fallback={<RouteFallback />}>
                  <TransactionsPage />
                </Suspense>
              }
            />
            <Route
              path="accounts"
              element={
                <Suspense fallback={<RouteFallback />}>
                  <AccountsPage />
                </Suspense>
              }
            />
            <Route
              path="network"
              element={
                <Suspense fallback={<RouteFallback />}>
                  <NetworkPage />
                </Suspense>
              }
            />
            <Route
              path="risk-analytics"
              element={
                <Suspense fallback={<RouteFallback />}>
                  <RiskAnalyticsPage />
                </Suspense>
              }
            />
            <Route
              path="alerts"
              element={
                <Suspense fallback={<RouteFallback />}>
                  <AlertsPage />
                </Suspense>
              }
            />
            <Route
              path="investigations"
              element={
                <Suspense fallback={<RouteFallback />}>
                  <InvestigationsPage />
                </Suspense>
              }
            />
            <Route
              path="copilot"
              element={
                <Suspense fallback={<RouteFallback />}>
                  <CopilotPage />
                </Suspense>
              }
            />
            <Route
              path="import"
              element={
                <Suspense fallback={<RouteFallback />}>
                  <DataImportPage />
                </Suspense>
              }
            />
            <Route
              path="reports"
              element={
                <Suspense fallback={<RouteFallback />}>
                  <ReportsAuditPage mode="reports" />
                </Suspense>
              }
            />
            <Route
              path="audit-logs"
              element={
                <Suspense fallback={<RouteFallback />}>
                  <ReportsAuditPage mode="audit" />
                </Suspense>
              }
            />
            <Route
              path="users"
              element={
                <Suspense fallback={<RouteFallback />}>
                  <UsersPage />
                </Suspense>
              }
            />
          </Route>
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
        </BrowserRouter>
      </CopilotProvider>
    </AuthProvider>
  );
}

export default App;
