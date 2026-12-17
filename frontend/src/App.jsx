// All pages of the app. Logged-in pages share the AppShell (header + sidebar + footer).
import { useEffect } from "react";
import { Navigate, Route, Routes, useLocation } from "react-router-dom";
import { AppShell } from "./components/Layout.jsx";
import { GuestOnly, RequireAuth, useAuth } from "./lib/auth.jsx";
import { Forgot, Login, Signup, Verify } from "./pages/Auth.jsx";
import Dashboard from "./pages/Dashboard.jsx";
import Hazards from "./pages/Hazards.jsx";
import Planner from "./pages/Planner.jsx";
import Preferences from "./pages/Preferences.jsx";
import Profile from "./pages/Profile.jsx";
import SavedRoutes from "./pages/SavedRoutes.jsx";
import { Home, NotFound } from "./pages/Misc.jsx";

const TITLES = {
  "/": "Home",
  "/login": "Log in",
  "/signup": "Sign up",
  "/verify": "Verify email",
  "/forgot": "Reset password",
  "/dashboard": "Dashboard",
  "/planner": "Plan a trip",
  "/saved": "Saved routes",
  "/hazards": "Hazard reports",
  "/preferences": "Preferences",
  "/profile": "Profile",
};

const app = (page) => (
  <RequireAuth>
    <AppShell>{page}</AppShell>
  </RequireAuth>
);
const guest = (page) => <GuestOnly>{page}</GuestOnly>;

export default function App() {
  const { pathname } = useLocation();
  const { user } = useAuth();
  useEffect(() => {
    document.title = `${TITLES[pathname] ?? "Not found"} · TripPlanner`;
    window.scrollTo(0, 0);
  }, [pathname]);

  return (
    <Routes>
      <Route path="/" element={user ? <Navigate to="/dashboard" replace /> : <Home />} />
      <Route path="/login" element={guest(<Login />)} />
      <Route path="/signup" element={guest(<Signup />)} />
      <Route path="/verify" element={guest(<Verify />)} />
      <Route path="/forgot" element={guest(<Forgot />)} />
      <Route path="/dashboard" element={app(<Dashboard />)} />
      <Route path="/planner" element={app(<Planner />)} />
      <Route path="/saved" element={app(<SavedRoutes />)} />
      <Route path="/hazards" element={app(<Hazards />)} />
      <Route path="/preferences" element={app(<Preferences />)} />
      <Route path="/profile" element={app(<Profile />)} />
      <Route path="*" element={<NotFound />} />
    </Routes>
  );
}
