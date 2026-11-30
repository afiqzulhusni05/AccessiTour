import { useEffect, useRef, useState, type KeyboardEvent, type PointerEvent as ReactPointerEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ApiError, deleteTrip, getPreferences, teamToken } from "../api";
import * as team from "../teamApi";
import { buildSegments, chainLegs, checkLegs, citiesTitle, formFromTrip, MAX_LEGS, moveCity, stayDays, type GuideService } from "../multiCity";
import { GenderPicker } from "../EmergencyCard";
import MultiSelect from "../MultiSelect";
import { CITIES } from "../regions";
import CityPicker from "../CityPicker";
import { DIETARY, GUIDE_INTERESTS, LANGS, MOBILITY } from "../options";
import NumberInput from "../NumberInput";
import type { GenderPreference, TouristProfile, TripLeg } from "../types";


// Local calendar date, not UTC: toISOString() would give yesterday before 09:00 in Korea.
const iso = (d: Date) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const inDays = (n: number) => {
  const d = new Date();
  d.setDate(d.getDate() + n);
  return iso(d);
};

const defaults = (): TouristProfile => ({
  region: "seoul", start_date: "", end_date: "", party_size: 1, // dates are left for the traveller to pick
  languages: ["en"], budget_per_day: 120000, mobility: "normal",
  interests: [], dietary: [], religious: [], notes: "",
});


