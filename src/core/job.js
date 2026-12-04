(function (TI) {
    "use strict";

    function summary(trainRows, payRows, since, now) {
        const days = Math.max(1, (now - since) / TI.DAY);
        const trains = trainRows.filter((r) => r.t >= since);
        const pays = payRows.filter((r) => r.t >= since);
        const tStats = [0, 0, 0];
        for (const r of trains) TI.triple(r.d.working_stats_received).forEach((v, i) => { tStats[i] += v; });
        const pStats = [0, 0, 0];
        let jp = 0;
        let money = 0;
        for (const r of pays) {
            TI.triple(r.d.working_stats_received).forEach((v, i) => { pStats[i] += v; });
            jp += TI.num(r.d.job_points);
            money += TI.num(r.d.pay);
        }
        const perDay = new Map();
        for (const r of trains) {
            const k = TI.ymd(r.t);
            perDay.set(k, (perDay.get(k) || 0) + 1);
        }
        const hist = { 0: 0, 1: 0, 2: 0 };
        const fullDays = Math.floor(days);
        for (let i = 0; i < fullDays; i++) {
            const k = TI.ymd(now - (i + 1) * TI.DAY);
            const c = perDay.get(k) || 0;
            hist[Math.min(c, 2)]++;
        }
        const lastPay = pays.length ? pays.reduce((a, b) => (a.t > b.t ? a : b)) : null;
        return {
            days,
            trains: trains.length,
            trainsPerDay: trains.length / days,
            trainStats: tStats,
            payStats: pStats,
            statsPerDay: (TI.sum(tStats) + TI.sum(pStats)) / days,
            trainStatsPerDay: TI.sum(tStats) / days,
            payStatsPerDay: TI.sum(pStats) / days,
            jp,
            jpPerDay: jp / days,
            money,
            moneyPerDay: money / days,
            hist,
            lastPay: lastPay && lastPay.d,
        };
    }

    TI.job = { summary };
})(globalThis.TornInsights);
