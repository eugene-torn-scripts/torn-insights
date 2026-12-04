(function (G) {
    "use strict";
    const TI = G.TornInsights = G.TornInsights || {};
    TI.DAY = 86400;
    TI.HOUR = 3600;
    TI.median = (a) => {
        if (!a.length) return NaN;
        const s = [...a].sort((x, y) => x - y);
        const m = s.length >> 1;
        return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2;
    };
    TI.sum = (a, f) => a.reduce((s, x) => s + (f ? f(x) : x), 0);
    TI.ymd = (ts) => new Date(ts * 1000).toISOString().slice(0, 10);
    TI.parseYmd = (s) => Math.floor(Date.parse(String(s) + "T00:00:00Z") / 1000);
    TI.num = (v) => (typeof v === "number" ? v : Number(String(v == null ? "" : v).replace(/,/g, "")) || 0);
    TI.triple = (s) => String(s || "").split(",").map((x) => TI.num(x));
    TI.get = (obj, path) => path.split(".").reduce((o, k) => (o == null ? undefined : o[k]), obj);
})(globalThis);
