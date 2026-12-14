# Source layout

```
src/
  apps/                  one folder per desktop app (everything only that app uses)
    registry.tsx           list of apps: titles, icons, window sizes
    earnings/              Earnings Calculator
    room-simulator/        Room Simulator (RoomOptimizer.tsx UI, optimizer.ts + worker)
    merge/                 Merges: Merge.tsx (tabs + forge level)
      parts/                 parts merge optimizer
      miners/                miner merging (coming soon)
    miner-collection/      Miner Collection
    welcome/               About / Welcome (home page content)
    support/               Support (donations)
    personalize/           Personalize (wallpapers)
    events/                Events (running events, progression, race)
    hamsters/              Hamsters / Expedition (survival chances, hamster list, sets)
  desktop/               the "operating system": windows, taskbar, icons, wallpaper
  admin/                 admin login + dashboard (/admin)
  components/            shared building blocks (ui/, UsernameFetch, InfoTip)
  hooks/ lib/ context/ constants/ types/   shared logic and data
  assets/                wallpapers, desktop icons (see the README in each)
supabase/schema.sql      the whole database (run once in a new Supabase project)
```

Adding an app: make a folder in `src/apps/`, then add an entry to
`src/apps/registry.tsx` (and optionally an icon in `src/assets/desktop-icons/`).
