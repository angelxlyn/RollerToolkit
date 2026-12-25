<div align="center">

<img src="public/icons/favicon-192.png" alt="RollerToolkit logo" width="96" height="96" />

# RollerToolkit

**Free tools for RollerCoin players.**
Earnings calculator with live block rewards, room simulator, merge planner, miner database and more.

[**Open RollerToolkit →**](https://rollertoolkit.vercel.app)

![React](https://img.shields.io/badge/React-18-61DAFB?logo=react&logoColor=white)
![TypeScript](https://img.shields.io/badge/TypeScript-5-3178C6?logo=typescript&logoColor=white)
![Vite](https://img.shields.io/badge/Vite-8-646CFF?logo=vite&logoColor=white)
![Tailwind CSS](https://img.shields.io/badge/Tailwind_CSS-3-06B6D4?logo=tailwindcss&logoColor=white)
![Supabase](https://img.shields.io/badge/Supabase-3FCF8E?logo=supabase&logoColor=white)
![Vercel](https://img.shields.io/badge/Vercel-000000?logo=vercel&logoColor=white)

</div>

---

## Tools

| Tool | What it does |
| --- | --- |
| 🧮 [**Earnings Calculator**](https://rollertoolkit.vercel.app/earnings) | Your earnings per block, day, week and month for every coin in your league, from live block rewards and network power. Fetch your stats with your username, or enter your power. Includes a withdrawal timer, goals, rank-up and an all-leagues view. |
| 🖥️ [**Room Simulator**](https://rollertoolkit.vercel.app/room-simulator) | Paste or fetch your room and inventory, see your total power, and let the optimizer find the layout that keeps you in your target league. Then fine-tune it by hand. |
| 🔀 [**Merges**](https://rollertoolkit.vercel.app/merges) | Plan part and miner merges from Common to Unreal, and compare crafting with marketplace prices and your Forge discount. |
| ⛏️ [**Miner Collection**](https://rollertoolkit.vercel.app/miner-collection) | Every miner with its power, bonus and rarities, including the newest releases, with links to marketplace listings. |
| 🐹 [**Expedition**](https://rollertoolkit.vercel.app/expedition) | Hamsters and sets, their stats, and each hamster's survival chance on every expedition. |
| 📅 [**Events**](https://rollertoolkit.vercel.app/events) | Current and past races, puzzles, progression and voting events, with rewards, tasks and timelines. |
| 🏆 [**Achievements**](https://rollertoolkit.vercel.app/achievements) | Every achievement and what it takes to complete it. |
| 🎟️ [**Season Pass**](https://rollertoolkit.vercel.app/season-pass) | Every level of the current season, with free and gold pass rewards and totals. |
| 📰 [**RC Blog**](https://rollertoolkit.vercel.app/blog) | Every RollerCoin blog post in one list, searchable by title and category. |

It runs like a small desktop in the browser, with windows, a taskbar and themes, and switches to a phone layout on small screens. Each tool also has its own address, so links open it directly.

## Built with

- **Frontend:** React 18, TypeScript, Vite, Tailwind CSS, Framer Motion
- **Data:** Supabase (Postgres) for miners, events, rewards and settings; Google Sheets as an editable mirror
- **Server:** Vercel serverless functions in [`api/`](./api), plus scheduled jobs that keep league stats, the daily quest, new miners, merge recipes and events up to date
- **Prices:** Binance, with CoinGecko as a fallback

## Running it locally

You need [Node.js](https://nodejs.org) 20 or newer and a Supabase project.

```bash
git clone https://github.com/angelxlyn/RollerToolkit.git
cd RollerToolkit
npm install
cp .env.example .env.local   # then fill in your own values
npm run dev                  # http://localhost:5173
```

### Environment variables

| Name | Where it's used | Public? |
| --- | --- | --- |
| `VITE_SUPABASE_URL` | Supabase project URL | Yes (frontend) |
| `VITE_SUPABASE_ANON_KEY` | Supabase anon key | Yes (frontend) |
| `SUPABASE_SERVICE_ROLE_KEY` | Server functions only | **No** |
| `CRON_SECRET` | Protects the scheduled jobs | **No** |
| `GOOGLE_SERVICE_ACCOUNT_JSON` | Google Sheets sync | **No** |

Never commit `.env.local`. The database tables, rules and policies are in [`supabase/schema.sql`](./supabase/schema.sql).

### Scripts

| Command | What it does |
| --- | --- |
| `npm run dev` | Start the development server |
| `npm run build` | Type-check, build, and write each tool's page for search engines (`scripts/prerender.mjs`) |
| `npm run preview` | Preview the production build |

## Project layout

```
api/            Vercel serverless functions (RollerCoin data, admin actions, Sheets sync)
public/         Static files: icons, fonts, QR codes, robots.txt, sitemap.xml
scripts/        Build helpers
src/apps/       One folder per tool
src/admin/      Admin dashboard
src/desktop/    Desktop, windows and taskbar
src/mobile/     Phone layout
src/lib/        Shared logic, parsers and data helpers
supabase/       Database schema
```

For a feature-by-feature map of the code, see [**FILE_GUIDE.md**](./FILE_GUIDE.md).

## Feedback

Found a bug or have an idea? Use **Send feedback** in the [About](https://rollertoolkit.vercel.app/about) window, or reach out in `#general` or `#chat-pilipino` on [RollerCoin's Discord](https://discord.gg/rollercoin).

## Disclaimer

RollerToolkit is an independent, community-made project and is **not affiliated with RollerCoin**. Game names, images and data belong to their respective owners. Estimates are for planning only; actual rewards depend on RollerCoin.

<div align="center">

Made for Rollers by [**@itsseraphyn**](https://rollercoin.com/p/seraphyn)

</div>
