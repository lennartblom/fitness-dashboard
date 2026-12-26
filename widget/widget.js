// Training Check: Wochenload, Lauf-km mit Grenze, Pause, harte Einheiten und Zonen aus training.json vom Raspberry Pi (nur im Tailnet).
const URL_JSON = "https://raspberry.your-tailnet.ts.net/training.json";
const P = (light, dark) => ({ light, dark });
const FULL = { maxWidth: "infinity", maxHeight: "infinity" };
const GROUND = P("#FFFFFF", "#10161F"), INK = P("#14202E", "#EDF2F8"), GRAY = P("#14202EB3", "#EDF2F8B3"), BLUE = P("#1F6FC4", "#6FB1F2");
const SOFT = P("#14202E24", "#EDF2F82E"), LOAD = P("#14202E99", "#EDF2F88C"), REST = P("#1F6FC459", "#6FB1F266");
// Die Deckkraft trägt die Bedeutung mit: auf einem durchsichtigen Homescreen nimmt iOS alle Farben weg
const ZONES = [P("#1F6FC459", "#6FB1F266"), BLUE, P("#E5A52E99", "#E9BC5E99"), P("#E08A2ECC", "#E8923ACC"), P("#C4483A", "#E0685A")];
const root = { containerBackground: { linear: [P("#B9D6F5", "#1C3552"), P("#D5E5F7", "#121E2F"), P("#E8EFF8", "#0C131E")], from: "topLeading", to: "bottomTrailing" }, tint: BLUE, color: INK, lineGap: 3, padding: 4, spacing: 0, align: "leading", ...FULL };
// Glasflächen: der Inhalt bleibt 20 Punkt vom Rand, die Fläche steht 8 davor
const glassRoot = { ...root, fullBleed: true, padding: 8, spacing: 8 };
const glass = (W, vertical, ...parts) => VStack({ align: "leading", spacing: 0, width: W + 24, padding: { horizontal: 12, vertical }, background: P("#FFFFFF80", "#FFFFFF12"), cornerRadius: "concentric", border: { color: P("#FFFFFFD9", "#FFFFFF24"), width: 1 } }, ...parts);
const t = (s, font, weight = "regular", o = {}) => Text(String(s), { font, weight, color: INK, lineLimit: 1, ...o });
const second = (s, font = 15, o = {}) => t(s, font, "regular", { color: GRAY, ...o });
const gap = () => Spacer({ minLength: 4 });

// Pausenrhythmus: so viele Belastungswochen, dann 1 Pausenwoche (0 = aus). Gleiche Regeln wie auf dem Pi, hier neu gerechnet, damit der Knopf sofort wirkt
const NEXT = { 3: 0, 0: 2, 2: 3 }, MODE = { 3: "3:1", 2: "2:1", 0: "Off" };
const data = state => {
  const d = state.log, cycle = state.rest ?? 3;
  if (!d) return null;
  const loads = d.weeks.filter(w => !w.rest).slice(-3).map(w => w.load), base = loads.reduce((a, b) => a + b, 0) / (loads.length || 1);
  let k = d.streak ?? 0;
  const plan = (d.plan ?? []).map(p => { const rest = cycle > 0 && k >= cycle; k = rest ? 0 : k + 1;
    return { kw: p.kw, rest, load: Math.round(base * (rest ? 0.65 : cycle ? 0.97 + 0.05 * Math.min(k, cycle) : 1)) }; });
  return { ...d, plan, cycle };
};
// Kennzahlen aus der Datei
const facts = d => {
  const target = d.plan?.[0]?.load ?? 0, wait = (d.plan ?? []).findIndex(p => p.rest), last = a => Math.round(a[a.length - 1]), n = d.form?.fit?.length ? last(d.form.fit) - last(d.form.tired) : null;
  const short = wait < 0 ? "Rest off" : wait === 0 ? "Rest now" : "Rest in " + wait + " wk";
  return { load: d.week.load, target, short, hard: Array.isArray(d.week.hard) ? d.week.hard.length : d.week.hard ?? 0, form: n == null ? "Open" : (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n) };
};
const hero = f => VStack({ align: "leading", spacing: 2 }, second(f.target ? "TSS of " + f.target : "TSS"), t(f.load, 34, "bold", { contentTransition: "numericText", accentable: true, privacy: true }));
// Große Größen: oben links der Knopf für den Pausenrhythmus, darunter der Wochenwert
const heroRest = (f, d) => VStack({ align: "leading", spacing: 2 },
  Button({ action: "rest" }, HStack({ spacing: 4, height: 32, padding: { leading: 8, trailing: 12 }, background: SOFT, clip: "capsule", label: "Rest rhythm " + MODE[d.cycle] }, Icon("moon", { font: 17, style: d.cycle ? "fill" : "regular", color: BLUE }), t(MODE[d.cycle], 13, "semibold"))),
  HStack({ spacing: 5, align: "center" }, t(f.load, 34, "bold", { minScale: 0.6, contentTransition: "numericText", accentable: true, privacy: true }), VStack({ align: "leading", spacing: 0 }, second("TSS", 13), f.target ? second("/ " + f.target, 13, { privacy: true }) : null)));
