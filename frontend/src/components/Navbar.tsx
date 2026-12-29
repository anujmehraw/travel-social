import { useState } from "react";
import { Link, NavLink, useLocation } from "react-router-dom";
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
} from "lucide-react";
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
  const [mobileOpen, setMobileOpen] = useState(false);
  const { pathname } = useLocation();
  const activeSection = getActiveSection(pathname);

  const sectionLinks = (
    <nav aria-label={`${activeSection.label} navigation`} className="space-y-1">
      {activeSection.links.map(({ label, to, icon: Icon }) => (
        <NavLink
          key={to}
          to={to}
          end={to === "/"}
          onClick={() => setMobileOpen(false)}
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
        <Link
          to="/profile"
          aria-label="Your profile"
          data-tooltip="Your profile"
          className="icon-tooltip ml-auto flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#f6edff] text-sm font-semibold text-[#421b4a]"
        >
          <UserRound size={17} />
        </Link>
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
          <button
            onClick={() => setMobileOpen(!mobileOpen)}
            aria-label="Toggle navigation"
            data-tooltip={mobileOpen ? "Close navigation" : "Open navigation"}
            className="icon-tooltip flex min-h-11 min-w-11 items-center justify-center rounded-lg text-stone-700 hover:bg-stone-100"
          >
            {mobileOpen ? <X size={23} /> : <Menu size={23} />}
          </button>
        </div>
      </header>

      {mobileOpen && (
        <div className="fixed inset-0 z-50 bg-black/30 lg:hidden">
          <aside className="flex h-full w-72 flex-col overflow-y-auto bg-[#512c58] p-5 text-white">
            <div className="mb-6 flex items-center justify-between">
              <span className="text-lg font-semibold">Hermes</span>
              <button
                onClick={() => setMobileOpen(false)}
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
                      onClick={() => setMobileOpen(false)}
                      className={({ isActive }) =>
                        `flex items-center gap-3 rounded-md px-3 py-2.5 text-sm ${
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
