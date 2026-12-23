import { createContext, useContext } from 'react'

/** set inside the phone / tablet layout (apps can show a version made for it); null on the desktop.
 *  wallSpan: how many screens wide the home-screen wallpaper is (it pans across the pages) */
export type PhoneShellInfo = { wallSpan: number; pageCount: number }
export const InPhoneShell = createContext<PhoneShellInfo | null>(null)
export const useInPhoneShell = () => useContext(InPhoneShell) !== null
export const usePhoneShellInfo = () => useContext(InPhoneShell)
