#!/usr/bin/env python3
"""Stress and fatigue from heart-rate patterns, following current HRV-monitoring research.

Method (and why):
  1. Nocturnal "core sleep" segment. For each night, the 4-hour window with the
     lowest resting HR is taken as core sleep. Nocturnal HR and lnRMSSD from a
     ~4 h segment early in sleep are highly reliable (ICC .92-.98) and the most
     sensitive to load (Nuuttila et al. 2022, IJSPP; 2024, Sports Med Open).
     Daytime spot values are confounded by posture, activity, caffeine.
  2. Log-transformed HRV (lnRMSSD) and a 7-day rolling average, compared with the
     person's own normal range = baseline mean +/- smallest worthwhile change
     (SWC = 0.5 x SD). Rolling averages beat single days; a 7-day mean falling
     below the range flags maladaptation / accumulated fatigue (Plews et al. 2012,
     Eur J Appl Physiol; Esco et al. 2025, Sensors).
  3. Personal baselines, not population norms (Chalmers et al. 2021; Menaka 2026).
  4. HR x HRV pattern per night:
       HR up   + HRV down -> sympathetic strain (stress / acute fatigue)
       HR down + HRV down -> possible parasympathetic saturation (deep fatigue,
                             seen in overreached athletes) - flagged, not scored
       HR down/flat + HRV up -> recovered
  5. Nocturnal dipping: daytime resting HR vs core-sleep HR. A dip under 10% is
     a non-dipping pattern associated with stress / poor recovery.

Scores are 0-100 with 50 = this person's normal; >=60 elevated, >=75 high.
Not a medical tool. Needs >=3 nights per person for a baseline.

Usage: python3 scripts/stress_fatigue.py [data/sensor-bio.json] [out.csv]
"""
import csv, json, math, statistics as st, sys
from collections import defaultdict
from datetime import datetime, timedelta

SRC = sys.argv[1] if len(sys.argv) > 1 else "data/sensor-bio.json"
OUT = sys.argv[2] if len(sys.argv) > 2 else "data/stress_fatigue_daily.csv"
DAY_SPLIT_UTC = 20          # HR is highest / least sleep-like around 18-23 UTC in this data
CORE_H = 4                  # core-sleep window length (hours)
MIN_CORE_SAMPLES = 24       # of 48 possible 5-min samples
SLEEP_TARGET = 7.5
NON_DIP = 0.10


def ts(s):
    return datetime.fromisoformat(s.replace("Z", "+00:00"))


def night_key(t):
    """Night belongs to the date you wake up on: [DAY_SPLIT_UTC prev day, DAY_SPLIT_UTC)."""
    return (t + timedelta(hours=24 - DAY_SPLIT_UTC)).date().isoformat()


def core_window(samples):
    """samples: sorted [(t, hr, hrv)]. Return samples in the lowest-mean-HR 4 h window."""
    best, best_hr, j = None, 1e9, 0
    for i in range(len(samples)):
        while samples[j][0] < samples[i][0] - timedelta(hours=CORE_H):
            j += 1
        win = samples[j:i + 1]
        if len(win) >= MIN_CORE_SAMPLES:
            m = st.mean(s[1] for s in win)
            if m < best_hr:
                best_hr, best = m, win
    return best


def clip(x, lo=-3.0, hi=3.0):
    return max(lo, min(hi, x))


def score(z):
    return round(max(0.0, min(100.0, 50 + 15 * z)), 1)


def label(s):
    return "low" if s < 40 else "normal" if s < 60 else "elevated" if s < 75 else "high"


def pearson(a, b):
    if len(a) < 3:
        return float("nan")
    ma, mb = st.mean(a), st.mean(b)
    num = sum((x - ma) * (y - mb) for x, y in zip(a, b))
    den = math.sqrt(sum((x - ma) ** 2 for x in a) * sum((y - mb) ** 2 for y in b))
    return num / den if den else float("nan")