const meter = (value, max, w, h) => ZStack({ align: "leading", width: w, height: h, clip: "capsule", label: "Share of the weekly target" }, Rectangle({ fill: SOFT, width: w, height: h }), Rectangle({ fill: BLUE, width: w * (max ? Math.min(1, value / max) : 0), height: h, accentable: true }));
const refresh = () => Button({ action: "refresh" }, Icon("arrow-clockwise", { label: "Refresh", font: 17, color: GRAY, width: 32, height: 32, frameAlign: "topTrailing" }));

// Die Welle: vergangene Wochen, diese Woche in ihrem Ziel, Vorschlag für die nächsten
const wave = (d, past, ahead, w, h) => {
  const cols = [...d.weeks.slice(-past), { ...d.week, now: true }, ...(d.plan ?? []).slice(1, 1 + ahead).map(p => ({ ...p, plan: true }))];
  const target = d.plan?.[0]?.load ?? 0, top = Math.max(1, target, ...cols.map(c => c.load)), step = w / cols.length, bw = Math.min(16, step - 5), bh = h - 20;
  const shape = (v, fill, o = {}) => RoundedRectangle({ radius: 5, fill, width: bw, height: Math.max(3, bh * v / top), ...o });
  return HStack({ spacing: 0, align: "bottom", width: w, height: h }, cols.map(c => VStack({ spacing: 4, width: step, height: h },
    ZStack({ align: "bottom", frameAlign: "bottom", width: bw, height: bh, privacy: true, label: "Week " + c.kw + ", " + c.load + " TSS" + (c.rest ? ", rest" : "") + (c.plan ? ", suggested" : "") },
      c.now ? [shape(Math.max(target, c.load), SOFT), shape(c.load, BLUE, { accentable: true })] : shape(c.load, c.rest ? REST : c.plan ? SOFT : LOAD)),
    t(c.kw, 13, c.now ? "semibold" : "regular", { color: c.now ? INK : GRAY, height: 16 }))));
};

