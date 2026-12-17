// Login state for the whole app + route guards.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { Navigate, useLocation } from "react-router-dom";
import { api } from "./api";

const AuthContext = createContext(null);

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [loading, setLoading] = useState(() => !!localStorage.getItem("token"));

  useEffect(() => {
    if (!localStorage.getItem("token")) return;
    api("/me")
      .then(setUser)
      .catch((err) => {
        if (err.status === 401) localStorage.removeItem("token"); // expired or logged out elsewhere
      })
      .finally(() => setLoading(false));
  }, []);

  const signIn = useCallback(async (token) => {
    localStorage.setItem("token", token);
    const me = await api("/me");
    setUser(me);
    return me;
  }, []);

  const signOut = useCallback(async () => {
    try {
      await api("/logout", { method: "POST" });
    } catch {
      // still log out locally if the server can't be reached
    }
    localStorage.removeItem("token");
    setUser(null);
  }, []);

  // After the profile page changes the name, or after the account is deleted (token already invalid).
  const updateUser = useCallback((u) => setUser(u), []);
  const forgetSession = useCallback(() => {
    localStorage.removeItem("token");
    setUser(null);
  }, []);

  const value = useMemo(
    () => ({ user, loading, signIn, signOut, updateUser, forgetSession }),
    [user, loading, signIn, signOut, updateUser, forgetSession],
  );
  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  return useContext(AuthContext);
}

export function FullScreenLoader() {
  return (
    <div className="grid min-h-dvh place-items-center" role="status" aria-label="Loading">
      <img src="/favicon.svg" alt="" className="size-12 animate-pulse drop-shadow-[0_0_24px_rgba(124,108,255,0.7)]" />
    </div>
  );
}

// Only for logged-in users; others go to /login and come back afterwards.
export function RequireAuth({ children }) {
  const { user, loading } = useAuth();
  const location = useLocation();
  if (loading) return <FullScreenLoader />;
  if (!user) return <Navigate to="/login" replace state={{ from: location.pathname }} />;
  return children;
}

// Login/sign-up pages: logged-in users go straight to the dashboard.
export function GuestOnly({ children }) {
  const { user, loading } = useAuth();
  if (loading) return <FullScreenLoader />;
  if (user) return <Navigate to="/dashboard" replace />;
  return children;
}
