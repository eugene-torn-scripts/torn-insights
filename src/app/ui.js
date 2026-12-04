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
