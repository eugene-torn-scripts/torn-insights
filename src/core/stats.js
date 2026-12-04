(function (TI) {
    "use strict";
    const STATS = ["strength", "defense", "speed", "dexterity"];
    const CAP = 5e7;

    function effStat(s) {
        return s <= CAP ? s : (s - CAP) / (8.77635 * Math.log10(s)) + CAP;
    }

    function base(s) {
        return 1.2135 * effStat(s) + 64800;
    }

    function gymTrains(rows) {
        const out = [];
        for (const r of rows) {
            const d = r.d || {};
            const stat = STATS.find((s) => d[s + "_increased"] !== undefined);
            if (!stat || !d.energy_used) continue;
            out.push({ t: r.t, stat, energy: TI.num(d.energy_used), before: TI.num(d[stat + "_before"]), gain: TI.num(d[stat + "_increased"]) });
        }
        return out.sort((a, b) => a.t - b.t);
    }

    function fitK(trains, n) {
        const ks = trains.slice(-(n || 60)).map((x) => x.gain / (x.energy * base(x.before))).filter((k) => isFinite(k) && k > 0);
        return TI.median(ks);
    }

    function energyPerDay(trains, now, days) {
        return TI.sum(trains.filter((x) => x.t >= now - days * TI.DAY && x.t <= now), (x) => x.energy) / days;
    }

    function gainPctPer1k(trains, now, days) {
        const xs = trains.filter((x) => x.t >= now - days * TI.DAY && x.t <= now);
        const e = TI.sum(xs, (x) => x.energy);
        if (!e) return NaN;
        return TI.sum(xs, (x) => x.gain / x.before) / e * 1000 * 100;
    }

    function dailyLog(trains, now, days) {
        const map = new Map();
        for (const x of trains) {
            if (x.t < now - days * TI.DAY) continue;
            const k = TI.ymd(x.t);
            const v = map.get(k) || { day: k, energy: 0, gain: 0, stats: {} };
            v.energy += x.energy;
            v.gain += x.gain;
            v.stats[x.stat] = (v.stats[x.stat] || 0) + x.gain;
            map.set(k, v);
        }
        return [...map.values()].sort((a, b) => (a.day < b.day ? 1 : -1));
    }

    function planStat(plan, ts) {
        let cur = null;
        for (const p of [...plan].sort((a, b) => (a.from < b.from ? -1 : 1))) if (TI.parseYmd(p.from) <= ts) cur = p.stat;
        return cur;
    }

    function project(o) {
        const s = { ...o.stats };
        const pending = (o.targets || []).filter((t) => STATS.includes(t.stat) && s[t.stat] < t.value).map((t) => ({ ...t }));
        const hits = [];
        const monthEnds = [];
        const end = o.now + o.days * TI.DAY;
        let t = o.now;
        let month = TI.ymd(t).slice(0, 7);
        while (t < end) {
            const stat = planStat(o.plan || [], t) || o.fallbackStat;
            if (stat && STATS.includes(stat)) {
                let e = o.ePerDay;
                while (e > 0) {
                    const step = Math.min(e, 250);
                    s[stat] += o.k * step * base(s[stat]);
                    e -= step;
                }
            }
            t += TI.DAY;
            for (let i = pending.length - 1; i >= 0; i--) {
                if (s[pending[i].stat] >= pending[i].value) {
                    hits.push({ ...pending[i], t });
                    pending.splice(i, 1);
                }
            }
            const m = TI.ymd(t).slice(0, 7);
            if (m !== month) {
                monthEnds.push({ month, stats: { ...s }, total: TI.sum(STATS, (x) => s[x]) });
                month = m;
            }
        }
        return { stats: s, hits, monthEnds, missed: pending };
    }

    TI.stats = { STATS, effStat, base, gymTrains, fitK, energyPerDay, gainPctPer1k, dailyLog, planStat, project };
})(globalThis.TornInsights);
