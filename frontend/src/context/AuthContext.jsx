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

  const clearLocalSession = useCallback(() => {
    localStorage.removeItem('flysmart_token');
    localStorage.removeItem('flysmart_user');
    setToken(null);
    setUser(null);
  }, []);

  const logout = useCallback(() => {
    if (localStorage.getItem('flysmart_token')) {
      authApi.logout().catch(() => {});
    }
    clearLocalSession();
  }, [clearLocalSession]);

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
      clearLocalSession();
    } finally {
      setLoading(false);
    }
  }, [clearLocalSession]);

  useEffect(() => {
    refreshProfile();
    const handleUnauthorized = () => clearLocalSession();
    window.addEventListener('flysmart:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('flysmart:unauthorized', handleUnauthorized);
  }, [refreshProfile, clearLocalSession]);

  const login = async (credentials) => {
    const data = await authApi.login(credentials);
    if (data?.token && data?.user) {
      saveSession(data.token, data.user);
    }
    return data;
  };

  const verifyLoginOtp = async (payload) => {
    const data = await authApi.verifyLoginOtp(payload);
    saveSession(data.token, data.user);
    return data;
  };

  const adminLogin = async (credentials) => {
    const data = await authApi.adminLogin(credentials);
    if (data?.token && data?.user) {
      saveSession(data.token, data.user);
    }
    return data;
  };

  const adminVerifyOtp = async (payload) => {
    const data = await authApi.adminVerifyOtp(payload);
    saveSession(data.token, data.user);
    return data;
  };

  const loginWithGoogle = async (credential) => {
    const data = await authApi.googleLogin(credential);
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
        verifyLoginOtp,
        adminLogin,
        adminVerifyOtp,
        loginWithGoogle,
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
