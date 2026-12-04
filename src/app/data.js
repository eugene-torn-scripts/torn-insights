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
