const ROOT = typeof __dirname !== "undefined" ? __dirname + "/../src/core/" : "src/core/";
const FILES = ["util", "stats", "racing", "crimes", "job", "merits", "waste", "travel", "income"];
if (typeof load === "function") FILES.forEach((f) => load(ROOT + f + ".js"));
else FILES.forEach((f) => require(ROOT + f + ".js"));
const TI = globalThis.TornInsights;
const out = typeof print === "function" ? print : console.log;
let failed = 0;
let passed = 0;
function eq(name, got, want) {
    const ok = typeof want === "number" ? Math.abs(got - want) < 1e-6 * Math.max(1, Math.abs(want)) : JSON.stringify(got) === JSON.stringify(want);
    if (ok) passed++;
    else { failed++; out("FAIL " + name + ": got " + JSON.stringify(got) + ", want " + JSON.stringify(want)); }
}
const D = TI.DAY;
const NOW = 1800000000;

eq("effStat below cap", TI.stats.effStat(1e6), 1e6);
eq("effStat above cap is smaller", TI.stats.effStat(1e8) < 1e8 && TI.stats.effStat(1e8) > 5e7, true);
const gymRows = [
    { t: NOW - 2 * D, y: 5300, d: { energy_used: 100, strength_before: "1000000", strength_increased: 5000 } },
    { t: NOW - D, y: 5300, d: { energy_used: 100, strength_before: "1005000", strength_increased: 5020 } },
    { t: NOW - D, y: 5300, d: { trains: 1 } },
];
const tr = TI.stats.gymTrains(gymRows);
eq("gymTrains skips rows without energy", tr.length, 2);
eq("energyPerDay", TI.stats.energyPerDay(tr, NOW, 7), 200 / 7);
const k = TI.stats.fitK(tr);
eq("fitK positive", k > 0, true);
eq("planStat picks latest start", TI.stats.planStat([{ from: "2027-01-01", stat: "speed" }, { from: "2020-01-01", stat: "strength" }], NOW), "speed");
eq("planStat none before first", TI.stats.planStat([{ from: "2099-01-01", stat: "speed" }], NOW), null);
const pr = TI.stats.project({ stats: { strength: 1e6, defense: 1, speed: 1, dexterity: 1 }, k, plan: [], ePerDay: 1000, now: NOW, days: 40, targets: [{ stat: "strength", value: 1.1e6 }, { stat: "strength", value: 1e12 }], fallbackStat: "strength" });
eq("project hits reachable target", pr.hits.length, 1);
eq("project keeps unreachable target", pr.missed.length, 1);
eq("project has month ends", pr.monthEnds.length >= 1, true);
eq("project grows only the planned stat", pr.stats.speed, 1);

