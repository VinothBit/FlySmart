import { createContext, useCallback, useContext, useEffect, useState } from 'react';
import { authApi } from '../services/api';

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(() => {
    try {
      const saved = localStorage.getItem('flysmart_user');
      return saved ? JSON.parse(saved) : null;
    } catch {
      return null;
    }
  });
  const [token, setToken] = useState(() => localStorage.getItem('flysmart_token'));
  const [loading, setLoading] = useState(Boolean(localStorage.getItem('flysmart_token')));

  const saveSession = useCallback((nextToken, nextUser) => {
    localStorage.setItem('flysmart_token', nextToken);
    localStorage.setItem('flysmart_user', JSON.stringify(nextUser));
    setToken(nextToken);
    setUser(nextUser);
  }, []);

  const logout = useCallback(() => {
    localStorage.removeItem('flysmart_token');
    localStorage.removeItem('flysmart_user');
    setToken(null);
    setUser(null);
  }, []);

  const refreshProfile = useCallback(async () => {
    if (!localStorage.getItem('flysmart_token')) {
      setLoading(false);
      return;
    }
    try {
      const data = await authApi.getProfile();
      if (data?.user) {
        setUser(data.user);
        localStorage.setItem('flysmart_user', JSON.stringify(data.user));
      }
    } catch {
      logout();
    } finally {
      setLoading(false);
    }
  }, [logout]);

  useEffect(() => {
    refreshProfile();
    const handleUnauthorized = () => logout();
    window.addEventListener('flysmart:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('flysmart:unauthorized', handleUnauthorized);
  }, [refreshProfile, logout]);

  const login = async (credentials) => {
    const data = await authApi.login(credentials);
    saveSession(data.token, data.user);
    return data;
  };

  const register = async (payload) => {
    const data = await authApi.register(payload);
    saveSession(data.token, data.user);
    return data;
  };

  const updateUserState = (updatedUser) => {
    setUser(updatedUser);
    localStorage.setItem('flysmart_user', JSON.stringify(updatedUser));
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        token,
        loading,
        isAuthenticated: Boolean(token && user),
        isAdmin: user?.role === 'admin',
        login,
        register,
        logout,
        refreshProfile,
        updateUserState,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
