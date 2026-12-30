export type ColorPackId =
  | 'soft-spectrum'
  | 'bisque'
  | 'graphite'
  | 'canopy'
  | 'orbital'
  | 'copper-patina'
  | 'magma'
  | 'riso-punch';

export type ColorMode = 'light' | 'dark';

export interface PaletteTokens {
  neutral0: string;
  neutral1: string;
  neutral2: string;
  neutral3: string; // auxiliary text
  neutral4: string; // primary text
  green: string;
  blue: string;
  yellow: string;
  coral: string;
  purple: string;
  greenFg: string;
  blueFg: string;
  yellowFg: string;
  coralFg: string;
  purpleFg: string;
  markGreen: string;
  markBlue: string;
  textGreen: string;
  textBlue: string;
  textYellow: string;
  textCoral: string;
  textPurple: string;
}

export interface ColorPackDef {
  id: ColorPackId;
  name: string;
  desc: string;
  light: PaletteTokens;
  dark: PaletteTokens;
}

export const DEFAULT_COLOR_PACK: ColorPackId = 'soft-spectrum';

export const COLOR_PACKS: readonly ColorPackDef[] = [
  {
    id: 'soft-spectrum',
    name: 'Soft Spectrum（標準）',
    desc: '淡いミントとパステル',
    light: {
      neutral0: '#eef5f1',
      neutral1: '#e0e9e3',
      neutral2: '#c2ccc5',
      neutral3: '#45534b',
      neutral4: '#2e3530',
      green: '#75c59b',
      blue: '#89b3f1',
      yellow: '#caae63',
      coral: '#ea998c',
      purple: '#c1a1e4',
      greenFg: '#102318',
      blueFg: '#101d32',
      yellowFg: '#28200c',
      coralFg: '#2b1512',
      purpleFg: '#21142c',
      markGreen: '#47976f',
      markBlue: '#6289c4',
      textGreen: '#297c57',
      textBlue: '#496fa8',
      textYellow: '#856b1b',
      textCoral: '#a4594f',
      textPurple: '#7f619f',
    },
    dark: {
      neutral0: '#1f2622',
      neutral1: '#2a332e',
      neutral2: '#424a45',
      neutral3: '#a5ada8',
      neutral4: '#e9eeeb',
      green: '#83d4a9',
      blue: '#9bc1fa',
      yellow: '#d8bd71',
      coral: '#f9a79a',
      purple: '#cfaff3',
      greenFg: '#102318',
      blueFg: '#101d32',
      yellowFg: '#28200c',
      coralFg: '#2b1512',
      purpleFg: '#21142c',
      markGreen: '#83d4a9',
      markBlue: '#9bc1fa',
      textGreen: '#83d4a9',
      textBlue: '#9bc1fa',
      textYellow: '#d8bd71',
      textCoral: '#f9a79a',
      textPurple: '#cfaff3',
    },
  },
  {
    id: 'bisque',
    name: 'Bisque',
    desc: '陶器、生成り、土の顔料',
    light: {
      neutral0: '#f5eddf',
      neutral1: '#e9ddc9',
      neutral2: '#cfbea6',
      neutral3: '#594c3e',
      neutral4: '#332a21',
      green: '#99b58a',
      blue: '#79533c',
      yellow: '#d6af62',
      coral: '#df9986',
      purple: '#b6a2c3',
      greenFg: '#171f13',
      blueFg: '#fbf2ec',
      yellowFg: '#1f190e',
      coralFg: '#1f110e',
      purpleFg: '#1b151f',
      markGreen: '#527249',
      markBlue: '#79533c',
      textGreen: '#43603b',
      textBlue: '#69442e',
      textYellow: '#795d18',
      textCoral: '#934f40',
      textPurple: '#6d577d',
    },
    dark: {
      neutral0: '#2b231c',
      neutral1: '#3a3025',
      neutral2: '#5d4c3b',
      neutral3: '#c7b5a1',
      neutral4: '#f2e7d5',
      green: '#a7c497',
      blue: '#d7ad91',
      yellow: '#e7c478',
      coral: '#e8a28c',
      purple: '#c4acd1',
      greenFg: '#171f13',
      blueFg: '#1f1610',
      yellowFg: '#1f190e',
      coralFg: '#1f120e',
      purpleFg: '#1b151f',
      markGreen: '#a7c497',
      markBlue: '#d7ad91',
      textGreen: '#a7c497',
      textBlue: '#d7ad91',
      textYellow: '#e7c478',
      textCoral: '#e8a28c',
      textPurple: '#c4acd1',
    },
  },
  {
    id: 'graphite',
    name: 'Graphite',
    desc: '無彩色、強いメリハリ、標識色',
    light: {
      neutral0: '#f1f1ef',
      neutral1: '#e3e3df',
      neutral2: '#c8c8c5',
      neutral3: '#494b4b',
      neutral4: '#242626',
      green: '#8fae9c',
      blue: '#353a3e',
      yellow: '#c4a353',
      coral: '#d58f8a',
      purple: '#a6a0b4',
      greenFg: '#151f19',
      blueFg: '#f7f9fb',
      yellowFg: '#1f1a0e',
      coralFg: '#1f100f',
      purpleFg: '#19171f',
      markGreen: '#527c65',
      markBlue: '#353a3e',
      textGreen: '#38634c',
      textBlue: '#2c3135',
      textYellow: '#765f17',
      textCoral: '#8e4c47',
      textPurple: '#605872',
    },
    dark: {
      neutral0: '#1c1e20',
      neutral1: '#2b2e31',
      neutral2: '#45494c',
      neutral3: '#b7bbbd',
      neutral4: '#f0f2f2',
      green: '#a5ccbb',
      blue: '#e2e5e7',
      yellow: '#e4bd72',
      coral: '#eaa39e',
      purple: '#c7bed6',
      greenFg: '#141f1a',
      blueFg: '#191c1f',
      yellowFg: '#1f190e',
      coralFg: '#1f1110',
      purpleFg: '#1a171f',
      markGreen: '#a5ccbb',
      markBlue: '#e2e5e7',
      textGreen: '#a5ccbb',
      textBlue: '#e2e5e7',
      textYellow: '#e4bd72',
      textCoral: '#eaa39e',
      textPurple: '#c7bed6',
    },
  },
  {
    id: 'canopy',
    name: 'Canopy',
    desc: '苔、森林、葉の影',
    light: {
      neutral0: '#edf0e1',
      neutral1: '#dfe5cd',
      neutral2: '#bec8ab',
      neutral3: '#49573b',
      neutral4: '#2d3c28',
      green: '#81b074',
      blue: '#285c59',
      yellow: '#d6b75c',
      coral: '#d59b7c',
      purple: '#b2a8c1',
      greenFg: '#131f10',
      blueFg: '#ecfbfa',
      yellowFg: '#1f1a0e',
      coralFg: '#1f140e',
      purpleFg: '#19161f',
      markGreen: '#507d43',
      markBlue: '#3c716f',
      textGreen: '#3b642f',
      textBlue: '#22504d',
      textYellow: '#776015',
      textCoral: '#8f5238',
      textPurple: '#645976',
    },
    dark: {
      neutral0: '#1d2a1b',
      neutral1: '#2c3927',
      neutral2: '#465741',
      neutral3: '#b7c8ac',
      neutral4: '#edf3e5',
      green: '#b1ce85',
      blue: '#8fcbc7',
      yellow: '#e7c86d',
      coral: '#ebac8b',
      purple: '#c7b8dc',
      greenFg: '#181f0f',
      blueFg: '#111f1e',
      yellowFg: '#1f1a0e',
      coralFg: '#1f140e',
      purpleFg: '#19151f',
      markGreen: '#b1ce85',
      markBlue: '#8fcbc7',
      textGreen: '#b1ce85',
      textBlue: '#8fcbc7',
      textYellow: '#e7c86d',
      textCoral: '#ebac8b',
      textPurple: '#c7b8dc',
    },
  },
  {
    id: 'orbital',
    name: 'Orbital',
    desc: 'SF計器、チタン、電気的な群青',
    light: {
      neutral0: '#e8edf1',
      neutral1: '#d4dce3',
      neutral2: '#b4c1cd',
      neutral3: '#384a5d',
      neutral4: '#142132',
      green: '#3a9b87',
      blue: '#1648e8',
      yellow: '#e5b337',
      coral: '#ae3656',
      purple: '#a291ed',
      greenFg: '#07110f',
      blueFg: '#f6f8fe',
      yellowFg: '#110e07',
      coralFg: '#fef6f8',
      purpleFg: '#090811',
      markGreen: '#196b62',
      markBlue: '#1648e8',
      textGreen: '#176659',
      textBlue: '#1648e8',
      textYellow: '#7a5a0a',
      textCoral: '#982545',
      textPurple: '#5641b0',
    },
    dark: {
      neutral0: '#0c1421',
      neutral1: '#192639',
      neutral2: '#304057',
      neutral3: '#aebed4',
      neutral4: '#eff5ff',
      green: '#5df0b8',
      blue: '#7095ff',
      yellow: '#f9d05b',
      coral: '#ff7890',
      purple: '#ba9dff',
      greenFg: '#07110d',
      blueFg: '#070a11',
      yellowFg: '#110e07',
      coralFg: '#110709',
      purpleFg: '#0a0811',
      markGreen: '#5df0b8',
      markBlue: '#7095ff',
      textGreen: '#5df0b8',
      textBlue: '#7095ff',
      textYellow: '#f9d05b',
      textCoral: '#ff7890',
      textPurple: '#ba9dff',
    },
  },
  {
    id: 'copper-patina',
    name: 'Copper & Patina',
    desc: '酸化銅、緑青、焼き銅',
    light: {
      neutral0: '#e2efe9',
      neutral1: '#cce2d9',
      neutral2: '#a9c5b7',
      neutral3: '#36574d',
      neutral4: '#173d36',
      green: '#529b82',
      blue: '#8d481f',
      yellow: '#c7a24a',
      coral: '#9d435b',
      purple: '#8cacc1',
      greenFg: '#07110d',
      blueFg: '#fef9f6',
      yellowFg: '#110e07',
      coralFg: '#fef6f8',
      purpleFg: '#0a0e11',
      markGreen: '#256954',
      markBlue: '#8d481f',
      textGreen: '#1e634e',
      textBlue: '#7e3d17',
      textYellow: '#6d540e',
      textCoral: '#8b324a',
      textPurple: '#3e6279',
    },
    dark: {
      neutral0: '#112c28',
      neutral1: '#203b35',
      neutral2: '#3d554c',
      neutral3: '#adc9bb',
      neutral4: '#e9f4ed',
      green: '#79d8b9',
      blue: '#ea9e69',
      yellow: '#e8ce82',
      coral: '#e88a9d',
      purple: '#a6b9df',
      greenFg: '#07110e',
      blueFg: '#110b07',
      yellowFg: '#110e07',
      coralFg: '#110709',
      purpleFg: '#0a0c11',
      markGreen: '#79d8b9',
      markBlue: '#ea9e69',
      textGreen: '#79d8b9',
      textBlue: '#ea9e69',
      textYellow: '#e8ce82',
      textCoral: '#e88a9d',
      textPurple: '#a6b9df',
    },
  },
  {
    id: 'magma',
    name: 'Magma',
    desc: '溶岩、黒赤、灼けたオレンジ',
    light: {
      neutral0: '#f7e6df',
      neutral1: '#ebcfc2',
      neutral2: '#ceafa0',
      neutral3: '#664137',
      neutral4: '#381e1b',
      green: '#4caa93',
      blue: '#a63112',
      yellow: '#d5a345',
      coral: '#a33252',
      purple: '#a59fd3',
      greenFg: '#07110e',
      blueFg: '#fef7f6',
      yellowFg: '#110d07',
      coralFg: '#fef6f8',
      purpleFg: '#0b0a11',
      markGreen: '#227b65',
      markBlue: '#a63112',
      textGreen: '#1c6b57',
      textBlue: '#94280b',
      textYellow: '#74530b',
      textCoral: '#8d2441',
      textPurple: '#564e8c',
    },
    dark: {
      neutral0: '#280e12',
      neutral1: '#3d1e20',
      neutral2: '#624044',
      neutral3: '#d9b5b2',
      neutral4: '#fff0e6',
      green: '#61e4c7',
      blue: '#ff7738',
      yellow: '#ffd152',
      coral: '#fa7eaa',
      purple: '#b9aaff',
      greenFg: '#07110f',
      blueFg: '#110a07',
      yellowFg: '#110e07',
      coralFg: '#11070b',
      purpleFg: '#0a0911',
      markGreen: '#61e4c7',
      markBlue: '#ff7738',
      textGreen: '#61e4c7',
      textBlue: '#ff7738',
      textYellow: '#ffd152',
      textCoral: '#fa7eaa',
      textPurple: '#b9aaff',
    },
  },
  {
    id: 'riso-punch',
    name: 'Riso Punch',
    desc: '特色印刷、鮮烈な橙と青紫',
    light: {
      neutral0: '#f3eee5',
      neutral1: '#e4d9cb',
      neutral2: '#c9bfaf',
      neutral3: '#514b52',
      neutral4: '#231c39',
      green: '#73b98b',
      blue: '#f96e44',
      yellow: '#d7b643',
      coral: '#bc325d',
      purple: '#3243b7',
      greenFg: '#08110b',
      blueFg: '#110a07',
      yellowFg: '#110f07',
      coralFg: '#fef6f8',
      purpleFg: '#f6f7fe',
      markGreen: '#297447',
      markBlue: '#af401c',
      textGreen: '#256b40',
      textBlue: '#a83c19',
      textYellow: '#755e0d',
      textCoral: '#9f234b',
      textPurple: '#2c3ca5',
    },
    dark: {
      neutral0: '#191a32',
      neutral1: '#30304a',
      neutral2: '#55536b',
      neutral3: '#d0c9dc',
      neutral4: '#ffefed',
      green: '#95e2ae',
      blue: '#ff7845',
      yellow: '#f5d15c',
      coral: '#ff6d9c',
      purple: '#8b9bff',
      greenFg: '#08110b',
      blueFg: '#110a07',
      yellowFg: '#110e07',
      coralFg: '#11070a',
      purpleFg: '#070911',
      markGreen: '#95e2ae',
      markBlue: '#ff7845',
      textGreen: '#95e2ae',
      textBlue: '#ff7845',
      textYellow: '#f5d15c',
      textCoral: '#ff6d9c',
      textPurple: '#8b9bff',
    },
  },
];

