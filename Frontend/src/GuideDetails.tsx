import { useEffect, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { teamToken } from "./api";
import Avatar from "./Avatar";
import GuideCalendar from "./GuideCalendar";
import * as team from "./teamApi";
import { translateReason } from "./reasons";

/** Free on only some days of the stay, so the guide can't be requested for it. */
export const isPartly = (m: team.TeamMatch) => m.breakdown.some((f) => f.factor === "availability" && f.score < 1);
export const MAX_COMPARE = 3;
/** The "Your needs" factor when the guide misses one of them (e.g. not the wanted gender, no wheelchair support). */
export const missedNeeds = (m: team.TeamMatch) => m.breakdown.find((f) => f.factor === "needs" && f.score < 0.99);

// Full profiles, fetched once per page visit (they change rarely and the dialog opens and closes often).
const cache = new Map<number, Promise<team.TeamGuideDetail>>();
const fetchDetail = (id: number) => {
  if (!cache.has(id)) {
    const p = team.guideDetail(teamToken()!, id);
    p.catch(() => cache.delete(id)); // let a later open try again
    cache.set(id, p);
  }
  return cache.get(id)!;
};

/** Full profiles for these guides, by id; a guide whose profile failed to load is `null`. */
function useDetails(ids: number[]) {
  const [got, setGot] = useState<Record<number, team.TeamGuideDetail | null>>({});
  const key = ids.join(",");
  useEffect(() => {
    let live = true;
    ids.forEach((id) => fetchDetail(id)
      .then((d) => live && setGot((g) => ({ ...g, [id]: d })))
      .catch(() => live && setGot((g) => ({ ...g, [id]: null }))));
    return () => { live = false; };
  }, [key]); // eslint-disable-line react-hooks/exhaustive-deps
  return got;
}

/** A native modal <dialog>: opened on mount, Escape and the Close button both call onClose. */
function Modal({ label, wide, onClose, children }: { label: string; wide?: boolean; onClose: () => void; children: ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => {
    // No close() on cleanup: it fires a "close" event, and in StrictMode's mount-unmount-mount that would call
    // onClose and shut the dialog the moment it opened. Removing the element takes it off the screen anyway.
    const d = ref.current!;
    if (!d.open) d.showModal();
  }, []);
  return (
    <dialog ref={ref} className={"guide-dialog" + (wide ? " wide" : "")} aria-label={label}
      onClose={onClose} onClick={(e) => { if (e.target === ref.current) onClose(); }}>
      {children}
    </dialog>
  );
}

type Actions = {
  seg: team.TeamSegment;
  busy: boolean;
  onRequest: (m: team.TeamMatch) => void;
  onClose: () => void;
};

function useLabels() {
  const { t } = useTranslation();
  return {
    langs: (d: { languages: string[] }) => d.languages.map((l) => t(`lang.${l}`)),
    gender: (g: { gender?: string }) => (g.gender ? t(`card.gender.${g.gender.toLowerCase()}`, { defaultValue: "" }) : ""),
    cities: (d: { regions: string[] }) => d.regions.map((r) => t(`region.${r.toLowerCase()}`)),
    interests: (d: { attributes: string[] }) => d.attributes.map((a) => t(`interest.${a.toLowerCase()}`)),
    access: (d: { accessibility_experience: string[] }) => d.accessibility_experience.map((a) => t(`tag.${team.accessTag(a)}`)),
    transport: (d: team.TeamGuideDetail) => d.transport_options.map((x) => t(`gdetail.modes.${x}`, { defaultValue: x })),
    rating: (g: team.TeamGuideSummary) => g.rating_count
      ? `★ ${g.rating_average.toFixed(1)} (${g.rating_count} ${t("results.reviews")})` : t("results.newGuide"),
    rates: (d: team.TeamGuideDetail) => d.services.map((s) => s.service_type === "MICRO"
      ? t("gdetail.perHour", { amount: (s.hourly_rate ?? 0).toLocaleString(), min: s.min_hours, max: s.max_hours })
      : t("gdetail.perDay", { amount: (s.daily_rate ?? 0).toLocaleString() })),
  };
}

const Tags = ({ items, none }: { items: string[]; none: string }) =>
  items.length ? <ul className="tags">{items.map((x) => <li key={x}>{x}</li>)}</ul> : <span className="muted">{none}</span>;

/** One guide's whole profile, opened from their card in the match list. */
export function GuideProfile({ match: m, seg, busy, onRequest, onClose, compared = false, onCompare, compareFull = false, part }: Actions & {
  match: team.TeamMatch; compared?: boolean; onCompare?: () => void; compareFull?: boolean;
  /** Opened from a mix of guides: the price and the Request button are for these days only (e.g. "Dec 7 – Dec 9"). */
  part?: string;
}) {
  const { t } = useTranslation();
  const L = useLabels();
  const d = useDetails([m.guide.id])[m.guide.id];
  const partly = !part && isPartly(m); // a part of a stay is booked for the days the guide is free
  const g = m.guide;

  return (
    <Modal label={t("gdetail.titleOf", { name: g.full_name })} onClose={onClose}>
      <header className="gd-head">
        <Avatar name={g.full_name} photo={g.photo_url} size="xl" />
        <div>
          <h2>{g.full_name}{g.verified && <span className="sampletag">{t("teamtrip.verified")}</span>}</h2>
          <p className="muted">{g.gender && <><strong className="guide-gender">{L.gender(g)}</strong> · </>}{L.rating(g)}</p>
          <p className="gd-score"><strong>{Math.round(m.total_score)}%</strong> {t("results.match")} · <strong>₩{m.estimated_price.toLocaleString()}</strong> <small>{part ? t("gdetail.forPart", { days: part }) : t(seg.service_type === "MICRO" ? "teamtrip.forSession" : "teamtrip.forStay")}</small></p>
        </div>
        <button type="button" className="ghost small gd-close" onClick={onClose}>{t("sos.close")}</button>
      </header>

      <h3>{t("gdetail.about")}</h3>
      {d === undefined ? <p className="muted" role="status">{t("gdetail.loading")}</p>
        : <p className={d?.description ? "gd-about" : "muted"}>{d?.description || t("gdetail.noAbout")}</p>}

      <ul className="infolist gd-facts">
        <li><strong>{t("trip.language")}</strong><Tags items={L.langs(g)} none={t("gdetail.none")} /></li>
        <li><strong>{t("gdetail.cities")}</strong><Tags items={L.cities(g)} none={t("gdetail.none")} /></li>
        <li><strong>{t("gdetail.access")}</strong><Tags items={L.access(g)} none={t("gdetail.none")} /></li>
        <li><strong>{t("gdetail.interests")}</strong><Tags items={L.interests(g)} none={t("gdetail.none")} /></li>
        {d && <>
          <li><strong>{t("gdetail.transport")}</strong><Tags items={L.transport(d)} none={t("gdetail.none")} /></li>
          <li><strong>{t("gdetail.groupSize")}</strong><span>{t("gdetail.upTo", { count: d.max_group_size })}</span></li>
          <li><strong>{t("gdetail.rates")}</strong><Tags items={L.rates(d)} none={t("gdetail.none")} /></li>
        </>}
      </ul>
      {d === null && <p className="muted">{t("gdetail.failed")}</p>}

      {m.breakdown.length > 0 && <h3>{t("gdetail.why")}</h3>}
      <ul className="reasons">
        {m.breakdown.map((f) => (
          <li key={f.factor} className={f.score >= 0.99 ? "good" : "weak"}>
            <span aria-hidden="true">{f.score >= 0.99 ? "✓" : "–"}</span>
            <span><strong>{t(`tfactor.${f.factor}`)}:</strong> {translateReason(f.reason, t)}</span>
          </li>
        ))}
      </ul>
      {partly && <><p className="warn">{t("teamtrip.partly")}</p><GuideCalendar guide={g} seg={seg} /></>}
      {!partly && missedNeeds(m) && <p className="warn">{t("teamtrip.missesNeeds", { why: translateReason(missedNeeds(m)!.reason, t) })}</p>}

      <footer className="gd-foot">
        {onCompare ? (
          <label className="gd-check">
            <input type="checkbox" checked={compared} disabled={!compared && compareFull} onChange={onCompare} />
            {t("gdetail.addCompare")}
          </label>
        ) : <span />}
        <button type="button" className="primary" disabled={busy || partly} onClick={() => onRequest(m)}>
          {part ? t("gdetail.requestPart", { days: part }) : t("teamtrip.request")}
        </button>
      </footer>
    </Modal>
  );
}

/** 2–3 guides side by side; the best score, price and reviews in each row are marked. */
export function GuideCompare({ matches, seg, busy, onRequest, onClose, onView, onRemove }: Actions & {
  matches: team.TeamMatch[]; onView: (m: team.TeamMatch) => void; onRemove: (m: team.TeamMatch) => void;
}) {
  const { t } = useTranslation();
  const L = useLabels();
  const details = useDetails(matches.map((m) => m.guide.id));
  const best = (val: (m: team.TeamMatch) => number, low = false) => {
    const vals = matches.map(val);
    const top = low ? Math.min(...vals) : Math.max(...vals);
    return (m: team.TeamMatch) => matches.length > 1 && val(m) === top && vals.filter((v) => v === top).length < vals.length;
  };
  const bestScore = best((m) => m.total_score);
  const bestPrice = best((m) => m.estimated_price, true);
  const bestRating = best((m) => (m.guide.rating_count ? m.guide.rating_average : -1));
  // dates and reviews already have their own rows above
  const factors = (matches[0]?.breakdown.map((f) => f.factor) ?? []).filter((f) => f !== "availability" && f !== "rating");
  const Best = ({ on }: { on: boolean }) => on ? <span className="gc-best">{t("gdetail.best")}</span> : null;
  const detail = (m: team.TeamMatch, show: (d: team.TeamGuideDetail) => ReactNode) => {
    const d = details[m.guide.id];
    return d ? show(d) : <span className="muted">{d === null ? "?" : "…"}</span>;
  };

  type Row = [string, (m: team.TeamMatch) => ReactNode] | string; // a plain string is a section heading
  const rows: Row[] = [
    [t("results.match"), (m) => <><strong>{Math.round(m.total_score)}%</strong><Best on={bestScore(m)} /></>],
    [t(seg.service_type === "MICRO" ? "gdetail.priceSession" : "gdetail.priceStay"), (m) => <><strong>₩{m.estimated_price.toLocaleString()}</strong><Best on={bestPrice(m)} /></>],
    [t("tfactor.rating"), (m) => <>{L.rating(m.guide)}<Best on={bestRating(m)} /></>],
    [t("gdetail.freeAll"), (m) => isPartly(m) ? <span className="gc-no">{t("gdetail.someDaysOnly")}</span> : <span className="gc-yes">✓ {t("gdetail.yes")}</span>],
    t("gdetail.why"),
    ...factors.map((f): [string, (m: team.TeamMatch) => ReactNode] => [t(`tfactor.${f}`), (m) => {
      const x = m.breakdown.find((b) => b.factor === f);
      return x ? (
        <span className={"gc-factor " + (x.score >= 0.99 ? "gc-yes" : "gc-weak")}>
          <span aria-hidden="true">{x.score >= 0.99 ? "✓" : "–"}</span><span className="gc-reason">{translateReason(x.reason, t)}</span>
        </span>
      ) : null;
    }]),
    t("gdetail.aboutGuide"),
    [t("card.genderPref"), (m) => L.gender(m.guide) || <span className="muted">–</span>],
    [t("trip.language"), (m) => L.langs(m.guide).join(", ")],
    [t("gdetail.access"), (m) => L.access(m.guide).join(", ") || <span className="muted">{t("gdetail.none")}</span>],
    [t("gdetail.interests"), (m) => L.interests(m.guide).join(", ") || <span className="muted">{t("gdetail.none")}</span>],
    [t("gdetail.transport"), (m) => detail(m, (d) => L.transport(d).join(", ") || <span className="muted">{t("gdetail.none")}</span>)],
    [t("gdetail.groupSize"), (m) => detail(m, (d) => t("gdetail.upTo", { count: d.max_group_size }))],
  ];

  return (
    <Modal label={t("gdetail.compareTitle")} wide onClose={onClose}>
      <header className="gd-titlebar">
        <h2>{t("gdetail.compareTitle")}</h2>
        <button type="button" className="ghost small" onClick={onClose}>{t("sos.close")}</button>
      </header>
      <div className="gc-scroll">
        <table className={`gc-table n${matches.length}`}>
          {/* a fixed label column, then equal columns for the guides */}
          <colgroup><col className="gc-labelcol" />{matches.map((m) => <col key={m.guide.id} />)}</colgroup>
          <thead>
            <tr>
              <td />
              {matches.map((m) => (
                <th key={m.guide.id} scope="col">
                  <div className="gc-who">
                    <Avatar name={m.guide.full_name} photo={m.guide.photo_url} size="md" />
                    <div>
                      <button type="button" className="namebtn gc-name" onClick={() => onView(m)}
                        aria-label={t("gdetail.viewOf", { name: m.guide.full_name })}>{m.guide.full_name}</button>
                      {m.guide.verified && <span className="sampletag">{t("teamtrip.verified")}</span>}
                    </div>
                  </div>
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows.map((row, i) => typeof row === "string" ? (
              <tr key={i} className="gc-section"><th colSpan={matches.length + 1} scope="colgroup">{row}</th></tr>
            ) : (
              <tr key={i}>
                <th scope="row">{row[0]}</th>
                {matches.map((m) => <td key={m.guide.id}>{row[1](m)}</td>)}
              </tr>
            ))}
            <tr className="gc-actions">
              <td />
              {matches.map((m) => (
                <td key={m.guide.id}>
                  <button type="button" className="primary small" disabled={busy || isPartly(m)} onClick={() => onRequest(m)}>{t("teamtrip.request")}</button>
                  <button type="button" className="ghost small" onClick={() => onView(m)}>{t("gdetail.view")}</button>
                  <button type="button" className="textlink" onClick={() => onRemove(m)}>{t("gdetail.remove")}</button>
                </td>
              ))}
            </tr>
          </tbody>
        </table>
      </div>
      <p className="footnote">{t("teamtrip.scoreNote")}</p>
    </Modal>
  );
}
