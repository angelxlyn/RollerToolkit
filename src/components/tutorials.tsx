/* eslint-disable react-refresh/only-export-components -- a file of guide words; its small wording helpers aren't pages to hot-reload */
import { createContext, useContext, type ReactNode } from 'react'

import type { AppId } from '../apps/registry'

/**
 * Each app's guide (the ? button in its title bar): topics shown as tabs, each topic a few steps shown one at a
 * time. Edit the words here.
 * `shot` says what a step's screenshot should show; the picture itself is src/assets/tutorials/<shots>-<step>.webp
 * (the topic's `shots` name, e.g. room-1.webp), with an optional phone version <shots>-<step>-phone.webp.
 */
export interface TutorialStep { text: ReactNode; shot?: string }
/** `computerOnly`: needs DevTools, so it says so on phones */
export interface GuideTopic { key: string; title: string; shots: string; computerOnly?: boolean; intro?: ReactNode; steps: TutorialStep[] }
export interface Guide { topics: GuideTopic[] }

/** whether the steps are worded for a phone (the tutorial window has a Computer / Phone switch) */
export const PhoneCtx = createContext(false)
/** select everything and copy it: Ctrl+A, Ctrl+C on a computer; on a phone, long-press a word (that brings up Select all), then Copy */
const CopyAll = ({ what = 'the page' }: { what?: string }) => useContext(PhoneCtx)
  ? <>long-press any word on {what} until it&apos;s highlighted, tap <b>Select all</b>, then <b>Copy</b></>
  : <>press <b>Ctrl+A</b> and <b>Ctrl+C</b> to copy {what}</>
/** paste: Ctrl+V on a computer; long-press the box and Paste on a phone */
const PasteIt = ({ box = 'the box' }: { box?: string }) => useContext(PhoneCtx)
  ? <>long-press {box} and tap <b>Paste</b></>
  : <>paste it in {box} with <b>Ctrl+V</b></>
/** click or tap */
const Click = ({ cap = false }: { cap?: boolean }) => {
  const word = useContext(PhoneCtx) ? 'tap' : 'click'
  return <>{cap ? word[0].toUpperCase() + word.slice(1) : word}</>
}

const F12 = <><b>F12</b> (or right-click the page → <b>Inspect</b>)</>

/** a link that opens on RollerCoin in a new tab */
const RcLink = ({ href }: { href: string }) => (
  <a href={href} target="_blank" rel="noopener noreferrer" className="break-all font-semibold text-purple-300 underline decoration-purple-400/50 underline-offset-2 hover:text-purple-200">{href.replace('https://', '')}</a>
)

/** open the storage on a tab, and (on a computer) show 48 per page so it loads faster; a phone has no such menu */
const OpenTab = ({ tab }: { tab: string }) => <>
  Open <RcLink href="https://rollercoin.com/storage" /> and go to the <b>{tab}</b> tab.
  {!useContext(PhoneCtx) && <> Set the number per page (top right) to <b>48</b> so it loads faster.</>}
</>

/** the same steps for the miners and the racks */
const inventorySteps = (kind: 'miners' | 'racks'): TutorialStep[] => [
  { text: <OpenTab tab={kind === 'miners' ? 'Miners' : 'Racks'} />, shot: `the Storage page on the ${kind[0].toUpperCase() + kind.slice(1)} tab, with the 48 per page menu` },
  { text: <><Click cap /> <b>Load more</b> until every {kind === 'miners' ? 'miner' : 'rack'} is showing, then <CopyAll />.</>, shot: 'the Load more button' },
  { text: <>Come back here and <PasteIt box={`the ${kind} box`} />.</>, shot: 'the pasted text in the RollerToolkit box' },
]

/* ── Topics ─────────────────────────────── */

