// App shell: providers, navbar, page routes, footer.
// Each page lives in src/pages/, shared pieces in src/components/, helpers in src/lib/.
import { useEffect } from "react";
import { BrowserRouter, Routes, Route, useLocation } from "react-router-dom";
import { AuthProvider, Protected, GuestOnly } from "./lib/auth";
import { ThemeProvider } from "./lib/theme";
import Navbar from "./components/Navbar";
import Footer from "./components/Footer";
import Home from "./pages/Home";
import { Login, Signup, Verify, ForgotPassword } from "./pages/Auth";
import Planner from "./pages/Planner";
import SavedRoutes from "./pages/SavedRoutes";
import Hazards from "./pages/Hazards";
import Profile from "./pages/Profile";
import { Privacy, NotFound } from "./pages/Static";

const TITLES = {
  "/": "Healthier routes",
  "/login": "Log in",
  "/signup": "Sign up",
  "/verify": "Verify email",
  "/forgot": "Reset password",
  "/dashboard": "Plan a trip",
  "/saved": "Saved routes",
  "/hazards": "Hazard reports",
  "/profile": "Profile",
  "/privacy": "Privacy",
};

// On every page change: scroll to the top and update the browser tab title.
function PageEffects() {
  const { pathname } = useLocation();
  useEffect(() => {
    window.scrollTo(0, 0);
    document.title = `${TITLES[pathname] ?? "Page not found"} · TravelRisk`;
  }, [pathname]);
  return null;
}

export default function App() {
  return (
    <ThemeProvider>
      <BrowserRouter>
        <AuthProvider>
          <PageEffects />
          <a href="#main" className="skip-link">Skip to content</a>
          <Navbar />
          <main id="main">
            <Routes>
              <Route path="/" element={<Home />} />
              <Route path="/signup" element={<GuestOnly><Signup /></GuestOnly>} />
              <Route path="/verify" element={<GuestOnly><Verify /></GuestOnly>} />
              <Route path="/login" element={<GuestOnly><Login /></GuestOnly>} />
              <Route path="/forgot" element={<GuestOnly><ForgotPassword /></GuestOnly>} />
              <Route path="/dashboard" element={<Protected><Planner /></Protected>} />
              <Route path="/saved" element={<Protected><SavedRoutes /></Protected>} />
              <Route path="/hazards" element={<Protected><Hazards /></Protected>} />
              <Route path="/profile" element={<Protected><Profile /></Protected>} />
              <Route path="/privacy" element={<Privacy />} />
              <Route path="*" element={<NotFound />} />
            </Routes>
          </main>
          <Footer />
        </AuthProvider>
      </BrowserRouter>
    </ThemeProvider>
  );
}
