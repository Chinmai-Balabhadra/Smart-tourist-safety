import { createContext, useCallback, useContext, useEffect, useState } from "react";
import { fetchCurrentUser, logoutUser, setUnauthorizedHandler } from "../services/api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [authLoading, setAuthLoading] = useState(true);

  const refreshUser = useCallback(async ({ silent = false } = {}) => {
    if (!silent) {
      setAuthLoading(true);
    }
    const res = await fetchCurrentUser();
    if (res.ok && res.data?.id) {
      setUser(res.data);
    } else {
      setUser(null);
    }
    if (!silent) {
      setAuthLoading(false);
    }
    return res;
  }, []);

  useEffect(() => {
    setUnauthorizedHandler(() => {
      setUser(null);
    });
    return () => {
      setUnauthorizedHandler(null);
    };
  }, []);

  useEffect(() => {
    refreshUser();
  }, [refreshUser]);

  const logout = useCallback(async () => {
    await logoutUser();
    setUser(null);
  }, []);

  return (
    <AuthContext.Provider value={{ user, authLoading, setUser, refreshUser, logout }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside an AuthProvider");
  }
  return ctx;
}
