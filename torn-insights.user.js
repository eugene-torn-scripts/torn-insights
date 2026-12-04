// ==UserScript==
// @name         Torn Insights
// @namespace    https://github.com/eugene-torn-scripts/torn-insights
// @version      0.1.1
// @description  Your own Torn numbers in one panel: battle stat projection, $ per nerve for every crime, travel export and import routes per hour, racing wins per car, job trainings, award ETAs, wasted energy, nerve and cooldowns, income per activity, poker trend. Desktop + Torn PDA.
// @author       lannav
// @match        https://www.torn.com/*
// @run-at       document-end
// @grant        GM_xmlhttpRequest
// @grant        unsafeWindow
// @connect      api.torn.com
// @connect      droqs-proxy.duckdns.org
// @license      GPL-3.0-or-later
// @homepageURL  https://github.com/eugene-torn-scripts/torn-insights
// @downloadURL  https://raw.githubusercontent.com/eugene-torn-scripts/torn-insights/main/torn-insights.user.js
// @updateURL    https://raw.githubusercontent.com/eugene-torn-scripts/torn-insights/main/torn-insights.user.js
// ==/UserScript==


/*
 * Torn Insights
 * Copyright (C) 2026 lannav
 *
 * This program is free software: you can redistribute it and/or modify
 * it under the terms of the GNU General Public License as published by
 * the Free Software Foundation, either version 3 of the License, or
 * (at your option) any later version.
 *
 * This program is distributed in the hope that it will be useful,
 * but WITHOUT ANY WARRANTY; without even the implied warranty of
 * MERCHANTABILITY or FITNESS FOR A PARTICULAR PURPOSE. See the
 * GNU General Public License for more details: https://www.gnu.org/licenses/gpl-3.0.html
 *
 * Source: https://github.com/eugene-torn-scripts/torn-insights
 */

/* eslint-disable no-undef */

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

(function (TI) {
    "use strict";
    const DRUGS = { cannabis: "cantaken", ecstasy: "exttaken", ketamine: "kettaken", lsd: "lsdtaken", opium: "opitaken", pcp: "pcptaken", shrooms: "shrtaken", speed: "spetaken", vicodin: "victaken", xanax: "xantaken" };
    const TRAVEL = { argentina: "argtravel", mexico: "mextravel", "united arab emirates": "uaetravel", uae: "uaetravel", hawaii: "hawtravel", japan: "japtravel", "united kingdom": "uktravel", uk: "uktravel", "south africa": "satravel", switzerland: "switravel", china: "chitravel", canada: "cantravel", "cayman islands": "caytravel" };
    const FINISH = { "heavy artillery": "heavyhits", "machine guns": "machinehits", rifles: "riflehits", "sub machine guns": "smghits", smgs: "smghits", "sub-machine guns": "smghits", shotguns: "shotgunhits", pistols: "pistolhits", temporary: "temphits", piercing: "piercinghits", slashing: "slashinghits", clubbing: "clubbinghits", mechanical: "mechanicalhits", "hand to hand": "h2hhits", unarmed: "h2hhits" };
    const OFFENSES = { vandalism: "vandalism", theft: "theft", counterfeiting: "counterfeiting", fraud: "fraud", "illicit service": "illicitservices", "illicit services": "illicitservices", cybercrime: "cybercrime", extortion: "extortion", "illegal production": "illegalproduction" };
    const AMMO = { "hollow point": "hollowammoused", tracer: "tracerammoused", piercing: "piercingammoused", incendiary: "incendiaryammoused" };

    const one = (name) => ({ stats: [name], val: (s) => s[name] });
    const RULES = [
        [/^Achieve ([\d,]+) attacks and [\d,]+ defends$/i, () => ({ stats: ["attackswon", "attackslost", "attacksdraw", "defendswon", "defendslost", "defendsstalemated"], val: (s) => Math.min(s.attackswon + s.attackslost + s.attacksdraw, s.defendswon + s.defendslost + s.defendsstalemated) })],
        [/^Win ([\d,]+) attacks$/i, () => one("attackswon")],
        [/^(?:Win ([\d,]+) defends|Successfully defend against ([\d,]+) attacks)$/i, () => one("defendswon")],
        [/^Defeat ([\d,]+) people while abroad$/i, () => one("attackswonabroad")],
        [/^Win ([\d,]+) unarmored fights$/i, () => one("unarmoredwon")],
        [/^Stalemate ([\d,]+) times$/i, () => one("attacksdraw")],
        [/kill streak of ([\d,]+)$/i, () => one("bestkillstreak")],
        [/^Deal ([\d,]+) critical hits/i, () => one("attackcriticalhits")],
        [/^Deal over ([\d,]+) total damage/i, () => one("attackdamage")],
        [/^Fire ([\d,]+) rounds$/i, () => one("roundsfired")],
        [/^Use ([\d,]+) rounds of special ammunition$/i, () => one("specialammoused")],
        [/^Use ([\d,]+) (Hollow Point|Tracer|Piercing|Incendiary) rounds$/i, (m) => one(AMMO[m[2].toLowerCase()])],
        [/^Earn ([\d,]+) respect for your faction$/i, () => one("respectforfaction")],
        [/^Successfully escape from ([\d,]+) foes$/i, () => one("yourunaway")],
        [/^Have ([\d,]+) enemies escape from you/i, () => one("theyrunaway")],
        [/^Collect ([\d,]+) bounties$/i, () => one("bountiescollected")],
        [/^Earn \$([\d,]+) from bounty hunting$/i, () => one("totalbountyreward")],
        [/^Achieve ([\d,]+) finishing hits with (.+?)(?: weapons)?$/i, (m) => FINISH[m[2].toLowerCase()] && one(FINISH[m[2].toLowerCase()])],
        [/^Use ([\d,]+) (\w+)$/i, (m) => DRUGS[m[2].toLowerCase()] && one(DRUGS[m[2].toLowerCase()])],
        [/^Use ([\d,]+) medical items$/i, () => one("medicalitemsused")],
        [/^Revive ([\d,]+) people$/i, () => one("revives")],
        [/^Bust ([\d,]+) people/i, () => one("peoplebusted")],
        [/^Make ([\d,]+) bails/i, () => one("peoplebought")],
        [/^Go to jail ([\d,]+) times$/i, () => one("jailed")],
        [/^Travel to (?:the )?(.+?) ([\d,]+) times$/i, (m) => TRAVEL[m[1].toLowerCase()] && one(TRAVEL[m[1].toLowerCase()]), 2],
        [/^Travel (?:abroad )?([\d,]+) times$/i, () => one("traveltimes")],
        [/^Import ([\d,]+) items from abroad$/i, () => one("itemsboughtabroad")],
        [/^Spend ([\d,]+) days in the air$/i, () => ({ stats: ["timespenttraveling"], val: (s) => s.timespenttraveling / TI.DAY })],
        [/^Achieve ([\d,]+) skill in hunting$/i, () => one("huntingskill")],
        [/^Refill your energy bar ([\d,]+) times$/i, () => one("refills")],
        [/^Refill your nerve bar ([\d,]+) times$/i, () => one("nerverefills")],
        [/^Refill your casino tokens ([\d,]+) times$/i, () => one("tokenrefills")],
        [/^Drink ([\d,]+) cans of energy drink$/i, () => one("energydrinkused")],
        [/^Read ([\d,]+) books$/i, () => one("booksread")],
        [/^Find ([\d,]+) items in the dump$/i, () => one("dumpfinds")],
        [/^Find ([\d,]+) items in the city$/i, () => one("cityfinds")],
        [/^Use ([\d,]+) job points$/i, () => one("jobpointsused")],
        [/^Receive ([\d,]+) stock payouts$/i, () => one("stockpayouts")],
        [/^Earn ([\d,]+) racing points$/i, () => one("racingpointsearned")],
        [/^Win ([\d,]+) races with a single car$/i, () => ({ stats: [], val: (s, ctx) => ctx.maxCarWins, pace: (ctx) => ctx.maxCarWinsPerDay })],
        [/^Win ([\d,]+) races$/i, () => one("raceswon")],
        [/^Earn ([\d,]+) mission credits$/i, () => one("missioncreditsearned")],
        [/^Complete ([\d,]+) contracts$/i, () => one("contractscompleted")],
        [/^Participate in ([\d,]+) organized crimes$/i, () => one("organizedcrimes")],
        [/^Commit ([\d,]+) (.+?) offenses$/i, (m) => OFFENSES[m[2].toLowerCase()] && one(OFFENSES[m[2].toLowerCase()])],
        [/^Gain ([\d,]+) (strength|defense|speed|dexterity)$/i, (m) => one(m[2].toLowerCase())],
        [/^Attain ([\d,]+) total stats$/i, () => one("totalstats")],
        [/^Be a donator for ([\d,]+) days$/i, () => one("daysbeendonator")],
        [/^Have a recorded networth value of \$([\d,]+)/i, () => one("networth")],
    ];

    function match(desc) {
        const d = String(desc || "").trim();
        for (const [re, make, group] of RULES) {
            const m = re.exec(d);
            if (!m) continue;
            const r = make(m);
            if (!r) continue;
            const raw = m[group || 1] !== undefined ? m[group || 1] : m[2];
            return { ...r, target: TI.num(raw) };
        }
        return null;
    }

    function candidates(honors, medals, myHonors, myMedals) {
        const hs = new Set(myHonors);
        const ms = new Set(myMedals);
        const out = [];
        for (const h of honors) {
            if (hs.has(h.id) || h.crimes_version === "v1") continue;
            const r = match(h.description);
            if (r) out.push({ kind: "honor", id: h.id, name: h.name, desc: h.description, rule: r });
        }
        for (const x of medals) {
            if (ms.has(x.id)) continue;
            const r = match(x.description);
            if (r) out.push({ kind: "medal", id: x.id, name: x.name, desc: x.description, rule: r });
        }
        return out;
    }

    function statNames(cands) {
        return [...new Set(cands.flatMap((c) => c.rule.stats))];
    }

    function eta(cands, now, past, pastDays, ctx) {
        const out = [];
        for (const c of cands) {
            const r = c.rule;
            const cur = r.val(now, ctx || {});
            if (cur === undefined || isNaN(cur)) continue;
            const before = r.val(past, ctx || {});
            const pace = r.pace ? r.pace(ctx || {}) : (before === undefined || isNaN(before) ? 0 : (cur - before) / pastDays);
            const left = Math.max(0, r.target - cur);
            out.push({ ...c, target: r.target, cur, pace, left, pct: r.target ? Math.min(1, cur / r.target) : 0, days: left === 0 ? 0 : pace > 0 ? left / pace : Infinity });
        }
        return out.sort((a, b) => a.days - b.days || b.pct - a.pct);
    }

    TI.merits = { RULES, match, candidates, statNames, eta };
})(globalThis.TornInsights);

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

