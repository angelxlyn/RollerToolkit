/* eslint-disable react-refresh/only-export-components -- a file of guide words; its small wording helpers aren't pages to hot-reload */
import type { ReactNode } from 'react'

import type { AppId } from '../apps/registry'

/**
 * Each app's guide (the ? button in its title bar): topics shown as tabs, each topic a few steps shown one at a
 * time. Edit the words here.
 * `shot` says what a step's screenshot should show; the picture itself is src/assets/tutorials/<shots>-<step>.webp
 * (the topic's `shots` name, e.g. inventory-1.webp). Phone steps are written into the same step, in brackets.
 */
export interface TutorialStep { text: ReactNode; shot?: string }
/** a topic that needs DevTools says so in its intro (it can't be done on a phone) */
export interface GuideTopic { key: string; title: string; shots: string; intro?: ReactNode; steps: TutorialStep[] }
export interface Guide { topics: GuideTopic[] }

/** the phone way of a step, written beside the computer way */
const Phone = ({ children }: { children: ReactNode }) => <span className="text-slate-400"> (on a phone: {children})</span>
/** select everything and copy it; on a phone, long-pressing a word brings up Select all */
const CopyAll = ({ what = 'the page' }: { what?: string }) => <>
  press <b>Ctrl+A</b> and <b>Ctrl+C</b> to copy {what}
  <Phone>long-press any word until it&apos;s highlighted, tap <b>Select all</b>, then <b>Copy</b></Phone>
</>
/** paste */
const PasteIt = ({ box = 'the box' }: { box?: string }) => <>
  paste it in {box} with <b>Ctrl+V</b>
  <Phone>long-press the box and tap <b>Paste</b></Phone>
</>
/** click (tap on a phone) */
const Click = ({ cap = false }: { cap?: boolean }) => <>{cap ? 'Click' : 'click'}</>

const F12 = <><b>F12</b> (or right-click the page → <b>Inspect</b>)</>

/** a link that opens on RollerCoin in a new tab */
const RcLink = ({ href, children }: { href: string; children?: ReactNode }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="break-all font-semibold text-purple-300 underline decoration-purple-400/50 underline-offset-2 hover:text-purple-200">{children ?? href.replace('https://', '')}</a>
)

/** open the storage on a tab, and show 48 per page so it loads faster (a phone has no such menu) */
const OpenTab = ({ tab }: { tab: string }) => <>
  Open <RcLink href="https://rollercoin.com/storage" /> and go to the <b>{tab}</b> tab. Set the number per page (top right)
  to <b>48</b> so it loads faster<Phone>there&apos;s no number per page, skip it</Phone>.
</>

/** the same steps for the miners and the racks */
/** miners and racks in one go: the same steps for each tab, then what the user should see */
const inventorySteps: TutorialStep[] = [
  { text: <OpenTab tab="Miners/Racks" />, shot: 'the Storage page with the 48 per page menu' },
  { text: <><Click cap /> <b>Load more</b> until every miner/rack is showing, then <CopyAll />.</>, shot: 'the Load more button' },
  { text: <>Come back here and <PasteIt box="the miners or racks box" />.</>, shot: 'the pasted text in both boxes' },
  { text: <>Your miners and racks now show under <b>My items</b>.</>, shot: 'the miners and racks under My items' },
]

/* ── Topics ─────────────────────────────── */

/** miners and racks together (Room Simulator uses both) */
const INVENTORY: GuideTopic = {
  key: 'inventory', title: 'Inventory', shots: 'inventory',
  intro: 'Do this once for Miners and once for Racks.',
  steps: inventorySteps,
}
const PARTS: GuideTopic = {
  key: 'parts', title: 'Owned Parts', shots: 'inventory-parts',
  steps: [
    { text: <>On rollercoin.com, open <b>Storage</b> and go to your <b>parts</b>.</>, shot: 'the Storage page showing your parts' },
    { text: <>Select the list (rarity, part and quantity): <CopyAll what="the list" />.</>, shot: 'the parts list selected' },
    { text: <>Come back here, open the paste box in <b>Owned parts</b>, <PasteIt box="the box" />, then <Click /> <b>Read quantities</b>.</>, shot: 'the pasted parts and the Read quantities button' },
  ],
}
const LEAGUE: GuideTopic = {
  key: 'league', title: 'League Stats', shots: 'league-easy',
  intro: 'Updates the network power and reward per block for the league you picked.',
  steps: [
    { text: <>Open <RcLink href="https://rollercoin.com/game/league" />, go to the <b>League Power</b> tab, and copy all the text: <CopyAll />.</>, shot: 'the League Power tab with the text selected' },
    { text: <>Come back here, open <b>Paste League Stats</b>, check the league under &quot;Applying to&quot;, then <PasteIt />.</>, shot: 'the Paste League Stats window with the text pasted' },
  ],
}
const LEAGUE_EXACT: GuideTopic = {
  key: 'league-exact', title: 'League Stats (DevTools)', shots: 'league-exact',
  intro: 'The exact numbers RollerCoin uses. Needs a computer (DevTools isn\'t on phones).',
  steps: [
    { text: <>Open <RcLink href="https://rollercoin.com/game/league" />, press {F12}, and on the <b>Network</b> tab choose <b>Fetch/XHR</b> and type <b>league-power</b> in the Filter box. Then click RollerCoin&apos;s <b>League Power</b> tab, click the <b>league-power-distribution-info</b> request that shows up, open its <b>Response</b> tab, click inside it and press <b>Ctrl+A</b> then <b>Ctrl+C</b>.</>, shot: 'DevTools with the league-power-distribution-info Response open' },
    { text: <>Come back here, open <b>Paste League Stats</b> (the paste button beside the league stats) and <PasteIt />.</> },
  ],
}

