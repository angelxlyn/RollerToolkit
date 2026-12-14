# Codebase file guide

This guide maps the visible tabs and features to their UI files and the files that load or process their data. Most application code is under `src/`; serverless API endpoints are under `api/`.

## How the app is assembled

| What you want to change | Start here |
| --- | --- |
| URL routes such as `/earnings` or `/admin` | [`src/App.tsx`](./src/App.tsx) |
| Desktop icons, app names, window sizes, and which apps are available | [`src/apps/registry.tsx`](./src/apps/registry.tsx) |
| Desktop, taskbar, windows, wallpaper, and window state | [`src/desktop/`](./src/desktop/) |
| An app's visible screen or its internal tabs | The app's entry component under [`src/apps/`](./src/apps/) |
| Admin dashboard tabs and their top-level layout | [`src/admin/AdminDashboard.tsx`](./src/admin/AdminDashboard.tsx) |
| Shared TypeScript data shapes | [`src/types/index.ts`](./src/types/index.ts) and feature-specific `src/lib/` files |
| Shared Supabase client and database schema | [`src/lib/supabase.ts`](./src/lib/supabase.ts) and [`supabase/schema.sql`](./supabase/schema.sql) |

### Typical data-to-screen flow

For a database-backed feature, follow this chain:

1. **Screen or tab:** the React component renders controls and results.
2. **Data loader:** a hook in `src/hooks/`, or a feature-specific module in `src/lib/`, requests and converts data.
3. **Storage/API:** Supabase, browser storage, or a server endpoint in `api/`.
4. **Back to the screen:** the component uses the loaded data to render the UI.

Not every feature has a separate fetch file. Some small features fetch directly in their screen component.

## Public desktop apps