export default function ProfilePage() {
  const { t, i18n } = useTranslation();
  const nav = useNavigate();
  const [p, setP] = useState<TouristProfile>(defaults());
  // The cities, in visiting order. With one city its dates are simply the trip's dates.
  // The team API only knows Seoul, Busan and Jeju, and its own list of interests.
  const cities = CITIES; // any city in Korea; each is matched through its province or metropolitan city (areaOf)
  const [params] = useSearchParams();
  const firstRegion = params.get("city") ?? defaults().region; // e.g. from an idea card on the home page
  // ?edit=<trip id>: "Edit trip" on a trip with no guide requested yet. The team API can't change a trip, so
  // the edited one is saved as a new trip and the old one is removed.
  const editId = Number(params.get("edit")) || null;
  const [legs, setLegs] = useState<TripLeg[]>([{ region: cities.some((c) => c.id === firstRegion) ? firstRegion : "seoul", start_date: "", end_date: "" }]);
  const [adding, setAdding] = useState(false); // the city search box is open
  const [busy, setBusy] = useState(false);
  const [service, setService] = useState<GuideService>({ kind: "FULL_DAY" });
  const [gender, setGender] = useState<GenderPreference>("any");
  const multi = legs.length > 1;
  // the cities' dates always follow the trip's: see chainLegs (only the departure days in between are picked)
  const chained = chainLegs(legs, p.start_date, p.end_date);
  // dragging a city by its handle: `over` is the place it would drop into, shown live as the list reorders
  const [drag, setDrag] = useState<{ from: number; over: number } | null>(null);
  const legList = useRef<HTMLOListElement>(null);
  const shown = drag ? moveCity(chained, drag.from, drag.over) : chained;

  const startDrag = (i: number, e: ReactPointerEvent<HTMLButtonElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    // the places' positions when the drag starts; the city drops into the one under the pointer
    const slots = [...(legList.current?.children ?? [])].map((li) => li.getBoundingClientRect());
    const placeAt = (y: number) => { const n = slots.findIndex((r) => y < r.bottom); return n === -1 ? slots.length - 1 : n; };
    let over = i;
    setDrag({ from: i, over });
    const move = (ev: PointerEvent) => { over = placeAt(ev.clientY); setDrag({ from: i, over }); };
    const end = (drop: boolean) => {
      window.removeEventListener("pointermove", move);
      window.removeEventListener("pointerup", up);
      window.removeEventListener("pointercancel", cancel);
      window.removeEventListener("keydown", esc);
      setDrag(null);
      if (drop && over !== i) { setErr(""); setLegs(moveCity(chained, i, over)); }
    };
    const up = () => end(true);
    const cancel = () => end(false);
    const esc = (ev: globalThis.KeyboardEvent) => { if (ev.key === "Escape") end(false); };
    window.addEventListener("pointermove", move);
    window.addEventListener("pointerup", up);
    window.addEventListener("pointercancel", cancel);
    window.addEventListener("keydown", esc);
  };
  /** Keyboard alternative to dragging: arrow up / down on the handle moves the city one place. */
  const keyMove = (i: number, e: KeyboardEvent<HTMLButtonElement>) => {
    const by = e.key === "ArrowUp" ? -1 : e.key === "ArrowDown" ? 1 : 0;
    if (!by || i + by < 0 || i + by >= chained.length) return;
    e.preventDefault();
    setErr("");
    setLegs(moveCity(chained, i, i + by));
    // keep the keyboard on the city that moved
    requestAnimationFrame(() => (legList.current?.children[i + by]?.querySelector(".draghandle") as HTMLElement | null)?.focus());
  };
  const [step, setStep] = useState(0);
  const [err, setErr] = useState("");
  const touched = useRef(false);
  const set = <K extends keyof TouristProfile>(k: K, v: TouristProfile[K]) => {
    touched.current = true;
    setP((prev) => ({ ...prev, [k]: v }));
  };

  // Editing: fill the form from the saved trip (cities, dates, hours, travellers, interests, budget) and the profile.
  useEffect(() => {
    const tok = teamToken();
    if (!editId || !tok) return;
    let live = true;
    Promise.all([team.getTrip(tok, editId), getPreferences().catch(() => null)]).then(([trip, prefs]) => {
      if (!live) return;
      const f = formFromTrip(trip);
      touched.current = true; // the plain "new trip" defaults below must not overwrite this
      const { party_size: _, gender_preference, ...rest } = prefs ?? { party_size: 1, gender_preference: "any" as GenderPreference };
      setP((prev) => ({ ...prev, ...rest, start_date: f.start_date, end_date: f.end_date, party_size: f.party_size,
        interests: f.interests, budget_per_day: f.budget_per_day ?? prev.budget_per_day }));
      setGender(gender_preference ?? "any");
      setLegs(f.legs);
      setService(f.service);
    }).catch(() => live && setErr(t("multi.editLoadFailed")));
    return () => { live = false; };
  }, [editId]); // eslint-disable-line react-hooks/exhaustive-deps

  // A new trip starts from the saved preferences, unless the traveller has already begun typing.
  useEffect(() => {
    let live = true;
    getPreferences()
      // the number of travellers belongs to each trip, not to the saved profile
      .then(({ party_size: _, gender_preference, ...prefs }) => {
        if (!live || touched.current) return;
        setP((prev) => ({ ...prev, ...prefs }));
        setGender(gender_preference ?? "any");
      })
      .catch(() => {});
    return () => { live = false; };
  }, []);
  const steps = t("steps") as unknown as string[];

  const setLeg = (i: number, changes: Partial<TripLeg>) => {
    touched.current = true;
    setErr("");
    setLegs((prev) => chainLegs(prev, p.start_date, p.end_date).map((leg, n) => (n === i ? { ...leg, ...changes } : leg)));
  };
  /** Adds the city picked in the "Add another city" search box. */
  const addCity = (cityId: string) => {
    const city = CITIES.find((c) => c.id === cityId);
    if (!city) return setErr(t("multi.unknownCity"));
    if (legs.some((leg) => leg.region === city.id)) return setErr(t("multi.duplicate", { city: t(`region.${city.id}`) }));
    if (legs.length >= MAX_LEGS) return setErr(t("multi.tooMany", { max: MAX_LEGS }));
    touched.current = true;
    setErr("");
    setAdding(false);
    // the city that was last no longer ends the trip: clear its departure so the days left are shared evenly
    setLegs((prev) => [
      ...chainLegs(prev, p.start_date, p.end_date).map((leg, n) => (n === prev.length - 1 ? { ...leg, end_date: "" } : leg)),
      { region: city.id, start_date: "", end_date: "" },
    ]);
  };

  const next = () => {
    if (step === 0) {
      if (!p.start_date || !p.end_date) return setErr(t("err.noDates"));
      if (p.end_date < p.start_date) return setErr(t("err.dates"));
      if (multi && stayDays({ start_date: p.start_date, end_date: p.end_date }) < legs.length) return setErr(t("multi.err.tooShort", { count: legs.length }));
      const bad = multi ? checkLegs(chained, p.start_date, p.end_date) : null;
      if (bad) return setErr(t(`multi.err.${bad[1]}`, { city: t(`region.${chained[bad[0]].region}`), prev: bad[0] ? t(`region.${chained[bad[0] - 1].region}`) : "" }));
      const long = stays().find((leg) => stayDays(leg) > team.MAX_SEGMENT_DAYS);
      if (long) return setErr(t("multi.err.tooLong", { city: t(`region.${long.region}`), max: team.MAX_SEGMENT_DAYS }));
      if (service.kind === "MICRO") {
        if (service.end <= service.start) return setErr(t("hours.err.times"));
        const sessions = stays().reduce((n, s) => n + stayDays(s), 0);
        if (sessions > team.MAX_SEGMENTS) return setErr(t("hours.err.tooMany", { max: team.MAX_SEGMENTS }));
      }
      if (!(p.budget_per_day > 0)) return setErr(t("err.budget"));
      if (p.languages.length === 0) return setErr(t("err.language"));
    }
    setErr("");
    setStep(step + 1);
  };
  /** The cities with their dates; one city simply takes the trip's dates. */
  const stays = (): TripLeg[] => (multi ? chained : [{ ...legs[0], start_date: p.start_date, end_date: p.end_date }]);

  /**
   * Team API: matching reads languages and mobility from the tourist profile, so that is saved first;
   * then the trip is created with one segment per city, and its page shows the guides for each.
   */
  const submit = async () => {
    const tok = teamToken()!;
    setBusy(true);
    setErr("");
    try {
      const { languages, mobility, interests, dietary, budget_per_day, party_size } = p;
      await team.saveTouristPrefs(tok, { languages, mobility, interests, dietary, budget_per_day, party_size, gender_preference: gender });
      const attributes = interests.filter((i) => GUIDE_INTERESTS.includes(i)).map((i) => i.toUpperCase());
      const trip = await team.createTrip(tok, buildSegments(stays(), service, party_size, attributes, budget_per_day), citiesTitle(stays(), service));
      if (editId) await deleteTrip(editId).catch(() => {}); // the old version; if it can't go, it simply stays in My trips
      nav(`/t/${trip.id}`, { replace: Boolean(editId) });
    } catch (e) {
      // 422: the team API refused the details (it sends a list, not a sentence); anything else is likely the connection
      setErr(e instanceof ApiError && e.detail ? e.detail : e instanceof ApiError && e.status === 422 ? t("multi.refused") : t("multi.saveFailed"));
      setBusy(false);
    }
  };

  return (
    <div className="page">
      {editId && <p className="notice check" role="note">{t("multi.editing")}</p>}
      <ol className="steps" aria-label="Progress">
        {steps.map((s, i) => (
          <li key={s} aria-current={i === step ? "step" : undefined} className={i === step ? "on" : i < step ? "done" : ""}>
            {s}
          </li>
        ))}
      </ol>

      <div className="formcard">
        {step === 0 && (
          <fieldset>
            <legend>{t("trip.title")}</legend>
            <div className="row">
              <label>{t("trip.start")}
                <input type="date" value={p.start_date} min={inDays(0)} onChange={(e) => set("start_date", e.target.value)} />
              </label>
              <label>{t("trip.end")}
                <input type="date" value={p.end_date} min={p.start_date || inDays(0)} onChange={(e) => set("end_date", e.target.value)} />
              </label>
            </div>

            <div className="field">
              <span id="cities-label">{t("multi.cities")}</span>
              <ol ref={legList} className={"legs" + (multi ? "" : " single") + (drag ? " sorting" : "")} aria-labelledby="cities-label">
                {shown.map((leg, i) => (
                  <li key={i} className={drag?.over === i ? "legdrag" : undefined}>
                    <div className="leghead">
                      {multi && (
                        <button type="button" className="draghandle" onPointerDown={(e) => startDrag(i, e)} onKeyDown={(e) => keyMove(i, e)}
                          aria-label={t("multi.drag", { city: t(`region.${leg.region}`) })} title={t("multi.drag", { city: t(`region.${leg.region}`) })}>⠿</button>
                      )}
                      {multi && <span className="legno" aria-hidden="true">{i + 1}</span>}
                      <CityPicker value={leg.region} onPick={(c) => setLeg(i, { region: c })} exclude={legs.map((x) => x.region)}
                        label={multi ? t("multi.cityN", { n: i + 1 }) : t("trip.region")} />
                      {multi && stayDays(leg) > 0 && <span className="muted">{t("guide.days", { count: stayDays(leg) })}</span>}
                      {multi && (
                        <span className="legbtns">
                          <button type="button" className="ghost iconbtn" onClick={() => { setErr(""); setLegs(chained.filter((_, n) => n !== i)); }}
                            aria-label={t("multi.remove", { city: t(`region.${leg.region}`) })} title={t("multi.remove", { city: t(`region.${leg.region}`) })}>×</button>
                        </span>
                      )}
                    </div>
                    {multi && (
                      <div className="row">
                        {/* arrival = the trip's start or the day the previous city is left; the last departure = the trip's end */}
                        <label>{t("multi.arrive")}
                          <input type="date" className="autodate" value={leg.start_date} readOnly aria-describedby="legs-auto" />
                        </label>
                        <label>{t("multi.leave")}
                          {i === chained.length - 1 ? (
                            <input type="date" className="autodate" value={leg.end_date} readOnly aria-describedby="legs-auto" />
                          ) : (
                            <input type="date" value={leg.end_date} min={leg.start_date || p.start_date || inDays(0)} max={p.end_date || undefined}
                              disabled={!p.start_date || !p.end_date} onChange={(e) => setLeg(i, { end_date: e.target.value })} />
                          )}
                        </label>
                      </div>
                    )}
                  </li>
                ))}
              </ol>
              {multi && <p id="legs-auto" className="muted">{t("multi.hintMulti")}</p>}
              {legs.length < MAX_LEGS && !adding && (
                <div><button type="button" className="textlink" onClick={() => setAdding(true)}>+ {t("multi.addAnother")}</button></div>
              )}
              {legs.length < MAX_LEGS && adding && (
                <div className="cityadd">
                  <CityPicker value="" onPick={addCity} exclude={legs.map((x) => x.region)} label={t("multi.addAnother")} autoFocus />
                  <button type="button" className="ghost" onClick={() => { setAdding(false); setErr(""); }}>{t("collab.cancel")}</button>
                </div>
              )}
            </div>

            <fieldset>
              <legend className="fieldlabel">{t("hours.label")}</legend>
              <div className="chips" role="radiogroup" aria-label={t("hours.label")}>
                <label className="chip">
                  <input type="radio" name="guide-service" checked={service.kind === "FULL_DAY"} onChange={() => setService({ kind: "FULL_DAY" })} />
                  <span>{t("hours.fullDay")}</span>
                </label>
                <label className="chip">
                  <input type="radio" name="guide-service" checked={service.kind === "MICRO"}
                    onChange={() => setService({ kind: "MICRO", start: "10:00", end: "14:00" })} />
                  <span>{t("hours.fewHours")}</span>
                </label>
              </div>
              {service.kind === "MICRO" && (
                <>
                  <div className="row hours-row">
                    <label>{t("hours.from")}
                      <input type="time" step={1800} required value={service.start} onChange={(e) => setService({ ...service, start: e.target.value })} />
                    </label>
                    <label>{t("hours.until")}
                      <input type="time" step={1800} required value={service.end} onChange={(e) => setService({ ...service, end: e.target.value })} />
                    </label>
                  </div>
                  <small className="muted">{t("hours.hint")}</small>
                </>
              )}
            </fieldset>

            <div className="row">
              <label>{t("trip.party")}
                <NumberInput min={1} max={50} value={p.party_size} onChange={(n) => set("party_size", Math.round(n))} />
              </label>
              <label>{t("trip.budget")}
                <NumberInput min={10000} step={10000} value={p.budget_per_day} onChange={(n) => set("budget_per_day", n)} />
              </label>
            </div>
          </fieldset>
        )}
        {step === 0 && (
          <MultiSelect
            label={t("trip.language")} options={LANGS} value={p.languages}
            onChange={(v) => set("languages", v)} optionLabel={(l) => t(`lang.${l}`)}
          />
        )}

        {step === 1 && (
          <>
            <fieldset>
              <legend>{t("needs.mobility")}</legend>
              <div className="optgrid">
              {MOBILITY.map((m) => {
                const [name, desc] = t(`mobility.${m}`) as unknown as string[];
                return (
                  <label key={m} className={"option" + (p.mobility === m ? " picked" : "")}>
                    <input type="radio" name="mobility" checked={p.mobility === m} onChange={() => set("mobility", m)} />
                    <span><strong>{name}</strong><small>{desc}</small></span>
                  </label>
                );
              })}
              </div>
            </fieldset>
            <MultiSelect
              label={t("needs.interests")} options={GUIDE_INTERESTS} value={p.interests}
              onChange={(v) => set("interests", v)} optionLabel={(i) => t(`interest.${i}`)}
            />
            <MultiSelect
              label={t("needs.dietary")} options={DIETARY} value={p.dietary}
              onChange={(v) => set("dietary", v)} optionLabel={(d) => t(`diet.${d}`)}
            />
            <GenderPicker value={gender} onChange={(g) => { touched.current = true; setGender(g); }} />
          </>
        )}

        {step === 2 && (
          <div>
            <h1>{t("review.title")}</h1>
            <dl className="facts">
              <dt>{t("multi.cities")}</dt>
              <dd>
                {multi
                  ? <ol className="plain">{chained.map((leg) => <li key={leg.region}>{t(`region.${leg.region}`)}: {leg.start_date} → {leg.end_date} ({t("guide.days", { count: stayDays(leg) })})</li>)}</ol>
                  : t(`region.${legs[0].region}`)}
              </dd>
              <dt>{t("trip.start")}</dt><dd>{p.start_date} → {p.end_date}</dd>
              <dt>{t("hours.label")}</dt>
              <dd>{service.kind === "FULL_DAY" ? t("hours.fullDay") : t("hours.someHours", { start: service.start, end: service.end })}</dd>
              <dt>{t("trip.party")}</dt><dd>{p.party_size}</dd>
              <dt>{t("trip.budget")}</dt><dd>₩{p.budget_per_day.toLocaleString()}</dd>
              <dt>{t("trip.language")}</dt><dd>{p.languages.map((l) => t(`lang.${l}`)).join(", ")}</dd>
              <dt>{t("needs.mobility")}</dt><dd>{(t(`mobility.${p.mobility}`) as unknown as string[])[0]}</dd>
              <dt>{t("needs.interests")}</dt><dd>{p.interests.map((i) => t(`interest.${i}`)).join(", ") || "–"}</dd>
              <dt>{t("needs.dietary")}</dt><dd>{p.dietary.map((d) => t(`diet.${d}`)).join(", ") || "–"}</dd>
              <dt>{t("card.genderPref")}</dt><dd>{t(`card.gender.${gender}`)}</dd>
            </dl>
          </div>
        )}
      </div>

      {err && <p role="alert" className="error">{err}</p>}
      <div className="actions">
        {step > 0 && <button type="button" className="ghost" onClick={() => setStep(step - 1)}>{t("back")}</button>}
        {step < 2 ? (
          <button type="button" className="primary" onClick={next}>{t("next")}</button>
        ) : (
          <button type="button" className="primary" onClick={submit} disabled={busy}>{t(busy ? "auth.waking" : "find")}</button>
        )}
      </div>
    </div>
  );
}
