import { useId, useRef, useState, type KeyboardEvent } from "react";
import { useTranslation } from "react-i18next";
import { provinceOf, searchCities } from "./regions";

/**
 * A city search box: type part of a city's English or Korean name (or a province) and pick from the suggestions.
 * Arrow keys move through them, Enter picks, Escape closes. Leaving the box without picking keeps the city it had.
 * `value` is the chosen city id ("" for none yet, e.g. when adding a city).
 */
export default function CityPicker({ value, onPick, exclude = [], label, placeholder, autoFocus }: {
  value: string;
  onPick: (cityId: string) => void;
  exclude?: string[]; // cities already in the trip
  label: string;
  placeholder?: string;
  autoFocus?: boolean;
}) {
  const { t, i18n } = useTranslation();
  const id = useId();
  const shown = value ? t(`region.${value}`) : "";
  const [text, setText] = useState<string | null>(null); // null = not typing: show the chosen city
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const box = useRef<HTMLInputElement>(null);

  const typing = text !== null && text !== shown;
  const matches = searchCities(typing ? text! : "", exclude.filter((x) => x !== value));
  const close = () => { setOpen(false); setText(null); };
  const pick = (cityId: string) => { onPick(cityId); close(); };
  const province = (cityId: string) => {
    const p = provinceOf(cityId);
    return p ? (i18n.language === "ko" ? p.ko : p.en) : "";
  };

  const keys = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!open) return setOpen(true);
      const by = e.key === "ArrowDown" ? 1 : -1;
      setActive((a) => (matches.length ? (a + by + matches.length) % matches.length : 0));
    } else if (e.key === "Enter") {
      e.preventDefault(); // never submits the trip form
      if (open && matches[active]) pick(matches[active].id);
    } else if (e.key === "Escape" && open) {
      e.preventDefault();
      close();
    }
  };

  return (
    <div className="citypicker">
      <input
        ref={box} type="text" role="combobox" aria-label={label} aria-expanded={open} aria-controls={`${id}-list`}
        aria-autocomplete="list" aria-activedescendant={open && matches[active] ? `${id}-${matches[active].id}` : undefined}
        value={text ?? shown} placeholder={placeholder ?? t("multi.typeCity")} autoComplete="off" autoFocus={autoFocus}
        onFocus={(e) => { e.target.select(); setOpen(true); setActive(0); }}
        onChange={(e) => { setText(e.target.value); setOpen(true); setActive(0); }}
        onKeyDown={keys}
        onBlur={close}
      />
      {open && (
        <ul id={`${id}-list`} role="listbox" className="citypicker-list" aria-label={label}>
          {!typing && <li className="citypicker-head" role="presentation">{t("multi.popular")}</li>}
          {matches.length === 0 ? <li className="citypicker-none" role="presentation">{t("multi.noCity")}</li> : matches.map((c, i) => (
            <li
              key={c.id} id={`${id}-${c.id}`} role="option" aria-selected={i === active}
              className={i === active ? "active" : undefined}
              onMouseDown={(e) => { e.preventDefault(); pick(c.id); }} // before the box loses focus
              onMouseEnter={() => setActive(i)}
            >
              <strong>{t(`region.${c.id}`)}</strong>
              <small>{i18n.language === "ko" ? c.en : c.ko} · {province(c.id)}</small>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