export function applyColorThemeToRoot(packId: ColorPackId, mode: ColorMode): void {
  const pack = COLOR_PACKS.find((p) => p.id === packId) ?? COLOR_PACKS[0]!;
  const t = pack[mode];
  const root = document.documentElement;
  root.dataset.colorPack = pack.id;
  root.dataset.colorMode = mode;

  root.style.setProperty('--neutral-0', t.neutral0);
  root.style.setProperty('--neutral-1', t.neutral1);
  root.style.setProperty('--neutral-2', t.neutral2);
  root.style.setProperty('--neutral-3', t.neutral3);
  root.style.setProperty('--neutral-4', t.neutral4);

  root.style.setProperty('--green', t.green);
  root.style.setProperty('--blue', t.blue);
  root.style.setProperty('--yellow', t.yellow);
  root.style.setProperty('--coral', t.coral);
  root.style.setProperty('--purple', t.purple);

  root.style.setProperty('--green-fg', t.greenFg);
  root.style.setProperty('--blue-fg', t.blueFg);
  root.style.setProperty('--yellow-fg', t.yellowFg);
  root.style.setProperty('--coral-fg', t.coralFg);
  root.style.setProperty('--purple-fg', t.purpleFg);

  root.style.setProperty('--mark-green', t.markGreen);
  root.style.setProperty('--mark-blue', t.markBlue);

  root.style.setProperty('--text-green', t.textGreen);
  root.style.setProperty('--text-blue', t.textBlue);
  root.style.setProperty('--text-yellow', t.textYellow);
  root.style.setProperty('--text-coral', t.textCoral);
  root.style.setProperty('--text-purple', t.textPurple);

  // Player identity tokens derived from the pack's semantic colors + high-contrast sixth tone
  root.style.setProperty('--player-0', t.coral);
  root.style.setProperty('--player-1', t.blue);
  root.style.setProperty('--player-2', t.green);
  root.style.setProperty('--player-3', t.yellow);
  root.style.setProperty('--player-4', t.purple);
  root.style.setProperty('--player-5', mode === 'light' ? '#7b6252' : '#d5a888');
}

/**
 * Generates a balanced zero-mean monochrome noise PNG tile once at boot so
 * grain adds micro-texture without shifting average RGB brightness.
 */
export function installZeroMeanGrain(): void {
  if (typeof document === 'undefined') return;
  const size = 96;
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;

  const img = ctx.createImageData(size, size);
  const data = img.data;
  let seed = 0x5f3759df;
  const rand = () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 0x100000000;
  };

  for (let i = 0; i < data.length; i += 4) {
    // Balanced binary +/-127 luminance around alpha so mean delta = 0
    const isLight = rand() >= 0.5;
    const v = isLight ? 255 : 0;
    const a = Math.floor(rand() * 255);
    data[i] = v;
    data[i + 1] = v;
    data[i + 2] = v;
    data[i + 3] = a;
  }
  ctx.putImageData(img, 0, 0);
  const url = canvas.toDataURL('image/png');
  document.documentElement.style.setProperty('--grain-url', `url("${url}")`);
}
