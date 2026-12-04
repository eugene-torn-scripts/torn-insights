(function (TI) {
    "use strict";
    const COUNTRIES = [
        { code: "mex", id: 2, name: "Mexico", min: 25 },
        { code: "cay", id: 3, name: "Cayman Islands", min: 33 },
        { code: "can", id: 4, name: "Canada", min: 39 },
        { code: "haw", id: 5, name: "Hawaii", min: 127 },
        { code: "uni", id: 6, name: "United Kingdom", min: 151 },
        { code: "arg", id: 7, name: "Argentina", min: 158 },
        { code: "swi", id: 8, name: "Switzerland", min: 166 },
        { code: "jap", id: 9, name: "Japan", min: 213 },
        { code: "chi", id: 10, name: "China", min: 229 },
        { code: "uae", id: 11, name: "UAE", min: 257 },
        { code: "sou", id: 12, name: "South Africa", min: 281 },
    ];
    const METHODS = [1, 0.7, 0.5, 0.3];

    function methodFromDepart(row) {
        if (!row || !row.d) return 0.7;
        const c = COUNTRIES.find((x) => x.id === row.d.destination) || COUNTRIES.find((x) => x.id === row.d.origin);
        if (!c) return 0.7;
        const ratio = TI.num(row.d.duration) / (c.min * 60);
        return METHODS.reduce((a, b) => (Math.abs(b - ratio) < Math.abs(a - ratio) ? b : a));
    }

    function roundTripHours(c, mult) {
        return 2 * c.min * mult / 60;
    }

    function fillCost(listings, units, maxPrice) {
        let n = 0;
        let cost = 0;
        for (const l of [...listings].sort((a, b) => a.price - b.price)) {
            if (l.price >= maxPrice) break;
            const take = Math.min(l.amount, units - n);
            n += take;
            cost += take * l.price;
            if (n >= units) break;
        }
        return { n, cost };
    }

    function exportOptions(items, country, o) {
        const out = [];
        for (const it of items) {
            const v = it.value || {};
            const shop = (v.shops || []).find((s) => s.country === country.name && s.sell_price > 0);
            if (!shop) continue;
            const torn = (v.shops || []).filter((s) => s.country === "Torn" && s.buy_price > 0).map((s) => s.buy_price);
            const shopCost = torn.length ? Math.min(...torn) : Infinity;
            const cap = Math.min(o.capacity, o.perItemMax || 100);
            const listings = o.listings && o.listings[it.id];
            let units = 0;
            let cost = 0;
            if (shopCost < shop.sell_price) {
                units = cap;
                cost = cap * shopCost;
            } else if (listings) {
                const f = fillCost(listings, cap, shop.sell_price);
                units = f.n;
                cost = f.cost;
            } else if (v.market_price && v.market_price < shop.sell_price) {
                units = cap;
                cost = cap * v.market_price;
            }
            if (!units) continue;
            out.push({ id: it.id, name: it.name, shop: shop.shop, sell: shop.sell_price, units, cost, profit: units * shop.sell_price - cost, checked: !!listings || shopCost < shop.sell_price });
        }
        return out.sort((a, b) => b.profit - a.profit);
    }

    function importOptions(stock, country, o) {
        const out = [];
        for (const s of stock.filter((x) => x.c === country.code)) {
            if (!(s.q > 0) && !(s.inPct >= 0.02)) continue;
            const home = (o.homePrice || o.price)(s.id);
            if (!home) continue;
            const unit = home * (1 - (o.feePct || 0) / 100) - s.p;
            if (unit <= 0) continue;
            const units = s.restockSize > 0 ? Math.min(o.capacity, s.restockSize, Math.max(s.restockSize, s.q || 0)) : o.capacity;
            out.push({ id: s.id, name: s.n, buy: s.p, home, unit, units, profit: unit * units, q: s.q, inPct: s.inPct, waitRandomMin: s.waitMean, restocksPerDay: s.restocksPerDay, nextRestock: s.nextRestock, restockSize: s.restockSize, expensive: s.p >= 1000000 });
        }
        return out.sort((a, b) => b.profit - a.profit);
    }

    function importCandidates(stock, price, maxHours, mult, perCountry) {
        const ids = [];
        for (const c of COUNTRIES) {
            if (roundTripHours(c, mult) > maxHours) continue;
            importOptions(stock, c, { price, capacity: 1 }).slice(0, perCountry || 2).forEach((x) => { if (!ids.includes(x.id)) ids.push(x.id); });
        }
        return ids;
    }

    function routes(o) {
        const out = [];
        for (const c of COUNTRIES) {
            const rt = roundTripHours(c, o.mult);
            const exp = exportOptions(o.items, c, o)[0] || null;
            const imps = importOptions(o.stock, c, o);
            const imp = imps[0] || null;
            const profit = (exp ? exp.profit : 0) + (imp ? imp.profit : 0);
            const waitRandom = imp && isFinite(imp.waitRandomMin) ? imp.waitRandomMin / 60 : 0;
            const waitTimed = imp ? (o.earlyMin || 15) / 60 : 0;
            out.push({
                country: c,
                hours: rt,
                fits: rt <= (o.maxHours || 5),
                exp,
                imp,
                imports: imps.slice(0, 3),
                profit,
                perHourTimed: profit / (rt + waitTimed),
                perHourRandom: profit / (rt + waitRandom),
            });
        }
        return out.sort((a, b) => (b.fits - a.fits) || (b.perHourTimed - a.perHourTimed));
    }

    function exportCandidates(items, maxCount) {
        const out = [];
        for (const it of items) {
            const v = it.value || {};
            if (!v.market_price) continue;
            for (const s of v.shops || []) {
                if (s.country === "Torn" || !(s.sell_price > 0)) continue;
                if (s.sell_price > v.market_price * 0.9) out.push({ id: it.id, margin: s.sell_price - v.market_price });
            }
        }
        const seen = new Set();
        return out.sort((a, b) => b.margin - a.margin).filter((x) => !seen.has(x.id) && seen.add(x.id)).slice(0, maxCount || 25).map((x) => x.id);
    }

    TI.travel = { COUNTRIES, methodFromDepart, roundTripHours, fillCost, exportOptions, importOptions, importCandidates, routes, exportCandidates };
})(globalThis.TornInsights);