(function () {
    "use strict";
    const TI = globalThis.TornInsights;
    const VERSION = "0.1.1";


    (function setupEugFooterMenu() {
        const W = (typeof unsafeWindow !== "undefined") ? unsafeWindow : window;
        if (W.__eugFooterMenuLoaded) return;
        W.__eugFooterMenuLoaded = true;
        W.__eugeneScripts = W.__eugeneScripts || [];

        const ROW_ID = "eug-footer-row";

        function injectCSS() {
            if (document.getElementById("eug-footer-style")) return;
            const style = document.createElement("style");
            style.id = "eug-footer-style";
            style.textContent = `
[data-eug="menu"]{background:linear-gradient(to bottom,#444,#2a2a2a)!important}
[data-eug="menu"]:hover{background:linear-gradient(to bottom,#555,#333)!important}
#${ROW_ID}{display:none;position:fixed;padding:4px;
  background:rgba(20,20,20,0.96);border:1px solid #444;border-radius:6px;
  gap:4px;z-index:2147483647;white-space:nowrap;pointer-events:auto}
#${ROW_ID}.eug-open{display:flex;flex-direction:row}
`;
            document.head.appendChild(style);
        }

        function injectEntryCSS(entry) {
            if (!entry.color) return;
            const id = `eug-color-${entry.id}`;
            const existing = document.getElementById(id);
            const dark = entry.colorDark || "#222";
            const hover = entry.hoverColor || entry.color;
            const css = `
[data-eug-id="${entry.id}"]{background:linear-gradient(to bottom, ${entry.color}, ${dark})!important}
[data-eug-id="${entry.id}"]:hover{background:linear-gradient(to bottom, ${hover}, ${entry.color})!important}
`;
            if (existing) { existing.textContent = css; return; }
            const el = document.createElement("style");
            el.id = id;
            el.textContent = css;
            document.head.appendChild(el);
        }

        function findRefBtn() {
            return document.getElementById("notes_panel_button")
                || document.getElementById("people_panel_button");
        }

        function getRow() { return document.getElementById(ROW_ID); }
        function closeRow() { const r = getRow(); if (r) r.classList.remove("eug-open"); }

        function openRow(menuBtn) {
            const row = getRow();
            if (!row) return;
            const rect = menuBtn.getBoundingClientRect();
            row.classList.add("eug-open");
            const rowRect = row.getBoundingClientRect();
            const gap = 6;
            const centerX = rect.left + rect.width / 2;
            let left = centerX - rowRect.width / 2;
            const maxLeft = window.innerWidth - rowRect.width - 4;
            left = Math.max(4, Math.min(left, maxLeft));
            row.style.left = left + "px";
            row.style.bottom = (window.innerHeight - rect.top + gap) + "px";
        }

        function makeScriptBtn(entry, refBtn, role) {
            const iconClasses = refBtn.querySelector("svg")?.className?.baseVal || "";
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = refBtn.className;
            btn.title = entry.name;
            btn.setAttribute("data-eug", role);
            btn.setAttribute("data-eug-id", entry.id);
            const svg = (entry.iconSVG || "").replace(/<svg\b([^>]*)>/, (match, attrs) =>
                /\sclass\s*=/.test(attrs) ? match : `<svg${attrs} class="${iconClasses}">`);
            btn.innerHTML = svg;
            btn.addEventListener("click", (e) => {
                e.preventDefault();
                e.stopPropagation();
                closeRow();
                try { entry.onClick(); } catch { /* noop */ }
            });
            injectEntryCSS(entry);
            return btn;
        }

        function makeMenuBtn(refBtn) {
            const iconClasses = refBtn.querySelector("svg")?.className?.baseVal || "";
            const btn = document.createElement("button");
            btn.type = "button";
            btn.className = refBtn.className;
            btn.title = "My userscripts";
            btn.setAttribute("data-eug", "menu");
            btn.innerHTML = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24" class="${iconClasses}">
                <defs><linearGradient id="eug_menu_grad" x1="0.5" x2="0.5" y2="1" gradientUnits="objectBoundingBox">
                    <stop offset="0" stop-color="#ddd"/><stop offset="1" stop-color="#999"/>
                </linearGradient></defs>
                <g fill="url(#eug_menu_grad)">
                    <circle cx="5" cy="12" r="2"/>
                    <circle cx="12" cy="12" r="2"/>
                    <circle cx="19" cy="12" r="2"/>
                </g>
            </svg>`;
            btn.addEventListener("click", (e) => {
                e.preventDefault();
                e.stopPropagation();
                const row = getRow();
                if (row && row.classList.contains("eug-open")) closeRow();
                else openRow(btn);
            });
            return btn;
        }

        const LEGACY_BUTTON_IDS = ["tat-footer-btn", "spa-footer-btn"];

        function render() {
            const refBtn = findRefBtn();
            if (!refBtn) return false;
            injectCSS();

            const parent = refBtn.parentNode;
            parent.querySelectorAll('[data-eug]').forEach((el) => el.remove());
            LEGACY_BUTTON_IDS.forEach((id) => {
                const el = document.getElementById(id);
                if (el) el.remove();
            });
            const oldRow = getRow();
            if (oldRow) oldRow.remove();

            const scripts = W.__eugeneScripts || [];
            if (scripts.length === 0) return true;

            if (scripts.length === 1) {
                parent.insertBefore(makeScriptBtn(scripts[0], refBtn, "solo"), refBtn);
            } else {
                const menuBtn = makeMenuBtn(refBtn);
                parent.insertBefore(menuBtn, refBtn);
                const row = document.createElement("div");
                row.id = ROW_ID;
                row.setAttribute("data-eug-row", "");
                for (const s of scripts) row.appendChild(makeScriptBtn(s, refBtn, "item"));
                document.body.appendChild(row);
            }
            return true;
        }

        function mount() {
            render();
            let pending = false;
            const obs = new MutationObserver(() => {
                if (pending) return;
                pending = true;
                requestAnimationFrame(() => {
                    pending = false;
                    const refBtn = findRefBtn();
                    if (refBtn && !refBtn.parentNode.querySelector('[data-eug]')) render();
                });
            });
            obs.observe(document.body, { childList: true, subtree: true });
        }

        W.addEventListener("eugene-scripts-updated", render);
        document.addEventListener("click", (e) => {
            const row = getRow();
            if (!row || !row.classList.contains("eug-open")) return;
            const menuBtn = document.querySelector('[data-eug="menu"]');
            if (menuBtn && menuBtn.contains(e.target)) return;
            if (row.contains(e.target)) return;
            closeRow();
        });
        document.addEventListener("keydown", (e) => { if (e.key === "Escape") closeRow(); });
        W.addEventListener("scroll", closeRow, { passive: true });
        W.addEventListener("resize", closeRow);

        W.registerEugeneScript = function (entry) {
            const list = W.__eugeneScripts;
            const i = list.findIndex((s) => s.id === entry.id);
            if (i >= 0) list[i] = entry;
            else list.push(entry);
            W.dispatchEvent(new CustomEvent("eugene-scripts-updated"));
        };
        W.mountEugeneFooterMenu = mount;
    })();

    const BE = "https://droqs-proxy.duckdns.org/poker";
    const IS_PDA = typeof PDA_httpGet === "function";
    const GM_XHR = (typeof GM_xmlhttpRequest !== "undefined") ? GM_xmlhttpRequest : null;
    const PAGE = (typeof unsafeWindow !== "undefined") ? unsafeWindow : window;
    const MIN = 60;
    const LS = { key: "ti_apiKey", token: "ti_beToken", settings: "ti_settings", tab: "ti_tab" };

    const DEFAULT_SETTINGS = {
        historyDays: 30,
        plan: [
            { from: "2026-12-01", stat: "strength" },
            { from: "2027-01-01", stat: "speed" },
            { from: "2027-02-01", stat: "strength" },
            { from: "2027-03-01", stat: "speed" },
            { from: "2027-04-15", stat: "dexterity" },
        ],
        targets: [{ stat: "strength", value: 7000000 }],
        projectMonths: 3,
        prices: { 1336: 62500 },
        maxHours: 5,
        earlyMin: 15,
        feePct: 0,
        method: "auto",
        drugCdHours: 7,
        wasteDays: 14,
        jobSince: "",
    };

    function lsGet(k) { try { return localStorage.getItem(k); } catch (e) { return null; } }
    function lsSet(k, v) { try { localStorage.setItem(k, v); } catch (e) { } }
    function lsDel(k) { try { localStorage.removeItem(k); } catch (e) { } }

    const Settings = {
        get() {
            let s = {};
            try { s = JSON.parse(lsGet(LS.settings) || "{}") || {}; } catch (e) { s = {}; }
            return { ...DEFAULT_SETTINGS, ...s };
        },
        set(next) { lsSet(LS.settings, JSON.stringify(next)); },
        patch(p) { this.set({ ...this.get(), ...p }); },
    };

    function settle(p, ms, fallback) {
        return Promise.race([p, new Promise((resolve) => setTimeout(() => resolve(fallback), ms))]);
    }

    const Kv = {
        db: null,
        opening: null,
        mem: new Map(),
        open() {
            if (this.db !== null) return Promise.resolve(this.db);
            if (this.opening) return this.opening;
            this.opening = settle(new Promise((resolve) => {
                try {
                    const req = indexedDB.open("torn-insights", 1);
                    req.onupgradeneeded = () => req.result.createObjectStore("kv");
                    req.onsuccess = () => resolve(req.result);
                    req.onerror = () => resolve(false);
                    req.onblocked = () => resolve(false);
                } catch (e) {
                    resolve(false);
                }
            }), 4000, false).then((db) => {
                this.db = db;
                return db;
            });
            return this.opening;
        },
        async get(k) {
            if (this.mem.has(k)) return this.mem.get(k);
            const db = await this.open();
            if (!db) return undefined;
            const v = await settle(new Promise((resolve) => {
                try {
                    const r = db.transaction("kv").objectStore("kv").get(k);
                    r.onsuccess = () => resolve(r.result);
                    r.onerror = () => resolve(undefined);
                } catch (e) { resolve(undefined); }
            }), 4000, undefined);
            if (v !== undefined) this.mem.set(k, v);
            return v;
        },
        async set(k, v) {
            this.mem.set(k, v);
            const db = await this.open();
            if (!db) return;
            await settle(new Promise((resolve) => {
                try {
                    const tx = db.transaction("kv", "readwrite");
                    tx.objectStore("kv").put(v, k);
                    tx.oncomplete = resolve;
                    tx.onerror = resolve;
                    tx.onabort = resolve;
                } catch (e) { resolve(); }
            }), 4000);
        },
        async clear() {
            this.mem.clear();
            const db = await this.open();
            if (!db) return;
            await settle(new Promise((resolve) => {
                try {
                    const tx = db.transaction("kv", "readwrite");
                    tx.objectStore("kv").clear();
                    tx.oncomplete = resolve;
                    tx.onerror = resolve;
                } catch (e) { resolve(); }
            }), 4000);
        },
    };

    function withTimeout(p, ms) {
        return Promise.race([p, new Promise((_, reject) => setTimeout(() => reject(new Error("timeout")), ms))]);
    }

    function gmRequest(method, url, headers, data) {
        return new Promise((resolve, reject) => {
            GM_XHR({
                method, url, headers, data, timeout: 30000,
                onload: (r) => resolve({ status: r.status, text: r.responseText }),
                onerror: () => reject(new Error("network error")),
                ontimeout: () => reject(new Error("timeout")),
            });
        });
    }

    async function httpJson(method, url, headers, body) {
        let status;
        let text;
        if (IS_PDA) {
            const r = method === "GET" ? await withTimeout(PDA_httpGet(url), 30000) : await withTimeout(PDA_httpPost(url, headers || {}, body || ""), 30000);
            status = r.status;
            text = r.responseText;
        } else if (GM_XHR) {
            const r = await gmRequest(method, url, headers, body);
            status = r.status;
            text = r.text;
        } else {
            const r = await fetch(url, { method, headers, body });
            status = r.status;
            text = await r.text();
        }
        let json = null;
        try { json = JSON.parse(text); } catch (e) { json = null; }
        if (status < 200 || status >= 300) {
            const err = new Error((json && json.error) || ("HTTP " + status));
            err.status = status;
            throw err;
        }
        return json;
    }

    const Api = {
        lastCall: 0,
        gap: 1100,
        chain: Promise.resolve(),
        calls: 0,
        key() { return lsGet(LS.key) || ""; },
        get(path) {
            const key = this.key();
            if (!key) return Promise.reject(Object.assign(new Error("Set your API key in Settings."), { code: "no_key" }));
            const run = async () => {
                const wait = this.lastCall + this.gap - Date.now();
                if (wait > 0) await new Promise((r) => setTimeout(r, wait));
                this.lastCall = Date.now();
                this.calls++;
                const sep = path.includes("?") ? "&" : "?";
                const d = await httpJson("GET", "https://api.torn.com/v2" + path + sep + "comment=torn-insights&key=" + encodeURIComponent(key));
                if (d && d.error) throw Object.assign(new Error("Torn API: " + (d.error.error || "error") + " (code " + d.error.code + ")"), { code: d.error.code });
                return d;
            };
            const p = this.chain.then(run, run);
            this.chain = p.catch(() => null);
            return p;
        },
        async cached(path, ttlSec, force) {
            const k = "c:" + path;
            const c = await Kv.get(k);
            const t = Math.floor(Date.now() / 1000);
            if (!force && c && t - c.at < ttlSec) return c.data;
            try {
                const data = await this.get(path);
                await Kv.set(k, { at: t, data });
                return data;
            } catch (e) {
                if (c && e.code !== 2 && e.code !== 16) return c.data;
                throw e;
            }
        },
    };

    const Be = {
        token() { return lsGet(LS.token) || ""; },
        async post(path, body) {
            const headers = { "Content-Type": "application/json" };
            if (this.token()) headers.Authorization = "Bearer " + this.token();
            try {
                return await httpJson("POST", BE + path, headers, JSON.stringify(body || {}));
            } catch (e) {
                if (e.status === 401) lsDel(LS.token);
                throw e;
            }
        },
        async login() {
            const key = Api.key();
            if (!key) throw new Error("Set your API key first.");
            const r = await this.post("/v1/auth/login", { key, device: "torn-insights " + (IS_PDA ? "pda" : "desktop") });
            lsSet(LS.token, r.token);
            return r.user;
        },
        async logout() {
            try { await this.post("/v1/auth/logout", {}); } catch (e) { }
            lsDel(LS.token);
        },
        async cached(path, body, ttlSec, force) {
            const k = "b:" + path + JSON.stringify(body || {});
            const c = await Kv.get(k);
            const t = Math.floor(Date.now() / 1000);
            if (!force && c && t - c.at < ttlSec) return c.data;
            const data = await this.post(path, body);
            await Kv.set(k, { at: t, data });
            return data;
        },
    };

    const STREAMS = {
        gym: "log=5300,5301,5302,5303",
        crimes: "cat=136",
        drugs: "cat=62",
        boosters: "cat=44",
        candy: "cat=27",
        alcohol: "cat=28",
        drinks: "cat=31",
        refills: "cat=3",
        attacks: "cat=181",
        jobpay: "log=6221",
        trains: "log=6264",
        missions: "log=7815",
        abroad: "log=4201",
        departs: "log=6000",
    };

    const Sync = {
        running: null,
        progress: "",
        onProgress: null,
        say(msg) {
            this.progress = msg;
            if (this.onProgress) this.onProgress(msg);
        },
        async stream(name, days, force) {
            const k = "s:" + name;
            const rec = (await Kv.get(k)) || { rows: [], last: 0, at: 0 };
            const now = Math.floor(Date.now() / 1000);
            if (!force && now - rec.at < 15 * MIN) return rec.rows;
            const oldest = now - days * TI.DAY;
            const from = rec.coverFrom && rec.coverFrom <= oldest && rec.last ? rec.last - 60 : oldest;
            const seen = new Set(rec.rows.map((r) => r.id));
            const fresh = [];
            let to = now;
            for (let page = 0; page < 200; page++) {
                this.say("Logs: " + name + " (page " + (page + 1) + ")");
                const d = await Api.get("/user/log?" + STREAMS[name] + "&limit=100&from=" + from + "&to=" + to);
                const list = d.log || [];
                let added = 0;
                for (const x of list) {
                    if (seen.has(x.id)) continue;
                    seen.add(x.id);
                    fresh.push({ id: x.id, t: x.timestamp, y: x.details && x.details.id, d: x.data || {} });
                    added++;
                }
                if (list.length < 100 || !added) break;
                const minT = Math.min(...list.map((x) => x.timestamp));
                if (minT <= from) break;
                to = minT;
            }
            const keepFrom = now - Math.max(days, 30) * TI.DAY;
            const rows = rec.rows.concat(fresh).filter((r) => r.t >= keepFrom).sort((a, b) => a.t - b.t);
            await Kv.set(k, { rows, last: rows.length ? rows[rows.length - 1].t : now, at: now, coverFrom: Math.min(rec.coverFrom || from, from) });
            return rows;
        },
        async races(me, force) {
            const k = "races";
            const rec = (await Kv.get(k)) || { rows: [], at: 0, last: 0 };
            const now = Math.floor(Date.now() / 1000);
            if (!force && now - rec.at < 15 * MIN) return rec.rows;
            const byId = new Map(rec.rows.map((r) => [r.id, r]));
            const from = rec.last ? rec.last - 6 * 3600 : 0;
            let to = now;
            for (let page = 0; page < (rec.last ? 30 : 25); page++) {
                this.say("Races (page " + (page + 1) + ")");
                const d = await Api.get("/user/races?limit=100&sort=DESC&to=" + to + (from ? "&from=" + from : ""));
                const list = d.races || [];
                let added = 0;
                for (const r of TI.racing.myRaces(list, me)) {
                    if (!byId.has(r.id)) added++;
                    byId.set(r.id, r);
                }
                if (list.length < 100 || (!added && rec.last)) break;
                const minT = Math.min(...list.map((r) => (r.schedule && r.schedule.start) || to));
                if (minT >= to) break;
                to = minT;
            }
            const rows = [...byId.values()].sort((a, b) => a.t - b.t);
            await Kv.set(k, { rows, at: now, last: rows.length ? rows[rows.length - 1].t : 0 });
            this.say("");
            return rows;
        },
        async all(force) {
            if (this.running) return this.running;
            const s = Settings.get();
            this.running = (async () => {
                const out = {};
                for (const name of Object.keys(STREAMS)) out[name] = await this.stream(name, s.historyDays, force);
                this.say("");
                return out;
            })().finally(() => { this.running = null; });
            return this.running;
        },
        async cachedStreams() {
            const out = {};
            for (const name of Object.keys(STREAMS)) {
                const rec = await Kv.get("s:" + name);
                out[name] = rec ? rec.rows : [];
            }
            return out;
        },
    };

    async function tornItems(force) {
        const k = "items";
        const c = await Kv.get(k);
        const t = Math.floor(Date.now() / 1000);
        if (!force && c && t - c.at < 6 * 3600) return c.data;
        const d = await Api.get("/torn/items");
        const data = (d.items || []).map((it) => ({ id: it.id, name: it.name, type: it.type, effect: it.effect, value: { market_price: it.value && it.value.market_price, shops: (it.value && it.value.shops) || [] } }));
        await Kv.set(k, { at: t, data });
        return data;
    }

    async function listings(ids, force) {
        const out = {};
        const t = Math.floor(Date.now() / 1000);
        for (const id of ids) {
            const k = "l:" + id;
            const c = await Kv.get(k);
            if (!force && c && t - c.at < 30 * MIN) {
                out[id] = c.data;
                continue;
            }
            Sync.say("Item market listings (" + (Object.keys(out).length + 1) + "/" + ids.length + ")");
            const d = await Api.get("/market/" + id + "/itemmarket?limit=100");
            const data = ((d.itemmarket && d.itemmarket.listings) || []).map((l) => ({ price: l.price, amount: l.amount }));
            await Kv.set(k, { at: t, data });
            out[id] = data;
        }
        Sync.say("");
        return out;
    }

    async function personalStats(names, timestamp, ttl) {
        const out = {};
        for (let i = 0; i < names.length; i += 10) {
            const chunk = names.slice(i, i + 10);
            const d = await Api.cached("/user/personalstats?stat=" + chunk.join(",") + (timestamp ? "&timestamp=" + timestamp : ""), ttl);
            for (const s of d.personalstats || []) out[s.name] = s.value;
        }
        return out;
    }

    const KEY_URL = "https://www.torn.com/preferences.php#tab=api?step=addNewKey&title=Torn%20Insights&user=basic,profile,battlestats,bars,cooldowns,skills,perks,enlistedcars,races,honors,medals,personalstats,job,log,travelinventory&torn=items,honors,medals&market=itemmarket";
    const STATS = TI.stats.STATS;
    const TABS = [
        ["stats", "Stats"], ["crimes", "Crimes"], ["travel", "Travel"], ["racing", "Racing"], ["job", "Job"],
        ["merits", "Merits"], ["waste", "Waste"], ["income", "Income"], ["poker", "Poker"], ["settings", "Settings"],
    ];

    const esc = (s) => String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", "\"": "&quot;", "'": "&#39;" }[c]));
    const fmtN = (v, d) => (v == null || !isFinite(v) ? "–" : Number(v).toLocaleString("en-US", { maximumFractionDigits: d || 0, minimumFractionDigits: d || 0 }));
    function fmtM(v) {
        if (v == null || !isFinite(v)) return "–";
        const a = Math.abs(v);
        const s = v < 0 ? "-" : "";
        if (a >= 1e9) return s + "$" + (a / 1e9).toFixed(2) + "B";
        if (a >= 1e6) return s + "$" + (a / 1e6).toFixed(2) + "M";
        if (a >= 1e4) return s + "$" + (a / 1e3).toFixed(0) + "k";
        return s + "$" + fmtN(a);
    }
    function fmtS(v) {
        if (v == null || !isFinite(v)) return "–";
        if (v >= 1e9) return (v / 1e9).toFixed(2) + "B";
        if (v >= 1e6) return (v / 1e6).toFixed(2) + "M";
        if (v >= 1e4) return (v / 1e3).toFixed(1) + "k";
        return fmtN(v, v < 100 ? 1 : 0);
    }
    const pct = (v, d) => (v == null || !isFinite(v) ? "–" : (v * 100).toFixed(d || 0) + "%");
    const fmtDate = (ts) => (ts && isFinite(ts) ? TI.ymd(ts) : "–");
    function fmtDays(d) {
        if (d === 0) return "done";
        if (d == null || !isFinite(d)) return "not at this pace";
        if (d < 1) return "< 1 day";
        return fmtN(d) + " days";
    }
    function table(head, rows, note) {
        const h = head.map((x) => "<th>" + x + "</th>").join("");
        const b = rows.length ? rows.map((r) => "<tr>" + r.map((c) => "<td>" + c + "</td>").join("") + "</tr>").join("") : "<tr><td colspan=\"" + head.length + "\">No data.</td></tr>";
        return "<div class=\"ti-scroll\"><table class=\"ti-t\"><thead><tr>" + h + "</tr></thead><tbody>" + b + "</tbody></table></div>" + (note ? "<div class=\"ti-note\">" + note + "</div>" : "");
    }
    const box = (title, body) => "<div class=\"ti-box\"><h3>" + title + "</h3>" + body + "</div>";
    const kv = (pairs) => "<div class=\"ti-kv\">" + pairs.map(([k, v]) => "<div><span>" + k + "</span><b>" + v + "</b></div>").join("") + "</div>";
    const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1);
    const nowTs = () => Math.floor(Date.now() / 1000);

    async function itemsCtx(f) {
        const items = await tornItems(f);
        const byId = new Map(items.map((it) => [it.id, it]));
        const st = Settings.get();
        const price = (id) => {
            const o = st.prices && st.prices[id];
            if (o) return Number(o);
            const it = byId.get(Number(id));
            return (it && it.value && it.value.market_price) || 0;
        };
        return { items, byId, price };
    }

    async function tabStats(f) {
        const st = Settings.get();
        const now = nowTs();
        const S = await Sync.cachedStreams();
        const bs = (await Api.cached("/user/battlestats", 5 * MIN, f)).battlestats;
        const stats = {};
        for (const s of STATS) stats[s] = TI.num(bs[s] && bs[s].value);
        const tr = TI.stats.gymTrains(S.gym);
        const k = TI.stats.fitK(tr.filter((x) => x.t > now - 14 * TI.DAY)) || TI.stats.fitK(tr);
        const days30 = Math.min(30, st.historyDays);
        const e7 = TI.stats.energyPerDay(tr, now, 7);
        const e30 = TI.stats.energyPerDay(tr, now, days30);
        const g7 = TI.stats.gainPctPer1k(tr, now, 7);
        const g30 = TI.stats.gainPctPer1k(tr, now, days30);
        const daily = TI.stats.dailyLog(tr, now, 10);
        const week = {};
        for (const x of tr.filter((x) => x.t >= now - 7 * TI.DAY)) week[x.stat] = (week[x.stat] || 0) + x.gain;
        const lastStat = tr.length ? tr[tr.length - 1].stat : "strength";
        let out = box("Battle stats", table(["Stat", "Now", "Gain in 7 days"], STATS.map((s) => [cap(s), fmtS(stats[s]), week[s] ? "+" + fmtS(week[s]) : "–"]).concat([["Total", fmtS(TI.sum(STATS, (s) => stats[s])), ""]])));
        out += box("Am I on track?", kv([
            ["Energy per day, 7 days", fmtN(e7)],
            ["Energy per day, " + days30 + " days", fmtN(e30)],
            ["Gain per 1,000 E, 7 days", isFinite(g7) ? g7.toFixed(2) + "% of the stat" : "–"],
            ["Gain per 1,000 E, " + days30 + " days", isFinite(g30) ? g30.toFixed(2) + "% of the stat" : "–"],
        ]) + "<div class=\"ti-note\">" + (e7 >= e30 * 0.95 ? "Your energy in the last 7 days is at your normal level or higher." : "Your energy in the last 7 days is lower than your " + days30 + "-day average.") + "</div>");
        if (k && isFinite(k)) {
            const p = TI.stats.project({ stats, k, plan: st.plan, ePerDay: e7, now, days: st.projectMonths * 31, targets: st.targets, fallbackStat: lastStat });
            const rows = p.monthEnds.map((m) => [m.month].concat(STATS.map((s) => fmtS(m.stats[s]))).concat([fmtS(m.total)]));
            out += box("Projection (end of month)", table(["Month"].concat(STATS.map(cap)).concat(["Total"]), rows,
                "Uses your energy per day of the last 7 days (" + fmtN(e7) + " E) and your gym gains of the last 14 days. It assumes the same gym and the same gym bonus for each planned stat. Above 50M a stat grows slower (soft cap). Change the plan in Settings."));
            const tg = p.hits.map((h) => [cap(h.stat), fmtS(h.value), fmtDate(h.t)]).concat(p.missed.map((m) => [cap(m.stat), fmtS(m.value), "after " + st.projectMonths + " months"]));
            if (tg.length) out += box("Targets", table(["Stat", "Target", "Date"], tg));
            out += box("Plan", table(["From", "Train"], [...st.plan].sort((a, b) => (a.from < b.from ? -1 : 1)).map((x) => [esc(x.from), cap(x.stat)])));
        } else {
            out += box("Projection", "<div class=\"ti-note\">No gym trains in your logs yet.</div>");
        }
        out += box("Gym, last 10 days", table(["Day", "Energy", "Gain"], daily.map((d) => [d.day, fmtN(d.energy), Object.entries(d.stats).map(([s, v]) => cap(s) + " +" + fmtS(v)).join(", ")])));
        return out;
    }

    async function tabCrimes(f) {
        const st = Settings.get();
        const now = nowTs();
        const S = await Sync.cachedStreams();
        const { price } = await itemsCtx(f);
        const since = now - st.historyDays * TI.DAY;
        const sum = TI.crimes.summary(S.crimes, price, since);
        const head = ["Crime", "Target", "Tries", "Nerve", "Success", "Money", "Items", "Materials", "Net", "$ per nerve"];
        const row = (g, crime, sub) => [esc(crime), esc(sub), fmtN(g.n), fmtN(g.nerve), pct(g.okPct), fmtM(g.money), fmtM(g.items), g.cost ? fmtM(-g.cost) : "–", fmtM(g.net), "<b>" + fmtN(g.perNerve) + "</b>"];
        let out = box("$ per nerve by target, last " + st.historyDays + " days", table(head, sum.bySub.map((g) => row(g, g.crime, g.key.split(" | ")[1])),
            "Items are valued at the item market price, or at your own price from Settings. Materials are the items that the crime used."));
        out += box("$ per nerve by crime", table(head, sum.byCrime.map((g) => row(g, g.key, "all")).concat(sum.total ? [row(sum.total, "All", "")] : [])));
        const skills = (await Api.cached("/user/skills", 30 * MIN, f)).skills || [];
        const lv = S.crimes.filter((r) => r.y === 9005 || r.y === 9006);
        const att = TI.crimes.attempts(S.crimes, price);
        const eta = TI.crimes.skillEta(lv, skills.filter((s) => s.slug !== "racing"), att, now);
        out += box("Crime skill", table(["Skill", "Level", "Nerve per level", "Nerve per day (7 days)", "Next level", "Level 100"],
            eta.map((s) => [esc(s.name), s.level.toFixed(2), fmtN(s.nervePerLevel), fmtN(s.nervePerDay), fmtDate(s.nextAt), s.maxAt ? fmtDate(s.maxAt) + " (" + fmtN(s.nerveTo100) + " nerve)" : "–"]),
            "Nerve per level comes from your last level-ups and grows about 2% per level. Skills at 100 are not shown."));
        return out;
    }

    async function tabTravel(f) {
        const st = Settings.get();
        const { items, price } = await itemsCtx(f);
        const S = await Sync.cachedStreams();
        let capacity = 28;
        try {
            const ti = (await Api.cached("/user/travelinventory", 6 * 3600, f)).travelinventory;
            capacity = TI.num(ti.capacity.base) + TI.num(ti.capacity.special) || 28;
        } catch (e) { }
        const lastDepart = S.departs.length ? S.departs[S.departs.length - 1] : null;
        const mult = st.method === "auto" ? TI.travel.methodFromDepart(lastDepart) : Number(st.method);
        let stock = [];
        let stockNote = "";
        if (Be.token()) {
            try {
                stock = (await Be.cached("/v1/insights/travel", {}, 10 * MIN, f)).items || [];
            } catch (e) {
                stockNote = "Server error: " + esc(e.message);
            }
        } else stockNote = "Log in to the server in Settings to see imports, stock and restock times. Exports work without it.";
        const ids = TI.travel.exportCandidates(items, 15);
        const impIds = TI.travel.importCandidates(stock, price, st.maxHours, mult, 2).filter((id) => !(st.prices && st.prices[id]));
        const lst = await listings([...new Set(ids.concat(impIds))], f);
        const homePrice = (id) => {
            if (st.prices && st.prices[id]) return Number(st.prices[id]);
            const l = lst[id];
            if (l && l.length) return Math.min(...l.map((x) => x.price));
            return price(id);
        };
        const rs = TI.travel.routes({ items, stock, price, homePrice, capacity, mult, maxHours: st.maxHours, earlyMin: st.earlyMin, feePct: st.feePct, listings: lst });
        const rows = rs.filter((r) => r.fits).map((r) => [
            esc(r.country.name), r.hours.toFixed(1) + " h",
            r.exp ? esc(r.exp.name) + " ×" + r.exp.units + "<br><small>" + fmtM(r.exp.profit) + (r.exp.checked ? "" : " (avg price)") + "</small>" : "–",
            r.imp ? esc(r.imp.name) + " ×" + r.imp.units + "<br><small>" + fmtM(r.imp.profit) + (r.imp.expensive ? " (check demand)" : "") + "</small>" : "–",
            "<b>" + fmtM(r.profit) + "</b>", fmtM(r.perHourTimed), r.imp ? fmtM(r.perHourRandom) : "–",
        ]);
        let out = box("Routes up to " + st.maxHours + " h (round trip)", table(["Country", "Round trip", "Export (sell abroad)", "Import (sell at home)", "Profit per trip", "Per hour, timed", "Per hour, random"], rows,
            "Capacity " + capacity + " items each way. Flight time ×" + mult + ". Timed = you arrive " + st.earlyMin + " min before the restock. Random = average wait for stock from the last 7 days. Prices use the real lowest item market listings for the top " + ids.length + " exports and top " + impIds.length + " imports (others use the average market price). Items in stock less than 2% of the week are skipped. Units are limited by the usual restock size. Items that cost $1M+ can sell slowly at home. Sell fee " + st.feePct + "%."));
        const imp = [];
        for (const r of rs.filter((x) => x.fits)) {
            for (const i of r.imports) imp.push([esc(r.country.name), esc(i.name) + (i.expensive ? " <small>(check demand)</small>" : ""), fmtM(i.buy), fmtM(i.home), fmtM(i.profit) + (i.units < 28 ? " <small>×" + i.units + "</small>" : ""), fmtN(i.q), pct(i.inPct), isFinite(i.waitRandomMin) ? fmtN(i.waitRandomMin) + " min" : "–", i.nextRestock ? new Date(i.nextRestock).toISOString().slice(11, 16) + " UTC" : (i.q > 0 ? "in stock" : "–")]);
        }
        out += box("Best imports per country", stockNote ? "<div class=\"ti-note\">" + stockNote + "</div>" : table(["Country", "Item", "Buy", "Home price", "Profit per trip", "Stock now", "In stock (7 days)", "Wait if random", "Next restock"], imp));
        const longer = rs.filter((r) => !r.fits).map((r) => [esc(r.country.name), r.hours.toFixed(1) + " h", fmtM(r.profit), fmtM(r.perHourTimed)]);
        if (longer.length) out += box("Longer routes", table(["Country", "Round trip", "Profit per trip", "Per hour, timed"], longer));
        return out;
    }

    async function racesCtx(f) {
        const me = (await Api.cached("/user/basic", 24 * 3600)).profile.id;
        const races = await Sync.races(me, f);
        const cars = (await Api.cached("/user/enlistedcars", 30 * MIN, f)).enlistedcars || [];
        return { me, races, cars };
    }

    async function tabRacing(f) {
        const now = nowTs();
        const { races, cars } = await racesCtx(f);
        const list = TI.racing.cars(cars, races, now);
        let out = box("Cars", table(["Car", "Class", "Wins", "Races", "Win % (all)", "Win % (last 100)", "Avg field", "Races per day (30 days)"],
            list.filter((c) => c.entered).map((c) => [esc(c.name) + " <small>#" + c.id + "</small>", esc(c.cls), fmtN(c.won), fmtN(c.entered), pct(c.lifePct, 1), pct(c.recentPct, 1), fmtN(c.avgField, 1), fmtN(c.perDay30, 1)])));
        const rl = TI.racing.redline(list, races, now);
        if (rl) {
            out += box("Redline (250 wins with 1 car)", kv([
                ["Car", esc(rl.car.name) + " #" + rl.car.id],
                ["Wins", fmtN(rl.car.won) + " / 250"],
                ["Win rate used", pct(rl.rate, 1)],
                ["Races needed", fmtN(rl.races)],
                ["With your current car mix", fmtDays(rl.daysMix) + (isFinite(rl.daysMix) ? " (" + fmtDate(now + rl.daysMix * TI.DAY) + ")" : "")],
                ["If you race only this car", fmtDays(rl.daysOnly) + (isFinite(rl.daysOnly) ? " (" + fmtDate(now + rl.daysOnly * TI.DAY) + ")" : "")],
            ]));
        }
        const names = ["racingpointsearned", "racingskill", "raceswon", "racesentered"];
        const cur = await personalStats(names, 0, 6 * 3600);
        const past = await personalStats(names, now - 30 * TI.DAY, 24 * 3600);
        const pace = (TI.num(cur.racingpointsearned) - TI.num(past.racingpointsearned)) / 30;
        const left = Math.max(0, 2500 - TI.num(cur.racingpointsearned));
        out += box("Racing points and skill", kv([
            ["Racing points", fmtN(cur.racingpointsearned) + " / 2,500 (On Track)"],
            ["Points per day (30 days)", fmtN(pace, 1)],
            ["On Track", left ? fmtDays(pace > 0 ? left / pace : Infinity) : "done"],
            ["Racing skill", fmtN(cur.racingskill, 2)],
            ["Races won / entered", fmtN(cur.raceswon) + " / " + fmtN(cur.racesentered)],
        ]) + "<div class=\"ti-note\">Personal stats are a daily snapshot, so they can be 1 day old.</div>");
        return out;
    }

    async function tabJob(f) {
        const st = Settings.get();
        const now = nowTs();
        const S = await Sync.cachedStreams();
        const since = st.jobSince ? TI.parseYmd(st.jobSince) : now - st.historyDays * TI.DAY;
        const j = TI.job.summary(S.trains, S.jobpay, since, now);
        let job = null;
        try { job = (await Api.cached("/user/job", 6 * 3600, f)).job; } catch (e) { }
        let out = box("Job" + (job ? ": " + esc(job.name) + " (" + esc(job.position) + ")" : ""), kv([
            ["Since", fmtDate(since) + " (" + fmtN(j.days, 1) + " days)"],
            ["Trainings", fmtN(j.trains) + " (" + fmtN(j.trainsPerDay, 2) + " per day)"],
            ["Days with 0 / 1 / 2+ trainings", j.hist[0] + " / " + j.hist[1] + " / " + j.hist[2]],
            ["Stats from trainings (MAN / INT / END)", j.trainStats.map((v) => fmtN(v)).join(" / ")],
            ["Stats from daily pay (MAN / INT / END)", j.payStats.map((v) => fmtN(v)).join(" / ")],
            ["Working stats per day", fmtN(j.statsPerDay) + " (trainings " + fmtN(j.trainStatsPerDay) + " + pay " + fmtN(j.payStatsPerDay) + ")"],
            ["Job points per day", fmtN(j.jpPerDay, 2)],
            ["Pay per day", fmtM(j.moneyPerDay)],
        ]) + "<div class=\"ti-note\">Set the start date in Settings (for example the day your company got a new star).</div>");
        return out;
    }

    async function tabMerits(f) {
        const now = nowTs();
        const H = (await Api.cached("/torn/honors", 24 * 3600, f)).honors || [];
        const M = (await Api.cached("/torn/medals", 24 * 3600, f)).medals || [];
        const uh = ((await Api.cached("/user/honors", 6 * 3600, f)).honors || []).map((x) => x.id);
        const um = ((await Api.cached("/user/medals", 6 * 3600, f)).medals || []).map((x) => x.id);
        const cands = TI.merits.candidates(H, M, uh, um);
        const names = TI.merits.statNames(cands);
        const cur = await personalStats(names, 0, 6 * 3600);
        const past = await personalStats(names, now - 30 * TI.DAY, 24 * 3600);
        const ctx = {};
        const racesRec = await Kv.get("races");
        try {
            const cars = (await Api.cached("/user/enlistedcars", 30 * MIN, f)).enlistedcars || [];
            const best = cars.reduce((a, c) => (!a || c.races_won > a.races_won ? c : a), null);
            if (best) {
                ctx.maxCarWins = best.races_won;
                const rows = racesRec ? racesRec.rows : [];
                ctx.maxCarWinsPerDay = rows.filter((r) => r.car === best.id && r.pos === 1 && r.t >= now - 30 * TI.DAY).length / 30;
            }
        } catch (e) { }
        const list = TI.merits.eta(cands, cur, past, 30, ctx);
        const shown = list.filter((x) => x.days !== Infinity || x.pct >= 0.5).slice(0, 60);
        return box("Awards with a number, nearest first", table(["Award", "Task", "Progress", "Per day (30 days)", "Left", "ETA"],
            shown.map((x) => [esc(x.name) + " <small>" + x.kind + "</small>", esc(x.desc), "<div class=\"ti-bar\"><i style=\"width:" + (x.pct * 100).toFixed(0) + "%\"></i></div>" + fmtS(x.cur) + " / " + fmtS(x.target), fmtN(x.pace, x.pace < 10 ? 2 : 0), fmtS(x.left), fmtDays(x.days) + (isFinite(x.days) && x.days > 0 ? "<br><small>" + fmtDate(now + x.days * TI.DAY) + "</small>" : "")]),
            "Shows awards that you do not have yet, with progress in your personal stats. Hidden: awards with no progress in 30 days and under 50% done. The ETA uses your 30-day pace as a straight line, so for battle stats use the Stats tab. " + list.length + " awards matched."));
    }

    async function tabWaste(f) {
        const st = Settings.get();
        const now = nowTs();
        const since = now - st.wasteDays * TI.DAY;
        const S = await Sync.cachedStreams();
        const bars = (await Api.cached("/user/bars", MIN, f)).bars;
        const cds = (await Api.cached("/user/cooldowns", MIN, f)).cooldowns;
        const { items } = await itemsCtx(f);
        const gain = [].concat(S.drugs, S.boosters, S.drinks, S.refills, S.candy, S.alcohol);
        const e = TI.waste.energy({ bar: bars.energy, gainRows: gain, useRows: [].concat(S.gym, S.attacks), since, now });
        const n = TI.waste.nerve({ bar: bars.nerve, gainRows: gain, useRows: S.crimes, since, now });
        const d = TI.waste.drugIdle(S.drugs, since, now, st.drugCdHours);
        const hours = {};
        for (const it of items) {
            const h = TI.waste.boosterHours(it.effect);
            if (h) hours[it.id] = h;
        }
        const b = TI.waste.boosterIdle([].concat(S.boosters, S.drinks, S.candy, S.alcohol), hours, since, now);
        return box("Wasted, last " + st.wasteDays + " days", table(["What", "Wasted per day", "Details"], [
            ["Natural energy", fmtN(e.perDay) + " E", "Used " + fmtN(e.usedPerDay) + " E per day. Error about ±" + fmtN(e.errPerDay) + " E per day."],
            ["Natural nerve", fmtN(n.perDay) + " N", "Used " + fmtN(n.usedPerDay) + " N per day. Error about ±" + fmtN(n.errPerDay) + " N per day."],
            ["Drug cooldown", fmtN(d.idleHoursPerDay, 1) + " h", fmtN(d.perDay, 2) + " drugs per day (max about " + fmtN(d.maxPerDay, 2) + " with a " + st.drugCdHours + " h cooldown)."],
            ["Booster cooldown", fmtN(b.idleHoursPerDay, 1) + " h", "Hours with a booster cooldown of 0. Check: script " + fmtN(b.simulatedNow / 3600, 1) + " h vs Torn " + fmtN(cds.booster / 3600, 1) + " h now."],
        ], "Wasted energy and nerve = natural regeneration that you lost because the bar was full. The drug cooldown is random, so the drug row is an estimate (set the average cooldown in Settings)."));
    }

    async function tabIncome(f) {
        const st = Settings.get();
        const now = nowTs();
        const since = now - st.historyDays * TI.DAY;
        const S = await Sync.cachedStreams();
        const { price } = await itemsCtx(f);
        const cs = TI.crimes.summary(S.crimes, price, since);
        let poker = null;
        let note = "";
        if (Be.token()) {
            try {
                const p = await Be.cached("/v1/insights/poker", { days: st.historyDays }, 5 * MIN, f);
                poker = { net: p.net, hours: p.hours, hands: p.hands };
            } catch (e) { note = "Poker: " + esc(e.message) + ". "; }
        }
        const inc = TI.income.summary({ now, since, price, crimes: cs.total && { net: cs.total.net, nerve: cs.nerve }, abroadBuys: S.abroad, departs: S.departs, missions: S.missions, attacks: S.attacks, jobPay: S.jobpay, poker });
        return box("Income, last " + st.historyDays + " days", table(["Activity", "Total", "Per day", "Hours", "Per hour", "Note"],
            inc.rows.map((r) => [r.key, fmtM(r.total), "<b>" + fmtM(r.perDay) + "</b>", r.hours ? fmtN(r.hours, 1) : "–", r.perHour ? fmtM(r.perHour) : "–", esc(r.note || "")]).concat([["Total", fmtM(inc.total), "<b>" + fmtM(inc.totalPerDay) + "</b>", "", "", ""]]),
            note + "Travel = items bought abroad × home price − cost (hours = flight time). Exports are not in the logs yet. Poker hours = time at the table."));
    }

    async function tabPoker(f) {
        const st = Settings.get();
        if (!Be.token()) return box("Poker", "<div class=\"ti-note\">Log in to the server in Settings. The poker trend comes from Poker Helper hands.</div>");
        const p = await Be.cached("/v1/insights/poker", { days: st.historyDays }, 5 * MIN, f);
        const ig = p.ignoredFold;
        let out = box("Poker, last " + p.days + " days", kv([
            ["Hands", fmtN(p.hands)],
            ["Net", fmtM(p.net)],
            ["Time at the table", fmtN(p.hours, 1) + " h in " + p.sessions + " sessions"],
            ["Per hour", p.hours ? fmtM(p.net / p.hours) : "–"],
            ["You played when the script said fold (preflop)", fmtN(ig.hands) + " hands: won " + ig.won + ", lost " + ig.lost + ", net " + fmtM(ig.net) + " (" + fmtN(ig.bbWon, 0) + " BB)"],
        ]));
        out += box("By stake", table(["Big blind", "Hands", "Net", "BB per 100 hands"], p.byStake.map((g) => [fmtM(g.key), fmtN(g.hands), fmtM(g.net), fmtN(g.bb100, 1)]), "BB per 100 hands swings a lot under about 1,000 hands."));
        out += box("By day", table(["Day", "Hands", "Net", "BB per 100 hands"], p.byDay.slice(0, 21).map((g) => [g.key, fmtN(g.hands), fmtM(g.net), fmtN(g.bb100, 1)])));
        return out;
    }

    function tabSettings() {
        const st = Settings.get();
        const key = Api.key();
        const statOpts = (v) => STATS.map((s) => "<option value=\"" + s + "\"" + (s === v ? " selected" : "") + ">" + cap(s) + "</option>").join("");
        const planRows = st.plan.map((p, i) => "<div class=\"ti-row\" data-plan=\"" + i + "\"><input type=\"date\" value=\"" + esc(p.from) + "\"><select>" + statOpts(p.stat) + "</select><button data-act=\"delplan\" data-i=\"" + i + "\">Remove</button></div>").join("");
        const tgRows = st.targets.map((t, i) => "<div class=\"ti-row\" data-target=\"" + i + "\"><select>" + statOpts(t.stat) + "</select><input type=\"number\" value=\"" + esc(t.value) + "\"><button data-act=\"deltarget\" data-i=\"" + i + "\">Remove</button></div>").join("");
        const prRows = Object.entries(st.prices || {}).map(([id, v]) => "<div class=\"ti-row\" data-price=\"" + esc(id) + "\"><input type=\"number\" value=\"" + esc(id) + "\" placeholder=\"Item id\"><input type=\"number\" value=\"" + esc(v) + "\" placeholder=\"Price\"><span class=\"ti-iname\" data-id=\"" + esc(id) + "\"></span><button data-act=\"delprice\" data-id=\"" + esc(id) + "\">Remove</button></div>").join("");
        const num = (name, v, label, step) => "<label>" + label + " <input type=\"number\" data-set=\"" + name + "\" value=\"" + esc(v) + "\" step=\"" + (step || 1) + "\"></label>";
        const method = ["auto", "1", "0.7", "0.5", "0.3"].map((m) => "<option value=\"" + m + "\"" + (String(st.method) === m ? " selected" : "") + ">" + ({ auto: "Auto (last flight)", 1: "Standard", 0.7: "Airstrip", 0.5: "Private (WLT)", 0.3: "Business class" })[m] + "</option>").join("");
        return box("API key", "<div class=\"ti-note\">Use a separate key for this script. Logs need a Full key or a Custom key with the log selection. <a href=\"" + KEY_URL + "\" target=\"_blank\">Make a Custom key with only the needed selections</a>. The key stays on this device.</div>" +
            "<div class=\"ti-row\"><input id=\"ti-key\" type=\"password\" maxlength=\"16\" placeholder=\"16 characters\" value=\"" + esc(key) + "\" autocomplete=\"off\"><button data-act=\"savekey\">Save and test</button></div><div id=\"ti-keymsg\" class=\"ti-note\"></div>")
            + box("Server (travel stock and poker)", "<div class=\"ti-note\">Travel imports and poker trend come from the Poker Helper server. Access is by invitation. The server checks your key once and does not keep it.</div><div class=\"ti-row\">" + (Be.token() ? "<span>Logged in.</span><button data-act=\"logout\">Log out</button>" : "<button data-act=\"login\">Log in with the key</button>") + "</div><div id=\"ti-bemsg\" class=\"ti-note\"></div>")
            + box("General", "<div class=\"ti-grid\">" + num("historyDays", st.historyDays, "History days (logs)") + num("wasteDays", st.wasteDays, "Waste window, days") + num("drugCdHours", st.drugCdHours, "Average drug cooldown, h", 0.1) + num("projectMonths", st.projectMonths, "Projection months") + "<label>Job: count from <input type=\"date\" data-set=\"jobSince\" value=\"" + esc(st.jobSince) + "\"></label></div>")
            + box("Training plan", "<div class=\"ti-note\">From each date, the projection trains this stat.</div>" + planRows + "<button data-act=\"addplan\">Add a row</button>")
            + box("Stat targets", tgRows + "<button data-act=\"addtarget\">Add a target</button>")
            + box("Your item prices", "<div class=\"ti-note\">These prices replace the item market price (for example Birth Certificate, id 1336, sold to the NPC for $62,500).</div>" + prRows + "<button data-act=\"addprice\">Add a price</button>")
            + box("Travel", "<div class=\"ti-grid\">" + num("maxHours", st.maxHours, "Max round trip, h", 0.5) + num("earlyMin", st.earlyMin, "Arrive before restock, min") + num("feePct", st.feePct, "Sell fee, %", 0.1) + "<label>Flight <select data-set=\"method\">" + method + "</select></label></div>")
            + "<div class=\"ti-row\"><button data-act=\"save\" class=\"ti-primary\">Save settings</button><button data-act=\"clear\">Delete cached data</button></div><div id=\"ti-savemsg\" class=\"ti-note\"></div>";
    }

    function readSettingsForm(root) {
        const st = Settings.get();
        root.querySelectorAll("[data-set]").forEach((el) => {
            const k = el.getAttribute("data-set");
            st[k] = el.type === "number" ? Number(el.value) : el.value;
        });
        st.plan = [...root.querySelectorAll("[data-plan]")].map((r) => ({ from: r.querySelector("input").value, stat: r.querySelector("select").value })).filter((p) => p.from);
        st.targets = [...root.querySelectorAll("[data-target]")].map((r) => ({ stat: r.querySelector("select").value, value: Number(r.querySelector("input").value) })).filter((t) => t.value > 0);
        const prices = {};
        root.querySelectorAll("[data-price]").forEach((r) => {
            const [a, b] = r.querySelectorAll("input");
            if (Number(a.value) > 0 && Number(b.value) > 0) prices[Number(a.value)] = Number(b.value);
        });
        st.prices = prices;
        st.historyDays = Math.min(120, Math.max(7, st.historyDays || 30));
        st.wasteDays = Math.min(st.historyDays, Math.max(3, st.wasteDays || 14));
        return st;
    }

    const RENDER = { stats: tabStats, crimes: tabCrimes, travel: tabTravel, racing: tabRacing, job: tabJob, merits: tabMerits, waste: tabWaste, income: tabIncome, poker: tabPoker, settings: tabSettings };
    const NEEDS_LOGS = new Set(["stats", "crimes", "travel", "job", "waste", "income"]);

    const Panel = {
        el: null,
        tab: lsGet(LS.tab) || "stats",
        seq: 0,
        open() {
            if (!this.el) this.build();
            this.el.style.display = "flex";
            this.show(this.tab, false);
            if (Api.key()) this.syncLogs(false);
        },
        close() { if (this.el) this.el.style.display = "none"; },
        build() {
            const el = document.createElement("div");
            el.id = "ti-overlay";
            el.innerHTML = "<div id=\"ti-panel\"><div id=\"ti-head\"><h2>Torn Insights <small>v" + VERSION + "</small>"
                + "<span style=\"color:#888;font-size:11px;font-weight:400;margin-left:10px\">Like the script? Send a Xanax to <a href=\"https://www.torn.com/profiles.php?XID=4192025\" target=\"_blank\" style=\"color:#cc3333;text-decoration:none\">eugene_s [4192025]</a></span>"
                + "</h2><button data-act=\"refresh\" title=\"Load new data\">Refresh</button><button data-act=\"close\" title=\"Close\">✕</button></div>"
                + "<div id=\"ti-tabs\">" + TABS.map(([k, l]) => "<button data-tab=\"" + k + "\">" + l + "</button>").join("") + "</div>"
                + "<div id=\"ti-status\"></div><div id=\"ti-body\"></div></div>";
            el.addEventListener("click", (e) => this.onClick(e));
            document.body.appendChild(el);
            this.el = el;
            Sync.onProgress = (m) => this.status(m);
        },
        status(msg, isErr) {
            const s = this.el && this.el.querySelector("#ti-status");
            if (!s) return;
            s.textContent = msg || "";
            s.className = isErr ? "ti-err" : "";
        },
        async syncLogs(force) {
            try {
                await Sync.all(force);
                this.status("Updated " + new Date().toLocaleTimeString() + ". API calls this session: " + Api.calls + ".");
                if (NEEDS_LOGS.has(this.tab)) this.show(this.tab, false);
            } catch (e) {
                this.status(e.message, true);
            }
        },
        async show(tab, force) {
            this.tab = tab;
            lsSet(LS.tab, tab);
            this.el.querySelectorAll("#ti-tabs button").forEach((b) => b.classList.toggle("ti-on", b.getAttribute("data-tab") === tab));
            const body = this.el.querySelector("#ti-body");
            const my = ++this.seq;
            if (tab !== "settings" && !Api.key()) {
                body.innerHTML = box("Start", "<div class=\"ti-note\">Add your API key in Settings.</div>");
                return;
            }
            if (body.getAttribute("data-shown") !== tab || tab === "settings") {
                body.removeAttribute("data-shown");
                body.innerHTML = "<div class=\"ti-note\">Loading…</div>";
            }
            try {
                const html = await RENDER[tab](force);
                if (my !== this.seq) return;
                body.innerHTML = html;
                body.setAttribute("data-shown", tab);
                if (tab === "settings") this.fillItemNames();
            } catch (e) {
                if (my !== this.seq) return;
                body.innerHTML = box("Error", "<div class=\"ti-err\">" + esc(e.message) + "</div>");
                body.setAttribute("data-shown", tab);
            }
        },
        async fillItemNames() {
            try {
                const { byId } = await itemsCtx(false);
                this.el.querySelectorAll(".ti-iname").forEach((s) => {
                    const it = byId.get(Number(s.getAttribute("data-id")));
                    s.textContent = it ? it.name : "";
                });
            } catch (e) { }
        },
        async onClick(e) {
            if (e.target === this.el) return this.close();
            const t = e.target.closest("[data-tab],[data-act]");
            if (!t) return;
            const tab = t.getAttribute("data-tab");
            if (tab) return this.show(tab, false);
            const act = t.getAttribute("data-act");
            const body = this.el.querySelector("#ti-body");
            const msg = (id, m, err) => { const x = body.querySelector(id); if (x) { x.textContent = m; x.className = err ? "ti-err" : "ti-note"; } };
            if (act === "close") return this.close();
            if (act === "refresh") {
                await this.syncLogs(true);
                return this.show(this.tab, true);
            }
            if (act === "savekey") {
                const v = body.querySelector("#ti-key").value.trim();
                if (!/^[A-Za-z0-9]{16}$/.test(v)) return msg("#ti-keymsg", "The key must have 16 letters and digits.", true);
                lsSet(LS.key, v);
                try {
                    const b = await Api.get("/user/basic");
                    await Api.get("/user/log?limit=1");
                    msg("#ti-keymsg", "OK: " + b.profile.name + " [" + b.profile.id + "]. Logs are readable. Loading data…");
                    this.syncLogs(false);
                } catch (err) {
                    msg("#ti-keymsg", err.message + (err.code === 16 ? " Logs need a Full key or a Custom key with log." : ""), true);
                }
                return;
            }
            if (act === "login") {
                try {
                    const u = await Be.login();
                    msg("#ti-bemsg", "Logged in as " + u.name + ".");
                    return this.show("settings");
                } catch (err) {
                    return msg("#ti-bemsg", err.message, true);
                }
            }
            if (act === "logout") {
                await Be.logout();
                return this.show("settings");
            }
            if (act === "save" || act === "addplan" || act === "addtarget" || act === "addprice" || act.startsWith("del")) {
                const st = readSettingsForm(body);
                if (act === "addplan") st.plan.push({ from: TI.ymd(nowTs()), stat: "strength" });
                if (act === "addtarget") st.targets.push({ stat: "strength", value: 10000000 });
                if (act === "addprice") st.prices[0] = 0;
                if (act === "delplan") st.plan.splice(Number(t.getAttribute("data-i")), 1);
                if (act === "deltarget") st.targets.splice(Number(t.getAttribute("data-i")), 1);
                if (act === "delprice") delete st.prices[t.getAttribute("data-id")];
                Settings.set(st);
                await this.show("settings");
                if (act === "save") msg("#ti-savemsg", "Saved.");
                return;
            }
            if (act === "clear") {
                await Kv.clear();
                return msg("#ti-savemsg", "Cached data deleted. Press Refresh to load it again.");
            }
        },
    };

    function injectCSS() {
        if (document.getElementById("ti-css")) return;
        const s = document.createElement("style");
        s.id = "ti-css";
        s.textContent = `
#ti-overlay{position:fixed;inset:0;background:rgba(0,0,0,.6);z-index:999999;display:none;align-items:flex-start;justify-content:center;padding:20px 8px;box-sizing:border-box;overflow:auto}
#ti-panel{background:#1d1f21;color:#ddd;width:100%;max-width:1000px;border-radius:6px;border:1px solid #444;font:12px/1.45 Arial,sans-serif;box-shadow:0 8px 30px rgba(0,0,0,.6);text-align:left}
#ti-panel div,#ti-panel span,#ti-panel b,#ti-panel i,#ti-panel label,#ti-panel table,#ti-panel thead,#ti-panel tbody,#ti-panel tr,#ti-panel td,#ti-panel th,#ti-panel h2,#ti-panel h3,#ti-panel pre{color:inherit;background-color:transparent;font-family:inherit}
#ti-panel #ti-head{display:flex;align-items:center;gap:6px;padding:8px 10px;border-bottom:1px solid #333}
#ti-panel #ti-head h2{flex:1;margin:0;font-size:15px;color:#eee}
#ti-panel #ti-head h2 small{color:#888;font-weight:400}
#ti-panel button,#ti-panel select,#ti-panel input{background:#2c2f33;color:#ddd;border:1px solid #555;border-radius:4px;padding:4px 8px;font-size:12px}
#ti-panel option{background:#2c2f33;color:#ddd}
#ti-panel button{cursor:pointer}
#ti-panel button:hover{background:#3a3e44}
#ti-panel .ti-primary{background:#24695f;border-color:#2a8c82}
#ti-panel #ti-tabs{display:flex;flex-wrap:wrap;gap:4px;padding:8px 10px;border-bottom:1px solid #333}
#ti-panel #ti-tabs .ti-on{background:#24695f;border-color:#2a8c82;color:#fff}
#ti-panel #ti-status{padding:4px 10px;color:#9ab;min-height:16px}
#ti-panel #ti-status.ti-err,#ti-panel .ti-err{color:#e57373}
#ti-panel #ti-body{padding:6px 10px 14px}
#ti-panel .ti-box{border:1px solid #333;border-radius:5px;padding:8px;margin:8px 0;background:#232629}
#ti-panel .ti-box h3{margin:0 0 6px;font-size:13px;color:#7fd1c6}
#ti-panel .ti-scroll{overflow-x:auto}
#ti-panel .ti-t{border-collapse:collapse;width:100%}
#ti-panel .ti-t th,#ti-panel .ti-t td{border:0;border-bottom:1px solid #333;padding:3px 6px;vertical-align:top;white-space:nowrap;color:#ddd;background:transparent}
#ti-panel .ti-t td:not(:first-child),#ti-panel .ti-t th:not(:first-child){text-align:right}
#ti-panel .ti-t th{color:#aaa;font-weight:600;text-align:left}
#ti-panel .ti-t td b,#ti-panel .ti-kv b{color:#fff}
#ti-panel small,#ti-panel .ti-t small,#ti-panel .ti-note,#ti-panel .ti-kv span{color:#999}
#ti-panel .ti-note{margin-top:6px}
#ti-panel a,#ti-panel .ti-note a{color:#7fd1c6}
#ti-panel .ti-kv{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:4px 16px}
#ti-panel .ti-kv div{display:flex;justify-content:space-between;gap:8px;border-bottom:1px dotted #333;padding:2px 0}
#ti-panel .ti-row{display:flex;flex-wrap:wrap;align-items:center;gap:6px;margin:4px 0}
#ti-panel .ti-grid{display:grid;grid-template-columns:repeat(auto-fill,minmax(230px,1fr));gap:6px}
#ti-panel .ti-grid label{display:flex;justify-content:space-between;align-items:center;gap:6px}
#ti-panel .ti-grid input,#ti-panel .ti-grid select{width:110px}
#ti-panel .ti-bar{display:inline-block;width:60px;height:6px;background:#333;border-radius:3px;margin-right:6px;vertical-align:middle}
#ti-panel .ti-bar i{display:block;height:100%;background:#2a8c82;border-radius:3px}
`;
        document.head.appendChild(s);
    }

    const TI_ICON_SVG = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 24 24" width="24" height="24"><g fill="#fff"><rect x="3" y="13" width="4" height="8" rx="1"/><rect x="10" y="8" width="4" height="13" rx="1"/><rect x="17" y="3" width="4" height="18" rx="1"/></g></svg>`;

    function main() {
        injectCSS();
        PAGE.registerEugeneScript({
            id: "ti",
            name: "Torn Insights",
            color: "#2a8c82",
            colorDark: "#124540",
            hoverColor: "#35a89c",
            iconSVG: TI_ICON_SVG,
            onClick: () => Panel.open(),
        });
        PAGE.mountEugeneFooterMenu();
        document.addEventListener("keydown", (e) => {
            if (e.key === "Escape") Panel.close();
        });
    }

    if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", main);
    else main();

})();
