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
