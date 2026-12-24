// GENERATED from src/lib/rcRace.ts, rcEvents.ts, rcVoting.ts, rcRecipes.ts by scripts/build-server-parsers.mjs: do not edit; rebuild after changing those.
/* eslint-disable */

// src/lib/rcRacks.ts
function jsonChunks(text4) {
  const out = [];
  let depth = 0, start = -1, inStr = false, esc = false;
  for (let i = 0; i < text4.length; i++) {
    const c = text4[i];
    if (inStr) {
      if (esc) esc = false;
      else if (c === "\\") esc = true;
      else if (c === '"') inStr = false;
      continue;
    }
    if (c === '"') {
      inStr = true;
      continue;
    }
    if (c === "{" || c === "[") {
      if (depth === 0) start = i;
      depth++;
    } else if ((c === "}" || c === "]") && depth > 0) {
      depth--;
      if (depth === 0 && start >= 0) {
        try {
          out.push(JSON.parse(text4.slice(start, i + 1)));
        } catch {
        }
        start = -1;
      }
    }
  }
  return out;
}

// src/lib/rcRace.ts
var isObj = (v) => !!v && typeof v === "object" && !Array.isArray(v);
var n = (v) => v !== null && v !== void 0 && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null;
var text = (v) => typeof v === "string" ? v : isObj(v) ? v.en || "" : "";
function parseRewards(d) {
  const PLURAL = { wire: "Wire", fan: "Fan", hashboard: "Hashboard" };
  return Object.entries(d).filter(([k, v]) => /^\d+$/.test(k) && Array.isArray(v)).map(([k, v]) => ({
    place: Number(k),
    rewards: v.filter(isObj).sort((a, b) => (n(a.sort) ?? 0) - (n(b.sort) ?? 0)).map((r) => {
      const it = isObj(r.item_info) ? r.item_info : {};
      const type = String(r.item_type ?? "");
      const amount = n(r.amount) ?? 1;
      if (type === "miner") {
        const filename = String(it.filename ?? "");
        return {
          type,
          label: text(it.name) || "Miner",
          image: filename ? `https://static.rollercoin.com/static/img/market/miners/${filename}.gif` : null,
          miner: { power: n(it.power) ?? 0, bonus: (n(it.power_percent) ?? 0) / 100, level: n(it.level) ?? 0, filename }
        };
      }
      if (type === "money") return { type, label: `${(amount / 1e6).toLocaleString(void 0, { maximumFractionDigits: 6 })} ${String(r.currency || "")}`.trim(), image: null };
      if (type === "mutation_component") {
        const id = String(r.item_id ?? it._id ?? "");
        const rarity = text(it.rarity_group?.title);
        return {
          type,
          label: `${amount.toLocaleString()} ${rarity && rarity !== "Common" ? rarity + " " : ""}${PLURAL[String(it.type)] ?? text(it.name)}`,
          image: id ? `https://static.rollercoin.com/static/img/storage/mutation_components/${id}.png` : null,
          part: { id, count: amount }
        };
      }
      return { type, label: `${amount > 1 ? amount.toLocaleString() + " " : ""}${text(it.name) || type}`, image: null };
    })
  })).sort((a, b) => a.place - b.place);
}
var TASK_WORDING = [[/^purchase[\s_]*tokens?$/i, "Buy {amount} RLT"]];
function raceTaskPoints(raw, points) {
  return /^purchase[\s_]*tokens?$/i.test(raw.trim()) && points > 0 && points < 1e3 ? points * 1e3 : points;
}
function raceTaskTitle(raw, amount) {
  const fixed = TASK_WORDING.find(([re]) => re.test(raw.trim()))?.[1] ?? raw;
  return fixed.replace(/\{amount\}/g, String(amount ?? 1));
}
var at = (o, path) => path.split(".").reduce((v, k) => isObj(v) ? v[k] : void 0, o);
var asText = (v) => typeof v === "string" ? v : typeof v === "number" ? String(v) : isObj(v) && typeof v.en === "string" ? v.en : null;
function fillPlaceholders(raw, t, view) {
  const maps = [t.additional_data, view.additional_data].filter(isObj);
  const extra = isObj(t.additional_data) ? t.additional_data : {};
  const word = (x) => x.replace(/_/g, " ").replace(/\b\w/g, (c) => c.toUpperCase());
  const known = {
    currency: typeof extra.balance_key === "string" ? extra.balance_key.replace(/_SMALL$/i, "") : null,
    place: Array.isArray(extra.places) && extra.places.length ? `on ${extra.places.map((x) => word(String(x))).join(" or ")}` : null
  };
  return raw.replace(/\{(\w+)\}/g, (m, k) => {
    if (k === "amount") return m;
    if (known[k]) return known[k];
    for (const map of maps) {
      const path = map[`{${k}}`] ?? map[k];
      if (typeof path === "string") {
        const v = asText(at(t, path)) ?? asText(at(view, path)) ?? asText(at(t.params, path)) ?? asText(at(t.data, path));
        if (v != null) return v;
      }
    }
    for (const src of [view, t, t.params, t.data, t.condition, t.conditions]) {
      const v = isObj(src) ? asText(src[k]) : null;
      if (v != null) return v;
    }
    return m;
  });
}
function parseTasks(list) {
  return (Array.isArray(list) ? list : []).filter(isObj).map((t) => {
    const view = isObj(t.view) ? t.view : {};
    const raw = [text(view.title), text(view.text), text(t.description), text(t.title)].find((x) => /\{\w+\}/.test(x)) || text(t.title);
    const amount = n(view.amount) ?? n(t.count_repeats) ?? n(t.amount);
    const title = raceTaskTitle(fillPlaceholders(raw, t, view), amount).replace(/\s{2,}/g, " ").trim();
    const points = n(view.reward) ?? raceTaskPoints(text(t.title), n(t.points_rewards) ?? 0);
    return { id: String(t._id ?? title), title, points, link: typeof t.link === "string" && /^https:\/\//.test(t.link) ? t.link : null };
  });
}
function parseRace(textIn) {
  const chunks = jsonChunks(textIn).map((c) => isObj(c) && "data" in c ? c.data : c);
  const tasksChunk = chunks.find((c) => isObj(c) && (Array.isArray(c.qualification) || Array.isArray(c.tournament)));
  const qualificationTasks = parseTasks(tasksChunk?.qualification), tournamentTasks = parseTasks(tasksChunk?.tournament);
  const found = chunks.find((c) => isObj(c) && (isObj(c.qualification) || "user_points" in c || c.faq_type === "race_event"));
  const rewardsChunk = chunks.find((c) => isObj(c) && Object.keys(c).some((k) => /^\d+$/.test(k) && Array.isArray(c[k])));
  const rewards = isObj(rewardsChunk) ? parseRewards(rewardsChunk) : [];
  if (!isObj(found)) {
    if (rewards.length || qualificationTasks.length || tournamentTasks.length) return {
      id: null,
      name: null,
      start: null,
      end: null,
      banner: null,
      background: null,
      qualifyUntil: null,
      requiredPoints: null,
      rewards,
      qualificationTasks,
      tournamentTasks,
      user: { points: null, position: null, qualified: null, assigned: null }
    };
    throw new Error('Paste the race tournament Response (it has "qualification" and "user_points" in it) and/or all-rewards.');
  }
  const d = found;
  return {
    rewards,
    qualificationTasks,
    tournamentTasks,
    id: d._id ?? null,
    name: text(d.title) || null,
    start: d.date_from ?? null,
    end: d.date_to ?? null,
    banner: d.media?.main_banner ?? null,
    background: d.media?.background_img ?? null,
    qualifyUntil: d.qualification?.date_to ?? null,
    requiredPoints: n(d.qualification?.required_points),
    user: {
      points: n(d.user_points),
      position: n(d.position) !== null && n(d.position) >= 0 ? n(d.position) : null,
      qualified: typeof d.is_qualified === "boolean" ? d.is_qualified : null,
      assigned: typeof d.is_assigned_to_room === "boolean" ? d.is_assigned_to_room : null
    }
  };
}

// utils-shim.ts
function formatHashrate(gh) {
  if (!gh || gh <= 0) return "0 Gh/s";
  if (gh >= 1e15) return `${(gh / 1e15).toFixed(3)} Yh/s`;
  if (gh >= 1e12) return `${(gh / 1e12).toFixed(3)} Zh/s`;
  if (gh >= 1e9) return `${(gh / 1e9).toFixed(3)} Eh/s`;
  if (gh >= 1e6) return `${(gh / 1e6).toFixed(3)} Ph/s`;
  if (gh >= 1e3) return `${(gh / 1e3).toFixed(3)} Th/s`;
  return `${Number(gh.toFixed(3)).toLocaleString()} Gh/s`;
}

// src/constants/index.ts
var PRICE_CACHE_DURATION = 5 * 60 * 1e3;
var RARITIES = ["common", "uncommon", "rare", "epic", "legendary"];
var PART_IDS = {
  "61b3606767433d2dc58913a9": { part: "hashboard", rarity: "common" },
  "6319f840a8ce530569ef82b7": { part: "hashboard", rarity: "uncommon" },
  "61b35e3767433d2dc57f86a2": { part: "hashboard", rarity: "rare" },
  "6319fc56a8ce530569024d79": { part: "hashboard", rarity: "epic" },
  "6196289f67433d2dc53c0c5d": { part: "hashboard", rarity: "legendary" },
  "61b3604967433d2dc58893b0": { part: "wire", rarity: "common" },
  "6319f81fa8ce530569eee9dd": { part: "wire", rarity: "uncommon" },
  "61b35dcd67433d2dc57daca3": { part: "wire", rarity: "rare" },
  "6319f969a8ce530569f4b3e8": { part: "wire", rarity: "epic" },
  "6196281467433d2dc53872b3": { part: "wire", rarity: "legendary" },
  "61b35fea67433d2dc586f7fe": { part: "fan", rarity: "common" },
  "6319f7baa8ce530569ed16b9": { part: "fan", rarity: "uncommon" },
  "61b35dac67433d2dc57d1156": { part: "fan", rarity: "rare" },
  "6319f918a8ce530569f33dd5": { part: "fan", rarity: "epic" },
  "6196269b67433d2dc52e0130": { part: "fan", rarity: "legendary" }
};
var PART_LABELS = {
  fan: "Fan",
  wire: "Wire",
  hashboard: "Hashboard"
};
var RARITY_LABELS = {
  common: "Common",
  uncommon: "Uncommon",
  rare: "Rare",
  epic: "Epic",
  legendary: "Legendary"
};
var ZERO_PRICES = { common: 0, uncommon: 0, rare: 0, epic: 0, legendary: 0 };
var DEFAULT_PRICES = {
  fan: { ...ZERO_PRICES },
  wire: { ...ZERO_PRICES },
  hashboard: { ...ZERO_PRICES }
};

// src/lib/rcEvents.ts
var isObj2 = (v) => !!v && typeof v === "object" && !Array.isArray(v);
var n2 = (v) => v !== null && v !== "" && v !== void 0 && Number.isFinite(Number(v)) ? Number(v) : null;
var text2 = (v) => typeof v === "string" ? v : isObj2(v) ? v.en || Object.values(v).find((x) => typeof x === "string" && x) || "" : "";
var clean = (s) => s.replace(/\{br\}/g, " \xB7 ").replace(/\s+/g, " ").trim();
function unwrap(c) {
  const d = isObj2(c) && "data" in c ? c.data : c;
  if (typeof d === "string" && /^[A-Za-z0-9+/=\s]{40,}$/.test(d)) {
    try {
      const bin = atob(d.replace(/\s+/g, ""));
      const bytes = Uint8Array.from(bin, (ch) => ch.charCodeAt(0));
      return JSON.parse(new TextDecoder().decode(bytes));
    } catch {
    }
  }
  return d;
}
function reward(r) {
  const it = isObj2(r.item) ? r.item : {};
  const amount = n2(r.amount) ?? 1;
  const base = { type: String(r.type ?? ""), amount, itemId: r.item_id ?? it._id ?? null };
  switch (r.type) {
    case "miner": {
      const name = text2(it.name) || "Miner";
      return { ...base, label: name, image: it.filename ? `https://static.rollercoin.com/static/img/market/miners/${it.filename}.gif` : null, miner: { name, power: n2(it.power) ?? 0, bonus: (n2(it.bonus) ?? 0) / 100, level: n2(it.level) ?? 0, filename: it.filename ?? null } };
    }
    case "rack": {
      const name = text2(it.name) || "Rack";
      const id = it._id ?? r.item_id;
      return { ...base, label: name, image: id ? `https://static.rollercoin.com/static/img/market/racks/${id}.png` : null, rack: { name, cells: n2(it.capacity) } };
    }
    case "mystery_box": {
      const title = text2(it.title) || text2(r.title) || "Loot box";
      const list = (Array.isArray(it.items) ? it.items : []).filter(isObj2);
      const contents = list.map((x) => ({ name: text2(x.item_info?.name) || String(x.type ?? ""), amount: n2(x.amount) ?? 1 }));
      const items = contents.map((c) => c.amount > 1 ? `${c.amount.toLocaleString()} ${c.name}` : c.name);
      const media = it.media?.box_image_url || it.media?.box_url || it.media?.cover_url;
      return { ...base, label: title, image: media ? `https://static.rollercoin.com/${media.replace(/^\//, "")}` : null, box: { title, items, contents } };
    }
    case "season_pass_xp":
      return { ...base, label: `${amount.toLocaleString()} Season Pass XP` };
    case "power": {
      const days = n2(r.ttl_time) ? Math.round(n2(r.ttl_time) / 864e5 * 10) / 10 : null;
      return { ...base, label: `${formatHashrate(amount)}${days ? ` for ${days} day${days === 1 ? "" : "s"}` : ""}` };
    }
    case "money": {
      const cur = String(r.currency || "RLT");
      return { ...base, label: `${(amount / 1e6).toLocaleString(void 0, { maximumFractionDigits: 6 })} ${cur}` };
    }
    case "mutation_component": {
      const id = String(r.item_id ?? it._id ?? "");
      const part = PART_IDS[id];
      const what = part ? `${RARITY_LABELS[part.rarity]} ${PART_LABELS[part.part]}` : text2(it.name) || "Parts";
      return { ...base, label: `${amount.toLocaleString()} ${what}`, image: id ? `https://static.rollercoin.com/static/img/storage/mutation_components/${id}.png` : null };
    }
    default: {
      const generic = /title|reward|item$/i.test(text2(r.title));
      const what = text2(it.name) || text2(it.title) || !generic && text2(r.title) || text2(r.title) || String(r.currency || r.type || "Reward");
      const m = isObj2(it.media) ? it.media : {};
      const media = String(m.preview_url ?? m.preview_images?.preview_url ?? m.small_icon_url ?? m.img_url ?? m.image_url ?? "");
      const id = String(r.item_id ?? it._id ?? "");
      const byId = !id ? null : r.type === "utility_item" ? `https://static.rollercoin.com/static/img/market/utility_items/${id}.gif` : r.type === "battery" ? `https://static.rollercoin.com/static/img/market/batteries/${id}.png` : null;
      return {
        ...base,
        label: amount > 1 ? `${what} x${amount.toLocaleString()}` : what,
        image: media ? /^https?:/.test(media) ? media : `https://static.rollercoin.com/${media.replace(/^\//, "")}` : byId
      };
    }
  }
}
function statsFrom(o, out, depth = 0) {
  if (!isObj2(o) || depth > 3) return;
  for (const [k, v] of Object.entries(o)) {
    const x = n2(v);
    if (x !== null) {
      if (/^(xp|user_xp|total_xp|current_xp|points)$/i.test(k)) out.xp = x;
      else if (/^(level|user_level|current_level)$/i.test(k)) out.level = x;
      else if (/^(multiplier|user_multiplier|current_multiplier)$/i.test(k)) out.multiplier = x / 100;
    } else if (isObj2(v)) statsFrom(v, out, depth + 1);
  }
}
function parseProgression(textIn) {
  const chunks = jsonChunks(textIn).map(unwrap);
  if (!chunks.length) throw new Error("No JSON found. Paste the Response body (it starts with { ).");
  const out = {
    id: null,
    name: null,
    start: null,
    end: null,
    maxLevel: null,
    maxMultiplier: null,
    levels: [],
    tasks: [],
    multipliers: [],
    user: { xp: null, level: null, multiplier: null }
  };
  for (const c of chunks) {
    if (isObj2(c) && (Array.isArray(c.levels_config) || Array.isArray(c.rewards) || isObj2(c.event))) {
      const ev = isObj2(c.event) ? c.event : {};
      out.id = ev._id ?? out.id;
      out.name = text2(ev.title) || text2(ev.description) || out.name;
      out.start = ev.start_date ?? out.start;
      out.end = ev.end_date ?? out.end;
      out.maxLevel = n2(ev.max_level) ?? out.maxLevel;
      out.divider = n2(ev.divider) ?? out.divider ?? null;
      out.maxMultiplier = n2(ev.max_multiplier) !== null ? n2(ev.max_multiplier) / 100 : out.maxMultiplier;
      const rewards = /* @__PURE__ */ new Map();
      for (const r of (Array.isArray(c.rewards) ? c.rewards : []).filter(isObj2)) {
        const lvl = n2(r.required_level) ?? 0;
        rewards.set(lvl, [...rewards.get(lvl) ?? [], reward(r)]);
      }
      const cfg = (Array.isArray(c.levels_config) ? c.levels_config : []).filter(isObj2);
      out.levels = cfg.map((l) => ({ level: n2(l.level) ?? 0, xp: n2(l.required_xp) ?? 0, levelXp: n2(l.level_xp) ?? 0, rewards: rewards.get(n2(l.level) ?? 0) ?? [] })).sort((a, b) => a.level - b.level);
      continue;
    }
    if (isObj2(c) && Array.isArray(c.tasks) && c.tasks.some((t) => isObj2(t) && isObj2(t.reward))) {
      const items = c.tasks.filter(isObj2);
      const kinds = [...new Set(items.map((t) => String(t.reward?.item_id ?? "")).filter(Boolean))].sort();
      for (const o of items.sort((a, b) => (n2(a.task_position) ?? 0) - (n2(b.task_position) ?? 0))) {
        const rw = o.reward ?? {};
        const tier = kinds.indexOf(String(rw.item_id ?? "")) + 1;
        const amt = n2(rw.amount) ?? 1;
        const small = /rlt|exchange|spend/i.test(String(o.type ?? ""));
        const count = (n2(o.count_repeats) ?? 0) / (small ? 1e6 : 1);
        const id = String(o.id ?? o._id);
        if (o.progress !== void 0 || o.is_claimed !== void 0) {
          out.user.tasks = { ...out.user.tasks ?? {}, [id]: { progress: (n2(o.progress) ?? 0) / (small ? 1e6 : 1), claimed: !!o.is_claimed } };
        }
        const what = String(rw.type ?? "") === "spin" ? `spin${amt === 1 ? "" : "s"}` : text2(rw.title) || String(rw.type ?? "reward");
        out.tasks.push({
          id,
          type: String(o.type ?? ""),
          title: clean(text2(o.title)),
          description: clean(text2(o.description)),
          xp: 0,
          places: [],
          excluded: [],
          count,
          tier: tier || void 0,
          reward: `${amt} ${what}${tier && kinds.length > 1 ? ` (tier ${tier})` : ""}`
        });
      }
      out.end = c.end_date ?? out.end;
      continue;
    }
    if (Array.isArray(c) && c.some((o) => isObj2(o) && "item_type" in o && "cells" in o)) {
      out.board = c.filter(isObj2).map((o) => {
        const it = isObj2(o.item_info) ? o.item_info : {};
        const type = String(o.item_type ?? "");
        const amount = n2(o.amount) ?? 1;
        const base = { id: String(o._id ?? o.item_id ?? Math.random()), sort: n2(o.sort) ?? 0, cells: n2(o.cells) === 2 ? 2 : 1, type };
        if (type === "miner") {
          const filename = String(it.filename ?? "");
          return {
            ...base,
            label: text2(it.name) || text2(o.title),
            image: filename ? `https://static.rollercoin.com/static/img/market/miners/${filename}.gif` : null,
            miner: { power: n2(it.power) ?? 0, bonus: (n2(it.power_percent) ?? 0) / 100, level: n2(it.level) ?? 0, filename }
          };
        }
        if (type === "money") return { ...base, label: `${(amount / 1e6).toLocaleString(void 0, { maximumFractionDigits: 6 })} ${String(o.currency || "")}`.trim(), image: null };
        if (type === "mutation_component") {
          const pid = String(o.item_id ?? it._id ?? "");
          const lvl = n2(it.level);
          const byLevel = lvl != null ? Object.entries(PART_IDS).find(([, p]) => p.part === String(it.type ?? text2(it.name)).toLowerCase().replace(/s$/, "") && RARITIES.indexOf(p.rarity) === lvl)?.[0] : void 0;
          const id = PART_IDS[pid] ? pid : byLevel ?? "";
          const part = PART_IDS[id];
          const own = text2(it.name) || (part ? PART_LABELS[part.part] : "Parts");
          const name2 = part ? `${RARITY_LABELS[part.rarity]} ${own}` : own;
          return { ...base, label: `${name2} x${amount.toLocaleString()}`, image: id ? `https://static.rollercoin.com/static/img/storage/mutation_components/${id}.png` : null };
        }
        const media = isObj2(it.media) ? String(it.media.preview_url ?? it.media.small_icon_url ?? "") : "";
        const name = text2(it.name) || text2(o.title) || type;
        return {
          ...base,
          label: amount > 1 || type === "utility_item" ? `${name} x${amount}` : name,
          image: media ? `https://static.rollercoin.com/${media.replace(/^\//, "")}` : null
        };
      }).sort((a, b) => a.sort - b.sort);
      continue;
    }
    if (Array.isArray(c) && c.some(isObj2)) {
      const items = c.filter(isObj2);
      if (items.some((o) => "multiplier" in o)) {
        for (const o of items) out.multipliers.push({
          id: String(o.id ?? o._id),
          type: String(o.type ?? ""),
          title: clean(text2(o.title)),
          perUnit: (n2(o.multiplier) ?? 0) / 100,
          amount: n2(o.amount) || 1,
          ttlHours: n2(o.ttl_time) ? n2(o.ttl_time) / 36e5 : null
        });
        continue;
      }
      if (items.some((o) => "xp_reward" in o)) {
        for (const o of items.sort((a, b) => (n2(a.sort) ?? 0) - (n2(b.sort) ?? 0))) out.tasks.push({
          id: String(o.id ?? o._id),
          type: String(o.type ?? ""),
          title: clean(text2(o.title)),
          description: clean(text2(o.description)),
          xp: n2(o.xp_reward) ?? 0,
          places: Array.isArray(o.additional_data?.places) ? o.additional_data.places : [],
          excluded: Array.isArray(o.additional_data?.excluded_places) ? o.additional_data.excluded_places : []
        });
        continue;
      }
    }
    statsFrom(c, out.user);
  }
  const dedupe = (a) => [...new Map(a.map((x) => [x.id, x])).values()];
  out.tasks = dedupe(out.tasks);
  out.multipliers = dedupe(out.multipliers);
  if (!out.levels.length && !out.tasks.length && !out.multipliers.length && out.user.xp === null && !out.user.tasks && !out.board?.length)
    throw new Error("Found JSON, but no levels, tasks, multipliers or XP in it.");
  return out;
}

// src/lib/rcVoting.ts
var isObj3 = (v) => !!v && typeof v === "object" && !Array.isArray(v);
var n3 = (v) => v !== null && v !== void 0 && v !== "" && Number.isFinite(Number(v)) ? Number(v) : null;
var text3 = (v) => typeof v === "string" ? v : isObj3(v) ? v.en || Object.values(v).find((x) => typeof x === "string" && x) || "" : "";
var staticUrl = (path) => /^https?:/.test(path) ? path : `https://static.rollercoin.com/${path.replace(/^\//, "")}`;
function parseOffer(offer) {
  const id = offer._id ? String(offer._id) : null;
  const recipes = Array.isArray(offer.recipes) ? offer.recipes.filter(isObj3) : [];
  if (!id || !recipes.length) return null;
  const options = recipes.map((rec, idx) => {
    const res = isObj3(rec.result) ? rec.result : {};
    const reqs = Array.isArray(rec.required_items) ? rec.required_items.filter(isObj3) : [];
    const tickets = reqs.map((it) => {
      const preview = isObj3(it.media) ? String(it.media.preview_url || it.media.small_icon_url || "") : "";
      return {
        itemId: String(it.item_id ?? ""),
        count: n3(it.count) ?? 1,
        image: preview ? staticUrl(preview) : null
      };
    });
    const cur = String(rec.currency || "RLT");
    const rawPrice = n3(rec.price) ?? 0;
    const div = cur === "SAT" ? 1e10 : 1e6;
    const totalMs = isObj3(rec.progress) ? n3(rec.progress.total_time) ?? 0 : 0;
    const bonusRaw = n3(res.bonus) ?? n3(res.power_percent) ?? n3(res.percent) ?? 0;
    return {
      id: String(rec._id ?? rec.offer_id ?? idx),
      name: text3(res.name) || text3(res.title) || `Option ${idx + 1}`,
      power: n3(res.power) ?? 0,
      bonus: bonusRaw / 100,
      level: n3(res.level) ?? 0,
      cells: n3(res.width) ?? 2,
      filename: res.filename ? String(res.filename) : null,
      sellable: Boolean(res.is_can_be_sold_on_mp),
      price: rawPrice / div,
      currency: cur === "SAT" ? "BTC" : cur,
      craftSeconds: Math.round(totalMs / 1e3),
      tickets
    };
  });
  return {
    id,
    title: text3(offer.title) || text3(offer.description) || "Daily Vote",
    start: typeof offer.from === "string" ? offer.from : null,
    end: typeof offer.to === "string" ? offer.to : null,
    options
  };
}
function sortOffers(offers) {
  const byId = /* @__PURE__ */ new Map();
  for (const o of offers) byId.set(o.id, o);
  return [...byId.values()].sort((a, b) => {
    const ta = a.start ? new Date(a.start).getTime() : 0;
    const tb = b.start ? new Date(b.start).getTime() : 0;
    return tb - ta || a.id.localeCompare(b.id);
  });
}
function parseVotingEvent(textIn) {
  const chunks = jsonChunks(textIn);
  if (!chunks.length) throw new Error("No JSON found. Paste progression-event?type=voting_event and/or list.");
  const out = {
    id: null,
    name: null,
    start: null,
    end: null,
    maxLevel: null,
    levels: [],
    offers: []
  };
  for (const raw of chunks) {
    const d = isObj3(raw) && "data" in raw ? raw.data : raw;
    if (isObj3(d) && isObj3(d.offer)) {
      const offer = parseOffer(d.offer);
      if (offer) out.offers.push(offer);
    }
  }
  try {
    const prog = parseProgression(textIn);
    out.id = prog.id;
    out.name = prog.name;
    out.start = prog.start;
    out.end = prog.end;
    out.maxLevel = prog.maxLevel;
    out.levels = prog.levels;
  } catch {
  }
  out.offers = sortOffers(out.offers);
  if (!out.levels.length && !out.offers.length) {
    throw new Error("Could not find Voting progression levels or daily vote offers in this paste.");
  }
  return out;
}
function mergeVoting(old, add) {
  const o = old ?? {};
  return {
    id: add.id ?? o.id ?? null,
    name: add.name ?? o.name ?? null,
    start: add.start ?? o.start ?? null,
    end: add.end ?? o.end ?? null,
    maxLevel: add.maxLevel ?? o.maxLevel ?? null,
    levels: add.levels.length ? add.levels : o.levels ?? [],
    offers: sortOffers([...o.offers ?? [], ...add.offers])
  };
}

// src/lib/rcRecipes.ts
var MERGE_LEVELS = ["uncommon", "rare", "epic", "legendary", "unreal"];
var SMALL = 1e6;
var en = (t) => String(t?.en ?? t ?? "").trim();
function parseRecipes(text4) {
  const chunks = jsonChunks(text4);
  if (chunks.length === 0) throw new Error("No JSON found. Paste the forge/crafting-list responses (group_code=miners_merge).");
  const list = chunks.flatMap((j) => j?.data?.craftings ?? j?.craftings ?? (Array.isArray(j) ? j : []));
  if (list.length === 0) throw new Error('No "craftings" found. Paste the forge/crafting-list responses.');
  const out = /* @__PURE__ */ new Map();
  let skipped = 0;
  for (const c of list) {
    const res = c?.result;
    const data = res?.item_data ?? {};
    const filename = String(data.filename ?? "").trim();
    const level = Number(data.level);
    const rarity = MERGE_LEVELS[level - 1];
    const resultId = String(res?._id ?? "").trim();
    if (res?.type !== "miners" || !filename || !rarity || data.is_old_merge || !resultId) {
      skipped++;
      continue;
    }
    const req = Array.isArray(c.required_items) ? c.required_items : [];
    const miners = req.filter((r) => r.type === "miners").map((r) => ({ id: String(r.item_id), count: Number(r.count) || 0 }));
    const parts = req.filter((r) => r.type === "mutation_components").map((r) => ({ id: String(r.item_id), count: Number(r.count) || 0 }));
    const other = req.filter((r) => r.type !== "miners" && r.type !== "mutation_components").map((r) => `${r.count}\xD7 ${en(r.name) || r.type}`).join(", ");
    const amount = Number(c.price?.amount);
    const recipe = {
      result_id: resultId,
      miners,
      parts,
      currency: String(c.price?.currency ?? ""),
      price: Number.isFinite(amount) ? Math.round(amount / SMALL * 1e6) / 1e6 : 0,
      ...other ? { other } : {}
    };
    out.set(`${filename}|${rarity}`, { filename, name: en(res.name) || filename, rarity, recipe });
  }
  return { recipes: [...out.values()], entries: list.length, skipped };
}
function sameRecipe(a, b) {
  if (!a) return false;
  const key = (r) => JSON.stringify([
    r.result_id,
    r.currency,
    Number(r.price),
    [...r.miners ?? []].map((x) => `${x.id}:${x.count}`).sort(),
    [...r.parts ?? []].map((x) => `${x.id}:${x.count}`).sort(),
    r.other ?? ""
  ]);
  return key(a) === key(b);
}
export {
  mergeVoting,
  parseProgression,
  parseRace,
  parseRecipes,
  parseVotingEvent,
  sameRecipe
};
