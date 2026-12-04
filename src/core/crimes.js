(function (TI) {
    "use strict";
    const SUCCESS = new Set([9010, 9015, 9020, 9027, 9030]);
    const FAIL = new Set([9150, 9154]);
    const CRIME_RULES = [
        [/Shell Game|Find the Lady|Snail Racing|Cornhole|audience|shill/i, "Hustling"],
        [/^shoplifting/i, "Shoplifting"],
        [/^searching/i, "Search for Cash"],
        [/^pickpocketing|^stealing from/i, "Pickpocketing"],
        [/graffiti|^spraying|^painting/i, "Graffiti"],
        [/Certificate|License|Passport|Diploma|Visa|Prescription|Identity|ID Card|Permit|Will\b|Deed|Ticket|Check\b|Cheque/i, "Forgery"],
        [/DVD|bootleg|counterfeit/i, "Bootlegging"],
        [/skimm|card/i, "Card Skimming"],
        [/burgl|break into|breaking into/i, "Burglary"],
        [/dispos|body|corpse/i, "Disposal"],
        [/crack|password|rig\b/i, "Cracking"],
        [/scam/i, "Scamming"],
        [/arson|ignit|accelerant|fire\b/i, "Arson"],
    ];
    const HUSTLE_SETUP = /audience|shill/i;

    function subOf(a) {
        let m;
        if (HUSTLE_SETUP.test(a)) return "Setup (audience, shills)";
        if ((m = /^(?:winning|losing)(?: on)? (.+)$/i.exec(a))) return m[1];
        if ((m = /^introducing (.+)$/i.exec(a))) return m[1];
        if ((m = /^shoplifting from (?:the )?(.+)$/i.exec(a))) return m[1];
        if ((m = /^searching (?:the )?(.+)$/i.exec(a))) return m[1];
        if ((m = /^\S+ (?:an? |the )?(.+)$/i.exec(a))) return m[1];
        return a;
    }

    function crimeOf(a) {
        for (const [re, name] of CRIME_RULES) if (re.test(a)) return name;
        return "Other";
    }

    function itemsValue(map, price) {
        let v = 0;
        for (const [id, q] of Object.entries(map || {})) {
            const n = typeof q === "object" ? TI.sum(Object.values(q), TI.num) : TI.num(q);
            v += n * (price(Number(id)) || 0);
        }
        return v;
    }

    function attempts(rows, price) {
        const out = [];
        const used = [];
        for (const r of [...rows].sort((a, b) => a.t - b.t)) {
            const d = r.d || {};
            if (r.y === 9310) {
                used.push(r);
                continue;
            }
            if (!d.crime_action || d.nerve === undefined) continue;
            const a = String(d.crime_action);
            out.push({
                t: r.t,
                action: a,
                crime: crimeOf(a),
                sub: subOf(a),
                nerve: TI.num(d.nerve),
                ok: SUCCESS.has(r.y),
                fail: FAIL.has(r.y),
                money: TI.num(d.money_gained) - TI.num(d.money_lost),
                items: itemsValue(d.items_gained, price),
                cost: 0,
            });
        }
        for (const u of used) {
            let best = null;
            for (const x of out) {
                if (Math.abs(x.t - u.t) <= 2 && (!best || Math.abs(x.t - u.t) < Math.abs(best.t - u.t))) best = x;
            }
            if (best) best.cost += itemsValue(u.d.items_used, price);
        }
        return out;
    }

    function group(list, keyFn) {
        const m = new Map();
        for (const x of list) {
            const k = keyFn(x);
            const g = m.get(k) || { key: k, crime: x.crime, n: 0, nerve: 0, ok: 0, fail: 0, money: 0, items: 0, cost: 0, first: x.t, last: x.t };
            g.n++;
            g.nerve += x.nerve;
            g.ok += x.ok ? 1 : 0;
            g.fail += x.fail ? 1 : 0;
            g.money += x.money;
            g.items += x.items;
            g.cost += x.cost;
            g.first = Math.min(g.first, x.t);
            g.last = Math.max(g.last, x.t);
            m.set(k, g);
        }
        return [...m.values()].map((g) => ({ ...g, net: g.money + g.items - g.cost, perNerve: g.nerve ? (g.money + g.items - g.cost) / g.nerve : 0, okPct: g.n ? g.ok / g.n : 0 }))
            .sort((a, b) => b.perNerve - a.perNerve);
    }

    function summary(rows, price, since) {
        const list = attempts(rows, price).filter((x) => x.t >= since);
        return {
            bySub: group(list, (x) => x.crime + " | " + x.sub),
            byCrime: group(list, (x) => x.crime),
            total: group(list, () => "All")[0] || null,
            nerve: TI.sum(list, (x) => x.nerve),
        };
    }

    function slugOf(name) {
        return String(name || "").toLowerCase().replace(/ /g, "_");
    }

    function skillEta(levelRows, skills, att, now, growth) {
        const g = growth || 1.02;
        const out = [];
        for (const s of skills) {
            const cur = TI.num(s.level);
            if (cur >= 100) continue;
            const mine = levelRows.filter((r) => r.d && slugOf(r.d.crime) === s.slug).sort((a, b) => a.t - b.t);
            const downs = mine.filter((r) => r.y === 9006);
            const lastDown = downs.length ? downs[downs.length - 1].t : 0;
            const ups = mine.filter((r) => r.y === 9005 && r.t > lastDown);
            const tried = att.filter((x) => slugOf(x.crime) === s.slug);
            const ratios = [];
            for (let i = 1; i < ups.length; i++) {
                const n = TI.sum(tried.filter((x) => x.t > ups[i - 1].t && x.t <= ups[i].t), (x) => x.nerve);
                if (n > 0) ratios.push(n / Math.pow(g, TI.num(ups[i - 1].d.skill_level)));
            }
            const a = TI.median(ratios.slice(-5));
            const nervePerDay = TI.sum(tried.filter((x) => x.t >= now - 7 * TI.DAY), (x) => x.nerve) / 7;
            const row = { slug: s.slug, name: s.name, level: cur, nervePerDay, nervePerLevel: a > 0 ? a * Math.pow(g, Math.floor(cur)) : NaN };
            if (!(a > 0) || !(nervePerDay > 0)) {
                out.push(row);
                continue;
            }
            let need = 0;
            let next = 0;
            let L = cur;
            while (L < 100) {
                const fl = Math.floor(L);
                need += (fl + 1 - L) * a * Math.pow(g, fl);
                L = fl + 1;
                if (!next) next = need;
            }
            out.push({ ...row, nextAt: now + next / nervePerDay * TI.DAY, maxAt: now + need / nervePerDay * TI.DAY, nerveTo100: need });
        }
        return out;
    }

    TI.crimes = { subOf, crimeOf, slugOf, attempts, group, summary, skillEta };
})(globalThis.TornInsights);