eq("subOf hustling game", TI.crimes.subOf("winning on Shell Game"), "Shell Game");
eq("subOf setup", TI.crimes.subOf("recruiting a shill"), "Setup (audience, shills)");
eq("subOf shoplifting", TI.crimes.subOf("shoplifting from the Jewelry Store"), "Jewelry Store");
eq("subOf search", TI.crimes.subOf("searching the trash"), "trash");
eq("subOf forgery", TI.crimes.subOf("drafting a Birth Certificate"), "Birth Certificate");
eq("subOf fallback", TI.crimes.subOf("x"), "x");
eq("crimeOf forgery", TI.crimes.crimeOf("sealing a Birth Certificate"), "Forgery");
eq("crimeOf other", TI.crimes.crimeOf("doing something new"), "Other");
const price = (id) => ({ 1: 1000, 2: 50 })[id] || 0;
const crimeRows = [
    { t: NOW - 100, y: 9020, d: { crime_action: "signing a Birth Certificate", nerve: 5, items_gained: { 1: 2 } } },
    { t: NOW - 99, y: 9310, d: { items_used: { 2: 1 } } },
    { t: NOW - 50, y: 9015, d: { crime_action: "winning on Shell Game", nerve: 2, money_gained: 300 } },
    { t: NOW - 40, y: 9030, d: { crime_action: "losing on Shell Game", nerve: 2, money_lost: 100 } },
    { t: NOW - 30, y: 9150, d: { crime_action: "drafting a Birth Certificate", nerve: 5 } },
    { t: NOW - 20 * D, y: 9010, d: { crime_action: "drafting a Birth Certificate", nerve: 5 } },
];
const cs = TI.crimes.summary(crimeRows, price, NOW - D);
const bc = cs.bySub.find((g) => g.key === "Forgery | Birth Certificate");
eq("crime net includes items minus materials", bc.net, 2000 - 50);
eq("crime per nerve", bc.perNerve, 1950 / 10);
eq("crime success pct", bc.okPct, 0.5);
const sg = cs.bySub.find((g) => g.key === "Hustling | Shell Game");
eq("money lost counts", sg.net, 200);
eq("window excludes old rows", cs.total.n, 4);
const lv = [
    { t: NOW - 3 * D, y: 9005, d: { crime: "forgery", skill_level: 10 } },
    { t: NOW - 2 * D, y: 9005, d: { crime: "forgery", skill_level: 11 } },
    { t: NOW - D, y: 9005, d: { crime: "forgery", skill_level: 12 } },
];
const att = [];
for (let i = 0; i < 60; i++) att.push({ t: NOW - 3 * D + i * 3600, crime: "Forgery", nerve: 5 });
const se = TI.crimes.skillEta(lv, [{ slug: "forgery", name: "Forgery", level: 12.5 }, { slug: "hustling", name: "Hustling", level: 100 }, { slug: "cracking", name: "Cracking", level: 3 }], att, NOW);
eq("skillEta skips level 100", se.length, 2);
eq("skillEta gives a date", se[0].maxAt > NOW, true);
eq("skillEta no data", se[1].maxAt, undefined);

const job = TI.job.summary(
    [{ t: NOW - 0.5 * D, d: { working_stats_received: ",25,50" } }, { t: NOW - 1.5 * D, d: { working_stats_received: ",25,50" } }],
    [{ t: NOW - 0.5 * D, d: { working_stats_received: "0,20,40", job_points: 8, pay: 100 } }],
    NOW - 2 * D, NOW);
eq("job trains per day", job.trainsPerDay, 1);
eq("job stats per day", job.statsPerDay, (150 + 60) / 2);
eq("job hist", job.hist, { 0: 0, 1: 2, 2: 0 });

eq("merit attacks", TI.merits.match("Win 4,000 attacks").stats, ["attackswon"]);
eq("merit target", TI.merits.match("Win 4,000 attacks").target, 4000);
eq("merit travel country", TI.merits.match("Travel to Argentina 50 times").stats, ["argtravel"]);
eq("merit travel target", TI.merits.match("Travel to Argentina 50 times").target, 50);
eq("merit drug", TI.merits.match("Use 50 Cannabis").stats, ["cantaken"]);
eq("merit unknown one word", TI.merits.match("Use 50 Widgets"), null);
eq("merit defend", TI.merits.match("Successfully defend against 50 attacks").target, 50);
eq("merit 007", TI.merits.match("Achieve 1,000 attacks and 1,000 defends").val({ attackswon: 900, attackslost: 50, attacksdraw: 10, defendswon: 10, defendslost: 900, defendsstalemated: 3 }), 913);
eq("merit days in air", TI.merits.match("Spend 10 days in the air").val({ timespenttraveling: 5 * D }), 5);
const cands = TI.merits.candidates(
    [{ id: 1, name: "A", description: "Win 100 attacks" }, { id: 2, name: "B", description: "Achieve 5,000 theft crimes", crimes_version: "v1" }, { id: 3, name: "C", description: "Win 10 attacks" }],
    [{ id: 1, name: "M", description: "Earn 2,500 racing points" }], [3], []);
eq("merit candidates skip owned and v1", cands.map((c) => c.kind + c.id), ["honor1", "medal1"]);
const eta = TI.merits.eta(cands, { attackswon: 40, racingpointsearned: 2500 }, { attackswon: 10, racingpointsearned: 2400 }, 30, {});
eq("merit eta done first", eta[0].days, 0);
eq("merit eta pace", eta[1].days, 60);

