/**
 * The team matcher explains each score in English (backend/app/matching.py). These are fixed sentences, so the app
 * recognises them and says them in the reader's language. A sentence it doesn't know is shown as it came.
 */
type T = (key: string, opts?: Record<string, unknown>) => string;

const NEEDS = [
  "wheelchair support", "no wheelchair support", "slow walking support", "no slow walking support",
  "private transport", "no private transport", "female guide", "male guide", "not a female guide", "not a male guide",
];
const key = (s: string) => s.replace(/ /g, "_");

export function translateReason(reason: string, t: T): string {
  const lang = (l: string) => t(`lang.${l.trim()}`, { defaultValue: l.trim() });
  const list = (s: string, f: (x: string) => string) => s.split(",").map((x) => f(x.trim())).join(", ");
  const interest = (x: string) => t(`interest.${x.toLowerCase()}`, { defaultValue: x });
  let m: RegExpMatchArray | null;
  const on = (re: RegExp) => (m = reason.match(re)) !== null;

  if (on(/^Speaks your preferred language \((\w+)\)$/)) return t("mreason.prefLang", { lang: lang(m![1]) });
  if (on(/^Shares (.+), not your preferred language$/)) return t("mreason.sharesLang", { langs: list(m![1], lang) });
  if (on(/^No shared language$/)) return t("mreason.noLang");
  if (on(/^Free for the whole time requested$/)) return t("mreason.freeAll");
  if (on(/^Free on (\d+) of (\d+) days$/)) return t("mreason.freeSome", { free: m![1], of: m![2] });
  if (on(/^No special needs requested$/)) return t("mreason.noNeeds");
  const parts = reason.split(", ").map((p) => p.toLowerCase());
  if (parts.length && parts.every((p) => NEEDS.includes(p))) return parts.map((p) => t(`mreason.need.${key(p)}`)).join(", ");
  if (on(/^No specialities requested$/)) return t("mreason.noInterests");
  if (on(/^None of your interests$/)) return t("mreason.noneOfInterests");
  if (on(/^Matches (.+)$/)) return t("mreason.matches", { what: list(m![1], interest) });
  if (on(/^([\d,]+) won \(no budget set\)$/)) return t("mreason.priceNoBudget", { price: m![1] });
  if (on(/^([\d,]+) won, within budget$/)) return t("mreason.priceWithin", { price: m![1] });
  if (on(/^([\d,]+) won, well over budget$/)) return t("mreason.priceWellOver", { price: m![1] });
  if (on(/^([\d,]+) won, over budget$/)) return t("mreason.priceOver", { price: m![1] });
  if (on(/^No reviews yet$/)) return t("mreason.noReviews");
  if (on(/^([\d.]+) from (\d+) reviews$/)) return t("mreason.reviews", { avg: m![1], count: Number(m![2]) });
  // why a guide was left out
  if (on(/^Does not work in (.+)$/)) return t("mreason.notInRegion", { region: t(`region.${m![1].toLowerCase()}`, { defaultValue: m![1] }) });
  if (on(/^Does not offer (FULL_DAY|MICRO)$/)) return t(m![1] === "MICRO" ? "mreason.noShortSessions" : "mreason.noFullDays");
  if (on(/^Takes (\d+) to (\d+) hour bookings, requested ([\d.]+)$/)) return t("mreason.hoursRange", { min: m![1], max: m![2], asked: m![3] });
  if (on(/^Takes groups of up to (\d+), requested (\d+)$/)) return t("mreason.groupSize", { max: m![1], asked: m![2] });
  if (on(/^Not free (\d\d:\d\d) to (\d\d:\d\d) on (.+)$/)) return t("mreason.notFreeHours", { start: m![1], end: m![2], day: m![3] });
  if (on(/^Not free for a full day \((\d+)\+ hours\) on the requested dates$/)) return t("mreason.notFreeDay", { hours: m![1] });
  return reason;
}
