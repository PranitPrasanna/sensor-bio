#!/usr/bin/env python3
"""Stress and fatigue scores per person per day from sensor-bio.json.

Stress (0-100, 50 = personal normal): resting heart rate above the person's own
baseline + HRV (ln) below baseline, each as a robust z-score (median/MAD).

Fatigue (0-100, 50 = personal normal): sleep deficit vs 7.5 h, HRV suppression,
resting-HR elevation, and the previous day's workout load vs the person's usual.
The device's own daily `fatigue` value is used only to check the derived score.

Usage: python3 scripts/stress_fatigue.py [path/to/sensor-bio.json] [out.csv]
Days are UTC calendar days.
"""
import csv, json, math, statistics as st, sys
from collections import defaultdict
from datetime import date, timedelta

SRC = sys.argv[1] if len(sys.argv) > 1 else "data/sensor-bio.json"
OUT = sys.argv[2] if len(sys.argv) > 2 else "data/stress_fatigue_daily.csv"
SLEEP_TARGET = 7.5


def rz(x, values):
    """Robust z-score of x against the person's own values (median / scaled MAD)."""
    if x is None or len(values) < 3:
        return 0.0
    med = st.median(values)
    mad = st.median(abs(v - med) for v in values) * 1.4826
    sd = mad or (st.pstdev(values) or 1.0)
    return max(-3.0, min(3.0, (x - med) / sd))


def score(z):  # z-ish composite -> 0-100 with 50 = personal normal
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


def days_for(profile):
    by = defaultdict(lambda: {"hr": [], "hrv": [], "w_hr": [], "summary": None})
    for r in profile["readings"]:
        d = r["recordedAt"][:10]
        kind = r["eventId"].split(":")[0]
        if kind == "day":
            by[d]["summary"] = r
        elif kind == "bio":  # resting 5-min samples
            if r.get("heartRate") is not None:
                by[d]["hr"].append(r["heartRate"])
            if r.get("hrv"):
                by[d]["hrv"].append(r["hrv"])
        elif kind == "wbio" and r.get("heartRate") is not None:  # workout samples
            by[d]["w_hr"].append(r["heartRate"])
    out = {}
    for d, v in by.items():
        s = v["summary"] or {}
        hr = st.median(v["hr"]) if v["hr"] else s.get("heartRate")
        hrv = st.median(v["hrv"]) if v["hrv"] else s.get("hrv")
        out[d] = {
            "rest_hr": hr,
            "ln_hrv": math.log(hrv) if hrv else None,
            "hrv": hrv,
            "sleep": s.get("sleepHours"),
            "steps": s.get("steps"),
            "device_fatigue": s.get("fatigue"),
            # workout load ~ samples x mean workout HR (relative units)
            "load": len(v["w_hr"]) * st.mean(v["w_hr"]) / 100 if v["w_hr"] else 0.0,
        }
    return out


def main():
    data = json.load(open(SRC))
    rows, summary = [], []
    all_dev, all_der = [], []
    for p in data["profiles"]:
        days = days_for(p)
        if not days:
            continue
        hrs = [v["rest_hr"] for v in days.values() if v["rest_hr"] is not None]
        lnh = [v["ln_hrv"] for v in days.values() if v["ln_hrv"] is not None]
        loads = [v["load"] for v in days.values() if v["load"] > 0]
        for d in sorted(days):
            v = days[d]
            z_hr = rz(v["rest_hr"], hrs)
            z_hrv = -rz(v["ln_hrv"], lnh)  # lower HRV -> more stress
            stress = score(0.5 * z_hr + 0.5 * z_hrv)

            prev = days.get((date.fromisoformat(d) - timedelta(days=1)).isoformat())
            z_load = rz(prev["load"], loads) if prev and prev["load"] > 0 and loads else 0.0
            sleep_def = (SLEEP_TARGET - v["sleep"]) / 1.5 if v["sleep"] is not None else 0.0
            sleep_def = max(-1.5, min(3.0, sleep_def))
            fatigue = score(0.35 * sleep_def + 0.30 * z_hrv + 0.20 * z_hr + 0.15 * max(z_load, 0))

            if v["device_fatigue"] is not None:
                all_dev.append(v["device_fatigue"]); all_der.append(fatigue)
            rows.append({
                "person": p["name"], "date": d,
                "rest_hr": round(v["rest_hr"], 1) if v["rest_hr"] else "",
                "hrv": round(v["hrv"], 1) if v["hrv"] else "",
                "sleep_h": v["sleep"] if v["sleep"] is not None else "",
                "workout_load": round(v["load"], 1),
                "stress": stress, "stress_level": label(stress),
                "fatigue": fatigue, "fatigue_level": label(fatigue),
                "device_fatigue": v["device_fatigue"] if v["device_fatigue"] is not None else "",
            })
        mine = [r for r in rows if r["person"] == p["name"]]
        last7 = mine[-7:]
        summary.append({
            "person": p["name"], "days": len(mine), "latest": mine[-1]["date"],
            "stress_now": mine[-1]["stress"], "stress_7d": round(st.mean(r["stress"] for r in last7), 1),
            "fatigue_now": mine[-1]["fatigue"], "fatigue_7d": round(st.mean(r["fatigue"] for r in last7), 1),
            "high_stress_days": sum(r["stress"] >= 75 for r in mine),
            "high_fatigue_days": sum(r["fatigue"] >= 75 for r in mine),
        })

    with open(OUT, "w", newline="") as f:
        w = csv.DictWriter(f, fieldnames=list(rows[0]))
        w.writeheader(); w.writerows(rows)

    summary.sort(key=lambda s: -(s["stress_7d"] + s["fatigue_7d"]))
    hdr = f"{'person':<18}{'days':>5}  {'latest':<11}{'stress':>7}{'7d':>6}{'fatigue':>9}{'7d':>6}{'hiS':>5}{'hiF':>5}"
    print(hdr); print("-" * len(hdr))
    for s in summary:
        print(f"{s['person'][:17]:<18}{s['days']:>5}  {s['latest']:<11}{s['stress_now']:>7}{s['stress_7d']:>6}"
              f"{s['fatigue_now']:>9}{s['fatigue_7d']:>6}{s['high_stress_days']:>5}{s['high_fatigue_days']:>5}")
    print(f"\nperson-days: {len(rows)}   written: {OUT}")
    print(f"derived vs device fatigue: r = {pearson(all_dev, all_der):.2f} (n={len(all_dev)})")


if __name__ == "__main__":
    main()