// Kraft = Hantel (Umriss, ab 5 t bewegtem Gewicht gefüllt)
const GYM = P("#7650B0", "#B79AEA");
// Ein Tag: Icon der härtesten Einheit (locker = Feder, ab 40 TSS gefüllt), dahinter eine blasse Säule über das ganze Feld, Höhe = TSS des Tages (voll = 100). Zu schmal für Icons: farbige Säulen
const PALE = [P("#1F6FC42E", "#6FB1F22E"), P("#E5A52E47", "#E9C16333"), P("#E0781E47", "#F09A4A38"), P("#D9483A40", "#F07F703D")];
const KIND = [P("#8DBBE8", "#4A7DB0"), ZONES[2], ZONES[3], P("#D9604F", "#E87A6B")];
const ART = ["Easy", "Tempo", "Threshold", "VO2max"], ICON = ["feather", "speedometer", "lightning", "fire"];
const SIGN = [P("#3F83C6", "#7FB5EA"), P("#9A6A08", "#E9C163"), P("#C25F0A", "#F09A4A"), P("#C4372A", "#F07F70")];
const sign = (name, color, o = {}) => Icon(name, { font: 17, style: "fill", color, ...o });
// Winzige Strichfiguren, 6 Punkt hoch: Kreis = ["O", x, y, r]
const RUNNER = [["O", 4.4, 0.7, 0.5], ["M", 3.9, 2], ["L", 3, 4], ["L", 4.5, 4.8], ["L", 4.2, 6.5], ["M", 3, 4], ["L", 2.2, 5.4], ["L", 0.6, 5.4], ["M", 1.6, 2.9], ["L", 2.4, 2], ["L", 3.9, 2], ["L", 5.6, 3.1]];
const BIKE = [["O", 2, 4.7, 1.6], ["O", 7, 4.7, 1.6], ["M", 2, 4.7], ["L", 3.4, 2.2], ["L", 6.2, 2.2], ["L", 4.5, 4.7], ["L", 3, 1.4], ["M", 7, 4.7], ["L", 5.9, 1.2], ["L", 7, 1.2]];
const days = (w, W, H, gap = 2) => {
  const cw = (W - 6 * gap) / 7, icons = cw >= 16, paths = [[], [], [], []], floor = [], lift = [], marks = [], tiny = [];
  const draw = (figure, x) => figure.forEach(([c, a, b, r]) => { const px = v => (x + v) / W, py = v => (H - 7.5 + v) / H; c === "O" ? tiny.push(["M", px(a + r), py(b)], ["A", px(a), py(b), r / Math.min(W, H), 0, 360]) : tiny.push([c, px(a), py(b)]); });
  const rect = (to, x, from, high, wide = cw) => { const r = Math.min(3.5, high / 2, wide / 2), p = (a, b) => [(x + a) / W, 1 - (from + b) / H]; to.push(["M", ...p(0, r)], ["L", ...p(0, high - r)], ["Q", ...p(0, high), ...p(r, high)], ["L", ...p(wide - r, high)], ["Q", ...p(wide, high), ...p(wide, high - r)], ["L", ...p(wide, r)], ["Q", ...p(wide, 0), ...p(wide - r, 0)], ["L", ...p(r, 0)], ["Q", ...p(0, 0), ...p(0, r)], ["Z"]); };
  w.days.forEach((day, i) => { const x = i * (cw + gap), top = Math.max(0, ...day.map(a => a[1])), gym = w.gym?.[i] > 0, sum = day.reduce((a, b) => a + b[0], 0); let at = 0;
    if (icons) {
      const mark = (name, color, full) => marks.push(sign(name, color, { font: 15, ...(full ? {} : { style: "regular" }), width: 19, height: 18, offset: { x: x + (cw - 19) / 2, y: 0 } }));
      // unten links winzig: Laufen oder Rad, bei beidem nebeneinander
      const run = day.some(a => a[2] === 1), ride = day.some(a => a[2] === 2);
      if (run) draw(RUNNER, x + 0.5); if (ride) draw(BIKE, x + (run ? 7 : 0.5));
      if (sum > 0) rect(paths[top], x, 0, Math.max(2, (H - 1) * Math.min(1, sum / 100))); else rect(floor, x, 0, 2);
      if (top && gym) rect(lift, x, 0, 3); // harte Einheit und Kraft am selben Tag
      if (gym && !top) mark("barbell", GYM, w.lift?.[i] >= 5000); else if (day.length) mark(ICON[top], SIGN[top], top || sum >= 40);
      return;
    }
    if (gym) { rect(lift, x, 0, 6); at = 7; }
    if (!day.length) return gym ? null : rect(floor, x, 0, 2);
    day.slice().sort((a, b) => b[1] - a[1]).forEach(([l, k]) => { const high = Math.min(H - at, Math.max(k ? 8 : 3, (H - 3) * l / 110)); if (high >= 1) { rect(paths[k], x, at, high); at += high; } }); });
  const layer = (d, fill) => d.length ? Path({ d, fill, width: W, height: H }) : null;
  return ZStack({ align: "topLeading", width: W, height: H, privacy: true, label: "Sessions Monday to Sunday: " + (w.days.flat().map(([l, k]) => ART[k] + " " + l).join(", ") || "none") + ". Strength: " + ((w.lift ?? []).filter(m => m > 0).map(m => (m / 1000).toFixed(1) + " t").join(", ") || "none") }, layer(floor, SOFT), paths.map((d, k) => layer(d, (icons ? PALE : KIND)[k])), layer(lift, GYM), tiny.length ? Path({ d: tiny, stroke: P("#14202E66", "#EDF2F866"), lineWidth: 0.9, lineCap: "round", width: W, height: H }) : null, marks);
};
const legend = () => HStack({ spacing: 0, maxWidth: "infinity" }, [["barbell", GYM, "Gym"], ...[1, 2, 3].map(k => [ICON[k], SIGN[k], ART[k]])].map(([icon, color, name], k) => [HStack({ spacing: 4 }, sign(icon, color), second(name, 13)), k < 3 ? Spacer({ minLength: 2 }) : null]));
// Die Zonen einer Woche mit Marke bei 80 %
const zoneBar = (w, W, H) => {
  const m = w.zones, all = m.reduce((a, b) => a + b, 0), used = m.filter(v => v > 0).length, room = W - Math.max(0, used - 1);
  return ZStack({ align: "leading", width: W, height: H + 4, privacy: true, label: all ? "Zones 1 to 5: " + m.map(v => Math.round(100 * v / all) + " %").join(", ") : "No zones" },
    all ? HStack({ spacing: 1, width: W, height: H, clip: "capsule" }, m.map((v, i) => v > 0 ? Rectangle({ fill: ZONES[i], width: room * v / all, height: H }) : null)) : Capsule({ fill: SOFT, width: W, height: H }),
    Rectangle({ fill: INK, width: 2, height: H + 4, offset: { x: W * 0.8 - 1, y: 0 } }));
};
// 80/20: grün ab 80 % locker, gelb ab 70 %, darunter rot
const easyColor = v => v == null ? GRAY : v >= 80 ? P("#1E7B34", "#6FD08A") : v >= 70 ? P("#8A6400", "#EBC25E") : P("#C4372A", "#F5857A");
// Ausdauerstunden wie auf dem E-Ink-Dashboard: mit Pendelfahrten, ohne Kraft, auf Viertelstunden gerundet. Base = Z1 + Z2
const quarters = m => { const v = m > 0 ? Math.max(1, Math.round(m / 15)) : 0; return (v > 3 || !v ? String(Math.floor(v / 4)) : "") + (v % 4 ? "¼½¾"[v % 4 - 1] : ""); };
// Winzige Schrift: iOS-Widgets setzen Text nie unter 11 Punkt, er darf aber in ein niedriges Feld schrumpfen
const tiny = (s, weight, color, width) => t(s, 11, weight, { color, width, height: 10, minScale: 0.6, frameAlign: "trailing" });
const hours = (w, width) => {
  const sum = a => a.reduce((x, y) => x + y, 0), [all, base] = w.time ?? [sum(w.zones), sum(w.zones.slice(0, 2))];
  const show = m => all >= 585 ? String(Math.round(m / 60)) : quarters(m); // ab 10 Stunden ganze Zahlen, sonst wird es zu breit
  if (!(all > 0)) return t("–", 13, "regular", { width, frameAlign: "trailing", color: GRAY, privacy: true });
  // zweizeilig wie auf dem E-Ink-Dashboard: oben gesamt, darunter Base
  return VStack({ align: "trailing", spacing: 0, lineGap: 0, width, frameAlign: "trailing", privacy: true, label: show(all) + " hours, " + show(base) + " of them base" }, tiny(show(all) + " h", "bold", INK, width), tiny(show(base), "semibold", BLUE, width));
};
// Das Trainingsbuch: 1 Zeile je Woche, die laufende oben
const book = (d, n, W, H, full) => {
  const list = [{ ...d.week, now: true }, ...d.weeks.slice().reverse()].slice(0, n), wk = full ? 21 : 26, dw = full ? 124 : 77, air = full ? 6 : 8, easy = full ? 22 : 26, time = full ? 27 : 0, run = full ? 22 : 0, tail = full ? 28 : 0, zw = W - wk - dw - air - easy - time - run - tail;
  const head = (s, width, frameAlign = "leading") => second(s, 13, { width, frameAlign, height: 16 });
  return VStack({ align: "leading", spacing: 0, width: W },
    full ? HStack({ spacing: 0, height: 22, width: W }, head("Wk", wk), head("Mon to Sun", dw + air),
      HStack({ spacing: 0, width: zw + easy + time + run }, head("Easy %", 46), Spacer({ minLength: 0 }), VStack({ align: "trailing", spacing: 0, lineGap: 0 }, tiny("Total", "bold", INK, time), tiny("Base", "semibold", BLUE, time)), Spacer({ minLength: 0 }), sign("person-simple-run", BLUE, { font: 15 }), second("km", 13)), head("TSS", tail, "trailing")) : null,
    list.map(w => HStack({ spacing: 0, height: H, width: W },
      t(w.kw, 13, w.now ? "semibold" : "regular", { width: wk, frameAlign: "leading", color: w.now ? INK : GRAY }),
      days(w, dw, H), Rectangle({ fill: "clear", width: air, height: 1 }), zoneBar(w, zw, Math.min(12, H - 10)),
      t(w.easy ?? "–", 13, "semibold", { width: easy, minScale: 0.7, frameAlign: "trailing", color: easyColor(w.easy), privacy: true }),
      full ? hours(w, time) : null,
      full ? t(Math.round(w.km), 13, "regular", { width: run, frameAlign: "trailing", privacy: true }) : null,
      full ? t(w.load, 13, w.rest ? "regular" : "semibold", { width: tail, frameAlign: "trailing", color: w.now ? BLUE : w.rest ? GRAY : INK, privacy: true }) : null)));
};
// Wie bei TrainingPeaks: Fitness (42 Tage, Fläche) und Ermüdung (7 Tage) auf einer Skala oben, Form (Fitness minus Ermüdung) mit eigener Skala und Nulllinie unten, 8 Wochen
const AREA = { linear: [P("#1F6FC44D", "#6FB1F24D"), P("#1F6FC40A", "#6FB1F20A")], from: "top", to: "bottom" };
const PINK = P("#D6249F", "#FF6FCB"), FORM = ZONES[3];
const formChart = (d, W, H) => {
  const { fit, tired } = d.form, form = fit.map((v, i) => v - tired[i]), n = fit.length - 1;
  const scale = (a, from, to) => { const lo = Math.min(...a), hi = Math.max(...a, lo + 1); return v => to - (to - from) * (v - lo) / (hi - lo); };
  const y = scale([...fit, ...tired], 0.03, 0.66), yf = scale([...form, 0], 0.6, 0.97), pts = (a, to) => a.map((v, i) => [i ? "L" : "M", i / n, to(v)]);
  const line = (a, to, stroke, lineWidth) => Path({ d: pts(a, to), stroke, lineWidth, lineCap: "round", width: W, height: H });
  const key = (color, s) => HStack({ spacing: 4 }, RoundedRectangle({ radius: 1, fill: color, width: 8, height: 3 }), second(s, 13, { privacy: true }));
  return VStack({ align: "leading", spacing: 6, width: W }, HStack({ spacing: 8, width: W }, W > 325 ? t("8 weeks", 15, "semibold", { maxWidth: "infinity", frameAlign: "leading" }) : null, key(BLUE, "Fitness " + Math.round(fit[n])), W > 325 ? null : Spacer({ minLength: 0 }), key(PINK, "Fatigue " + Math.round(tired[n])), W > 325 ? null : Spacer({ minLength: 0 }), key(FORM, "Form " + facts(d).form)),
    ZStack({ width: W, height: H, privacy: true, label: "Fitness, fatigue and form, 8 weeks" }, Path({ d: [...pts(fit, y), ["L", 1, 1], ["L", 0, 1], ["Z"]], fill: AREA, width: W, height: H }),
      Path({ d: [["M", 0, yf(0)], ["L", 1, yf(0)]], stroke: GRAY, lineWidth: 1, dash: [4, 3], width: W, height: H }),
      line(tired, y, PINK, 1.5), line(form, yf, FORM, 2), line(fit, y, BLUE, 2.5)));
};
const fact = (icon, color, value, font = 15, o = {}) => HStack({ spacing: 4 }, sign(icon, color), t(value, font, "semibold", { privacy: true, ...o }));
const factRow = f => HStack({ spacing: 0, maxWidth: "infinity" }, fact("moon", BLUE, f.short), Spacer({ minLength: 2 }), fact("target", SIGN[3], "Hard " + f.hard + "/2"), Spacer({ minLength: 2 }), fact("heartbeat", SIGN[2], "Form " + f.form));

