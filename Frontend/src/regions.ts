// Every city (시) in South Korea, grouped by province. `id` is what the backend stores in profile.region.
// lat/lng/zoom is where the itinerary map starts; "jeju" shows the whole island because its guides cover all of it.
export interface City { id: string; en: string; ko: string; lat: number; lng: number; zoom: number }
/** `area` is the team API region a province's cities are matched through; metropolitan cities are their own area. */
export interface Province { en: string; ko: string; area?: string; cities: City[] }

export const PROVINCES: Province[] = [
  { en: "Special and metropolitan cities", ko: "특별시·광역시", cities: [
    { id: "seoul", en: "Seoul", ko: "서울", lat: 37.5665, lng: 126.9780, zoom: 12 },
    { id: "busan", en: "Busan", ko: "부산", lat: 35.15, lng: 129.06, zoom: 11 },
    { id: "daegu", en: "Daegu", ko: "대구", lat: 35.8714, lng: 128.6014, zoom: 12 },
    { id: "incheon", en: "Incheon", ko: "인천", lat: 37.4563, lng: 126.7052, zoom: 12 },
    { id: "gwangju", en: "Gwangju", ko: "광주", lat: 35.1595, lng: 126.8526, zoom: 12 },
    { id: "daejeon", en: "Daejeon", ko: "대전", lat: 36.3504, lng: 127.3845, zoom: 12 },
    { id: "ulsan", en: "Ulsan", ko: "울산", lat: 35.5384, lng: 129.3114, zoom: 12 },
    { id: "sejong", en: "Sejong", ko: "세종", lat: 36.4800, lng: 127.2890, zoom: 12 },
  ] },
  { en: "Gyeonggi", ko: "경기도", area: "gyeonggi", cities: [
    { id: "suwon", en: "Suwon", ko: "수원", lat: 37.2636, lng: 127.0286, zoom: 12 },
    { id: "seongnam", en: "Seongnam", ko: "성남", lat: 37.4200, lng: 127.1267, zoom: 12 },
    { id: "uijeongbu", en: "Uijeongbu", ko: "의정부", lat: 37.7381, lng: 127.0337, zoom: 12 },
    { id: "anyang", en: "Anyang", ko: "안양", lat: 37.3943, lng: 126.9568, zoom: 12 },
    { id: "bucheon", en: "Bucheon", ko: "부천", lat: 37.5034, lng: 126.7660, zoom: 12 },
    { id: "gwangmyeong", en: "Gwangmyeong", ko: "광명", lat: 37.4786, lng: 126.8644, zoom: 12 },
    { id: "pyeongtaek", en: "Pyeongtaek", ko: "평택", lat: 36.9921, lng: 127.1129, zoom: 12 },
    { id: "dongducheon", en: "Dongducheon", ko: "동두천", lat: 37.9036, lng: 127.0606, zoom: 12 },
    { id: "ansan", en: "Ansan", ko: "안산", lat: 37.3219, lng: 126.8309, zoom: 12 },
    { id: "goyang", en: "Goyang", ko: "고양", lat: 37.6584, lng: 126.8320, zoom: 12 },
    { id: "gwacheon", en: "Gwacheon", ko: "과천", lat: 37.4292, lng: 126.9876, zoom: 12 },
    { id: "guri", en: "Guri", ko: "구리", lat: 37.5943, lng: 127.1296, zoom: 12 },
    { id: "namyangju", en: "Namyangju", ko: "남양주", lat: 37.6360, lng: 127.2165, zoom: 12 },
    { id: "osan", en: "Osan", ko: "오산", lat: 37.1499, lng: 127.0774, zoom: 12 },
    { id: "siheung", en: "Siheung", ko: "시흥", lat: 37.3800, lng: 126.8029, zoom: 12 },
    { id: "gunpo", en: "Gunpo", ko: "군포", lat: 37.3617, lng: 126.9352, zoom: 12 },
    { id: "uiwang", en: "Uiwang", ko: "의왕", lat: 37.3449, lng: 126.9683, zoom: 12 },
    { id: "hanam", en: "Hanam", ko: "하남", lat: 37.5393, lng: 127.2148, zoom: 12 },
    { id: "yongin", en: "Yongin", ko: "용인", lat: 37.2411, lng: 127.1776, zoom: 12 },
    { id: "paju", en: "Paju", ko: "파주", lat: 37.7600, lng: 126.7800, zoom: 12 },
    { id: "icheon", en: "Icheon", ko: "이천", lat: 37.2720, lng: 127.4350, zoom: 12 },
    { id: "anseong", en: "Anseong", ko: "안성", lat: 37.0080, lng: 127.2797, zoom: 12 },
    { id: "gimpo", en: "Gimpo", ko: "김포", lat: 37.6153, lng: 126.7156, zoom: 12 },
    { id: "hwaseong", en: "Hwaseong", ko: "화성", lat: 37.1995, lng: 126.8312, zoom: 12 },
    { id: "gwangju-gyeonggi", en: "Gwangju (Gyeonggi)", ko: "광주(경기)", lat: 37.4294, lng: 127.2551, zoom: 12 },
    { id: "yangju", en: "Yangju", ko: "양주", lat: 37.7853, lng: 127.0458, zoom: 12 },
    { id: "pocheon", en: "Pocheon", ko: "포천", lat: 37.8949, lng: 127.2003, zoom: 12 },
    { id: "yeoju", en: "Yeoju", ko: "여주", lat: 37.2983, lng: 127.6370, zoom: 12 },
  ] },
  { en: "Gangwon", ko: "강원특별자치도", area: "gangwon", cities: [
    { id: "chuncheon", en: "Chuncheon", ko: "춘천", lat: 37.8813, lng: 127.7298, zoom: 12 },
    { id: "wonju", en: "Wonju", ko: "원주", lat: 37.3422, lng: 127.9202, zoom: 12 },
    { id: "gangneung", en: "Gangneung", ko: "강릉", lat: 37.7519, lng: 128.8761, zoom: 12 },
    { id: "donghae", en: "Donghae", ko: "동해", lat: 37.5247, lng: 129.1143, zoom: 12 },
    { id: "taebaek", en: "Taebaek", ko: "태백", lat: 37.1641, lng: 128.9856, zoom: 12 },
    { id: "sokcho", en: "Sokcho", ko: "속초", lat: 38.2070, lng: 128.5918, zoom: 12 },
    { id: "samcheok", en: "Samcheok", ko: "삼척", lat: 37.4499, lng: 129.1652, zoom: 12 },
  ] },
  { en: "North Chungcheong", ko: "충청북도", area: "chungbuk", cities: [
    { id: "cheongju", en: "Cheongju", ko: "청주", lat: 36.6424, lng: 127.4890, zoom: 12 },
    { id: "chungju", en: "Chungju", ko: "충주", lat: 36.9910, lng: 127.9259, zoom: 12 },
    { id: "jecheon", en: "Jecheon", ko: "제천", lat: 37.1326, lng: 128.1910, zoom: 12 },
  ] },
  { en: "South Chungcheong", ko: "충청남도", area: "chungnam", cities: [
    { id: "cheonan", en: "Cheonan", ko: "천안", lat: 36.8151, lng: 127.1139, zoom: 12 },
    { id: "gongju", en: "Gongju", ko: "공주", lat: 36.4465, lng: 127.1190, zoom: 12 },
    { id: "boryeong", en: "Boryeong", ko: "보령", lat: 36.3333, lng: 126.6128, zoom: 12 },
    { id: "asan", en: "Asan", ko: "아산", lat: 36.7898, lng: 127.0019, zoom: 12 },
    { id: "seosan", en: "Seosan", ko: "서산", lat: 36.7849, lng: 126.4503, zoom: 12 },
    { id: "nonsan", en: "Nonsan", ko: "논산", lat: 36.1872, lng: 127.0987, zoom: 12 },
    { id: "gyeryong", en: "Gyeryong", ko: "계룡", lat: 36.2745, lng: 127.2489, zoom: 12 },
    { id: "dangjin", en: "Dangjin", ko: "당진", lat: 36.8897, lng: 126.6459, zoom: 12 },
  ] },
  { en: "North Jeolla", ko: "전북특별자치도", area: "jeonbuk", cities: [
    { id: "jeonju", en: "Jeonju", ko: "전주", lat: 35.8242, lng: 127.1480, zoom: 12 },
    { id: "gunsan", en: "Gunsan", ko: "군산", lat: 35.9676, lng: 126.7366, zoom: 12 },
    { id: "iksan", en: "Iksan", ko: "익산", lat: 35.9483, lng: 126.9577, zoom: 12 },
    { id: "jeongeup", en: "Jeongeup", ko: "정읍", lat: 35.5699, lng: 126.8559, zoom: 12 },
    { id: "namwon", en: "Namwon", ko: "남원", lat: 35.4164, lng: 127.3905, zoom: 12 },
    { id: "gimje", en: "Gimje", ko: "김제", lat: 35.8036, lng: 126.8809, zoom: 12 },
  ] },
  { en: "South Jeolla", ko: "전라남도", area: "jeonnam", cities: [
    { id: "mokpo", en: "Mokpo", ko: "목포", lat: 34.8118, lng: 126.3922, zoom: 12 },
    { id: "yeosu", en: "Yeosu", ko: "여수", lat: 34.7604, lng: 127.6622, zoom: 12 },
    { id: "suncheon", en: "Suncheon", ko: "순천", lat: 34.9507, lng: 127.4872, zoom: 12 },
    { id: "naju", en: "Naju", ko: "나주", lat: 35.0160, lng: 126.7108, zoom: 12 },
    { id: "gwangyang", en: "Gwangyang", ko: "광양", lat: 34.9407, lng: 127.6959, zoom: 12 },
  ] },
  { en: "North Gyeongsang", ko: "경상북도", area: "gyeongbuk", cities: [
    { id: "pohang", en: "Pohang", ko: "포항", lat: 36.0190, lng: 129.3435, zoom: 12 },
    { id: "gyeongju", en: "Gyeongju", ko: "경주", lat: 35.8562, lng: 129.2247, zoom: 12 },
    { id: "gimcheon", en: "Gimcheon", ko: "김천", lat: 36.1398, lng: 128.1136, zoom: 12 },
    { id: "andong", en: "Andong", ko: "안동", lat: 36.5684, lng: 128.7294, zoom: 12 },
    { id: "gumi", en: "Gumi", ko: "구미", lat: 36.1195, lng: 128.3446, zoom: 12 },
    { id: "yeongju", en: "Yeongju", ko: "영주", lat: 36.8057, lng: 128.6240, zoom: 12 },
    { id: "yeongcheon", en: "Yeongcheon", ko: "영천", lat: 35.9733, lng: 128.9386, zoom: 12 },
    { id: "sangju", en: "Sangju", ko: "상주", lat: 36.4109, lng: 128.1590, zoom: 12 },
    { id: "mungyeong", en: "Mungyeong", ko: "문경", lat: 36.5866, lng: 128.1867, zoom: 12 },
    { id: "gyeongsan", en: "Gyeongsan", ko: "경산", lat: 35.8251, lng: 128.7411, zoom: 12 },
  ] },
  { en: "South Gyeongsang", ko: "경상남도", area: "gyeongnam", cities: [
    { id: "changwon", en: "Changwon", ko: "창원", lat: 35.2280, lng: 128.6811, zoom: 12 },
    { id: "jinju", en: "Jinju", ko: "진주", lat: 35.1800, lng: 128.1076, zoom: 12 },
    { id: "tongyeong", en: "Tongyeong", ko: "통영", lat: 34.8544, lng: 128.4331, zoom: 12 },
    { id: "sacheon", en: "Sacheon", ko: "사천", lat: 35.0037, lng: 128.0642, zoom: 12 },
    { id: "gimhae", en: "Gimhae", ko: "김해", lat: 35.2285, lng: 128.8894, zoom: 12 },
    { id: "miryang", en: "Miryang", ko: "밀양", lat: 35.5038, lng: 128.7467, zoom: 12 },
    { id: "geoje", en: "Geoje", ko: "거제", lat: 34.8806, lng: 128.6211, zoom: 12 },
    { id: "yangsan", en: "Yangsan", ko: "양산", lat: 35.3350, lng: 129.0373, zoom: 12 },
  ] },
  { en: "Jeju", ko: "제주특별자치도", area: "jeju", cities: [
    { id: "jeju", en: "Jeju", ko: "제주", lat: 33.38, lng: 126.55, zoom: 10 },
    { id: "seogwipo", en: "Seogwipo", ko: "서귀포", lat: 33.2541, lng: 126.5600, zoom: 12 },
  ] },
];

