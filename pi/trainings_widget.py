#!/usr/bin/env python3
"""Holt Ausdauereinheiten aus Intervals.icu und schreibt training.json: Wochen- und Tageswerte (Load, Art), keine Namen, Orte oder Strecken.

Die Regeln entsprechen template.html. Schlägt der Abruf fehl, bleibt die letzte gute Datei stehen.
Mit --serve beantwortet es genau eine HTTP-Anfrage über stdin/stdout, gestartet von trainings-widget.socket.
"""
import base64, datetime as dt, fcntl, json, math, os, pathlib, re, signal, sys, tempfile, time, urllib.request

KEY = pathlib.Path.home() / ".config/trainings-widget/intervals.key"
OUT = pathlib.Path.home() / ".local/share/trainings-widget/training.json"
CACHE_SECONDS, FETCH_SECONDS = 60, 7  # das Widget wartet höchstens 10 s
WEEKS, HARD_MIN, CYCLE, WINDOW_DAYS = 20, 10, 3, 28
ENDURANCE = re.compile(r"Run|Ride|Swim|Rowing|Canoe|Kayak|NordicSki|BackcountrySki|SkiErg|VirtualSki|RollerSki|Elliptical", re.I)
STRENGTH = re.compile(r"WeightTraining|Crossfit", re.I)
VO2 = re.compile(r"30/15|r[oø]nnestad|vo2|hill|berg(sprint|interv)", re.I)
INTERVALS = re.compile(r"interv|reps|\d\s*x\s*\(?\d|schwelle|threshold", re.I)


def fetch(oldest, newest):
    token = base64.b64encode(f"API_KEY:{KEY.read_text().strip()}".encode()).decode()
    req = urllib.request.Request(f"https://intervals.icu/api/v1/athlete/0/activities?oldest={oldest}&newest={newest}",
                                 headers={"Authorization": f"Basic {token}", "User-Agent": "trainings-widget/1.0"})
    with urllib.request.urlopen(req, timeout=40) as r:
        return json.load(r)


def zones(a):
    t = a.get("icu_hr_zone_times") or []
    return [x / 60 for x in (t + [0] * 5)[:4]] + [sum(t[4:]) / 60]


def kind(a):
    z, name = zones(a), a.get("name") or ""
    high, above = z[3] + z[4], z[2] + z[3] + z[4]
    named = VO2.search(name) or INTERVALS.search(name)
    if high >= (HARD_MIN / 2 if named else HARD_MIN):
        return "VO2max" if VO2.search(name) or z[4] > z[3] else "Schwelle"
    return "Tempo" if above >= 2.5 * HARD_MIN and above >= .25 * (sum(z) or 1) else None


CODE = {None: 0, "Tempo": 1, "Schwelle": 2, "VO2max": 3}


def form(acts, today, days=56):
    """Fitness (42 Tage) und Ermüdung (7 Tage) nur aus Ausdauer-Load, Start mit dem Schnitt der ersten 4 Wochen."""
    load = {}
    for a in acts:
        load[a["day"]] = load.get(a["day"], 0) + (a.get("icu_training_load") or 0)
    first = min(load)
    ctl = atl = sum(v for d, v in load.items() if (d - first).days < 28) / 28
    out = []
    for i in range((today - first).days + 1):
        v = load.get(first + dt.timedelta(days=i), 0)
        ctl += (v - ctl) * (1 - math.exp(-1 / 42))
        atl += (v - atl) * (1 - math.exp(-1 / 7))
        out.append((ctl, atl))
    c, a = [[round(x[k], 1) for x in out[-days:]] for k in (0, 1)]
    return {"fit": c, "tired": a, "now": round(c[-1]) - round(a[-1])}


def km(a):
    return (a.get("distance") or 0) / 1000 if "Run" in a["type"] else 0


