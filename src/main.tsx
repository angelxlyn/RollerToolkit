import React from 'react'
import ReactDOM from 'react-dom/client'
import App from './App'
import { Analytics } from '@vercel/analytics/react'
import './index.css'
import { applySavedTheme } from './theme/theme'
import { startCurrencies } from './lib/currencyLoader'
import { startParts } from './lib/partsLoader'

// Saved settings used to be stored as "roller_toolkit_…"; move them to "rollertoolkit_…" once.
try {
  for (const k of Object.keys(localStorage)) {
    if (!k.startsWith('roller_toolkit')) continue
    const next = 'rollertoolkit' + k.slice('roller_toolkit'.length)
    if (localStorage.getItem(next) === null) localStorage.setItem(next, localStorage.getItem(k) ?? '')
    localStorage.removeItem(k)
  }
} catch { /* storage unavailable */ }

applySavedTheme() // colours before the first paint
startCurrencies() // the saved currency list at once, the table's after
startParts()      // the same for the parts data (part ids, crafting recipes, forge discounts)

ReactDOM.createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <App />
    {/* Vercel Web Analytics: counts visits and page views, no cookies (only sends anything on the live site) */}
    <Analytics />
  </React.StrictMode>
)