// Laufen: km der letzten 7 Tage gegen die Grenze (1,3 x Wochenschnitt der 4 Wochen davor)
const WARN = P("#B4470E", "#F09A4A");
const run = d => { const now = Math.round(d.run.km7.at(-1)), max = Math.round(d.run.limit.at(-1)); return { now, max, over: now > max }; };
const runRow = (d, W) => { const r = run(d), top = Math.max(r.now, r.max, 1) * 1.15, bw = W - 206;
  return HStack({ spacing: 0, width: W }, HStack({ spacing: 4, width: 130, frameAlign: "leading" }, sign("sneaker-move", r.over ? WARN : BLUE), t("7 days " + r.now + " km", 15, "semibold", { privacy: true })),
    ZStack({ align: "leading", width: bw, height: 14, privacy: true, label: "Run, last 7 days: " + r.now + " of at most " + r.max + " km" }, Rectangle({ fill: SOFT, width: bw, height: 6 }), Rectangle({ fill: r.over ? WARN : BLUE, width: bw * r.now / top, height: 6 }), Rectangle({ fill: INK, width: 2, height: 14, offset: { x: bw * r.max / top, y: 0 } })),
    t("max " + r.max + " km", 13, "regular", { width: 76, frameAlign: "trailing", color: r.over ? WARN : GRAY, privacy: true })); };