def nights_for(p):
    rest = defaultdict(list)
    load = defaultdict(float)
    summ = {}
    for r in p["readings"]:
        kind = r["eventId"].split(":")[0]
        if kind == "day":
            summ[r["eventId"][4:]] = r
        elif r.get("heartRate") is None:
            continue
        elif kind == "bio":
            t = ts(r["recordedAt"])
            rest[night_key(t)].append((t, r["heartRate"], r.get("hrv")))
        elif kind == "wbio":
            # workout load ~ sum of HR over samples (TRIMP-like, relative units)
            load[night_key(ts(r["recordedAt"]))] += r["heartRate"] / 100

    nights = {}
    for k, s in rest.items():
        s.sort()
        core = core_window(s)
        if not core:
            continue
        t0, t1 = core[0][0], core[-1][0]
        hrv = [x[2] for x in core if x[2]]
        day = [x[1] for x in s if x[0] < t0 - timedelta(hours=2) or x[0] > t1 + timedelta(hours=4)]
        n_hr = st.mean(x[1] for x in core)
        d_hr = st.median(day) if len(day) >= 12 else None
        sm = summ.get(k, {})
        nights[k] = {
            "core_start": t0.strftime("%H:%M"),
            "n_hr": n_hr,
            "ln_rmssd": st.mean(math.log(v) for v in hrv) if len(hrv) >= 6 else None,
            "day_hr": d_hr,
            "dip": (d_hr - n_hr) / d_hr if d_hr else None,
            "sleep": sm.get("sleepHours"),
            "device_fatigue": sm.get("fatigue"),
        }
    # previous day's workout load attaches to the following night
    for k in nights:
        nights[k]["load"] = load.get(k, 0.0)
    return nights


def analyse(p):
    nights = nights_for(p)
    keys = sorted(nights)
    if len(keys) < 3:
        return []
    hr = [nights[k]["n_hr"] for k in keys]
    ln = [nights[k]["ln_rmssd"] for k in keys if nights[k]["ln_rmssd"] is not None]
    loads = [nights[k]["load"] for k in keys if nights[k]["load"] > 0]
    hr_m, hr_sd = st.mean(hr), (st.pstdev(hr) or 1.0)
    ln_m = st.mean(ln) if ln else None
    ln_sd = (st.pstdev(ln) or 0.05) if ln else None
    swc_ln = 0.5 * ln_sd if ln else None
    swc_hr = 0.5 * hr_sd

    out = []
    for i, k in enumerate(keys):
        n = nights[k]
        z_hr = clip((n["n_hr"] - hr_m) / hr_sd)
        z_ln = clip((n["ln_rmssd"] - ln_m) / ln_sd) if n["ln_rmssd"] is not None and ln else 0.0
        win = [nights[x]["ln_rmssd"] for x in keys[max(0, i - 6):i + 1] if nights[x]["ln_rmssd"] is not None]
        roll7 = st.mean(win) if win else None
        cv7 = (st.pstdev(win) / st.mean(win) * 100) if len(win) >= 3 else None
        z_roll = clip((roll7 - ln_m) / ln_sd) if roll7 is not None and ln else 0.0
        below_swc = roll7 is not None and ln and roll7 < ln_m - swc_ln

        hr_up, hr_dn = n["n_hr"] > hr_m + swc_hr, n["n_hr"] < hr_m - swc_hr
        hv_dn = ln and n["ln_rmssd"] is not None and n["ln_rmssd"] < ln_m - swc_ln
        hv_up = ln and n["ln_rmssd"] is not None and n["ln_rmssd"] > ln_m + swc_ln
        if hr_up and hv_dn:
            pattern = "sympathetic strain"
        elif hr_dn and hv_dn:
            pattern = "low HR + low HRV (possible saturation)"
        elif hv_dn or hr_up:
            pattern = "mild strain"
        elif hv_up and not hr_up:
            pattern = "recovered"
        else:
            pattern = "normal"
        non_dip = n["dip"] is not None and n["dip"] < NON_DIP

        # Stress: acute autonomic shift tonight + non-dipping
        stress = score(0.45 * z_hr - 0.45 * z_ln + (0.6 if non_dip else 0.0))
        # Fatigue: accumulated HRV suppression (7-day), tonight's HR, sleep debt, prior load
        sleep_def = clip((SLEEP_TARGET - n["sleep"]) / 1.5, -1.5, 3.0) if n["sleep"] is not None else 0.0
        z_load = clip((n["load"] - st.median(loads)) / (st.pstdev(loads) or 1)) if n["load"] and len(loads) >= 3 else 0.0
        fatigue = score(-0.40 * z_roll + 0.20 * z_hr + 0.25 * sleep_def + 0.15 * max(z_load, 0))

        out.append({
            "person": p["name"], "night_of": k, "core_sleep_start_utc": n["core_start"],
            "sleep_hr": round(n["n_hr"], 1),
            "sleep_rmssd": round(math.exp(n["ln_rmssd"]), 1) if n["ln_rmssd"] is not None else "",
            "lnrmssd_7d": round(roll7, 3) if roll7 is not None else "",
            "lnrmssd_cv7_pct": round(cv7, 1) if cv7 is not None else "",
            "below_normal_range": bool(below_swc),
            "day_hr": round(n["day_hr"], 1) if n["day_hr"] else "",
            "dip_pct": round(n["dip"] * 100, 1) if n["dip"] is not None else "",
            "non_dipping": non_dip,
            "pattern": pattern,
            "sleep_h": n["sleep"] if n["sleep"] is not None else "",
            "stress": stress, "stress_level": label(stress),
            "fatigue": fatigue, "fatigue_level": label(fatigue),
            "device_fatigue": n["device_fatigue"] if n["device_fatigue"] is not None else "",
        })
    return out


