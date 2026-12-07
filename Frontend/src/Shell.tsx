import type { ReactNode } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { useAuth } from "./AuthContext";
import LanguageMenu from "./LanguageMenu";
import NotificationBell from "./NotificationBell";
import Avatar from "./Avatar";
import type { AccountRole, User } from "./types";

const ICONS = {
  home: "M3 11l9-8 9 8v9a1 1 0 0 1-1 1h-5v-6H9v6H4a1 1 0 0 1-1-1z",
  plus: "M12 5v14M5 12h14",
  map: "M9 4L3 6v14l6-2 6 2 6-2V4l-6 2-6-2zM9 4v14M15 6v14",
  users: "M16 19v-1a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v1M9 10a3.5 3.5 0 1 0 0-7 3.5 3.5 0 0 0 0 7zM22 19v-1a4 4 0 0 0-3-3.9M16 3.1a3.5 3.5 0 0 1 0 6.8",
  user: "M20 20v-1a5 5 0 0 0-5-5H9a5 5 0 0 0-5 5v1M12 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8z",
  calendar: "M5 5h14a1 1 0 0 1 1 1v13a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V6a1 1 0 0 1 1-1zM16 3v4M8 3v4M4 10h16",
  wallet: "M4 7a2 2 0 0 1 2-2h11v3M4 7v11a2 2 0 0 0 2 2h14V8H6a2 2 0 0 1-2-1zM16 14h1.5",
  chat: "M21 12a8 8 0 0 1-11.6 7.1L4 21l1.9-5.4A8 8 0 1 1 21 12zM8.5 12h.01M12 12h.01M15.5 12h.01",
  help: "M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 16a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM5.6 5.6l3.6 3.6M14.8 14.8l3.6 3.6M18.4 5.6l-3.6 3.6M9.2 14.8l-3.6 3.6",
  logout: "M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4M16 17l5-5-5-5M21 12H9",
};

function Icon({ name }: { name: keyof typeof ICONS }) {
  return (
    <svg viewBox="0 0 24 24" width="20" height="20" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={ICONS[name]} />
    </svg>
  );
}

// [path, label key, icon, match the path exactly?]
const MENU: Record<AccountRole, [string, string, keyof typeof ICONS, boolean][]> = {
  tourist: [
    ["/", "nav.dashboard", "home", true], ["/plan", "nav.plan", "plus", false], ["/bookings", "nav.bookings", "calendar", false],
    ["/trips", "nav.trips", "map", false], ["/assistant", "nav.assistant", "help", false], ["/profile", "nav.profile", "user", false],
  ],
  guide: [
    ["/", "nav.dashboard", "home", true], ["/bookings", "nav.requests", "calendar", false],
    ["/trips", "nav.trips", "map", false], ["/earnings", "nav.earnings", "wallet", false],
    ["/availability", "nav.availability", "calendar", false], ["/profile", "nav.profile", "user", false],
  ],
  admin: [], // the team API has no admin accounts
};

/** Layout for signed-in pages: sidebar menu for the account's role, top bar with the account and language. */
export default function Shell({ user, children }: { user: User; children: ReactNode }) {
  const { t } = useTranslation();
  const { logout } = useAuth();
  const navigate = useNavigate();
  const signOut = () => {
    navigate("/login", { replace: true }); // first, so the next person to sign in isn't sent to this account's page
    logout();
  };
  return (
    <div className="shell">
      <aside className="side">
        <Link to="/" className="brand">{t("app")}<small>{t(`nav.panel.${user.role}`)}</small></Link>
        <nav aria-label={t("nav.main")}>
          {MENU[user.role].map(([to, label, icon, end]) => (
            // the phone's bottom bar is narrow: it shows a short label (nav.short.*) where there is one
            // on a phone, "My profile" is left out of the tab bar: the photo button at the top right opens it
            <NavLink key={to} to={to} end={end} aria-label={t(label)} className={to === "/profile" ? "notabbar" : undefined}>
              <Icon name={icon} /><span className="navlong">{t(label)}</span>
              <span className="navshort" aria-hidden="true">{t(`nav.short.${label.slice(4)}`, { defaultValue: t(label) })}</span>
            </NavLink>
          ))}
        </nav>
        <button type="button" className="logout" onClick={signOut}><Icon name="logout" />{t("auth.signOut")}</button>
      </aside>
      <div className="main-col">
        <header className="topbar">
          {/* on phones the sidebar becomes a bottom tab bar, so the name and sign-out move up here */}
          <Link to="/" className="brand phone-only">{t("app")}</Link>
          {/* pages add their own buttons here (the itinerary chat icon) */}
          <div id="top-actions" />
          {user.role !== "admin" && <NotificationBell user={user} />}
          <LanguageMenu />
          {/* the name and initial open My profile (admins have no profile page) */}
          {user.role === "admin" ? (
            <span className="whoami">
              <Avatar name={user.display_name} photo={user.photo_url} size="sm" tone="crimson" />
              <span className="whoami-text">{user.display_name}<small>{t(`role.${user.role}`)}</small></span>
            </span>
          ) : (
            <Link to="/profile" className="whoami" aria-label={`${t("nav.profile")}: ${user.display_name}`} title={t("nav.profile")}>
              <Avatar name={user.display_name} photo={user.photo_url} size="sm" tone="crimson" />
              <span className="whoami-text" aria-hidden="true">{user.display_name}<small>{t(`role.${user.role}`)}</small></span>
            </Link>
          )}
          <button type="button" className="icon-btn phone-only" onClick={signOut} aria-label={t("auth.signOut")} title={t("auth.signOut")}>
            <Icon name="logout" />
          </button>
        </header>
        <main id="main">{children}</main>
      </div>
    </div>
  );
}