export const CITIES: City[] = PROVINCES.flatMap((p) => p.cities);

/**
 * The team API's regions: Korea's 17 provinces and metropolitan cities. Guides choose these; a tourist's city is
 * matched through its area (areaOf). The map starts on the whole area for a trip saved without its city.
 */
export const AREAS: City[] = [
  ...PROVINCES[0].cities, // the special and metropolitan cities are areas themselves
  { id: "gyeonggi", en: "Gyeonggi", ko: "경기", lat: 37.40, lng: 127.20, zoom: 9 },
  { id: "gangwon", en: "Gangwon", ko: "강원", lat: 37.75, lng: 128.30, zoom: 8 },
  { id: "chungbuk", en: "North Chungcheong", ko: "충북", lat: 36.75, lng: 127.70, zoom: 9 },
  { id: "chungnam", en: "South Chungcheong", ko: "충남", lat: 36.55, lng: 126.85, zoom: 9 },
  { id: "jeonbuk", en: "North Jeolla", ko: "전북", lat: 35.72, lng: 127.10, zoom: 9 },
  { id: "jeonnam", en: "South Jeolla", ko: "전남", lat: 34.85, lng: 126.90, zoom: 8 },
  { id: "gyeongbuk", en: "North Gyeongsang", ko: "경북", lat: 36.35, lng: 128.75, zoom: 8 },
  { id: "gyeongnam", en: "South Gyeongsang", ko: "경남", lat: 35.30, lng: 128.30, zoom: 9 },
  CITIES.find((c) => c.id === "jeju")!,
];

