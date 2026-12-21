import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ReactQueryDevtools } from '@tanstack/react-query-devtools';
import { AppRoutes } from './router';
import { ThemeProvider } from './context/ThemeContext';
import { API_URL } from './utils/constants';
import { installRequestGuard } from './utils/requestGuard';
import { QUERY_DEFAULTS, refetchWhenUnblocked } from './utils/queryDefaults';
import AppErrorBoundary from './components/App/AppErrorBoundary/AppErrorBoundary';
import './styles/global.scss';

// Before anything renders, so every API request goes through it.
const requestGuard = installRequestGuard(window, API_URL);
const queryClient = new QueryClient({ defaultOptions: QUERY_DEFAULTS });
refetchWhenUnblocked(requestGuard, queryClient);

createRoot(document.getElementById('root')!).render(
   <QueryClientProvider client={queryClient}>
      <ThemeProvider>
         <BrowserRouter>
            <AppErrorBoundary>
               <AppRoutes />
            </AppErrorBoundary>
         </BrowserRouter>
      </ThemeProvider>
      <ReactQueryDevtools initialIsOpen={false} buttonPosition="bottom-left" />
   </QueryClientProvider>,
);
