import { useRef, useState, type FormEvent, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router-dom";
import { getPrayerPlaces, nextStops, translateToKorean, type NextStop, type Translation } from "../api";
import { loadNearby } from "../nearby";
import { OPEN_SOS_EVENT } from "../SosButton";

/**
 * Quick help: one tap, one clear answer. Every button answers from fixed text or official data
 * (public restrooms, emergency hospitals, Kakao Map, the tourist's own trip), so nothing is guessed.
 * The only AI here is "Translate my sentence", which always shows the meaning back to check.
 */

type Lang = "en" | "ms" | "ko";
type Panel = "toilets" | "hospitals" | "prayer" | "taxi" | "phrases" | "translate";
type Status = "idle" | "locating" | "loading" | "done" | "noLocation" | "failed";

interface Place {
  key: string;
  name: string;
  fullName?: string; // the official name, when the shown name is a shorter one
  lines: string[];
  lat: number;
  lng: number;
  phone: string | null;
}

/** Ready-made sentences, written once and checked by a Korean speaker. Their meanings are in i18n (quick.phrase.<id>). */
const PHRASES = [
  { id: "wheelchair", ko: "저는 휠체어를 사용해요. 도와주실 수 있나요?" },
  { id: "trunk", ko: "휠체어를 트렁크에 실어 주실 수 있나요?" },
  { id: "elevator", ko: "엘리베이터가 어디에 있나요?" },
  { id: "toilet", ko: "장애인 화장실이 어디에 있나요?" },
  { id: "pork", ko: "저는 돼지고기와 술을 먹지 않아요. 이 음식에 돼지고기나 술이 들어가나요?" },
  { id: "halal", ko: "할랄 음식이 있나요?" },
  { id: "pray", ko: "기도할 수 있는 조용한 곳이 있나요?" },
  { id: "slowly", ko: "한국어를 잘 못해요. 천천히 말씀해 주세요." },
  { id: "lost", ko: "길을 잃었어요. 도와주세요." },
  { id: "ambulance", ko: "구급차를 불러 주세요." },
] as const;

const TAXI_PHRASE = "이곳으로 가 주세요."; // "Please take me here."

/** "학교법인…부속병원(안암병원)" -> "안암병원"; short names stay as they are. */
export function shortHospitalName(name: string): string {
  const inner = name.match(/\(([^()]*병원)\)\s*$/)?.[1];
  return inner && name.length > 20 ? inner : name;
}

function whereAmI(): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 60000 },
    );
  });
}

function speak(text: string) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = "ko-KR";
  window.speechSynthesis.speak(utterance);
}

const directions = (name: string, lat: number, lng: number) =>
  `https://map.kakao.com/link/to/${encodeURIComponent(name.replace(/[,/]/g, " "))},${lat},${lng}`;