/* ── Each app's guide: "Getting started" first, then how to get your data in ── */

export const GUIDES: Partial<Record<AppId, Guide>> = {
  earnings: {
    topics: [
      {
        key: 'how', title: 'Getting Started', shots: 'earnings-how',
        steps: [
          { text: <>Type your RollerCoin <RcLink href="https://rollercoin.com/profile/personal-profile">username</RcLink> (the name at the end of your profile link) to load your power and league, or switch to <b>Power</b> and type it yourself.</>, shot: 'your profile link, then the Username / Power box' },
          { text: <>Each coin shows what you&apos;d earn with all your power on it: per block, day, week and month, and when you can withdraw. The reward is your share of your league&apos;s power, every block.</>, shot: 'the earnings table' },
          { text: <>Mining more than one coin? Open <b>Power Split</b> (the pie button) and put your split under <b>Currently Mining</b>. To try moving power, add coins under <b>Switch To</b>.</>, shot: 'the Power Split menu' },
          { text: <>The <b>gear</b> sets the price source, your currency and which columns the table shows.</>, shot: 'the settings window' },
          { text: <>League stats (network power and reward per block) update on their own, at most every 5 minutes while Earnings is in use. You can also paste them yourself (see the League Stats tab).</>, shot: 'the League Network Power box' },
        ],
      },
      LEAGUE, LEAGUE_EXACT,
    ],
  },
  simulator: {
    topics: [
      {
        key: 'how', title: 'Getting Started', shots: 'simulator-how',
        steps: [
          { text: <>Open <b>Your room &amp; inventory</b>, type your <b>username</b> and <Click /> <b>Fetch</b> to load your room. Then paste your <b>inventory miners</b> and <b>racks</b> so the optimizer can use what you own (see the Inventory tab).</>, shot: 'the Your room & inventory panel with the room' },
          { text: <>Under <b>Optimize</b>, pick your target league, the <b>rooms you want to use</b> and what to optimize for, then <Click /> <b>Optimize</b>.</>, shot: 'the Optimize panel' },
          { text: <><b>Changes</b> lists what to take off, what to put on racks and any new racks. To move things yourself, see the <b>Edit Room</b> tab.</>, shot: 'the removed and added lists' },
          { text: <>
            <b>Total power</b> is your new total and how much it changes compared with your room.<br />
            <b>League power</b> is your miners plus your bonus %, and any rack bonus and set power. It decides your league, and the bar shows how much room is left before the next one. Under it, <b>Sets</b> shows each set&apos;s level when you have one.<br />
            <b>Extra power</b> adds games, the exchange bonus, freon and your hamster, which don&apos;t count for your league. Its % boxes come from your fetched room; type your own to try other values.
          </>, shot: 'the power panels' },
        ],
      },
      INVENTORY,
      {
        key: 'edit-room', title: 'Edit Room', shots: 'simulator-edit',
        steps: [
          { text: <><Click cap /> the <b>pencil</b> at the top right of the room to start editing.</>, shot: 'the pencil button on the room' },
          { text: <>
            <b>Click:</b> a miner in the room to take it off, or a miner or rack in the inventory to put it in the first free spot.<br />
            <b>Drag:</b> onto a rack to put it on its first free spot, onto a shelf spot to place it exactly, onto another miner or rack to swap them, or out of the room to put it back in the inventory<Phone>press and hold a moment, then drag</Phone>.
          </>, shot: 'clicking and dragging miners' },
          { text: <>The <b>×</b> on a rack removes it (its miners go back to the inventory). <b>Clear all</b> takes every miner off, and <b>Undo</b> (Ctrl+Z) / <b>Redo</b> (Ctrl+Y) fix mistakes.</>, shot: 'the rack × and the Undo / Redo buttons' },
          { text: <><Click cap /> the <b>✓ Done</b> when you&apos;re done, then <b>Save</b> to keep the changes or <b>Discard</b> to put the room back.</>, shot: 'the Save your changes box' },
        ],
      },
      {
        key: 'edit-inventory', title: 'Edit Inventory', shots: 'simulator-inv',
        steps: [
          { text: <><Click cap /> the <b>pencil</b> next to the filter in the inventory, then use <b>−</b> and <b>+</b> under a card to change how many you have.</>, shot: 'the inventory with − and + under the cards' },
          { text: <>Switch to <b>All items</b> and <Click /> any miner or rack to add it, for things you don&apos;t own yet.</>, shot: 'All items while editing the inventory' },
          { text: <><b>Reset Edits</b> goes back to exactly what you pasted, and pasting again clears your edits. <Click cap /> <b>Done</b> when you&apos;re finished.</>, shot: 'the Reset Edits and Done buttons' },
        ],
      },
    ],
  },
  merge: {
    topics: [
      {
        key: 'how', title: 'Getting Started', shots: 'merge-how',
        steps: [
          { text: <>Choose <b>Parts</b> to work out part merges, or <b>Miners</b> to see each miner&apos;s merge levels and costs.</>, shot: 'the Parts / Miners tabs' },
          { text: <>Add what you already own under <b>Owned</b>, so the cost only counts what you still need.</>, shot: 'the Owned list' },
          { text: <>Compare <b>Market price</b> with the <b>Cheapest way</b>, and use the <b>Per Eh/s</b> colours to spot good deals. <Click cap /> a part&apos;s picture to open it on the marketplace.</>, shot: 'the merge table' },
        ],
      },
      PARTS,
    ],
  },
}
