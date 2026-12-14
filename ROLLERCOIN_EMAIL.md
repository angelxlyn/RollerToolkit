# Email to RollerCoin: permission for live league stats

Send after the site is deployed. Fill in everything in [brackets] first.

- **To:** RollerCoin support ([support address or the contact form on rollercoin.com])
- **Subject:** Permission request: read-only league stats for RollerToolkit, a free player tool

---

Hi RollerCoin team,

My name is [your name]. I play RollerCoin as **[your RollerCoin username]**, and I'm a computer science student. I've built **RollerToolkit** ([site URL]), a free fan-made helper site for RollerCoin players. Before going further, I'd like to ask for your permission on how it gets its data.

**What RollerToolkit does**

- An earnings calculator: what a player earns per coin in their league, with power splits and withdrawal timers
- A room simulator and optimizer that helps players arrange miners and racks for the most power
- Reference pages for miners, merges, racks, sets, hamsters, events, the season pass and achievements

It's free and has no ads. It never asks for RollerCoin logins, and players only type in their username.

**How it gets data today**

- The calculator uses the public daily network averages (`/api/league/network-info-by-day`), cached on our server and refreshed at most once every 10 minutes per league.
- Everything else is entered by hand from what's shown in the game.

**What I'd like to ask**

The daily average can be quite different from the real network power at a given moment, so players' estimates are often off. Would you allow RollerToolkit to read the **live league stats**, meaning the current network power, block reward and block time for each league (the data behind the Network Power page)?

Any of these would work for me:

1. A read-only API key or access to a public endpoint for league stats
2. Written permission to read `league-power-distribution-info` for each league from our server, no more than every 10–15 minutes, with results cached so players never hit your servers through us
3. Written permission for me to update the stats from my own logged-in browser with a small script a few times a day

If it would help, I'd also be glad to have an official feed for new miners and merges. They change every week with events, and keeping them up to date by hand is the hardest part of running the site.

I'm happy to follow any limits you set: request rates, attribution, a link back to RollerCoin, or removing anything you'd rather not have on the site. If you'd prefer that I don't do this at all, I'll keep using only the public daily data.

Thank you for your time, and for the game!

Best regards,
[your name]
RollerCoin: [your RollerCoin username]
RollerToolkit: [site URL]
