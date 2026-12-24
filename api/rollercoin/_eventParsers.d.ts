// Types for the generated _eventParsers.js (the admin page's readers, bundled for the server).
export function parseRace(text: string): any
export function parseProgression(text: string): any
export function parseVotingEvent(text: string): any
export function mergeVoting(old: any, add: any): any
export function parseRecipes(text: string): { recipes: { filename: string; name: string; rarity: string; recipe: any }[]; entries: number; skipped: number }
export function sameRecipe(a: any, b: any): boolean
