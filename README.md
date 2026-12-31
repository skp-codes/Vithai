# Vithai

*Vithai* (விதை, "seed"): plant a little every month and watch it grow.

Vithai is a household investment planner for Indian mutual funds, gold ETFs and Nifty 50 stocks:

1. **Setup.** Enter your monthly amount and split it across large cap, mid/small cap, debt, international, gold and Nifty 50 stocks. You can exclude fund houses (for example ICICI or SBI).
2. **Fund dashboard.** Every Direct-Growth fund in each slot is ranked on the metrics you choose: the NAV-based metrics plus **every number column in your Tickertape mutual fund export** (searchable, with ↑/↓ to set whether higher or lower is better). Defaults are long-term returns, Sharpe/Sortino, drawdown and cost. You can tick, untick and weight any metric, pin a fund, or reset to the Vithai default.
3. **Monthly plan.** Each person has their own plan for each month. Pick a month to see what's due: the funds in each section (several per section if you like), the Nifty 50 shares due that month, and your US basket. A new month starts as a draft copied from last month; add, drop or change any fund or amount just for that month. Record what you actually bought, including **extra purchases** of any fund that wasn't in the plan ("+ Add fund or extra purchase", then enter units, NAV and date), and edit or delete any purchase later (deleting asks first). Each fund row has **Units bought** and **NAV paid** boxes, and each US stock row **Qty bought** and **Price paid**, so you can type what you actually got and save the whole section at once. Recorded rows stay filled in (shaded) with what you entered, in any month: change them and Save to correct them, or clear the quantity to delete. What you paid never changes when prices are updated; the Portfolio estimates gains from the latest prices. Every page title shows whose it is, e.g. *Sharath's portfolio*.
   - **Nifty 50 plan** (like the Excel planner): whole shares on a schedule, e.g. *HDFCBANK 1 every month, ICICIBANK 1 every 2 months, ULTRACEMCO 1 every 24 months*, worked out from your monthly budget and index weights, with first-buy months staggered so each month costs about the same. Every stock's shares, frequency and first month are editable. **Full schedule** shows the next 12 months as a grid and downloads it as Excel. Fractional monthly or weekly buying by index weight is also available. For any one month you can **Skip** a due stock that doesn't fit the budget and **+ Add a Nifty 50 stock** (any constituent, any quantity) instead; the section shows the month's budget, planned buys, **budget remaining** and what's been bought so far.