def running(acts, today, days=56):
    """Lauf-km der letzten 7 Tage und Obergrenze: 1,3 x Wochenschnitt der 28 Tage davor. Jeden Tag neu gerechnet."""
    by = {}
    for a in acts:
        by[a["day"]] = by.get(a["day"], 0) + km(a)
    total = lambda end, n: sum(by.get(end - dt.timedelta(days=i), 0) for i in range(n))
    span = [today - dt.timedelta(days=i) for i in reversed(range(days))]
    # Für das E-Ink-Dashboard: 1,3 x Schnitt der 4 stärksten der 6 Wochen davor, damit Ruhewochen die Grenze nicht drücken
    best = lambda d: sorted(total(d - dt.timedelta(days=7 * k), 7) for k in range(1, 7))[2:]
    return {"km7": [round(total(d, 7), 1) for d in span],
            "limit": [round(1.3 * total(d - dt.timedelta(days=7), 28) / 4, 1) for d in span],
            "limit6": [round(1.3 * sum(best(d)) / 4, 1) for d in span]}


def sport(a):
    """1 Laufen, 2 Rad, 0 anderes"""
    return 1 if "Run" in a["type"] else 2 if "Ride" in a["type"] else 0


def minutes(a):
    return round((a.get("moving_time") or a.get("elapsed_time") or 0) / 60)


def mean(xs):
    return sum(xs) / len(xs) if xs else 0


def summarize(raw, now):
    today = now.date()
    monday = today - dt.timedelta(days=today.weekday())
    acts = [a for a in raw if a.get("type") and ENDURANCE.search(a["type"])]
    for a in acts:
        a["day"] = dt.date.fromisoformat(a["start_date_local"][:10])
    # Kraft nur als Minuten und bewegte kg je Tag, zählt nirgends mit (TSS, Zonen, Form, Pause)
    gym, lift = {}, {}
    for a in raw:
        if STRENGTH.search(a.get("type") or "") and minutes(a) >= 10:
            day = dt.date.fromisoformat(a["start_date_local"][:10])
            gym[day] = gym.get(day, 0) + minutes(a)
            lift[day] = lift.get(day, 0) + round(a.get("kg_lifted") or 0)
    if not acts:
        raise ValueError("keine Ausdauereinheiten erhalten")
    start = min(a["day"] for a in acts)
    start -= dt.timedelta(days=start.weekday())
    weeks = []
    while start <= monday:
        mine = [a for a in acts if 0 <= (a["day"] - start).days < 7]
        w = {"kw": start.isocalendar()[1], "load": sum(a.get("icu_training_load") or 0 for a in mine),
             "km": round(sum(km(a) for a in mine), 1),
             "hard": [k for k in map(kind, sorted(mine, key=lambda a: a["start_date_local"])) if k], "rest": False}
        w["days"] = [[[a.get("icu_training_load") or 0, CODE[kind(a)], sport(a)] for a in sorted(mine, key=lambda a: a["start_date_local"])
                      if (a["day"] - start).days == i] for i in range(7)]
        w["gym"], w["lift"] = [[x.get(start + dt.timedelta(days=i), 0) for i in range(7)] for x in (gym, lift)]
        z = [sum(zones(a)[i] for a in mine) for i in range(5)]
        w["zones"], w["easy"] = [round(m) for m in z], round(100 * (z[0] + z[1]) / sum(z)) if sum(z) else None
        # Minuten gesamt und davon Z1–Z2; Einheiten ohne Pulsdaten zählen nur zur Gesamtzeit
        w["time"] = [round(sum(sum(zones(a)) or minutes(a) for a in mine)), round(sum(sum(zones(a)[:2]) for a in mine))]
        w["zones_all"] = w["zones"]  # gleiche Werte, das E-Ink-Dashboard liest dieses Feld
        base = [x["load"] for x in weeks if not x["rest"]][-3:]
        if start < monday and len(base) > 1:
            w["rest"] = w["load"] <= (.6 if weeks[-1]["rest"] else .78) * mean(base)
        weeks.append(w)
        start += dt.timedelta(days=7)
    done, cur = weeks[:-1], weeks[-1]
    streak = 0
    for w in reversed(done):
        if w["rest"]:
            break
        streak += 1
    base = mean([w["load"] for w in done if not w["rest"]][-3:])
    plan, k = [], streak
    for i in range(4):
        rest = k >= CYCLE
        k = 0 if rest else k + 1
        plan.append({"kw": (monday + dt.timedelta(weeks=i)).isocalendar()[1], "load": round(base * (.65 if rest else .97 + .05 * k)), "rest": rest})
    recent = [zones(a) for a in acts if (today - a["day"]).days < WINDOW_DAYS]
    z = [sum(x[i] for x in recent) for i in range(5)]
    total = sum(z)
    return {"updated": int(now.timestamp() * 1000), "week": cur, "weeks": done[-11:], "plan": plan,
            "streak": streak, "cycle": CYCLE, "form": form(acts, today), "run": running(acts, today),
            "zones": {"days": WINDOW_DAYS, "minutes": [round(m) for m in z], "easy": round(100 * (z[0] + z[1]) / total) if total else None,
                      # Minuten pro Woche, die von Z3+ nach Z1–Z2 wandern müssten, um 80/20 zu erreichen
                      "shift": max(0, round((.8 * total - z[0] - z[1]) / (WINDOW_DAYS / 7)))}}


