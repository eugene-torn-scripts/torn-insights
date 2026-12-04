(function (TI) {
    "use strict";

    function myRaces(races, me) {
        const out = [];
        for (const r of races) {
            if (r.status && r.status !== "finished") continue;
            const res = (r.results || []).find((x) => x.driver_id === me);
            if (!res) continue;
            out.push({ id: r.id, t: (r.schedule && r.schedule.start) || 0, car: res.car_id, model: res.car_item_name, pos: res.position, field: (r.results || []).length, crashed: !!res.has_crashed, track: r.track_id });
        }
        return out.sort((a, b) => a.t - b.t);
    }

    function cars(enlisted, mine, now, recentN) {
        const n = recentN || 100;
        return enlisted.filter((c) => !c.is_removed).map((c) => {
            const rs = mine.filter((r) => r.car === c.id);
            const recent = rs.slice(-n);
            const wins = recent.filter((r) => r.pos === 1).length;
            const last30 = rs.filter((r) => r.t >= now - 30 * TI.DAY).length;
            return {
                id: c.id,
                name: c.name || c.car_item_name,
                model: c.car_item_name,
                cls: c.class,
                entered: c.races_entered,
                won: c.races_won,
                lifePct: c.races_entered ? c.races_won / c.races_entered : 0,
                recentN: recent.length,
                recentPct: recent.length ? wins / recent.length : NaN,
                avgField: recent.length ? TI.sum(recent, (r) => r.field) / recent.length : NaN,
                perDay30: last30 / 30,
            };
        }).sort((a, b) => b.won - a.won);
    }

    function redline(carList, mine, now, target) {
        const tgt = target || 250;
        const best = carList[0];
        if (!best) return null;
        const rate = best.recentN >= 30 ? best.recentPct : best.lifePct;
        const allPerDay = mine.filter((r) => r.t >= now - 30 * TI.DAY).length / 30;
        const need = Math.max(0, tgt - best.won);
        const races = rate > 0 ? need / rate : Infinity;
        return {
            car: best,
            rate,
            need,
            races,
            daysMix: best.perDay30 > 0 ? races / best.perDay30 : Infinity,
            daysOnly: allPerDay > 0 ? races / allPerDay : Infinity,
            allPerDay,
        };
    }

    TI.racing = { myRaces, cars, redline };
})(globalThis.TornInsights);
