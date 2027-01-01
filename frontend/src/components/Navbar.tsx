import { useCallback, useEffect, useRef, useState } from "react";
import { Link, NavLink, useLocation, useNavigate } from "react-router-dom";
import {
  Bookmark,
  Compass,
  House,
  Menu,
  MessageCircle,
  Plane,
  Users,
  UserRound,
  Bell,
  X,
  LogOut,
  Settings,
} from "lucide-react";
import { useAuth } from "../auth";
import { apiRequest } from "../lib/api";
import ThemeToggle from "./ThemeToggle";

const sections = [
  {
    label: "Feed",
    to: "/",
    icon: House,
    matches: ["/", "/saved"],
    links: [
      { label: "Home", to: "/", icon: House },
      { label: "Saved", to: "/saved", icon: Bookmark },
    ],
  },
  {
    label: "Explore",
    to: "/discover",
    icon: Compass,
    matches: ["/discover", "/communities", "/rooms"],
    links: [
      { label: "Discover", to: "/discover", icon: Compass },
      { label: "Communities", to: "/communities", icon: Users },
      { label: "Travel rooms", to: "/rooms", icon: Plane },
    ],
  },
  {
    label: "Connect",
    to: "/friends",
    icon: Users,
    matches: ["/friends", "/chats", "/notifications"],
    links: [
      { label: "Friends", to: "/friends", icon: Users },
      { label: "Chats", to: "/chats", icon: MessageCircle },
      { label: "Notifications", to: "/notifications", icon: Bell },
    ],
  },
  {
    label: "Account",
    to: "/profile",
    icon: UserRound,
    matches: ["/profile"],
    links: [{ label: "Profile", to: "/profile", icon: UserRound }],
  },
];

function getActiveSection(pathname: string) {
  return (
    sections.find((section) =>
      section.matches.some((path) =>
        path === "/" ? pathname === "/" : pathname.startsWith(path)
      )
    ) ?? sections[0]
  );
}

