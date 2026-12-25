export const LEAGUE_IDS: Record<string, string> = {
  'BRONZE I': '6a846d84d4be9e1aa9a15591', 'BRONZE II': '6a846d84d4be9e1aa9a15592', 'BRONZE III': '6a846d84d4be9e1aa9a15593',
  'SILVER I': '6a846d84d4be9e1aa9a15594', 'SILVER II': '6a846d84d4be9e1aa9a15595', 'SILVER III': '6a846d84d4be9e1aa9a15596',
  'GOLD I': '6a846d84d4be9e1aa9a15597', 'GOLD II': '6a846d84d4be9e1aa9a15598', 'GOLD III': '6a846d84d4be9e1aa9a15599',
  'PLATINUM I': '6a846d84d4be9e1aa9a1559a', 'PLATINUM II': '6a846d84d4be9e1aa9a1559b', 'PLATINUM III': '6a846d84d4be9e1aa9a1559c',
  'DIAMOND I': '6a846d84d4be9e1aa9a1559d', 'DIAMOND II': '6a846d84d4be9e1aa9a1559e', 'DIAMOND III': '6a846d84d4be9e1aa9a1559f',
  'TITAN I': '6a846d84d4be9e1aa9a155a0', 'TITAN II': '6a846d84d4be9e1aa9a155a1', 'TITAN III': '6a846d84d4be9e1aa9a155a2',
  'EMERALD I': '6a846d84d4be9e1aa9a155a3', 'EMERALD II': '6a846d84d4be9e1aa9a155a4', 'EMERALD III': '6a846d84d4be9e1aa9a155a5',
  'LEGEND': '6a846d84d4be9e1aa9a155a6',
}

export const CURRENCIES = [
  { code: 'RLT', key: 'rlt', scale: 1e6 },
  { code: 'RST', key: 'rst', scale: 1e6 },
  { code: 'HMT', key: 'hmt', scale: 1e6 },
  { code: 'SAT', key: 'btc', scale: 1e10 },
  { code: 'LTC_SMALL', key: 'ltc', scale: 1e8 },
  { code: 'BNB_SMALL', key: 'bnb', scale: 1e10 },
  { code: 'MATIC_SMALL', key: 'pol', scale: 1e10 },
  { code: 'XRP_SMALL', key: 'xrp', scale: 1e6 },
  { code: 'DOGE_SMALL', key: 'doge', scale: 1e4 },
  { code: 'ETH_SMALL', key: 'eth', scale: 1e10 },
  { code: 'TRX_SMALL', key: 'trx', scale: 1e10 },
  { code: 'SOL_SMALL', key: 'sol', scale: 1e9 },
  { code: 'ALGO_SMALL', key: 'algo', scale: 1e6 },
  { code: 'USDT_SMALL', key: 'usdt', scale: 1e6 },
] as const