| App / visible UI | Screen and internal tabs | Data fetching, parsing, or calculation |
| --- | --- | --- |
| Earnings Calculator | [`src/apps/earnings/EarningsCalculator.tsx`](./src/apps/earnings/EarningsCalculator.tsx) | [`src/hooks/useLeagues.ts`](./src/hooks/useLeagues.ts) loads league names, image IDs, and power thresholds from Supabase; [`src/lib/leagues.ts`](./src/lib/leagues.ts) builds image URLs and resolves league power ranges. Block reward/time settings, prices, and RollerCoin profile/league data load through [`src/hooks/useBlockSettings.ts`](./src/hooks/useBlockSettings.ts), [`src/hooks/usePrices.ts`](./src/hooks/usePrices.ts), [`src/lib/rcLeague.ts`](./src/lib/rcLeague.ts), and [`src/lib/rcProfile.ts`](./src/lib/rcProfile.ts). Earnings calculations and paste handling are in the screen component. |
| Room Simulator | [`src/apps/room-simulator/RoomSimulator.tsx`](./src/apps/room-simulator/RoomSimulator.tsx) composes the screen; [`RoomOptimizer.tsx`](./src/apps/room-simulator/RoomOptimizer.tsx) contains most of its UI and controls. | League catalog data loads through [`src/hooks/useLeagues.ts`](./src/hooks/useLeagues.ts). Miners and racks load through [`src/hooks/useMiners.ts`](./src/hooks/useMiners.ts) and [`src/hooks/useRacks.ts`](./src/hooks/useRacks.ts). Optimization logic is in [`optimizer.ts`](./src/apps/room-simulator/optimizer.ts) and [`optimizer.worker.ts`](./src/apps/room-simulator/optimizer.worker.ts). Room backgrounds load through [`src/lib/roomAppearances.ts`](./src/lib/roomAppearances.ts). |
| Merges | [`src/apps/merge/Merge.tsx`](./src/apps/merge/Merge.tsx) selects the Merges screens. | Parts calculations/UI are in [`src/apps/merge/parts/`](./src/apps/merge/parts/); shared parts data and crafting helpers are in [`src/apps/merge/partsShared.ts`](./src/apps/merge/partsShared.ts) and [`src/lib/rcCrafting.ts`](./src/lib/rcCrafting.ts). Miner merge UI is in [`src/apps/merge/miners/`](./src/apps/merge/miners/). |
| Miner Collection | [`src/apps/miner-collection/MinerCollection.tsx`](./src/apps/miner-collection/MinerCollection.tsx) | Miner rows and sets come from [`src/hooks/useMiners.ts`](./src/hooks/useMiners.ts) and [`src/hooks/useSets.ts`](./src/hooks/useSets.ts). |
| Hamsters / Expedition | [`src/apps/hamsters/HamstersApp.tsx`](./src/apps/hamsters/HamstersApp.tsx) contains Expeditions, Hamsters, Sets, and Compare screens. | [`src/lib/hamsterStore.ts`](./src/lib/hamsterStore.ts) loads/saves the shared catalog; [`src/lib/rcHamsters.ts`](./src/lib/rcHamsters.ts) parses pasted data and contains models/calculations. Player-owned hamster selections are stored in the browser. The admin editor is [`src/admin/HamstersTab.tsx`](./src/admin/HamstersTab.tsx). |
| Events | [`src/apps/events/EventsApp.tsx`](./src/apps/events/EventsApp.tsx) | The screen loads live events from `/api/rollercoin/events` (handler: [`api/rollercoin/events.ts`](./api/rollercoin/events.ts)) and saved event details from Supabase. Event parsing/types are in [`src/lib/rcEvents.ts`](./src/lib/rcEvents.ts) and [`src/apps/events/eventTypes.tsx`](./src/apps/events/eventTypes.tsx); individual event views are under [`src/apps/events/details/`](./src/apps/events/details/). |
| Achievements | [`src/apps/achievements/AchievementsApp.tsx`](./src/apps/achievements/AchievementsApp.tsx) | Shared achievement definitions and category labels load from Supabase through [`src/hooks/useAchievementCatalog.ts`](./src/hooks/useAchievementCatalog.ts); display/format helpers are in [`src/lib/rcAchievements.ts`](./src/lib/rcAchievements.ts). Personal progress remains in browser storage. |
| Season Pass | [`src/apps/season-pass/SeasonPassApp.tsx`](./src/apps/season-pass/SeasonPassApp.tsx) | Season data is loaded from Supabase in the screen; parsing and reward helpers are in [`src/lib/rcSeasonPass.ts`](./src/lib/rcSeasonPass.ts). |
| Personalize | [`src/apps/personalize/PersonalizeApp.tsx`](./src/apps/personalize/PersonalizeApp.tsx) | Wallpaper preferences are in [`src/desktop/prefs.ts`](./src/desktop/prefs.ts); uploaded wallpapers are managed in [`src/desktop/userWallpapers.ts`](./src/desktop/userWallpapers.ts). |
| Welcome / Support | [`src/apps/welcome/WelcomeApp.tsx`](./src/apps/welcome/WelcomeApp.tsx), [`src/apps/support/SupportApp.tsx`](./src/apps/support/SupportApp.tsx) | Their screen content is primarily in those app folders; reusable donation UI is in [`src/apps/support/DonationList.tsx`](./src/apps/support/DonationList.tsx). |

## Admin dashboard

The top-level admin tabs are declared and routed in [`src/admin/AdminDashboard.tsx`](./src/admin/AdminDashboard.tsx). To change an individual tab's screen, start with the component listed below.

