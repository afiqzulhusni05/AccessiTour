import { useCallback, useEffect, useRef, useState } from "react";
import { useNavigate } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { teamToken } from "./api";
import * as team from "./teamApi";
import { changes, merge, snapshot, type Notice, type Snapshot } from "./notify";
import type { User } from "./types";

const EVERY_MS = 60_000; // check once a minute while the app is open, and whenever it comes back into view

type Saved = { snap: Snapshot | null; items: Notice[] };
const keyFor = (u: User) => `accessitour-notices-${u.id}`;
function loadSaved(u: User): Saved {
  try {
    const raw = localStorage.getItem(keyFor(u));
    if (raw) return JSON.parse(raw) as Saved;
  } catch { /* private mode or bad data: start fresh */ }
  return { snap: null, items: [] };
}
function save(u: User, s: Saved) {
  try { localStorage.setItem(keyFor(u), JSON.stringify(s)); } catch { /* storage full or blocked: keep it in memory only */ }
}

/**
 * The bell in the top bar: booking and itinerary updates for this account (accepted, declined, paid, approved,
 * confirmed…), a count of unread ones, a list that links to where to act, and a short pop-up when one arrives.
 * Changes are worked out on this device (see notify.ts), so they show while the app is open, not when it's closed.
 */
export default function NotificationBell({ user }: { user: User }) {
  const { t } = useTranslation();
  const nav = useNavigate();
  const [saved, setSaved] = useState<Saved>(() => loadSaved(user));
  const [open, setOpen] = useState(false);
  const [toast, setToast] = useState<Notice | null>(null);
  const [perm, setPerm] = useState(() => (typeof Notification === "undefined" ? "unsupported" : Notification.permission));
  const box = useRef<HTMLDivElement>(null);
  const role = user.role === "guide" ? "guide" : "tourist";

  const text = useCallback((n: Notice) => t(`notice.${n.kind}`, { ...n.params, city: t(`region.${n.params.city}`) }), [t]);

  const check = useCallback(async () => {
    const tok = teamToken();
    if (!tok || user.role === "admin") return;
    try {
      const [bookings, itineraries] = await Promise.all([team.myBookings(tok), team.listItineraries(tok).catch(() => [])]);
      const prev = loadSaved(user);
      const fresh = changes(prev.snap, bookings, itineraries, role, new Date().toISOString());
      const next = { snap: snapshot(bookings, itineraries), items: merge(prev.items, fresh) };
      save(user, next);
      setSaved(next);
      if (fresh.length) {
        const latest = fresh[fresh.length - 1];
        setToast(latest);
        if (typeof Notification !== "undefined" && Notification.permission === "granted") {
          try { new Notification(t("app"), { body: text(latest), icon: "/icon-192.png", tag: latest.id }); } catch { /* not allowed here */ }
        }
      }
    } catch { /* offline or signed out: try again next time */ }
  }, [user, role, t, text]);

  useEffect(() => {
    check();
    const timer = window.setInterval(check, EVERY_MS);
    const back = () => { if (!document.hidden) check(); };
    document.addEventListener("visibilitychange", back);
    window.addEventListener("focus", back);
    return () => { window.clearInterval(timer); document.removeEventListener("visibilitychange", back); window.removeEventListener("focus", back); };
  }, [check]);

  useEffect(() => {
    if (!toast) return;
    const id = window.setTimeout(() => setToast(null), 7000);
    return () => window.clearTimeout(id);
  }, [toast]);

  // close the list on a click outside it or on Escape
  useEffect(() => {
    if (!open) return;
    const away = (e: MouseEvent) => { if (!box.current?.contains(e.target as Node)) setOpen(false); };
    const esc = (e: KeyboardEvent) => { if (e.key === "Escape") setOpen(false); };
    document.addEventListener("mousedown", away);
    document.addEventListener("keydown", esc);
    return () => { document.removeEventListener("mousedown", away); document.removeEventListener("keydown", esc); };
  }, [open]);

  const unread = saved.items.filter((n) => !n.read).length;
  const update = (items: Notice[]) => { const next = { ...saved, items }; save(user, next); setSaved(next); };
  const go = (n: Notice) => {
    update(saved.items.map((x) => (x.id === n.id && x.at === n.at ? { ...x, read: true } : x)));
    setOpen(false);
    setToast(null);
    nav(n.to);
  };
  const when = (iso: string) => {
    const mins = Math.round((Date.now() - Date.parse(iso)) / 60000);
    return mins < 1 ? t("notice.justNow") : mins < 60 ? t("notice.minsAgo", { count: mins })
      : mins < 1440 ? t("notice.hoursAgo", { count: Math.round(mins / 60) }) : new Date(iso).toLocaleDateString();
  };

  return (
    <div className="bellbox" ref={box}>
      <button type="button" className="icon-btn bell" aria-expanded={open} aria-haspopup="true" onClick={() => setOpen((o) => !o)}
        aria-label={unread ? t("notice.titleUnread", { count: unread }) : t("notice.title")} title={t("notice.title")}>
        <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
          <path d="M6 8a6 6 0 1 1 12 0c0 7 3 8 3 8H3s3-1 3-8M10 20a2 2 0 0 0 4 0" />
        </svg>
        {unread > 0 && <span className="bell-count" aria-hidden="true">{unread > 9 ? "9+" : unread}</span>}
      </button>

      {open && (
        <div className="bellpanel" role="dialog" aria-label={t("notice.title")}>
          <header>
            <strong>{t("notice.title")}</strong>
            {unread > 0 && <button type="button" className="textlink" onClick={() => update(saved.items.map((x) => ({ ...x, read: true })))}>{t("notice.markAll")}</button>}
          </header>
          {saved.items.length === 0 ? <p className="muted bell-empty">{t("notice.empty")}</p> : (
            <ul>
              {saved.items.map((n) => (
                <li key={n.id + n.at}>
                  <button type="button" className={"notice" + (n.read ? "" : " unread")} onClick={() => go(n)}>
                    <span className="notice-icon" aria-hidden="true">{t(`notice.icon.${n.kind}`)}</span>
                    <span className="notice-text">{text(n)}<small>{when(n.at)}</small></span>
                  </button>
                </li>
              ))}
            </ul>
          )}
          {perm === "default" && (
            <footer>
              <button type="button" className="textlink" onClick={async () => setPerm(await Notification.requestPermission())}>{t("notice.turnOn")}</button>
              <small className="muted">{t("notice.turnOnHint")}</small>
            </footer>
          )}
        </div>
      )}

      {toast && !open && (
        <div className="noticetoast" role="status">
          <span aria-hidden="true">{t(`notice.icon.${toast.kind}`)}</span>
          <span className="notice-text">{text(toast)}</span>
          <button type="button" className="btn small primary" onClick={() => go(toast)}>{t("notice.view")}</button>
          <button type="button" className="icon-btn" onClick={() => setToast(null)} aria-label={t("sos.close")}>×</button>
        </div>
      )}
    </div>
  );
}
