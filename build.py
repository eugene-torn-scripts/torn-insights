import os

ROOT = os.path.dirname(os.path.abspath(__file__))
VERSION = "0.1.0"
NAME = "torn-insights"
RAW = "https://raw.githubusercontent.com/eugene-torn-scripts/torn-insights/main/torn-insights.user.js"
CORE = ["util.js", "stats.js", "racing.js", "crimes.js", "job.js", "merits.js", "waste.js", "travel.js", "income.js"]
APP = ["footer.js", "data.js", "ui.js"]

HEADER = f"""// ==UserScript==
// @name         Torn Insights
// @namespace    https://github.com/eugene-torn-scripts/torn-insights
// @version      {VERSION}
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
// @downloadURL  {RAW}
// @updateURL    {RAW}
// ==/UserScript==
"""

LICENSE_NOTE = """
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
"""


def read(*p):
    return open(os.path.join(ROOT, *p)).read().rstrip() + "\n"


parts = [HEADER, LICENSE_NOTE, "/* eslint-disable no-undef */\n"]
for f in CORE:
    parts.append(read("src", "core", f))
parts.append("(function () {\n    \"use strict\";\n    const TI = globalThis.TornInsights;\n    const VERSION = \"" + VERSION + "\";\n\n")
for f in APP:
    parts.append(read("src", "app", f))
parts.append("})();\n")
open(os.path.join(ROOT, NAME + ".user.js"), "w").write("\n".join(parts))
print("built", VERSION)