4. **Portfolio.** Shows invested amount, current value, gain, XIRR, and actual versus target allocation, plus **All purchases** (filter by month, section or name) where you can edit or delete any of your own entries. **Export…** downloads your own portfolio, any sharing member's, or the whole household's as Excel (.xlsx), OpenDocument (.ods), CSV, TSV or JSON: every purchase with member, date, quantity, buy price, total cost, current price, current value, profit, profit % and annualised return, plus holdings and summary (with XIRR) sheets.
5. **Household.** Works like MealPilot. Anyone can ask to start a household; the **site admin** (`skp1980`) approves it on the **Site admin** page before they can start. Others join with the household name or invite code, and the household admin approves them (and is emailed when email is set up). Household names are unique. Everyone signs in with a **username or email**; email is optional (it's used for backups and notifications). Each member decides whether others in the household can see their portfolio. On the Portfolio page, "Showing" switches between your own portfolio, any member who shares theirs, and a combined **Household** view (everyone who shares, plus you) with a by-member breakdown. Members who keep theirs private are left out of the household totals.
6. **Indian stocks and US stocks dashboards.** Built from your Tickertape stock screener exports (about 250 columns for India and 75 for the US). Rank stocks on any metrics with your own weights and directions, limit to the top N by market cap or to chosen sectors, and open any stock to see every field.
7. **Optional US stocks slot.** Turn it on in Setup, set the rupee–dollar rate, and add stocks to your US basket from the US dashboard. The monthly plan splits the slot across the basket, and the portfolio values the holdings in rupees.
8. **Data page.** A **Vithai export** bookmark exports *every* column from each Tickertape screener. Tickertape caps each export at 45 columns, so the bookmark makes several files. Drop all the files on the Data page and Vithai joins them back together.

## How the data works

| Data | Source | Freshness |
|---|---|---|
| NAVs, returns (1Y, 3Y, 5Y, 10Y CAGR), 3Y rolling returns, volatility, Sharpe, Sortino, max drawdown, % below ATH, gold ETF tracking error | Computed from each scheme's full daily NAV history from [mfapi.in](https://www.mfapi.in/), which mirrors AMFI | Twice a day, via a GitHub Action |
| Expense ratio, AUM, exit load (key funds and all major gold ETFs) | Researched values in `data/seed-facts.json` | When updated in the repo |
| Expense ratio, AUM, exit load, alpha, PE, YTM, holdings mix (everything else) | Your **Tickertape screener export**, uploaded on the Fund dashboard | Whenever you upload, about monthly |
| Overrides (expense ratio, subscription status such as "closed to new SIPs") | Edited in the app by a household admin | Any time |
| Indian and US stock data | Tickertape stock screener exports, loaded on the Data page; stored compressed in Cloudflare KV | Whenever you load new exports |
| Nifty 50 weights and prices | Seeded on 2 Nov 2026; update on the Monthly plan page by pasting from NSE | Before you buy |

Priority when values clash: **edited in app > researched > Tickertape**. Tickertape exports don't separate Direct and Regular plans and use 0 for missing values, so they only fill gaps.

Tickertape and Kite are not connected automatically. Tickertape has no public API, and Kite logins can only be used by apps on Zerodha's paid Kite Connect API. You can add Kite Connect later to import holdings.

## Architecture

- **Cloudflare Worker** (`src/worker.js`) serves the static front-end from `public/` and the JSON API under `/api/*`.
- **Cloudflare D1** (SQLite) stores users, households, sessions, settings, purchases, the fund universe and metrics, and facts.
- **GitHub Action** (`.github/workflows/refresh-data.yml`) runs `scripts/refresh.mjs` twice a day. It downloads NAV histories, computes metrics and posts them to `/api/admin/ingest` using a shared secret.
- The front-end is plain JavaScript modules with no build step. The metrics and ranking code in `public/js/` is shared by the browser and the refresh script.

## Deploy (first time)

You need a free Cloudflare account and Node.js 20+. On Windows PowerShell, use `npx.cmd` instead of `npx`.

```powershell
git clone https://github.com/skp-codes/Vithai.git
cd Vithai
npm install
npx wrangler login

# 1. Create the database, then paste the printed database_id into wrangler.toml
npx wrangler d1 create vithai

# 2. Create the store for Tickertape data, then paste the printed id into wrangler.toml (kv_namespaces)
npx wrangler kv namespace create DATA

# 3. Create the tables and seed the Nifty 50 list
npx wrangler d1 migrations apply vithai --remote

# 4. Set the secret the data refresh uses (any long random string; keep a copy for step 5)
npx wrangler secret put INGEST_TOKEN

# 5. The site admin (approves new households). The username is in wrangler.toml (SITE_ADMIN_USERNAME);
#    the email is a secret so it isn't published in this public repo:
npx wrangler secret put SITE_ADMIN_EMAIL
#    Optional recovery key: signing in as the site admin with this password always works,
#    and creates the account if it doesn't exist yet (like MealPilot's ADMIN_PASSWORD)
npx wrangler secret put SITE_ADMIN_PASSWORD

# 6. Deploy. This prints your https://vithai.<you>.workers.dev address
npx wrangler deploy
```

7. **Add the data refresh secrets on GitHub.** In the repo, go to **Settings → Secrets and variables → Actions → New repository secret** and add:
   - `VITHAI_URL`: your site address from step 6, e.g. `https://vithai.<you>.workers.dev`
   - `INGEST_TOKEN`: the same value as in step 4
8. **Load fund data now.** Under **Actions → Refresh fund data → Run workflow**. It takes about 3–5 minutes. After that it runs on its own twice a day.
9. Open the site and sign in as the site admin (`skp1980`, or your site admin email). Other people choose **Start a household** and wait for you to approve them under **Site admin**; you get an email about each one once email is set up.
10. On the **Data** page, drag **Vithai export** to your bookmarks bar, run it on each Tickertape screener, and load the downloaded files.

**Updating later:** `wrangler.toml` holds your own database and KV ids, so keep your edits when pulling:

```powershell
git stash
git pull
git stash pop
npx wrangler d1 migrations apply vithai --remote   # only if migrations/ changed
npx wrangler deploy
```

## Backups and deleting data

On the **Household** page anyone can download or email a full backup of their own data (.json), or download their purchases, plans and allocation as an Excel file. Your own backup always goes to your email. Only a household admin can back up the whole household, and that backup goes to the admin's email.

**Delete all my data** / **Delete all household data** need you to download a backup first and type DELETE. If email is set up, Vithai also emails the backup before deleting: deleting your own data emails your backup to you; an admin deleting household data gets the whole household's backup. To set up email (free with [Resend](https://resend.com), 3,000 emails a month):

```powershell
npx wrangler secret put RESEND_API_KEY          # paste the API key from resend.com
# optional, once you've verified your own domain in Resend:
npx wrangler secret put EMAIL_FROM              # e.g. Vithai <vithai@yourdomain.com>
```

Without a verified domain, Resend's test sender can only email the address you signed up to Resend with.

## Importing Tickertape data: column mapping

The import adapts to whatever columns your files have:

- **Key fields.** For each export type, Vithai lists the fields it relies on: name, ticker, sector, market cap, price, the default ranking metrics, and for funds the expense ratio, AUM, exit load and so on. It shows which column each was matched to and whether it was found, is missing, or is required. You can pick a different column (for example after Tickertape renames one) or choose "not in my file".
- **Rename or leave out any column.** Under "All columns", give a column a different name in Vithai or untick it to drop it.
- **Remembered per household.** Your choices are saved and reused on the next import. If a column you used last time has disappeared or been matched differently, the import tells you.
- **Missing data never breaks ranking.** A missing metric is skipped, and funds or stocks are scored on the rest. The dashboards show what share of rows have each ticked metric and warn when one has no data. If a saved metric isn't in the latest import, you can remove it or point it at another column.

## Household data

Everything you import or edit belongs to your household: the Tickertape datasets, column mapping, fund-fact edits and Nifty 50 weights and prices. Every member sees the latest import, and other households never see it. The fund universe and NAV-based metrics from AMFI are public data and shared by all.

## Tickertape export bookmark

`public/tools/tickertape-export.js` runs in your own signed-in Chrome on a Tickertape screener page. It reads the full filter list, splits it into parts of at most 45 columns (Tickertape's export limit), and for each part ticks those filters and clicks Tickertape's own **Export** button. Files are named `vithai-<mf|in|us>-<date>-partNofM.csv`. The first time, Chrome asks to allow multiple downloads from tickertape.in; choose Allow. If Tickertape changes its page layout, this script is the one place to update.

Tickertape's terms prohibit reproducing the (S&P-licensed) data without permission, so keep Vithai private to your household; don't make it public or commercial with this data in it.

### Custom domain

Add your domain to Cloudflare (Websites → Add a site, then switch the nameservers at your registrar). Then go to **Workers & Pages → vithai → Settings → Domains & Routes → Add → Custom domain** and enter e.g. `vithai.yourdomain.com`. Cloudflare issues the HTTPS certificate automatically. Update the `VITHAI_URL` secret on GitHub to the new address.

## Local development

```powershell
npm install
npx wrangler d1 migrations apply vithai --local
echo INGEST_TOKEN=local-test-token > .dev.vars
npx wrangler dev                 # http://localhost:8787
node tests/make-fixture.mjs      # synthetic data for 18 funds -> data/snapshot.fixture.json
curl -X POST http://localhost:8787/api/admin/ingest -H "authorization: Bearer local-test-token" -H "content-type: application/json" --data @data/snapshot.fixture.json
npm test                         # metrics, ranking and name-matching tests
```

To test against real data locally, run `node scripts/refresh.mjs --out data/snapshot.json` and post that file the same way.

## Default ranking criteria

Each fund's score (0–100) is the weighted average of its percentile on each ticked metric, among eligible funds in the slot. Missing values are skipped and never count as "best". Funds with less than half the criteria data rank below the rest.

| Slot | Eligible | Metrics (weight) |
|---|---|---|
| Large cap | 5+ years old | CAGR 5Y (1.5), 10Y, 3Y, 3Y rolling avg, Sharpe (1.5), Sortino, max drawdown, expense ratio |
| Mid/small | 5+ years, Mid Cap (tick Small Cap to include) | same as large cap |
| Debt | 5+ years, Corporate Bond (tick Banking & PSU to include) | CAGR 3Y (1.5), 5Y, 1Y (0.5), Sharpe (1.5), max drawdown, volatility (0.5), expense ratio (1.5) |
| International | 3+ years | CAGR 3Y (1.5), 5Y, Sharpe (1.5), Sortino, max drawdown, expense ratio |
| Gold ETFs | 3+ years | expense ratio (2), tracking error (2), AUM, CAGR 3Y (0.5) |

Sharpe and Sortino use a 6.5% risk-free rate over the last 3 years. Max drawdown is over the last 5 years.

*Not financial advice. Rankings are backward-looking, and past performance does not guarantee future returns.*

### Monthly plan layout

Sections run in this order: Nifty 50, large cap, mid/small cap, debt, gold, international (then US stocks if you use them). Each section shows only what's **still to buy**. Once you save a purchase it moves to **Bought in <month>**, which lists every purchase that month (Nifty 50 stocks included), grouped by section, with quantity, price and date editable in place. Set a quantity to 0 and save to delete a purchase; the item goes back to Still to buy.

### Choosing ranking metrics

On the Fund dashboard and the stock pages, the metrics in your score are listed as compact rows (direction, weight, remove). **+ Add metrics** opens a searchable list of everything else, grouped (returns, valuation, profitability, risk and so on), so long Tickertape column lists stay out of the way until you need them.

### My ranking filters

Save named sets of filters and metrics ("Save as new filter…" on any ranking panel, or **+ New filter** in Setup → My ranking filters). Each filter belongs to one page: a fund section (large cap, mid/small cap, debt, international funds, gold), Indian stocks (Nifty 50) or US stocks (international), and is only offered there. Pick each page's default (★) in Setup or with "Make this my default"; your plan picks funds using each section's default. Filters can be edited (change it, then Save changes), renamed and deleted from the page or from Setup. Criteria saved by older versions become a filter called "My criteria".

### Look and feel

- **☰ Menu** opens the side menu (Home, Plan, Research, Settings). On a computer it collapses to a slim icon rail and remembers your choice; on a phone it slides in over the page.
- **Home** shows a greeting, this month's progress, portfolio value and gain, progress by section and target vs actual allocation, with quick-action chips.
- **Quick actions** (⚡, top right) has shortcuts (record purchases, add a Nifty 50 stock, export, compare funds, load data, change allocation, open international funds) and **Appearance**: Auto / Light / Dark, six preset colours (Vithai green, Violet, Ocean blue, Saffron, Rose, Graphite) or **Custom colour** (any colour; Vithai derives readable shades for text, buttons, the menu and dark backgrounds). Your choice is saved to your account.
- **Install on your phone:** open Vithai in Chrome, menu ⋮ → *Add to Home screen* (iPhone Safari: Share → *Add to Home Screen*). It appears as **Vithai** with its own icon and opens full screen.

### Rank history

Fund names are tidied everywhere (no "Direct Plan – Growth" or "(erstwhile …)" tails, and ALL-CAPS names shown in normal case).

**Index funds and ETFs** have their own sections (Fund dashboard tabs, Setup allocation and filters, the monthly plan when you allocate to them or buy one, Portfolio and Rank history). The refresh picks AMFI's "Index Funds" (Direct-Growth) and "Other ETFs" schemes that track Indian equity indices (debt, gold/silver and overseas trackers are left out), labels each with the index it tracks, and groups them (Nifty 50, Next 50, Nifty 100, Sensex & BSE, Broad market, Midcap, Smallcap, Factor & smart beta, Sector & theme). Tracking error is measured against the median daily move of all funds following the same index (at least 3 of them). Vithai's default ranks Nifty 50 trackers on tracking error, cost and size; tick other groups to compare those. ETF figures use AMFI NAVs, not traded prices.

**Index filter.** Every section has one, and you can save it in your personal filters:
- Index funds and ETFs: **Index tracked** (exact index, e.g. Nifty 500; overrides the group chips).
- Other fund sections: **Benchmark**, from the Benchmark column of your Tickertape mutual fund export (funds it didn't match have none).
- Indian and US stocks: **Index** membership (Nifty 50, Next 50, 100, 200, 500, Midcap 150, Smallcap 250, LargeMidcap 250, Bank, IT; S&P 500; Nasdaq-100 and Dow Jones 30 when Wikipedia has a ticker table for them, which it currently doesn't). The refresh downloads the member lists from niftyindices.com and Wikipedia (S&P 500 also from the datasets/s-and-p-500-companies list) and keeps the last good copy if a source fails; stocks are matched by the Ticker column. Nifty 50 also works from your household's Nifty 50 list.

**Refresh data now.** The site admin gets a Data refresh card (Site admin page, Data page, and Quick actions) with a button that starts the GitHub refresh workflow and shows its progress. It needs a `GITHUB_TOKEN` secret: a fine-grained token for this repo with Actions: Read and write (`npx wrangler secret put GITHUB_TOKEN`). Optional `GITHUB_REPO` / `GITHUB_REF` vars default to skp-codes/Vithai and main.

**Latest prices.** The refresh (twice a day) also downloads NSE's daily closing prices for every listed stock (the bhavcopy from nsearchives.nseindia.com). Nifty 50 holdings, the Nifty 50 plan and Chartink trades use them, falling back to the Indian stocks upload. Fund, ETF and gold values use the latest AMFI NAV. The Portfolio shows the date under each price.

**Chartink trades on the Portfolio.** Open Chartink purchases count as holdings (valued at the latest price in the Indian stocks upload, else the Nifty 50 price, else cost) and profit booked from Chartink sales is added to Gain and to the XIRR cash flows. They have their own summary card and appear as "Chartink trades" in the breakdowns; they're left out of the allocation-vs-target bars, the plan's monthly totals and the purchases list (record them on the Chartink signals page).

**CAGR** on the Portfolio (overall, per holding, and by section/member in its breakdown) is (value ÷ paid) ^ (1 ÷ years) − 1, where years is the amount-weighted average time each rupee has been invested; it isn't shown under 3 months. XIRR remains the exact money-weighted figure.

**Sorting and breakdowns.** Every table can be sorted by clicking a column heading (again to reverse, a third time for the original order); tables with grouped rows keep their order. The summary figures on the Portfolio (Invested, Current value, Gain, XIRR, CAGR), the Monthly plan (Planned, Recorded, Still to invest / Over plan by, and the Nifty 50 Planned buys, Budget remaining / Over budget by, Bought so far) and Chartink signals open a breakdown when clicked: by section, by member in the household view, by holding, by scan, and each line.

**Research → Rank history** compares each screener's top picks month by month (top 10 for funds, top 50 for Indian and US stocks, with a Top 10/25/50 switch): every fund section (large cap, mid/small, debt, international, gold), Indian stocks and US stocks. Each month is ranked with your default filter for that page (or Vithai's default if you haven't set one), and the column header says which. Cells show the score, places moved since the month before (▲▼, **new**), and ★ for what you picked that month: the fund in your plan or bought (or the top pick if you had no plan), Nifty 50 stocks you bought, or your US basket. Summary cards list what stayed in the top list every month, what's new and what dropped out; click a name to follow it across months.

Vithai saves the current month's lists by itself whenever you use the app and after each data import; once a month ends its snapshot stays as it was. To add months from before this feature:

- **Funds:** the refresh script also works out each fund's figures (returns, risk, age) as of each of the last 12 month-ends from its NAV history and stores them (`--history N` to change, `0` to turn off). **Rank history → Rebuild fund history** ranks those months with your current filter for every fund section. Costs (expense ratio, AUM) are today's unless you load that month's old Tickertape fund export (below), which also supplies its Tickertape columns. Funds that have since closed or merged can't appear, and months saved at the time are never overwritten.
- **Stocks and fund costs:** a household admin loads old exports on the Data page with **"These are older exports, for rank history only"** ticked (the default) and the month chosen. They don't touch the current data.

Each month's data is kept for the whole household (KV keys `hh:<household>:hist:<mf|in|us>:<month>`): old exports, and a copy of every monthly import. When anyone opens Rank history, months they don't have yet are filled in from it, ranked with **their own** default filter and marked with **their own** picks; months made from an earlier upload are redone when the admin loads a newer one. Fund months with month-end figures and no snapshot are rebuilt automatically too. Snapshots saved live at the time are never changed. An admin's **remove** on a shared stock month deletes that month's data and the rankings everyone made from it.

Needs the database updates in `migrations/0007_rank_history.sql` and `0008_fund_history.sql`: run `npm run db:migrate` (or `npx wrangler d1 migrations apply vithai --remote`) before deploying.

**Trading → Chartink signals** lists stocks sent by your own Chartink scan alerts. Copy the private webhook address from the page into each scan's alert (Chartink premium feature). New stocks appear under **To buy** with a whole-share quantity for that scan's amount per signal (each scan can have its own amount; others use the default; charges per trade are the same for every scan); record the purchase and Vithai works out the sell date (the first weekday more than a year later). Alerts go to any device where you turned notifications on, and by email when `RESEND_API_KEY` is set. A weekday cron trigger (09:00 IST) sends the sell alert, then weekly reminders until the sale is recorded. When `Sw-A-FewLosers-Nifty15` and `Sw-B-OneYear-Nifty15` pick the same stock on the same day it is bought once, under B, and the A entry says **Already on Sw-B-OneYear-Nifty15**; scans are shown by their own names. These purchases are kept apart from the monthly plan and Portfolio. Chartink allows one webhook address per alert, so household members can share one: under **Connect Chartink → Shared alerts**, tick someone to also get the signals sent to their address (ticking copies their last two weeks of signals). Each person keeps their own list, amounts, purchases and alerts. Needs `migrations/0009_signals.sql`, `0010_signal_amounts.sql` and `0011_signal_follows.sql`.