| Admin tab | UI / editor | Data source or related logic |
| --- | --- | --- |
| Overview, Block Settings, History, Deleted | [`src/admin/AdminDashboard.tsx`](./src/admin/AdminDashboard.tsx) | Uses the shared data hooks, Supabase client, and admin API. Block settings use [`src/hooks/useBlockSettings.ts`](./src/hooks/useBlockSettings.ts) for legacy rewards/times and [`src/hooks/useLeagues.ts`](./src/hooks/useLeagues.ts) for league icons. |
| Events | [`src/admin/EventsTab.tsx`](./src/admin/EventsTab.tsx) | Supabase `event_data` plus live events from `/api/rollercoin/events`. |
| Season Pass | [`src/admin/SeasonPassTab.tsx`](./src/admin/SeasonPassTab.tsx) | Supabase season data and helpers from `src/lib/rcSeasonPass.ts`. |
| Miners | [`src/admin/MinerImport.tsx`](./src/admin/MinerImport.tsx), rendered by `AdminDashboard.tsx` | Miner data is read through [`src/hooks/useMiners.ts`](./src/hooks/useMiners.ts); mutations go through the admin API. |
| Merges (inside Miners) | [`src/admin/MergesAdmin.tsx`](./src/admin/MergesAdmin.tsx) | Merge administration and merge recipe data. |
| Racks (inside Miners) | [`src/admin/RacksTab.tsx`](./src/admin/RacksTab.tsx) | Rack rows in Supabase; shared display data is read through [`src/hooks/useRacks.ts`](./src/hooks/useRacks.ts). |
| Sets (inside Miners) | [`src/admin/SetsTab.tsx`](./src/admin/SetsTab.tsx) | Set rows in Supabase; shared display data is read through [`src/hooks/useSets.ts`](./src/hooks/useSets.ts). |
| Room Backgrounds | [`src/admin/RoomAppearancesCard.tsx`](./src/admin/RoomAppearancesCard.tsx) | Data helpers in [`src/lib/roomAppearances.ts`](./src/lib/roomAppearances.ts). |
| Bonus Quest | [`src/admin/QuestsTab.tsx`](./src/admin/QuestsTab.tsx) | Quest rows in Supabase. |
| Hamsters | [`src/admin/HamstersTab.tsx`](./src/admin/HamstersTab.tsx) | Shared read/write mapping in [`src/lib/hamsterStore.ts`](./src/lib/hamsterStore.ts); paste parsing and data shape in [`src/lib/rcHamsters.ts`](./src/lib/rcHamsters.ts). |

## Shared server, data, and UI files

- **Supabase setup:** [`src/lib/supabase.ts`](./src/lib/supabase.ts) creates the browser client. Database tables are described in [`supabase/schema.sql`](./supabase/schema.sql) and updated by files in [`supabase/migrations/`](./supabase/migrations/).
- **Admin writes:** [`src/lib/adminApi.ts`](./src/lib/adminApi.ts) calls [`api/admin/mutate.ts`](./api/admin/mutate.ts) for privileged mutations.
- **RollerCoin proxy endpoints:** handlers are in [`api/rollercoin/`](./api/rollercoin/), including [`user.ts`](./api/rollercoin/user.ts), [`league.ts`](./api/rollercoin/league.ts), and [`events.ts`](./api/rollercoin/events.ts). Their shared request/data helpers are in the same folder.
- **Google Sheets integration:** browser calls are in [`src/lib/sheets.ts`](./src/lib/sheets.ts); endpoint handlers are in [`api/sheets/`](./api/sheets/).
- **Reusable UI:** [`src/components/`](./src/components/) contains shared components; [`src/components/ui/`](./src/components/ui/) contains common controls such as buttons, cards, dialogs, and loading/error states.
- **Project configuration:** [`src/constants/index.ts`](./src/constants/index.ts) holds shared app and currency constants. League catalog data comes from Supabase through [`src/hooks/useLeagues.ts`](./src/hooks/useLeagues.ts), with shared lookup helpers in [`src/lib/leagues.ts`](./src/lib/leagues.ts); [`src/types/index.ts`](./src/types/index.ts) holds common TypeScript types.
- **Existing short source overview:** [`src/README.md`](./src/README.md).

## Quick examples

- **Change what a desktop app looks like:** edit its screen under `src/apps/<app>/`.
- **Add, remove, or rename a desktop app:** update [`src/apps/registry.tsx`](./src/apps/registry.tsx).
- **Change the admin tab list or layout:** edit [`src/admin/AdminDashboard.tsx`](./src/admin/AdminDashboard.tsx).
- **Change how a database-backed list loads:** start at the feature's hook in `src/hooks/` or store/helper in `src/lib/`, then check the UI component that consumes it.
- **Change how pasted/API data is interpreted:** find the feature parser in `src/lib/` (for example [`rcHamsters.ts`](./src/lib/rcHamsters.ts)).
- **Change the server request to RollerCoin:** start at the relevant `api/rollercoin/*.ts` endpoint, then trace its caller in `src/lib/` or the app screen.