export default function QuickHelpPage() {
  const { t, i18n } = useTranslation();
  const lang: Lang = (["en", "ms", "ko"] as const).find((l) => l === i18n.resolvedLanguage) ?? "en";
  const [panel, setPanel] = useState<Panel | null>(null);
  const [status, setStatus] = useState<Status>("idle");
  const [places, setPlaces] = useState<Place[]>([]);
  const [stops, setStops] = useState<NextStop[]>([]);
  const [large, setLarge] = useState<{ ko: string; extra?: string } | null>(null);
  const run = useRef(0); // the latest button tapped; answers for an earlier one are dropped

  /** Finds the phone's location, then the places one button asks for. */
  const near = async (id: number, find: (lat: number, lng: number) => Promise<Place[]>) => {
    setPlaces([]);
    setStatus("locating");
    const here = await whereAmI();
    if (id !== run.current) return;
    if (!here) return setStatus("noLocation");
    setStatus("loading");
    try {
      const found = await find(here.lat, here.lng);
      if (id !== run.current) return;
      setPlaces(found);
      setStatus("done");
    } catch {
      if (id === run.current) setStatus("failed");
    }
  };

  const open = async (next: Panel) => {
    const id = ++run.current;
    setPanel(next);
    setStatus("idle");
    if (next === "toilets") {
      return near(id, async (lat, lng) => (await loadNearby("restrooms", lat, lng, true)).slice(0, 3)
        .map((p) => ({ key: p.key, name: p.name, lines: p.details, lat: p.lat, lng: p.lng, phone: p.phone })));
    }
    if (next === "hospitals") {
      return near(id, async (lat, lng) => (await loadNearby("hospitals", lat, lng, false)).slice(0, 3)
        .map((p) => {
          const short = shortHospitalName(p.name);
          return { key: p.key, name: short, fullName: short !== p.name ? p.name : undefined, lines: p.details, lat: p.lat, lng: p.lng, phone: p.phone };
        }));
    }
    if (next === "prayer") {
      return near(id, async (lat, lng) => (await getPrayerPlaces(lat, lng)).map((p) => ({
        key: `${p.name}-${p.latitude}`, name: p.name, lat: p.latitude, lng: p.longitude, phone: p.phone,
        lines: [[t(p.kind === "Mosque" ? "quick.mosque" : "quick.prayerRoom"), t("quick.away", { km: (p.distance_m / 1000).toFixed(1) })].join(" · "),
          p.address ?? ""].filter(Boolean),
      })));
    }
    if (next === "taxi") {
      setStatus("loading");
      try {
        const found = await nextStops();
        if (id !== run.current) return;
        setStops(found);
        setStatus("done");
      } catch {
        if (id === run.current) setStatus("failed");
      }
    }
  };

  const tiles: [Panel | "sos", string, string][] = [
    ["sos", "🆘", t("quick.tile.sos")],
    ["toilets", "♿", t("quick.tile.toilets")],
    ["hospitals", "🏥", t("quick.tile.hospitals")],
    ["prayer", "🕌", t("quick.tile.prayer")],
    ["taxi", "🚕", t("quick.tile.taxi")],
    ["phrases", "🗣️", t("quick.tile.phrases")],
    ["translate", "🔤", t("quick.tile.translate")],
  ];

  const busy = status === "locating" || status === "loading";

  return (
    <div className="page wide quickhelp">
      <h1>{t("quick.title")}</h1>
      <p className="muted">{t("quick.intro")}</p>

      <div className="quick-tiles">
        {tiles.map(([id, icon, label]) => (
          <button key={id} type="button" className={"quick-tile" + (id === "sos" ? " sos" : "") + (panel === id ? " on" : "")}
            aria-pressed={id === "sos" ? undefined : panel === id}
            onClick={() => (id === "sos" ? window.dispatchEvent(new Event(OPEN_SOS_EVENT)) : open(id))}>
            <span aria-hidden="true">{icon}</span>{label}
          </button>
        ))}
      </div>

      {panel && (
        <section className="quick-panel" aria-live="polite">
          <h2>{tiles.find(([id]) => id === panel)?.[2]}</h2>
          {busy && <p role="status" className="muted">{t(status === "locating" ? "quick.locating" : "quick.loading")}</p>}
          {status === "noLocation" && <p role="alert" className="error">{t("quick.noLocation")}</p>}
          {status === "failed" && <p role="alert" className="error">{t("quick.failed")}</p>}

          {(panel === "toilets" || panel === "hospitals" || panel === "prayer") && status === "done" && (
            places.length === 0
              ? <p>{t(`quick.none.${panel}`)}{panel === "prayer" && <> <a href="https://map.kakao.com/?q=%EB%AA%A8%EC%8A%A4%ED%81%AC" target="_blank" rel="noreferrer">{t("quick.searchKakao")}</a></>}</p>
              : <PlaceList places={places} />
          )}
          {panel === "prayer" && status === "done" && places.length > 0 && <p className="muted small-note">{t("quick.prayerNote")}</p>}
          {panel === "hospitals" && status === "done" && <p className="muted small-note">{t("quick.hospitalNote")}</p>}

          {panel === "taxi" && status === "done" && (
            stops.length === 0
              ? <p>{t("quick.noStops")} <Link to="/trips">{t("quick.planTrip")}</Link></p>
              : (
                <ul className="place-cards">
                  {stops.map((s) => (
                    <li key={s.id}>
                      <div>
                        <strong>{s.place_name}</strong>
                        <small>{s.date} · {s.start_time.slice(0, 5)}</small>
                        <div className="rowbtns">
                          <button type="button" className="small primary" onClick={() => setLarge({ ko: TAXI_PHRASE, extra: s.place_name })}>{t("quick.showDriver")}</button>
                          {s.latitude != null && s.longitude != null && (
                            <a className="btn small" target="_blank" rel="noreferrer"
                              href={`https://map.kakao.com/link/map/${encodeURIComponent(s.place_name.replace(/[,/]/g, " "))},${s.latitude},${s.longitude}`}>
                              {t("quick.onMap")}
                            </a>
                          )}
                        </div>
                      </div>
                    </li>
                  ))}
                </ul>
              )
          )}

          {panel === "phrases" && (
            <ul className="phrase-list">
              {PHRASES.map((p) => (
                <li key={p.id}>
                  <PhraseCard ko={p.ko} meaning={lang === "ko" ? null : t(`quick.phrase.${p.id}`)} onLarge={() => setLarge({ ko: p.ko })} />
                </li>
              ))}
            </ul>
          )}

          {panel === "translate" && <TranslateBox lang={lang} onLarge={(ko) => setLarge({ ko })} />}
        </section>
      )}

      {large && (
        <div className="phrase-full" role="dialog" aria-modal="true" aria-label={t("quick.showKorean")} onClick={() => setLarge(null)}>
          <p lang="ko">{large.ko}</p>
          {large.extra && <p className="phrase-extra">{large.extra}</p>}
          <div className="rowbtns">
            <button type="button" className="primary" onClick={(e) => { e.stopPropagation(); speak(large.ko); }}>🔊 {t("quick.readAloud")}</button>
            <button type="button" onClick={() => setLarge(null)}>{t("quick.close")}</button>
          </div>
        </div>
      )}
    </div>
  );
}