def main():
    data = json.load(open(SRC))
    rows, skipped = [], []
    for p in data["profiles"]:
        r = analyse(p)
        (rows.extend(r) if r else skipped.append(p["name"]))
    with open(OUT, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader(); w.writerows(rows)

    people = defaultdict(list)
    for r in rows:
        people[r["person"]].append(r)
    summ = []
    for name, rs in people.items():
        last = rs[-1]; wk = rs[-7:]
        summ.append((name, len(rs), last["night_of"], last["stress"], round(st.mean(x["stress"] for x in wk), 1),
                     last["fatigue"], round(st.mean(x["fatigue"] for x in wk), 1),
                     sum(x["pattern"] == "sympathetic strain" for x in rs),
                     sum(x["non_dipping"] for x in rs), "Y" if last["below_normal_range"] else "",
                     last["pattern"]))
    summ.sort(key=lambda s: -(s[4] + s[6]))
    hdr = f"{'person':<16}{'nts':>4} {'last':<11}{'str':>6}{'7d':>6}{'fat':>6}{'7d':>6}{'strain':>7}{'nondip':>7}{'lowHRV7':>8}  last pattern"
    print(hdr); print("-" * (len(hdr) + 22))
    for s in summ:
        print(f"{s[0][:15]:<16}{s[1]:>4} {s[2]:<11}{s[3]:>6}{s[4]:>6}{s[5]:>6}{s[6]:>6}{s[7]:>7}{s[8]:>7}{s[9]:>8}  {s[10]}")

    dips = [r["dip_pct"] for r in rows if r["dip_pct"] != ""]
    pats = defaultdict(int)
    for r in rows:
        pats[r["pattern"]] += 1
    dev = [(r["device_fatigue"], r["fatigue"]) for r in rows if r["device_fatigue"] != ""]
    print(f"\nnights analysed: {len(rows)}   skipped (<3 nights): {', '.join(skipped)}")
    print(f"median nocturnal dip: {st.median(dips):.1f}%   non-dipping nights (<10%): {sum(d < 10 for d in dips)}/{len(dips)}")
    print("patterns:", dict(sorted(pats.items(), key=lambda x: -x[1])))
    if dev:
        print(f"fatigue vs device fatigue: r = {pearson(*zip(*dev)):.2f} (n={len(dev)})")
    print(f"written: {OUT}")


if __name__ == "__main__":
    main()