// Dasselbe über 8 Wochen: Fläche = km in 7 Tagen, gestrichelt = Grenze
const runChart = (d, W, H) => { const r = run(d), { km7, limit } = d.run, top = Math.max(1, ...km7, ...limit) * 1.05, n = km7.length - 1, pts = a => a.map((v, i) => [i ? "L" : "M", i / n, 1 - v / top]);
  const over = km7.flatMap((v, i) => i && v > limit[i] ? [["M", (i - 1) / n, 1 - km7[i - 1] / top], ["L", i / n, 1 - v / top]] : []);
  return VStack({ align: "leading", spacing: 6, width: W }, HStack({ spacing: 6, width: W }, HStack({ spacing: 4, maxWidth: "infinity", frameAlign: "leading" }, sign("sneaker-move", r.over ? WARN : BLUE), t("Run, 8 weeks", 15, "semibold")), t("7 days " + r.now + " km", 13, "semibold", { color: r.over ? WARN : INK, privacy: true }), Path({ d: [["M", 0, 0.5], ["L", 1, 0.5]], stroke: GRAY, lineWidth: 1.5, dash: [4, 3], width: 18, height: 4 }), second("max " + r.max, 13, { privacy: true })),
    ZStack({ width: W, height: H, privacy: true, label: "Run km in 7 days against the limit, 8 weeks" }, Path({ d: [...pts(km7), ["L", 1, 1], ["L", 0, 1], ["Z"]], fill: AREA, width: W, height: H }), Path({ d: pts(limit), stroke: GRAY, lineWidth: 1.5, dash: [4, 3], width: W, height: H }), Path({ d: pts(km7), stroke: BLUE, lineWidth: 2, lineCap: "round", width: W, height: H }), over.length ? Path({ d: over, stroke: WARN, lineWidth: 2.5, lineCap: "round", width: W, height: H }) : null)); };