/** The team API region a city is matched through, e.g. "gyeongju" -> "gyeongbuk", "seoul" -> "seoul". */
export function areaOf(cityId: string): string {
  const province = PROVINCES.find((p) => p.cities.some((c) => c.id === cityId));
  return province?.area ?? cityId;
}

/** A city, or else an area (a trip saved without its city knows only the area). */
export const cityById = (id: string) => CITIES.find((c) => c.id === id) ?? AREAS.find((a) => a.id === id);

/** Shown before anything is typed: the places most travellers ask for. */
export const POPULAR_CITIES = ["seoul", "busan", "jeju", "gyeongju", "jeonju", "yeosu", "gangneung", "incheon"];

/**
 * Cities matching what was typed, best first: English or Korean name starting with it, then a word in the name
 * starting with it (e.g. "Gyeonggi" in "Gwangju (Gyeonggi)"), then the name containing it, then every city of a
 * province whose name matches. Empty text gives the popular cities. Cities in `exclude` are left out.
 */
export function searchCities(text: string, exclude: string[] = [], limit = 8): City[] {
  const q = text.trim().toLowerCase();
  const allowed = (c: City) => !exclude.includes(c.id);
  if (!q) return POPULAR_CITIES.map((id) => CITIES.find((c) => c.id === id)!).filter(allowed).slice(0, limit);
  const names = (c: City) => [c.en.toLowerCase(), c.ko];
  const rank = (c: City) => {
    const ns = names(c);
    if (ns.some((n) => n.startsWith(q))) return 0;
    if (ns.some((n) => n.split(/[\s()-]+/).some((w) => w.startsWith(q)))) return 1;
    if (ns.some((n) => n.includes(q))) return 2;
    const prov = PROVINCES.find((p) => p.cities.includes(c));
    if (prov && prov.area && [prov.en.toLowerCase(), prov.ko, prov.area].some((n) => n.startsWith(q) || n.includes(q))) return 3;
    return -1;
  };
  return CITIES.filter(allowed).map((c) => [c, rank(c)] as const).filter(([, r]) => r >= 0)
    .sort((a, b) => a[1] - b[1] || a[0].en.localeCompare(b[0].en)).slice(0, limit).map(([c]) => c);
}

/** The province a city is in, for the hint under each suggestion. */
export const provinceOf = (cityId: string) => PROVINCES.find((p) => p.cities.some((c) => c.id === cityId));