function PlaceList({ places }: { places: Place[] }) {
  const { t } = useTranslation();
  return (
    <ul className="place-cards">
      {places.map((p) => (
        <li key={p.key}>
          <div>
            <strong>{p.name}</strong>
            {p.fullName && <small>{p.fullName}</small>}
            {p.lines.map((line) => <small key={line}>{line}</small>)}
            <div className="rowbtns">
              {p.phone && <a className="btn small" href={`tel:${p.phone}`}>{t("quick.call")}</a>}
              <a className="btn small" target="_blank" rel="noreferrer" href={directions(p.name, p.lat, p.lng)}>{t("quick.directions")}</a>
            </div>
          </div>
        </li>
      ))}
    </ul>
  );
}

function PhraseCard({ ko, meaning, onLarge, label }: { ko: string; meaning: string | null; onLarge: () => void; label?: ReactNode }) {
  const { t } = useTranslation();
  return (
    <div className="phrase-card">
      {label && <small>{label}</small>}
      <p lang="ko">{ko}</p>
      {meaning && <small className="meaning">{meaning}</small>}
      <div className="rowbtns">
        <button type="button" className="small" onClick={() => speak(ko)}>🔊 {t("quick.readAloud")}</button>
        <button type="button" className="small" onClick={onLarge}>{t("quick.large")}</button>
      </div>
    </div>
  );
}

/** The one AI part: the traveller's own sentence in polite Korean, with its meaning put back to check. */
function TranslateBox({ lang, onLarge }: { lang: Lang; onLarge: (ko: string) => void }) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [result, setResult] = useState<Translation | null>(null);

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    if (!text.trim() || busy) return;
    setBusy(true);
    setFailed(false);
    try {
      const found = await translateToKorean(text.trim(), lang);
      setResult(found);
      if (found.action === "sos") window.dispatchEvent(new Event(OPEN_SOS_EVENT));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <form className="translate-form" onSubmit={submit}>
        <label htmlFor="translate-input">{t("quick.translateLabel")}</label>
        <textarea id="translate-input" rows={2} maxLength={300} value={text} onChange={(e) => setText(e.target.value)}
          placeholder={t("quick.translatePlaceholder")} />
        <button type="submit" className="primary" disabled={busy || !text.trim()}>{busy ? t("quick.translating") : t("quick.translate")}</button>
      </form>
      {failed && <p role="alert" className="error">{t("quick.translateFailed")}</p>}
      {result && (
        <PhraseCard ko={result.korean} label={t("quick.showKorean")}
          meaning={lang === "ko" ? null : t("quick.means", { text: result.meaning })} onLarge={() => onLarge(result.korean)} />
      )}
      <p className="muted small-note">{t("quick.translateNote")}</p>
    </>
  );
}