def refresh():
    now = dt.datetime.now().astimezone()
    oldest = now.date() - dt.timedelta(weeks=WEEKS, days=now.weekday())
    data = summarize(fetch(oldest, now.date()), now)
    fd, tmp = tempfile.mkstemp(dir=OUT.parent, prefix=".training-")
    with os.fdopen(fd, "w") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))
    os.replace(tmp, OUT)  # atomar, niemand liest eine halbe Datei


def too_slow(*_):
    raise TimeoutError("Zeitlimit erreicht")


def current():
    """Gespeicherte Antwort, wenn sie jung genug ist, sonst neu holen. Bei Fehlern der letzte gute Stand."""
    with open(OUT.parent / ".lock", "w") as lock:
        fcntl.flock(lock, fcntl.LOCK_EX)  # gleichzeitige Anfragen lösen nur einen Abruf aus
        if not OUT.exists() or not 0 <= time.time() - OUT.stat().st_mtime < CACHE_SECONDS:
            signal.signal(signal.SIGALRM, too_slow)
            signal.alarm(FETCH_SECONDS)
            try:
                refresh()
                print("neu geholt", file=sys.stderr)
            except Exception as e:
                print(f"Abruf fehlgeschlagen, alter Stand: {type(e).__name__}: {e}", file=sys.stderr)
            finally:
                signal.alarm(0)
        return OUT.read_bytes() if OUT.exists() else None


def serve():
    signal.signal(signal.SIGALRM, too_slow)
    signal.alarm(5)
    method = sys.stdin.buffer.readline(4096).split(b" ")[0]
    while sys.stdin.buffer.readline(8192).strip():
        pass
    signal.alarm(0)
    if method in (b"GET", b"HEAD"):
        body = current()
        status = "200 OK" if body else "503 Service Unavailable"
    else:
        body, status = None, "405 Method Not Allowed"
    body = body or b'{"error":"no data"}'
    head = f"HTTP/1.1 {status}\r\nContent-Type: application/json\r\nContent-Length: {len(body)}\r\nCache-Control: no-store\r\nConnection: close\r\n\r\n"
    sys.stdout.buffer.write(head.encode() + (b"" if method == b"HEAD" else body))
    sys.stdout.buffer.flush()


def main():
    OUT.parent.mkdir(parents=True, exist_ok=True)
    if "--serve" in sys.argv:
        return serve()
    try:
        refresh()
    except Exception as e:
        sys.exit(f"Abruf fehlgeschlagen, alte Datei bleibt: {type(e).__name__}: {e}")
    print(f"{OUT.name}: {OUT.stat().st_size} Bytes")


if __name__ == "__main__":
    main()
