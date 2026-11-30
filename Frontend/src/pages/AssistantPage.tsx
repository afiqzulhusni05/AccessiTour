import { useEffect, useRef, useState, type FormEvent } from "react";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { askAssistant, type PlaceCard } from "../api";
import { OPEN_SOS_EVENT } from "../SosButton";

type Lang = "en" | "ms" | "ko";
interface Message {
  role: "traveller" | "assistant";
  text: string;
  photo?: string; // the traveller's photo, as a data: URL
  phrase?: string | null; // Korean to show or read to a Korean speaker
  places?: PlaceCard[];
}

const SPEECH_LANG: Record<Lang, string> = { en: "en-US", ms: "ms-MY", ko: "ko-KR" };
const KIND_ICON: Record<PlaceCard["kind"], string> = { restroom: "🚻", restaurant: "🍽️", hospital: "🏥" };
const MAX_PHOTO_SIDE = 1280;

/** A photo from the camera or library, shrunk to at most 1280 px and turned into a JPEG data: URL. */
function shrinkPhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const scale = Math.min(1, MAX_PHOTO_SIDE / Math.max(img.width, img.height));
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(img.width * scale);
      canvas.height = Math.round(img.height * scale);
      canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
      URL.revokeObjectURL(img.src);
      resolve(canvas.toDataURL("image/jpeg", 0.8));
    };
    img.onerror = reject;
    img.src = URL.createObjectURL(file);
  });
}

/** The phone's location if it can be had within a few seconds; the assistant works without it. */
function whereAmI(): Promise<{ lat: number; lng: number } | null> {
  return new Promise((resolve) => {
    if (!navigator.geolocation) return resolve(null);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => resolve({ lat: coords.latitude, lng: coords.longitude }),
      () => resolve(null),
      { timeout: 6000, maximumAge: 300000 },
    );
  });
}

function speak(text: string, lang: string) {
  if (!("speechSynthesis" in window)) return;
  window.speechSynthesis.cancel();
  const utterance = new SpeechSynthesisUtterance(text);
  utterance.lang = lang;
  window.speechSynthesis.speak(utterance);
}

