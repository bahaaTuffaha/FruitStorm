import { useCallback, useEffect, useState } from 'react';
import type { UserPublic } from '../types';
import { api, ApiError } from '../lib/api';

interface AuthState {
  user: UserPublic | null;
  loading: boolean;
  needsSetup: boolean;
  error: string | null;
}

export function useAuth() {
  const [state, setState] = useState<AuthState>({
    user: null,
    loading: true,
    needsSetup: false,
    error: null,
  });

  const refresh = useCallback(async () => {
    try {
      const setup = await api<{ needsSetup: boolean }>('/api/auth/setup-status');
      if (setup.needsSetup) {
        setState({
          user: null,
          loading: false,
          needsSetup: true,
          error: null,
        });
        return;
      }

      try {
        const data = await api<{ user: UserPublic }>('/api/auth/me');
        setState({
          user: data.user,
          loading: false,
          needsSetup: false,
          error: null,
        });
      } catch (e) {
        if (e instanceof ApiError && (e.status === 401 || e.status === 403)) {
          setState({
            user: null,
            loading: false,
            needsSetup: false,
            error: null,
          });
        } else {
          setState({
            user: null,
            loading: false,
            needsSetup: false,
            error: e instanceof Error ? e.message : 'Auth check failed',
          });
        }
      }
    } catch (e) {
      setState({
        user: null,
        loading: false,
        needsSetup: false,
        error: e instanceof Error ? e.message : 'Could not reach server',
      });
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const login = useCallback(async (username: string, password: string) => {
    const data = await api<{ user: UserPublic }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ username, password }),
    });
    setState({
      user: data.user,
      loading: false,
      needsSetup: false,
      error: null,
    });
    return data.user;
  }, []);

  const setup = useCallback(
    async (username: string, password: string, confirmPassword: string) => {
      const data = await api<{ user: UserPublic }>('/api/auth/setup', {
        method: 'POST',
        body: JSON.stringify({ username, password, confirmPassword }),
      });
      setState({
        user: data.user,
        loading: false,
        needsSetup: false,
        error: null,
      });
      return data.user;
    },
    [],
  );

  const logout = useCallback(async () => {
    try {
      await api('/api/auth/logout', { method: 'POST' });
    } catch {
      /* ignore */
    }
    // Re-check setup status (normally false after first admin exists)
    try {
      const setupStatus = await api<{ needsSetup: boolean }>(
        '/api/auth/setup-status',
      );
      setState({
        user: null,
        loading: false,
        needsSetup: setupStatus.needsSetup,
        error: null,
      });
    } catch {
      setState({
        user: null,
        loading: false,
        needsSetup: false,
        error: null,
      });
    }
  }, []);

  return {
    user: state.user,
    loading: state.loading,
    needsSetup: state.needsSetup,
    error: state.error,
    login,
    setup,
    logout,
    refresh,
  };
}
