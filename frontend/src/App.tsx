
import { BrowserRouter, Route, Routes, Outlet, useLocation } from "react-router-dom";

import { AuthProvider } from "./AuthContext";
import ProtectedRoute from "./ProtectedRoute";
import Navbar from "./components/Navbar";
import Home from "./pages/Home";
import Discover from "./pages/Discover";
import Communities from "./pages/Communities";
import Rooms from "./pages/Rooms";
import RoomPage from "./pages/RoomPage";
import Chats from "./pages/Chats";
import Notifications from "./pages/Notifications";
import Friends from "./pages/Friends";
import Profile from "./pages/Profile";
import Saved from "./pages/Saved";
import CommunityPage from "./pages/CommunityPage";
import Login from "./pages/Login";
import Signup from "./pages/Signup";
import ThemeToggle from "./components/ThemeToggle";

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

          {/* Public route */}
          <Route path="/login" element={<Login />} />
          <Route path="/signup" element={<Signup />} />

          {/* Protected routes */}
          <Route element={<ProtectedRoute />}>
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

          <Route path="*" element={<NotFound />} />

        </Routes>
      </AuthProvider>
    </BrowserRouter>
  );
}