// Speech recognition is built into some browsers only (Chrome, Edge, Safari on Mac); hidden elsewhere.
type Recognizer = { lang: string; interimResults: boolean; start(): void; stop(): void;
  onresult: ((e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void) | null; onend: (() => void) | null };
const SpeechRecognitionCtor = (window as unknown as { SpeechRecognition?: new () => Recognizer; webkitSpeechRecognition?: new () => Recognizer })
  .SpeechRecognition ?? (window as unknown as { webkitSpeechRecognition?: new () => Recognizer }).webkitSpeechRecognition;

/** AccessiTour Assistant: ask by typing, speaking or with a photo; answers come from the trip and nearby public data. */
export default function AssistantPage() {
  const { t, i18n } = useTranslation();
  const lang: Lang = (["en", "ms", "ko"] as const).find((l) => l === i18n.resolvedLanguage) ?? "en";
  const tripId = Number(useSearchParams()[0].get("trip")) || undefined;
  const [messages, setMessages] = useState<Message[]>([]);
  const [text, setText] = useState("");
  const [photo, setPhoto] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [failed, setFailed] = useState(false);
  const [listening, setListening] = useState(false);
  const [large, setLarge] = useState<string | null>(null); // a Korean phrase shown full screen
  const end = useRef<HTMLDivElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const recognizer = useRef<Recognizer | null>(null);
  const examples = t("assistant.examples") as unknown as string[];

  useEffect(() => { end.current?.scrollIntoView({ behavior: "smooth", block: "end" }); }, [messages, busy]);

  const ask = async (question: string) => {
    const message = question.trim();
    if (!message || busy) return;
    const sentPhoto = photo;
    const history = messages.slice(-6).map((m) => ({ role: m.role, content: m.text }));
    setMessages((all) => [...all, { role: "traveller", text: message, photo: sentPhoto ?? undefined }]);
    setText("");
    setPhoto(null);
    setFailed(false);
    setBusy(true);
    try {
      const here = await whereAmI();
      const answer = await askAssistant({
        message, language: lang, history,
        ...(tripId ? { itinerary_id: tripId } : {}),
        ...(here ?? {}),
        ...(sentPhoto ? { image_base64: sentPhoto } : {}),
      });
      setMessages((all) => [...all, { role: "assistant", text: answer.reply, phrase: answer.korean_phrase, places: answer.places }]);
      if (answer.action === "sos") window.dispatchEvent(new Event(OPEN_SOS_EVENT));
    } catch {
      setFailed(true);
    } finally {
      setBusy(false);
    }
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    ask(text);
  };

  const pickPhoto = async (file: File | undefined) => {
    if (!file) return;
    try {
      setPhoto(await shrinkPhoto(file));
    } catch {
      setPhoto(null);
    }
  };

  const listen = () => {
    if (!SpeechRecognitionCtor) return;
    if (listening) return recognizer.current?.stop();
    const r = new SpeechRecognitionCtor();
    r.lang = SPEECH_LANG[lang];
    r.interimResults = false;
    r.onresult = (e) => setText(Array.from(e.results).map((res) => res[0].transcript).join(" "));
    r.onend = () => setListening(false);
    recognizer.current = r;
    setListening(true);
    r.start();
  };

  return (
    <div className="page wide assistant">
      <h1>{t("assistant.title")}</h1>
      <p className="muted">{t("assistant.intro")}</p>

      <div className="chatlog" aria-live="polite">
        {messages.length === 0 && (
          <div className="examples">
            {examples.map((ex) => (
              <button key={ex} type="button" className="chip-btn" onClick={() => ask(ex)}>{ex}</button>
            ))}
          </div>
        )}
        {messages.map((m, i) => (
          <div key={i} className={`bubble ${m.role}`}>
            <span className="sr-only">{m.role === "traveller" ? t("assistant.you") : t("assistant.bot")}: </span>
            {m.photo && <img src={m.photo} alt={t("assistant.photoAlt")} className="bubble-photo" />}
            <p>{m.text}</p>
            {m.role === "assistant" && (
              <button type="button" className="ghost small" onClick={() => speak(m.text, SPEECH_LANG[lang])}>🔊 {t("assistant.readAloud")}</button>
            )}
            {m.phrase && (
              <div className="phrase-card">
                <small>{t("assistant.showKorean")}</small>
                <p lang="ko">{m.phrase}</p>
                <div className="rowbtns">
                  <button type="button" className="small" onClick={() => speak(m.phrase!, "ko-KR")}>🔊 {t("assistant.readAloud")}</button>
                  <button type="button" className="small" onClick={() => setLarge(m.phrase!)}>{t("assistant.large")}</button>
                </div>
              </div>
            )}
            {!!m.places?.length && (
              <ul className="place-cards">
                {m.places.map((p) => (
                  <li key={`${p.kind}-${p.latitude}-${p.longitude}-${p.name}`}>
                    <span aria-hidden="true">{KIND_ICON[p.kind]}</span>
                    <div>
                      <strong>{p.name}</strong>
                      <small>{[t(`assistant.kinds.${p.kind}`), p.distance_m != null ? t("assistant.distance", { m: p.distance_m }) : null, p.detail].filter(Boolean).join(" · ")}</small>
                      <div className="rowbtns">
                        {p.phone && <a className="btn small" href={`tel:${p.phone}`}>{t("assistant.call")}</a>}
                        <a className="btn small" target="_blank" rel="noreferrer"
                          href={`https://map.kakao.com/link/to/${encodeURIComponent(p.name)},${p.latitude},${p.longitude}`}>
                          {t("assistant.directions")}
                        </a>
                      </div>
                    </div>
                  </li>
                ))}
              </ul>
            )}
          </div>
        ))}
        {busy && <p role="status" className="muted bubble assistant">{t("assistant.thinking")}</p>}
        {failed && <p role="alert" className="error">{t("assistant.failed")}</p>}
        <div ref={end} />
      </div>

      <form className="composer" onSubmit={submit}>
        {photo && (
          <div className="photo-chip">
            <img src={photo} alt={t("assistant.photoAlt")} />
            <button type="button" className="ghost small" onClick={() => setPhoto(null)} aria-label={t("assistant.removePhoto")}>✕</button>
          </div>
        )}
        <div className="composer-row">
          <input ref={fileInput} type="file" accept="image/*" hidden onChange={(e) => { pickPhoto(e.target.files?.[0]); e.target.value = ""; }} />
          <button type="button" className="icon-round" onClick={() => fileInput.current?.click()} aria-label={t("assistant.photo")} title={t("assistant.photo")}>📷</button>
          {SpeechRecognitionCtor && (
            <button type="button" className={"icon-round" + (listening ? " on" : "")} onClick={listen}
              aria-label={listening ? t("assistant.listening") : t("assistant.voice")} title={t("assistant.voice")}>🎤</button>
          )}
          <label className="sr-only" htmlFor="assistant-input">{t("assistant.placeholder")}</label>
          <input id="assistant-input" type="text" value={text} onChange={(e) => setText(e.target.value)}
            placeholder={listening ? t("assistant.listening") : t("assistant.placeholder")} maxLength={1000} />
          <button type="submit" className="primary" disabled={busy || !text.trim()}>{t("assistant.send")}</button>
        </div>
        <p className="muted small-note">{t("assistant.note")}</p>
      </form>

      {large && (
        <div className="phrase-full" role="dialog" aria-modal="true" aria-label={t("assistant.showKorean")} onClick={() => setLarge(null)}>
          <p lang="ko">{large}</p>
          <div className="rowbtns">
            <button type="button" className="primary" onClick={(e) => { e.stopPropagation(); speak(large, "ko-KR"); }}>🔊 {t("assistant.readAloud")}</button>
            <button type="button" onClick={() => setLarge(null)}>{t("assistant.close")}</button>
          </div>
        </div>
      )}
    </div>
  );
}
