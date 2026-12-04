# Torn Insights

A userscript for [Torn City](https://www.torn.com) that answers questions about your own account in one panel. It works on desktop (Tampermonkey, Violentmonkey) and in Torn PDA.

Open it from the footer menu (the bar chart icon).

## Tabs

| Tab | What it shows |
|---|---|
| Stats | Battle stats, gain in the last 7 days, energy per day, gain per 1,000 E, a projection to the end of each month with your training plan, and the dates for your stat targets. |
| Crimes | $ per nerve for every crime and target (money + items − materials), success rate, nerve per skill level, and the date for the next level and level 100. |
| Travel | Routes up to your maximum round trip: the best export (buy at home, sell to the foreign shop) plus the best import (buy abroad, sell at home), profit per trip and per hour. |
| Racing | Wins and win rate per car, the ETA for Redline (250 wins with 1 car), racing points and the ETA for On Track. |
| Job | Company trainings per day, working stats from trainings and from daily pay, job points per day. |
| Merits | Every honor and medal that you do not have yet and that has a number in your personal stats, with progress and an ETA from your 30-day pace. |
| Waste | Natural energy and nerve lost to a full bar, idle drug cooldown, idle booster cooldown. |
| Income | Income per day (and per hour, where the time is known) from crimes, travel imports, missions, mugging, job pay and poker. |
| Poker | Poker results by stake and by day, and the result of hands that you played after the Poker Helper said fold. |

## Install

Install from the raw file: <https://raw.githubusercontent.com/eugene-torn-scripts/torn-insights/main/torn-insights.user.js>

## API key

Use a separate key for this script. The logs need a **Full** key or a **Custom** key with the `log` selection. The Settings tab has a link that makes a Custom key with only the selections the script uses.

The key stays on your device. The script calls `api.torn.com` at most about 55 times per minute. The first load reads up to 30 days of logs and your races (about 60–90 calls), after that it reads only new rows. The data is kept in your browser (IndexedDB).

## Server features

Travel imports (stock, restock times) and the poker trend come from the Poker Helper server. Access is by invitation. The server checks your key once at login and does not keep it. Everything else works without the server.

## Settings

- History days for the logs, the waste window, the average drug cooldown, the projection length.
- The training plan (from a date, train a stat) and stat targets.
- Your own item prices (for example a price that an NPC pays). They replace the item market price.
- Travel: maximum round trip, how early you arrive before a restock, the sell fee, the flight type.
- The start date for the job numbers.

## Development

The source is in `src/`. `python3 build.py` writes `torn-insights.user.js`. Bump `VERSION` in `build.py` for every change.

Tests for the calculations: `node test/core.test.js` or, on macOS, `jsc test/core.test.js` from the repo folder.

## License

GPL-3.0-or-later.
