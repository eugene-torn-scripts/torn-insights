(function (TI) {
    "use strict";

    function summary(o) {
        const days = Math.max(1, (o.now - o.since) / TI.DAY);
        const w = (rows) => rows.filter((r) => r.t >= o.since && r.t <= o.now);
        const rows = [];
        if (o.crimes) rows.push({ key: "Crimes", total: o.crimes.net, hours: null, note: Math.round(o.crimes.nerve) + " nerve" });
        const buys = w(o.abroadBuys || []);
        const travelProfit = TI.sum(buys, (r) => TI.num(r.d.quantity) * (o.price(r.d.item) || 0) - TI.num(r.d.cost_total || TI.num(r.d.cost_each) * TI.num(r.d.quantity)));
        const flightHours = TI.sum(w(o.departs || []), (r) => TI.num(r.d.duration)) / TI.HOUR;
        rows.push({ key: "Travel (imports)", total: travelProfit, hours: flightHours, note: buys.length + " buys" });
        rows.push({ key: "Missions", total: TI.sum(w(o.missions || []), (r) => TI.num(r.d.money)), hours: null });
        rows.push({ key: "Mugging", total: TI.sum(w(o.attacks || []), (r) => TI.num(r.d.money_mugged)), hours: null });
        rows.push({ key: "Job pay", total: TI.sum(w(o.jobPay || []), (r) => TI.num(r.d.pay)), hours: null });
        if (o.poker) rows.push({ key: "Poker", total: o.poker.net, hours: o.poker.hours, note: o.poker.hands + " hands" });
        return {
            days,
            rows: rows.map((r) => ({ ...r, perDay: r.total / days, perHour: r.hours ? r.total / r.hours : null })).sort((a, b) => b.perDay - a.perDay),
            total: TI.sum(rows, (r) => r.total),
            totalPerDay: TI.sum(rows, (r) => r.total) / days,
        };
    }

    TI.income = { summary };
})(globalThis.TornInsights);