// Garmin-Schriftzug mit Dreieck (Marke von Garmin, nur als Quellenangabe). Daneben die Uhrzeit des letzten Abrufs, an anderen Tagen mit Wochentag
const WORDMARK = [["M",0.272,0.504],["L",0.262,0.482],["L",0.254,0.482],["L",0.244,0.504],["L",0.181,0.962],["L",0.185,0.983],["L",0.2,0.983],["L",0.21,0.963],["L",0.215,0.922],["L",0.223,0.912],["L",0.291,0.912],["L",0.298,0.922],["L",0.304,0.961],["L",0.314,0.983],["L",0.335,0.983],["L",0.34,0.963],["C",0.338,0.953,0.272,0.504,0.272,0.504],["Z"],["M",0.233,0.841],["L",0.229,0.818],["L",0.253,0.633],["L",0.259,0.633],["L",0.283,0.818],["L",0.279,0.841],["L",0.233,0.841],["Z"],["M",0.759,0.507],["L",0.759,0.962],["L",0.766,0.983],["L",0.783,0.983],["L",0.79,0.961],["L",0.79,0.506],["L",0.784,0.482],["L",0.766,0.482],["L",0.759,0.507],["Z"],["M",0.471,0.792],["L",0.473,0.765],["C",0.473,0.765,0.488,0.749,0.495,0.727],["C",0.503,0.705,0.506,0.672,0.506,0.63],["L",0.502,0.561],["L",0.49,0.515],["L",0.472,0.489],["L",0.455,0.482],["L",0.441,0.481],["L",0.369,0.481],["L",0.362,0.506],["L",0.362,0.96],["L",0.369,0.982],["L",0.386,0.982],["L",0.393,0.96],["L",0.393,0.779],["L",0.425,0.778],["L",0.437,0.799],["L",0.47,0.962],["L",0.48,0.982],["L",0.502,0.982],["L",0.505,0.963],["C",0.504,0.957,0.471,0.792,0.471,0.792],["Z"],["M",0.457,0.7],["L",0.448,0.704],["L",0.434,0.705],["L",0.401,0.705],["L",0.393,0.68],["L",0.393,0.588],["L",0.401,0.563],["L",0.434,0.563],["L",0.448,0.564],["L",0.457,0.568],["L",0.468,0.583],["L",0.473,0.606],["L",0.473,0.662],["L",0.468,0.685],["L",0.457,0.7],["Z"],["M",0.97,0.482],["L",0.963,0.504],["L",0.963,0.794],["L",0.958,0.802],["L",0.875,0.5],["L",0.863,0.482],["L",0.847,0.482],["L",0.84,0.5],["L",0.84,0.965],["L",0.846,0.983],["L",0.862,0.983],["L",0.869,0.963],["L",0.869,0.657],["L",0.874,0.65],["L",0.961,0.966],["L",0.973,0.983],["L",0.985,0.983],["L",0.992,0.959],["L",0.992,0.506],["L",0.985,0.482],["L",0.97,0.482],["Z"],["M",0.63,0.765],["L",0.623,0.765],["L",0.582,0.504],["L",0.572,0.482],["L",0.549,0.482],["L",0.542,0.506],["L",0.542,0.96],["L",0.549,0.983],["L",0.563,0.983],["L",0.57,0.961],["C",0.57,0.955,0.57,0.631,0.57,0.631],["C",0.57,0.631,0.621,0.961,0.621,0.961],["L",0.629,0.961],["C",0.629,0.961,0.681,0.632,0.681,0.632],["C",0.681,0.632,0.681,0.952,0.681,0.961],["L",0.688,0.983],["L",0.704,0.983],["L",0.711,0.958],["L",0.711,0.506],["L",0.704,0.481],["L",0.682,0.481],["L",0.672,0.503],["L",0.63,0.765],["Z"],["M",0.0,0.732],["C",0.0,0.977,0.072,0.989,0.086,0.989],["C",0.134,0.989,0.154,0.944,0.155,0.942],["L",0.162,0.902],["L",0.162,0.733],["L",0.153,0.705],["L",0.094,0.705],["L",0.086,0.733],["L",0.086,0.75],["L",0.094,0.779],["L",0.128,0.779],["L",0.134,0.8],["L",0.134,0.879],["C",0.127,0.889,0.096,0.92,0.071,0.899],["C",0.035,0.869,0.032,0.765,0.032,0.733],["C",0.032,0.707,0.034,0.575,0.079,0.562],["C",0.115,0.551,0.139,0.602,0.139,0.603],["L",0.15,0.589],["L",0.155,0.558],["L",0.151,0.52],["C",0.151,0.52,0.126,0.472,0.086,0.472],["C",0.002,0.472,0.0,0.705,0.0,0.732],["Z"]], DELTA = [["M",0.962,0.356],["L",0.868,0.356],["L",0.86,0.34],["L",0.86,0.307],["L",0.907,0.023],["L",0.915,0.007],["L",0.923,0.023],["L",0.971,0.307],["L",0.971,0.34],["L",0.962,0.356],["Z"]];
const garmin = () => ZStack({ align: "topLeading", width: 50, height: 14, label: "Garmin" }, Path({ d: WORDMARK, fill: INK, width: 50, height: 14 }), Path({ d: DELTA, fill: P("#0076BE", "#3DA9EA"), width: 50, height: 14 }));
const source = (ctx, d, o) => {
  const lang = ctx.units?.hours === 12 ? "en-US" : "en-GB", form = (at, x) => new Intl.DateTimeFormat(lang, { timeZone: ctx.timeZone, ...x }).format(at), day = at => form(at, { dateStyle: "short" });
  return HStack({ spacing: 6, align: "bottom", height: 16, ...o }, garmin(), second((day(d.updated) === day(ctx.now) ? "" : form(d.updated, { weekday: "short" }) + " ") + form(d.updated, { timeStyle: "short" }), 13, { height: 16 }));
};

