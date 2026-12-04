(function (TI) {
    "use strict";
    const XANAX_LOG = 2290;
    const XANAX_ENERGY = 250;

    function inWindow(rows, since, now) {
        return rows.filter((r) => r.t >= since && r.t <= now);
    }

    function energy(o) {
        const days = (o.now - o.since) / TI.DAY;
        const regen = (o.now - o.since) / o.bar.interval * o.bar.increment;
        let gained = 0;
        for (const r of inWindow(o.gainRows, o.since, o.now)) {
            gained += TI.num(r.d.energy_increased) - TI.num(r.d.energy_decreased);
            if (r.y === XANAX_LOG) gained += XANAX_ENERGY;
        }
        const used = TI.sum(inWindow(o.useRows, o.since, o.now), (r) => TI.num(r.d.energy_used));
        const wasted = Math.max(0, regen + gained - used);
        return { days, regen, gained, used, wasted, perDay: wasted / days, errPerDay: o.bar.maximum / days, usedPerDay: used / days };
    }

    function nerve(o) {
        const days = (o.now - o.since) / TI.DAY;
        const regen = (o.now - o.since) / o.bar.interval * o.bar.increment;
        let gained = 0;
        for (const r of inWindow(o.gainRows, o.since, o.now)) gained += TI.num(r.d.nerve_increased) - TI.num(r.d.nerve_decreased);
        const used = TI.sum(inWindow(o.useRows, o.since, o.now), (r) => (r.d && r.d.crime_action ? TI.num(r.d.nerve) : 0));
        const wasted = Math.max(0, regen + gained - used);
        return { days, regen, gained, used, wasted, perDay: wasted / days, errPerDay: o.bar.maximum / days, usedPerDay: used / days };
    }

    function drugIdle(rows, since, now, cdHours) {
        const cd = cdHours * TI.HOUR;
        const uses = rows.filter((r) => r.t >= since - cd && r.t <= now).map((r) => r.t).sort((a, b) => a - b);
        let idle = 0;
        let prevEnd = since;
        for (const t of uses) {
            if (t > prevEnd) idle += t - Math.max(prevEnd, since);
            prevEnd = Math.max(prevEnd, t + cd);
        }
        if (now > prevEnd) idle += now - Math.max(prevEnd, since);
        const days = (now - since) / TI.DAY;
        const n = uses.filter((t) => t >= since).length;
        return { days, uses: n, perDay: n / days, maxPerDay: 24 / cdHours, idleHours: idle / TI.HOUR, idleHoursPerDay: idle / TI.HOUR / days };
    }

    function boosterHours(effect) {
        const m = /booster cooldown by ([\d.]+) (hour|minute)/i.exec(String(effect || ""));
        if (!m) return 0;
        return Number(m[1]) * (/minute/i.test(m[2]) ? 1 / 60 : 1);
    }

    function boosterIdle(rows, hoursById, since, now, burnHours) {
        const burn = (burnHours || 24) * TI.HOUR;
        const uses = rows.filter((r) => r.t >= since && r.t <= now && r.d && hoursById[r.d.item]).sort((a, b) => a.t - b.t);
        let c = 0;
        let t = since;
        let idle = 0;
        const start = since + burn;
        const add = (to) => {
            const dt = to - t;
            if (dt <= 0) return;
            const from = Math.max(t + c, start);
            if (from < to) idle += to - from;
            c = Math.max(0, c - dt);
            t = to;
        };
        for (const u of uses) {
            add(u.t);
            c += hoursById[u.d.item] * TI.HOUR;
        }
        add(now);
        const days = (now - start) / TI.DAY;
        return { days, uses: uses.length, idleHours: idle / TI.HOUR, idleHoursPerDay: days > 0 ? idle / TI.HOUR / days : 0, simulatedNow: c };
    }

    TI.waste = { energy, nerve, drugIdle, boosterHours, boosterIdle };
})(globalThis.TornInsights);
