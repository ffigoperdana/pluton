import { Routes, Route, Navigate, useLocation } from 'react-router';
import Plans from './routes/Plans/Plans';
import Login from './routes/Login/Login';
import Setup from './routes/Setup/Setup';
import { SignedOutError, useAuth } from './services/users';
import App from './components/App/App/App';
import Settings from './routes/Settings/Settings';
import Storages from './routes/Storages/Storages';
import LegacyRepositories from './routes/LegacyRepositories/LegacyRepositories';
import LegacyRepositoryDetail from './routes/LegacyRepositories/LegacyRepositoryDetail';
import Sources from './routes/Sources/Sources';
import PlanSingle from './routes/PlanSingle/PlanSingle';
import DeviceSingle from './routes/DeviceSingle/DeviceSingle';
import Footer from './components/App/Footer/Footer';
import NotFoundRoute from './routes/NotFoundRoute/NotFoundRoute';
import Icon from './components/common/Icon/Icon';
import DocumentationRedirect from './docs/DocumentationRedirect';
import DatabaseRestores from './routes/DatabaseRestores/DatabaseRestores';
import Mcp from './routes/Mcp/Mcp';
import { ExportActivityProvider } from './context/ExportActivityContext';
import ExportActivity from './components/App/ExportActivity/ExportActivity';
import AppErrorBoundary from './components/App/AppErrorBoundary/AppErrorBoundary';
import RequestGuardNotice from './components/App/RequestGuardNotice/RequestGuardNotice';
import ServerUnavailable from './components/App/ServerUnavailable/ServerUnavailable';
import { installedRequestGuard } from './utils/requestGuard';

function PublicRoute({ children }: { children: React.ReactNode }) {
   const { data: authData, isLoading: authLoading } = useAuth();

   if (authLoading) {
      return (
         <div className="loadingScreen">
            <Icon size={60} type="loading" />
         </div>
      );
   }

   if (authData) {
      return <Navigate to="/" replace />;
   }

   return <>{children}</>;
}

function ProtectedLayout() {
   const { data: authData, error: authError, isLoading: authLoading, refetch: refetchAuth, isFetching: authFetching } = useAuth();
   const { pathname } = useLocation();

   if (authLoading) {
      return (
         <div className="loadingScreen">
            <Icon size={60} type="loading" />
         </div>
      );
   }

   // Check setup-pending from auth response headers (set by versionMiddleware on all responses)
   const installType = (window as any).plutonInstallType;
   const setupPending = (window as any).plutonSetupPending;
   if (installType === 'binary' && setupPending) {
      return <Navigate to="/setup" replace />;
   }

   // Only a signed-out answer sends the user to the login page. A blocked or
   // failing request says nothing about the session, so keep it and say why.
   if (authError instanceof SignedOutError) {
      return <Navigate to="/login" replace />;
   }
   if (authError && !authData) {
      return (
         <>
            <RequestGuardNotice />
            <ServerUnavailable
               message={authError.message}
               retrying={authFetching}
               onRetry={() => {
                  // While requests are paused, probe first; the session is checked again once the block ends.
                  const guard = installedRequestGuard();
                  if (guard?.getState()) guard.resume();
                  else void refetchAuth();
               }}
            />
         </>
      );
   }

   return (
      <ExportActivityProvider>
         <RequestGuardNotice />
         <AppErrorBoundary resetKey={pathname}>
            <App />
         </AppErrorBoundary>
         <ExportActivity />
         <Footer version={authData?.appVersion || ''} revision={(window as any).plutonRevision} />
      </ExportActivityProvider>
   );
}

export function AppRoutes() {
   return (
      <Routes>
         <Route path="/docs/*" element={<DocumentationRedirect />} />
         <Route path="/" element={<ProtectedLayout />}>
            <Route index element={<Plans />} />
            <Route path="settings" element={<Settings />} />
            <Route path="mcp" element={<Mcp />} />
            <Route path="storages" element={<Storages />} />
            <Route path="legacy-repositories" element={<LegacyRepositories />} />
            <Route path="legacy-repositories/:id" element={<LegacyRepositoryDetail />} />
            <Route path="sources" element={<Sources />} />
            <Route path="database-restores" element={<DatabaseRestores />} />
            <Route path="database-restores/:id" element={<DatabaseRestores />} />
            <Route path={'device/:id'} element={<DeviceSingle />} />
            <Route path={'plan/:id'} element={<PlanSingle />} />
            <Route path="*" element={<NotFoundRoute />} />
         </Route>
         <Route
            path="login"
            element={
               <PublicRoute>
                  <Login />
               </PublicRoute>
            }
         />
         <Route path="setup" element={<Setup />} />
      </Routes>
   );
}