const empty = ctx => {
  const small = ctx.family === "small", icon = Icon("person-simple-run", { font: 48, style: "duotone", color: INK, fill: REST, label: "Training" });
  const words = VStack({ align: ctx.family === "medium" ? "leading" : "center", spacing: 4, ...(ctx.family === "medium" ? { maxWidth: "infinity", frameAlign: "leading" } : {}) }, t("Training", 17, "semibold"), second("No data yet", 13));
  const button = Button({ action: "refresh" }, t("Load", 15, "semibold", { color: GROUND, background: INK, height: 40, padding: { horizontal: 16 }, clip: "capsule" }));
  return ctx.family === "medium" ? HStack({ ...root, align: "center", spacing: 16 }, icon, words, button) : VStack({ ...root, align: "center", spacing: 12 }, icon, words, small ? null : button);
};

widget = {
  layout: 2,
  initialState: { log: null, rest: 3 },
  refreshMinutes: 30,
  leftOut: { small: ["refresh", "rest"], medium: ["rest"] },
  async load(ctx) {
    const r = await fetch(URL_JSON);
    if (!r.ok) throw new Error("HTTP " + r.status + " for training: " + (await r.text()).slice(0, 200));
    const d = await r.json();
    if (typeof d?.week?.load !== "number" || !Array.isArray(d.weeks) || !d.week.days || !d.form || !d.run) throw new Error("training: unexpected shape");
    if (Array.isArray(d.week.hard)) d.week.hard = d.week.hard.length; // nur die Anzahl wird gezeigt
    ctx.state.log = d;
  },
  actions: { async refresh(ctx) { await widget.load(ctx); }, async rest(ctx) { ctx.state.rest = NEXT[ctx.state.rest ?? 3] ?? 3; } },
  render(ctx) {
    const d = data(ctx.state), f = ctx.family;
    if (!d) return empty(ctx);
    const x = facts(d), W = f === "extraWide" ? (ctx.width - 72) / 2 : ctx.width - 40;
    if (f === "small") return VStack(root, hero(x), gap(), days(d.week, W, 24, 1), gap(), fact("moon", BLUE, x.short, 13));
    if (f === "medium") return HStack({ ...root, spacing: 12, align: "top" },
      VStack({ align: "leading", spacing: 0, width: 104, maxHeight: "infinity" }, hero(x), gap(), meter(x.load, x.target, 104, 6), gap(), VStack({ align: "leading", spacing: 4 }, fact("moon", BLUE, x.short, 13), fact("sneaker-move", run(d).over ? WARN : BLUE, run(d).now + " km/7 d", 13, { color: run(d).over ? WARN : INK }))),
      VStack({ align: "leading", spacing: 0, maxWidth: "infinity", maxHeight: "infinity" }, HStack({ spacing: 0, align: "top", maxWidth: "infinity", height: 32 }, VStack({ align: "leading", spacing: 0, maxWidth: "infinity", frameAlign: "leading" }, second("Last 4 weeks, easy %", 13, { height: 16 }), source(ctx, d)), refresh()), gap(), book(d, 4, W - 116, 21, false)));
    const top = (past, ahead, w, h, button) => HStack({ spacing: 0, align: "top", maxWidth: "infinity" }, heroRest(x, d), Spacer({ minLength: 4 }), button ? VStack({ align: "trailing", spacing: 2, width: w }, source(ctx, d), wave(d, past, ahead, w, h - 18)) : wave(d, past, ahead, w, h), button);
    if (f === "extraWide") return HStack({ ...glassRoot, align: "top" },
      glass(W, 9, top(7, 3, 214, 92, null), gap(), factRow(x), gap(), runChart(d, W, 46), gap(), formChart(d, W, 56)),
      glass(W, 9, HStack({ spacing: 0, align: "top", maxWidth: "infinity" }, t("Training log", 15, "semibold", { maxWidth: "infinity", frameAlign: "leading" }), source(ctx, d, { height: 18 }), refresh()), gap(), book(d, 8, W, 28, true), gap(), legend()));
    if (f === "large") return VStack({ ...glassRoot, spacing: 6 }, glass(W, 6, top(4, 3, 148, 75, refresh()), gap(), factRow(x), gap(), runRow(d, W)), glass(W, 6, book(d, 6, W, 22, true), gap(), legend()));
    return VStack(glassRoot, glass(W, 9, top(4, 3, 148, 75, refresh()), gap(), factRow(x)), glass(W, 9, book(d, 7, W, 24, true), gap(), legend()), glass(W, 9, runChart(d, W, 42), gap(), formChart(d, W, 52)));
  },
  extraWide: ctx => widget.render(ctx),
  lockScreen: {
    circular: ctx => { const d = data(ctx.state); if (!d) return Icon("person-simple-run", { font: 28, label: "Training" }); const x = facts(d);
      return Gauge({ value: Math.min(x.load, x.target || 1), max: x.target || 1, valueLabel: String(x.load), label: "TSS", style: "circularCapacity", privacy: true }); },
    rectangular: ctx => { const d = data(ctx.state), line = (s, w, o) => Text(s, { font: 15, weight: w, lineLimit: 1, ...o }); const x = d && facts(d);
      return VStack({ align: "leading", spacing: 0, maxWidth: "infinity", frameAlign: "leading" }, line("Training", "semibold"),
        line(x ? x.load + " of " + x.target + " TSS" : "No data yet", "regular", { privacy: true }), x ? line(x.short, "regular", { privacy: true }) : null); },
    inline: ctx => { const d = data(ctx.state); return Text(d ? facts(d).load + " of " + facts(d).target + " TSS" : "Training", { privacy: true }); },
  },
};
