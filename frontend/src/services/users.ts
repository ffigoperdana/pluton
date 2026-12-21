import { API_URL } from '../utils/constants';
import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { useNavigate } from 'react-router';
import { exportSessionChanged } from '../utils/exportSession';

interface LoginCredentials {
   username: string;
   password: string;
}

export type InstallType = 'docker' | 'binary' | 'server' | 'dev';

/** The server answered that there is no valid session (HTTP 401): sign in again. */
export class SignedOutError extends Error {
   status = 401;
   constructor() {
      super('Invalid authentication');
      this.name = 'SignedOutError';
   }
}

/** Reads a JSON answer, or explains what came back instead of `Unexpected token '<'`. */
async function jsonAnswer(res: Response) {
   if (!/\bapplication\/(?:[\w.-]+\+)?json\b/i.test(res.headers.get('Content-Type') || '')) {
      const error = new Error(
         `The server answered with a web page instead of data (HTTP ${res.status}). A proxy or firewall in front of it may have refused this browser.`,
      ) as Error & { status?: number };
      error.status = res.status;
      throw error;
   }
   return res.json();
}

//VALIDATE USER
export async function validateAuth() {
   const res = await fetch(`${API_URL}/user/validate`, { method: 'GET', credentials: 'include' });

   // Read headers before checking status - middleware sets these on all responses
   const appVersion = res.headers.get('x-app-version');
   const serverOS = res.headers.get('x-server-os');
   const installType = (res.headers.get('x-install-type') || 'dev') as InstallType;
   const setupPending = res.headers.get('x-setup-pending') === '1';

   (window as any).plutonVersion = appVersion || 'unknown';
   (window as any).plutonRevision = res.headers.get('x-app-revision') || '';
   (window as any).plutonServerOS = serverOS || 'unknown';
   (window as any).plutonInstallType = installType;
   (window as any).plutonSetupPending = setupPending;

   if (res.status === 401) throw new SignedOutError();
   if (!res.ok) {
      // Not a sign-out: the session may still be valid once the server answers again.
      const error = new Error(`The server could not confirm your session (HTTP ${res.status}). Try again shortly.`) as Error & { status?: number };
      error.status = res.status;
      throw error;
   }

   const data = await jsonAnswer(res);
   return {
      ...data,
      appVersion,
      installType,
      setupPending,
   };
}

export function useAuth() {
   return useQuery({
      queryKey: ['auth'],
      queryFn: validateAuth,
      refetchOnMount: true,
      // One request on return to the tab notices an expired session; other queries no longer refetch on focus.
      refetchOnWindowFocus: true,
      retry: false,
   });
}

// LOGIN USER
export async function loginUser(credentials: LoginCredentials) {
   const header = new Headers({ 'Content-Type': 'application/json', Accept: 'application/json' });
   const res = await fetch(`${API_URL}/user/login`, {
      method: 'POST',
      credentials: 'include',
      headers: header,
      body: JSON.stringify(credentials),
   });
   const data = await jsonAnswer(res);
   if (!data.success) {
      throw new Error(data.error);
   }
   return data;
}

// Add this new hook
export function useLogin() {
   const navigate = useNavigate();
   const queryClient = useQueryClient();
   return useMutation({
      mutationFn: loginUser,
      onSuccess: (res) => {
         exportSessionChanged();
         queryClient.resetQueries({ queryKey: ['auth'] });
         if (res.totpRequired) {
            navigate('/login/verify-otp');
         } else {
            navigate('/');
         }
      },
   });
}

// LOGOUT USER
export async function logoutUser() {
   const res = await fetch(`${API_URL}/user/logout`, {
      method: 'POST',
      credentials: 'include',
   });
   const data = await res.json();
   if (!data.success) {
      throw new Error(data.error);
   }
   return data;
}

export function useLogout() {
   const navigate = useNavigate();
   const queryClient = useQueryClient();
   return useMutation({
      mutationFn: logoutUser,
      onSuccess: () => {
         exportSessionChanged();
         queryClient.removeQueries({ queryKey: ['auth'] });
         navigate('/login');
      },
   });
}