const bar = { interval: 600, increment: 5, maximum: 150 };
const en = TI.waste.energy({ bar, gainRows: [{ t: NOW - 100, y: 2290, d: {} }], useRows: [{ t: NOW - 50, d: { energy_used: 300 } }], since: NOW - D, now: NOW });
eq("energy regen", en.regen, 720);
eq("energy wasted", en.wasted, 720 + 250 - 300);
eq("drug idle", TI.waste.drugIdle([{ t: NOW - 10 * 3600 }], NOW - D, NOW, 7).idleHours, 14 + 3);
eq("booster hours parse", TI.waste.boosterHours("Increases happiness by 2,500 and booster cooldown by 6 hours."), 6);
eq("booster minutes parse", TI.waste.boosterHours("booster cooldown by 30 minutes"), 0.5);
eq("booster hours none", TI.waste.boosterHours("Doubles happiness."), 0);
const bi = TI.waste.boosterIdle([{ t: NOW - 10 * 3600, d: { item: 9 } }], { 9: 6 }, NOW - 2 * D, NOW, 24);
eq("booster idle after burn-in", bi.idleHours, 14 + 4);

eq("method airstrip", TI.travel.methodFromDepart({ d: { destination: 8, origin: 1, duration: 6960 } }), 0.7);
eq("method default", TI.travel.methodFromDepart(null), 0.7);
eq("fillCost stops at max price", TI.travel.fillCost([{ price: 10, amount: 3 }, { price: 12, amount: 5 }, { price: 20, amount: 5 }], 10, 15), { n: 8, cost: 90 });
const items = [{ id: 5, name: "Bag", type: "Enhancer", value: { market_price: 100, shops: [{ country: "Hawaii", shop: "General Store", sell_price: 150, buy_price: 200 }] } }];
const haw = TI.travel.COUNTRIES.find((c) => c.code === "haw");
eq("export uses listings", TI.travel.exportOptions(items, haw, { capacity: 28, listings: { 5: [{ price: 90, amount: 10 }] } })[0].profit, 600);
eq("export uses avg price without listings", TI.travel.exportOptions(items, haw, { capacity: 28 })[0].units, 28);
const stock = [{ c: "haw", id: 7, n: "Fin", p: 10, q: 0, inPct: 0.5, restockSize: 20 }, { c: "haw", id: 8, n: "Rare", p: 10, q: 0, inPct: 0.01 }];
const imps = TI.travel.importOptions(stock, haw, { price: () => 20, capacity: 28 });
eq("import skips rare stock", imps.length, 1);
eq("import units limited by restock size", imps[0].units, 20);
eq("import fee", TI.travel.importOptions(stock, haw, { price: () => 20, capacity: 28, feePct: 50 }).length, 0);
const rs = TI.travel.routes({ items, stock, price: () => 20, capacity: 28, mult: 0.7, maxHours: 5, earlyMin: 15 });
eq("routes include hawaii", rs.find((r) => r.country.code === "haw").profit, 1400 + 200);

const mine = [];
for (let i = 0; i < 100; i++) mine.push({ t: NOW - i * 3600, car: 1, pos: i % 5 === 0 ? 1 : 3, field: 6 });
const cars = TI.racing.cars([{ id: 1, car_item_name: "NSX", races_entered: 500, races_won: 240 }, { id: 2, car_item_name: "Old", races_entered: 10, races_won: 1, is_removed: true }], mine, NOW);
eq("racing removed cars skipped", cars.length, 1);
eq("racing recent pct", cars[0].recentPct, 0.2);
eq("redline races", TI.racing.redline(cars, mine, NOW).races, 50);

const inc = TI.income.summary({ now: NOW, since: NOW - 2 * D, price: () => 100, crimes: { net: 1000, nerve: 10 }, abroadBuys: [{ t: NOW - D, d: { item: 1, quantity: 2, cost_total: 50 } }], departs: [{ t: NOW - D, d: { duration: 3600 } }], missions: [], attacks: [], jobPay: [] });
eq("income travel per hour", inc.rows.find((r) => r.key === "Travel (imports)").perHour, 150);
eq("income total per day", inc.totalPerDay, (1000 + 150) / 2);

out(passed + " passed, " + failed + " failed");
if (failed && typeof process !== "undefined") process.exit(1);