export default function Navbar() {
  const { pathname } = useLocation();
  const navigate = useNavigate();
  const { user, signOut } = useAuth();
  const [mobileOpen, setMobileOpen] = useState(false);
  const [drawerMounted, setDrawerMounted] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [profileMounted, setProfileMounted] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [notificationError, setNotificationError] = useState("");
  const [profileError, setProfileError] = useState("");
  const drawerTimer = useRef<number | null>(null);
  const profileTimer = useRef<number | null>(null);
  const touchStartY = useRef<number | null>(null);
  const activeSection = getActiveSection(pathname);
  const userId = user?.id;
  const displayName = typeof user?.user_metadata?.display_name === "string"
    ? user.user_metadata.display_name
    : typeof user?.user_metadata?.full_name === "string"
      ? user.user_metadata.full_name
      : user?.email?.split("@")[0] ?? "Traveler";
  const avatarUrl = typeof user?.user_metadata?.avatar_url === "string"
    ? user.user_metadata.avatar_url
    : null;

  useEffect(() => {
    if (!userId) return;
    let active = true;
    const loadUnreadCount = async () => {
      try {
        const response = await apiRequest<{ count: number }>("/api/notifications/unread-count");
        if (active) {
          setUnreadCount(response.count);
          setNotificationError("");
        }
      } catch (failure) {
        if (active) {
          setNotificationError(failure instanceof Error ? failure.message : "Could not load notifications.");
        }
      }
    };
    void loadUnreadCount();
    const interval = window.setInterval(() => void loadUnreadCount(), 30_000);
    const handleNotificationUpdate = () => void loadUnreadCount();
    window.addEventListener("hermes-notifications-updated", handleNotificationUpdate);
    return () => {
      active = false;
      window.clearInterval(interval);
      window.removeEventListener("hermes-notifications-updated", handleNotificationUpdate);
    };
  }, [userId, pathname]);

  useEffect(() => {
    if (drawerMounted || profileMounted) {
      const previousOverflow = document.body.style.overflow;
      document.body.style.overflow = "hidden";
      return () => {
        document.body.style.overflow = previousOverflow;
      };
    }
  }, [drawerMounted, profileMounted]);

  useEffect(() => () => {
    if (drawerTimer.current !== null) window.clearTimeout(drawerTimer.current);
    if (profileTimer.current !== null) window.clearTimeout(profileTimer.current);
  }, []);

  function openDrawer() {
    if (drawerTimer.current !== null) window.clearTimeout(drawerTimer.current);
    setDrawerMounted(true);
    requestAnimationFrame(() => setMobileOpen(true));
  }

  const closeDrawer = useCallback(() => {
    setMobileOpen(false);
    if (drawerTimer.current !== null) window.clearTimeout(drawerTimer.current);
    drawerTimer.current = window.setTimeout(() => setDrawerMounted(false), 220);
  }, []);

  function openProfileSheet() {
    if (profileTimer.current !== null) window.clearTimeout(profileTimer.current);
    setProfileMounted(true);
    requestAnimationFrame(() => setProfileOpen(true));
  }

  const closeProfileSheet = useCallback(() => {
    setProfileOpen(false);
    if (profileTimer.current !== null) window.clearTimeout(profileTimer.current);
    profileTimer.current = window.setTimeout(() => setProfileMounted(false), 220);
  }, []);

  async function logout() {
    setProfileError("");
    try {
      await signOut();
      navigate("/login", { replace: true });
    } catch (failure) {
      setProfileError(failure instanceof Error ? failure.message : "Could not sign out.");
    }
  }

  useEffect(() => {
    if (!mobileOpen && !profileOpen) return;
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (profileOpen) closeProfileSheet();
        if (mobileOpen) closeDrawer();
      }
    }
    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [closeDrawer, closeProfileSheet, mobileOpen, profileOpen]);

  const notificationLink = (
    <Link
      to="/notifications"
      aria-label={notificationError ? `Notifications unavailable: ${notificationError}` : `Notifications${unreadCount ? `, ${unreadCount} unread` : ""}`}
      title={notificationError || "Notifications"}
      className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-stone-700 transition hover:bg-stone-100 hover:text-[#512c58] lg:text-white lg:hover:bg-white/10 lg:hover:text-white"
    >
      <Bell size={19} strokeWidth={1.8} />
      {unreadCount > 0 && (
        <span className="absolute -right-0.5 -top-0.5 flex h-[18px] min-w-[18px] items-center justify-center rounded-full bg-rose-600 px-1 text-[10px] font-bold leading-none text-white">
          {unreadCount > 99 ? "99+" : unreadCount}
        </span>
      )}
    </Link>
  );

  const sectionLinks = (
    <nav aria-label={`${activeSection.label} navigation`} className="space-y-1">
      {activeSection.links.map(({ label, to, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === "/"}
          onClick={closeDrawer}
          className={({ isActive }) =>
            `flex items-center gap-3 rounded-md px-3 py-2.5 text-sm transition ${
              isActive
                ? "bg-[#f6edff] font-semibold text-[#421b4a]"
                : "text-white/75 hover:bg-white/10 hover:text-white"
            }`
          }
        >
          <Icon size={18} strokeWidth={1.8} />
          {label}
        </NavLink>
      ))}
    </nav>
  );

  const mobileLinks = [
    { label: "Home", to: "/", icon: House, end: true },
    { label: "Discover", to: "/discover", icon: Compass, end: false },
    { label: "Communities", to: "/communities", icon: Users, end: false },
    { label: "Chats", to: "/chats", icon: MessageCircle, end: false },
    { label: "Profile", to: "/profile", icon: UserRound, end: false },
  ];

  return (
    <>
      <aside className="fixed inset-y-0 left-0 z-40 hidden w-16 flex-col items-center bg-[#351039] py-4 lg:flex">
        <Link
          to="/"
          aria-label="Hermes home"
          className="mb-7 flex h-10 w-10 items-center justify-center overflow-hidden rounded-lg"
        >
          <img
            src="/silver-h-flight-emblem.png"
            alt="Hermes"
            className="h-full w-full object-contain"
          />
        </Link>

        <nav aria-label="Main navigation" className="flex flex-1 flex-col items-center gap-2">
          {sections.map(({ label, to, icon: Icon, matches }) => {
            const isActive = matches.some((path) =>
              path === "/" ? pathname === "/" : pathname.startsWith(path)
            );
            return (
              <Link
                key={label}
                to={to}
                aria-label={label}
                aria-current={isActive ? "page" : undefined}
                data-tooltip={label}
                data-tooltip-position="right"
                className={`icon-tooltip flex h-10 w-10 items-center justify-center rounded-lg transition ${
                  isActive
                    ? "bg-white/15 text-white"
                    : "text-white/65 hover:bg-white/10 hover:text-white"
                }`}
              >
                <Icon size={20} strokeWidth={1.8} />
              </Link>
            );
          })}
        </nav>

        <Link
          to="/profile"
          aria-label="Your profile"
          data-tooltip="Your profile"
          data-tooltip-position="right"
          className="icon-tooltip flex h-9 w-9 items-center justify-center rounded-full border border-white/30 bg-white/10 text-white"
        >
          <UserRound size={18} />
        </Link>
      </aside>

      <aside className="fixed inset-y-0 left-16 z-30 hidden w-56 flex-col bg-[#512c58] px-4 py-5 text-white lg:flex">
        <div className="mb-8 flex items-center justify-between px-2">
          <span className="text-lg font-semibold tracking-tight">Hermes</span>
        </div>
        <p className="mb-2 px-3 text-xs font-semibold uppercase tracking-wider text-white/55">
          {activeSection.label}
        </p>
        {sectionLinks}
        <div className="mt-auto border-t border-white/15 pt-4">
          <ThemeToggle />
        </div>
      </aside>

      <header className="fixed left-0 right-0 top-0 z-30 hidden h-14 items-center bg-[#351039] px-5 text-white lg:left-[288px] lg:flex">
        <Link
          to="/discover"
          className="absolute left-1/2 top-1/2 flex h-9 w-[min(70%,36rem)] -translate-x-1/2 -translate-y-1/2 items-center gap-3 rounded-md border border-white/15 bg-white/10 px-3 text-sm text-white/65 transition hover:bg-white/15"
        >
          <Compass size={16} />
          Search people, communities, and places
        </Link>
        <div className="ml-auto flex items-center gap-2">
          {notificationLink}
          <Link
            to="/profile"
            aria-label="Your profile"
            data-tooltip="Your profile"
            className="icon-tooltip flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#f6edff] text-sm font-semibold text-[#421b4a]"
          >
            {avatarUrl ? <img src={avatarUrl} alt="" className="h-full w-full object-cover" /> : <UserRound size={17} />}
          </Link>
        </div>
      </header>

      <header className="sticky top-0 z-40 flex h-16 items-center justify-between border-b border-stone-200 bg-white px-4 lg:hidden">
        <NavLink to="/" aria-label="Hermes home" className="flex h-10 w-10 overflow-hidden rounded-lg">
          <img
            src="/silver-h-flight-emblem.png"
            alt="Hermes"
            className="h-full w-full object-contain"
          />
        </NavLink>
        <div className="flex items-center gap-2">
          <ThemeToggle compact />
          {notificationLink}
          <button
            type="button"
            onClick={openProfileSheet}
            aria-label="Open your profile menu"
            title="Your profile"
            className="flex h-10 w-10 items-center justify-center overflow-hidden rounded-full border border-stone-200 bg-[#f6edff] text-[#421b4a] hover:bg-[#eee3f4]"
          >
            {avatarUrl ? <img src={avatarUrl} alt="" className="h-full w-full object-cover" /> : <UserRound size={19} />}
          </button>
          <button
            onClick={mobileOpen ? closeDrawer : openDrawer}
            aria-label="Toggle navigation"
            data-tooltip={mobileOpen ? "Close navigation" : "Open navigation"}
            className="icon-tooltip flex min-h-11 min-w-11 items-center justify-center rounded-lg text-stone-700 hover:bg-stone-100"
          >
            {mobileOpen ? <X size={23} /> : <Menu size={23} />}
          </button>
        </div>
      </header>

      {drawerMounted && (
        <div
          className={`fixed inset-0 z-50 bg-black/40 transition-opacity duration-200 lg:hidden ${mobileOpen ? "opacity-100" : "opacity-0"}`}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeDrawer();
          }}
        >
          <aside
            role="dialog"
            aria-modal="true"
            aria-label="Mobile navigation"
            onMouseDown={(event) => event.stopPropagation()}
            className={`flex h-full w-[min(20rem,85vw)] flex-col overflow-y-auto bg-[#512c58] p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] text-white shadow-xl transition-transform duration-200 ease-out ${mobileOpen ? "translate-x-0" : "-translate-x-full"}`}
          >
            <div className="mb-6 flex items-center justify-between">
              <span className="text-lg font-semibold">Hermes</span>
              <button
                onClick={closeDrawer}
                aria-label="Close navigation"
                className="rounded-lg p-2 hover:bg-white/10"
              >
                <X size={22} />
              </button>
            </div>
            {sections.map((section) => (
              <div key={section.label} className="mb-5">
                <p className="mb-2 px-3 text-xs font-semibold uppercase tracking-wider text-white/55">
                  {section.label}
                </p>
                <nav aria-label={`${section.label} navigation`} className="space-y-1">
                  {section.links.map(({ label, to, icon: Icon }) => (
                    <NavLink
                      key={to}
                      to={to}
                      end={to === "/"}
                      onClick={closeDrawer}
                      className={({ isActive }) =>
                        `flex min-h-11 items-center gap-3 rounded-md px-3 py-2.5 text-sm ${
                          isActive
                            ? "bg-[#f6edff] font-semibold text-[#421b4a]"
                            : "text-white/75 hover:bg-white/10 hover:text-white"
                        }`
                      }
                    >
                      <Icon size={18} strokeWidth={1.8} />
                      {label}
                    </NavLink>
                  ))}
                </nav>
              </div>
            ))}
            <div className="mt-auto pt-4">
              <ThemeToggle />
            </div>
          </aside>
        </div>
      )}

      {profileMounted && (
        <div
          className={`fixed inset-0 z-[60] flex items-end bg-black/45 transition-opacity duration-200 lg:hidden ${profileOpen ? "opacity-100" : "opacity-0"}`}
          onMouseDown={(event) => {
            if (event.target === event.currentTarget) closeProfileSheet();
          }}
        >
          <section
            role="dialog"
            aria-modal="true"
            aria-labelledby="mobile-profile-title"
            onMouseDown={(event) => event.stopPropagation()}
            onTouchStart={(event) => { touchStartY.current = event.touches[0]?.clientY ?? null; }}
            onTouchEnd={(event) => {
              const endY = event.changedTouches[0]?.clientY;
              if (touchStartY.current !== null && endY !== undefined && endY - touchStartY.current > 80) closeProfileSheet();
              touchStartY.current = null;
            }}
            className={`max-h-[calc(100dvh-env(safe-area-inset-top))] w-full overflow-y-auto overscroll-contain rounded-t-3xl bg-white px-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] pt-3 shadow-2xl transition-transform duration-200 ease-out ${profileOpen ? "translate-y-0" : "translate-y-full"}`}
          >
            <div className="mx-auto mb-4 h-1 w-10 rounded-full bg-stone-300" />
            <header className="flex items-center gap-3 border-b border-stone-100 pb-4">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center overflow-hidden rounded-full bg-[#f6edff] font-semibold text-[#421b4a]">
                {avatarUrl ? <img src={avatarUrl} alt="" className="h-full w-full object-cover" /> : displayName.charAt(0).toUpperCase()}
              </span>
              <div className="min-w-0 flex-1">
                <h2 id="mobile-profile-title" className="truncate font-semibold text-stone-900">{displayName}</h2>
                <p className="truncate text-sm text-stone-500">{user?.email}</p>
              </div>
              <button type="button" onClick={closeProfileSheet} aria-label="Close profile menu" className="rounded-lg p-2 text-stone-500 hover:bg-stone-100">
                <X size={20} />
              </button>
            </header>
            <nav aria-label="Profile options" className="space-y-1 py-3">
              <Link to="/profile" onClick={closeProfileSheet} className="flex min-h-12 items-center gap-3 rounded-xl px-3 text-sm font-medium text-stone-700 hover:bg-stone-50">
                <UserRound size={18} /> Profile and customization
              </Link>
              <Link to="/saved" onClick={closeProfileSheet} className="flex min-h-12 items-center gap-3 rounded-xl px-3 text-sm font-medium text-stone-700 hover:bg-stone-50">
                <Bookmark size={18} /> Saved stories
              </Link>
              <Link to="/notifications" onClick={closeProfileSheet} className="flex min-h-12 items-center gap-3 rounded-xl px-3 text-sm font-medium text-stone-700 hover:bg-stone-50">
                <Bell size={18} /> Notifications
                {unreadCount > 0 && <span className="ml-auto rounded-full bg-rose-600 px-2 py-0.5 text-xs font-bold text-white">{unreadCount > 99 ? "99+" : unreadCount}</span>}
              </Link>
              <div className="flex min-h-12 items-center gap-3 rounded-xl px-3 text-sm font-medium text-stone-700">
                <Settings size={18} /> Appearance
                <span className="ml-auto"><ThemeToggle compact /></span>
              </div>
            </nav>
            {profileError && <p role="alert" className="mb-3 rounded-lg bg-rose-50 p-3 text-sm text-rose-700">{profileError}</p>}
            <button type="button" onClick={() => void logout()} className="flex min-h-12 w-full items-center gap-3 rounded-xl border-t border-stone-100 px-3 pt-3 text-left text-sm font-semibold text-rose-700 hover:bg-rose-50">
              <LogOut size={18} /> Sign out
            </button>
          </section>
        </div>
      )}

      <nav
        aria-label="Mobile navigation"
        className="fixed inset-x-0 bottom-0 z-40 grid h-[calc(4rem+env(safe-area-inset-bottom))] grid-cols-5 border-t border-stone-200 bg-white pb-[env(safe-area-inset-bottom)] lg:hidden"
      >
        {mobileLinks.map(({ label, to, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            aria-label={label}
            className={({ isActive }) =>
              `flex min-w-0 flex-col items-center justify-center gap-1 px-1 text-[10px] font-medium ${
                isActive ? "text-orange-800" : "text-stone-500"
              }`
            }
          >
            <Icon size={20} strokeWidth={1.8} />
            <span className="truncate">{label}</span>
          </NavLink>
        ))}
      </nav>
    </>
  );
}
