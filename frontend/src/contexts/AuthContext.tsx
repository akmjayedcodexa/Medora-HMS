import { createContext, ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { authApi } from '../services/auth';
import { restoreSession, setAccessToken, setAccountStatusHandler, setForbiddenHandler, setSessionExpiredHandler } from '../services/api';
import type { AuthResponse, LoginResponse, UserPublic } from '../types';
import { clearProtectedPhotoCache } from '../utils/protectedPhotos';

type AuthStatus = 'loading' | 'authenticated' | 'unauthenticated';

interface AuthContextValue {
  user: UserPublic | null;
  status: AuthStatus;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isDoctor: boolean;
  login: (email: string, password: string) => Promise<LoginResponse>;
  completeAuthentication: (session: AuthResponse) => UserPublic;
  logout: () => Promise<void>;
  clearSession: () => void;
  updateUser: (user: UserPublic) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [user, setUser] = useState<UserPublic | null>(null);
  const [status, setStatus] = useState<AuthStatus>('loading');

  const clearLocalSession = useCallback(() => {
    setAccessToken(null);
    clearProtectedPhotoCache();
    setUser(null);
    setStatus('unauthenticated');
    queryClient.clear();
  }, [queryClient]);

  const completeAuthentication = useCallback(
    (session: AuthResponse) => {
      clearProtectedPhotoCache();
      setAccessToken(session.accessToken);
      setUser(session.user);
      setStatus('authenticated');
      return session.user;
    },
    [],
  );

  // Attempt to restore the session from the HttpOnly refresh cookie on load.
  useEffect(() => {
    let cancelled = false;
    restoreSession()
      .then((session) => {
        if (cancelled) return;
        setUser(session.user);
        setStatus('authenticated');
      })
      .catch(() => {
        if (cancelled) return;
        setAccessToken(null);
        setUser(null);
        setStatus('unauthenticated');
      });
    return () => {
      cancelled = true;
    };
  }, []);

  // When a refresh attempt fails mid-session, drop local auth and route guards redirect to /login.
  useEffect(() => {
    setSessionExpiredHandler(clearLocalSession);
    setAccountStatusHandler(clearLocalSession);
    setForbiddenHandler(() => {
      // The user's role may have changed on the server; refresh it so admin-only
      // navigation disappears immediately, or sign out if the account is gone.
      authApi
        .me()
        .then((user) => {
          clearProtectedPhotoCache();
          queryClient.clear();
          setUser(user);
        })
        .catch(() => clearLocalSession());
    });
    return () => {
      setSessionExpiredHandler(null);
      setAccountStatusHandler(null);
      setForbiddenHandler(null);
    };
  }, [clearLocalSession, queryClient]);

  const login = useCallback(
    async (email: string, password: string) => {
      const result = await authApi.login(email, password);
      if ('accessToken' in result) {
        if (result.passwordChangeRequired) {
          // Narrowly scoped token: only the password-change endpoint accepts it.
          setAccessToken(result.accessToken);
        } else {
          completeAuthentication(result);
        }
      }
      return result;
    },
    [completeAuthentication],
  );

  const logout = useCallback(async () => {
    try {
      await authApi.logout();
    } catch {
      // Even if the network call fails, clear the local session immediately.
    } finally {
      clearLocalSession();
    }
  }, [clearLocalSession]);

  const value = useMemo<AuthContextValue>(
    () => ({
      user,
      status,
      isAuthenticated: status === 'authenticated' && Boolean(user),
      isAdmin: user?.role === 'admin',
      isDoctor: user?.role === 'doctor',
      login,
      completeAuthentication,
      logout,
      clearSession: clearLocalSession,
      updateUser: (next: UserPublic) => setUser(next),
    }),
    [user, status, login, completeAuthentication, logout, clearLocalSession],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const context = useContext(AuthContext);
  if (!context) throw new Error('useAuth must be used inside AuthProvider');
  return context;
}