/** miners and racks together (Room Simulator uses both): the same steps, then once more for the racks */
const INVENTORY: GuideTopic = {
  key: 'inventory', title: 'Inventory', shots: 'inventory',
  intro: 'Your miners and racks, one page each. Each rack\'s bonus and picture come from the rack database by name.',
  steps: [
    ...inventorySteps('miners'),
    { text: <>Do the same on the <b>Racks</b> tab: load them all, copy, and <PasteIt box="the racks box" />.</>, shot: 'the Inventory page on the Racks tab' },
  ],
}
const PARTS: GuideTopic = {
  key: 'parts', title: 'Owned parts', shots: 'inventory-parts',
  steps: [
    { text: <>On rollercoin.com, open <b>Storage</b> and go to your <b>parts</b>.</>, shot: 'the Storage page showing your parts' },
    { text: <>Select the list (rarity, part and quantity): <CopyAll what="the list" />.</>, shot: 'the parts list selected' },
    { text: <>Come back here, open the paste box in <b>Owned parts</b>, <PasteIt box="the box" />, then <Click /> <b>Read quantities</b>.</>, shot: 'the pasted parts and the Read quantities button' },
  ],
}
const LEAGUE: GuideTopic = {
  key: 'league', title: 'League stats', shots: 'league-easy',
  intro: 'Updates the network power and reward per block for the league you picked.',
  steps: [
    { text: <>On rollercoin.com, open the league page that shows each coin&apos;s <b>power</b>, <b>per block</b> and <b>block time</b>.</>, shot: 'the league page with the coin list' },
    { text: <>Copy all the text: <CopyAll />.</>, shot: 'the page text selected' },
    { text: <>Come back here, open <b>Paste League Stats</b>, check the league under &quot;Applying to&quot;, then <PasteIt />.</>, shot: 'the Paste League Stats window with the text pasted' },
  ],
}
const LEAGUE_EXACT: GuideTopic = {
  key: 'league-exact', title: 'League stats (DevTools)', shots: 'league-exact', computerOnly: true,
  intro: 'The exact numbers RollerCoin uses. Needs a computer.',
  steps: [
    { text: <>On rollercoin.com, press {F12}, open the <b>Network</b> tab and choose <b>Fetch/XHR</b>.</>, shot: 'DevTools on the Network tab with Fetch/XHR selected' },
    { text: <>Type <b>power-distribution</b> in the Filter box and open the league page (refresh if nothing shows).</>, shot: 'the power-distribution request listed' },
    { text: <>Click the <b>league-power-distribution-info</b> request and open its <b>Response</b> tab.</>, shot: 'the request selected with the Response tab open' },
    { text: <>Click inside the response, press <b>Ctrl+A</b> then <b>Ctrl+C</b>, and paste it in <b>Paste League Stats</b>.</> },
  ],
}

/* ── Each app's guide: "Getting started" first, then how to get your data in ── */

export const GUIDES: Partial<Record<AppId, Guide>> = {
  earnings: {
    topics: [
      {
        key: 'how', title: 'Getting started', shots: 'earnings-how',
        steps: [
          { text: <>Type your RollerCoin <b>username</b> to load your power and league, or switch to <b>Power</b> and type it yourself.</>, shot: 'the Username / Power box' },
          { text: <>Pick the coins you mine. Each coin&apos;s reward comes from your share of your league&apos;s power, every block.</>, shot: 'the coin list' },
          { text: <>See the results in the tabs: <b>Earnings</b>, <b>Withdrawal Timer</b>, <b>Goal</b>, <b>Rank Up</b> and <b>All Leagues</b>.</>, shot: 'the result tabs' },
          { text: <>League numbers update on their own. For the very latest, use <b>Paste League Stats</b> (see the League stats tab).</> },
        ],
      },
      LEAGUE, LEAGUE_EXACT,
    ],
  },
  simulator: {
    topics: [
      {
        key: 'how', title: 'Getting started', shots: 'simulator-how',
        steps: [
          { text: <>Open <b>Your room &amp; inventory</b> and type your <b>username</b> to load your room.</>, shot: 'the Your room & inventory panel' },
          { text: <>Paste your <b>inventory miners</b> and <b>racks</b> so the optimizer can use what you own (see the Inventory tab).</>, shot: 'the inventory boxes' },
          { text: <>Under <b>Optimize</b>, pick your target league, how many rooms you have and what to optimize for, then <Click /> <b>Optimize</b>.</>, shot: 'the Optimize panel' },
          { text: <><b>Changes</b> lists what to move. Use the edit button to drag miners and racks around yourself.</>, shot: 'the Changes list and the room' },
        ],
      },
      INVENTORY,
    ],
  },
  merge: {
    topics: [
      {
        key: 'how', title: 'Getting started', shots: 'merge-how',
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
