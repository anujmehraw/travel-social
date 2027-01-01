
import { Suspense, lazy } from "react";
import { BrowserRouter, Route, Routes, Outlet, useLocation } from "react-router-dom";

import { AuthProvider } from "./AuthContext";
import ProtectedRoute from "./ProtectedRoute";
import Navbar from "./components/Navbar";
import ThemeToggle from "./components/ThemeToggle";

const Home = lazy(() => import("./pages/Home"));
const Discover = lazy(() => import("./pages/Discover"));
const Communities = lazy(() => import("./pages/Communities"));
const Rooms = lazy(() => import("./pages/Rooms"));
const RoomPage = lazy(() => import("./pages/RoomPage"));
const Chats = lazy(() => import("./pages/Chats"));
const Notifications = lazy(() => import("./pages/Notifications"));
const Friends = lazy(() => import("./pages/Friends"));
const Profile = lazy(() => import("./pages/Profile"));
const Saved = lazy(() => import("./pages/Saved"));
const CommunityPage = lazy(() => import("./pages/CommunityPage"));
const Login = lazy(() => import("./pages/Login"));
const Signup = lazy(() => import("./pages/Signup"));
const AuthCallback = lazy(() => import("./pages/AuthCallback"));
const SignupComplete = lazy(() => import("./pages/SignupComplete"));

function PageFallback() {
  return (
    <main className="mx-auto max-w-5xl px-4 py-12" aria-label="Loading page">
      <div className="h-7 w-48 animate-pulse rounded-lg bg-stone-200" />
      <div className="mt-5 h-32 animate-pulse rounded-2xl bg-stone-100" />
      <div className="mt-4 h-20 animate-pulse rounded-2xl bg-stone-100" />
    </main>
  );
}

function NotFound() {
  return (
    <main className="mx-auto max-w-xl px-5 py-24 text-center">
      <div className="fixed right-4 top-4">
        <ThemeToggle compact />
      </div>
      <h1 className="text-3xl font-semibold text-stone-900">
        Page not found
      </h1>
      <a
        href="/"
        className="mt-6 inline-block rounded-xl bg-orange-800 px-5 py-3 text-sm font-medium text-white"
      >
        Return home
      </a>
    </main>
  );
}

// Layout for authenticated users
function AppLayout() {
  const { pathname } = useLocation();
  return (
    <div className="min-h-screen bg-[#f4f5f7] pb-16 lg:pb-0">
      <Navbar />

      <div className="min-w-0 lg:ml-72 lg:pt-14">
        <div key={pathname} className="page-enter min-h-[calc(100vh-4rem)] bg-white lg:min-h-[calc(100vh-3.5rem)]">
          <Outlet />
        </div>
      </div>
    </div>
  );
}

export default function App() {
  return (
    <BrowserRouter>
      <AuthProvider>
        <Routes>
          <Route element={<Suspense fallback={<PageFallback />}><Outlet /></Suspense>}>
            <Route path="/login" element={<Login />} />
            <Route path="/signup" element={<Signup />} />
            <Route path="/auth/callback" element={<AuthCallback />} />
            <Route element={<ProtectedRoute />}>
              <Route path="/signup/complete" element={<SignupComplete />} />
              <Route element={<AppLayout />}>
                <Route path="/" element={<Home />} />
                <Route path="/discover" element={<Discover />} />
                <Route path="/communities" element={<Communities />} />
                <Route path="/rooms" element={<Rooms />} />
                <Route path="/rooms/:roomId" element={<RoomPage />} />
                <Route path="/chats" element={<Chats />} />
                <Route path="/notifications" element={<Notifications />} />
                <Route path="/friends" element={<Friends />} />
                <Route path="/profile" element={<Profile />} />
                <Route path="/profile/:userId" element={<Profile />} />
                <Route path="/saved" element={<Saved />} />
                <Route path="/communities/:slug" element={<CommunityPage />} />
              </Route>
            </Route>
          </Route>
          <Route path="*" element={<NotFound />} />
        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
