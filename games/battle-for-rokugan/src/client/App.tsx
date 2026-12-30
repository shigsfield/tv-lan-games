import { useEffect, useState } from 'react';
import {
  applyColorThemeToRoot,
  DEFAULT_COLOR_PACK,
  installZeroMeanGrain,
  type ColorMode,
  type ColorPackId,
} from './styles/colorPacks';
import { TvView } from './views/TvView';
import { PlayView } from './views/PlayView';

const PACK_KEY = 'rokugan_color_pack';
const MODE_KEY = 'rokugan_color_mode';
const DISPLAY_KEY = 'rokugan_display_mode';

function readInitialPack(): ColorPackId {
  try {
    const v = localStorage.getItem(PACK_KEY);
    if (v) return v as ColorPackId;
  } catch {
    // ignore
  }
  return DEFAULT_COLOR_PACK;
}

function readInitialMode(): ColorMode {
  try {
    return localStorage.getItem(MODE_KEY) === 'dark' ? 'dark' : 'light';
  } catch {
    return 'light';
  }
}

export function App() {
  const [packId, setPackId] = useState<ColorPackId>(readInitialPack);
  const [mode, setMode] = useState<ColorMode>(readInitialMode);
  const [displayMode, setDisplayMode] = useState<'mac' | 'tv'>(() => {
    try {
      return localStorage.getItem(DISPLAY_KEY) === 'mac' ? 'mac' : 'tv';
    } catch {
      return 'tv';
    }
  });

  useEffect(() => {
    installZeroMeanGrain();
  }, []);

  useEffect(() => {
    applyColorThemeToRoot(packId, mode);
    try {
      localStorage.setItem(PACK_KEY, packId);
      localStorage.setItem(MODE_KEY, mode);
    } catch {
      // ignore
    }
  }, [packId, mode]);

  useEffect(() => {
    try {
      localStorage.setItem(DISPLAY_KEY, displayMode);
    } catch {
      // ignore
    }
  }, [displayMode]);

  const path = typeof window !== 'undefined' ? window.location.pathname : '/tv';
  const isPlay = path.startsWith('/play');

  const themeProps = {
    packId,
    mode,
    displayMode,
    onChangePack: setPackId,
    onChangeMode: setMode,
    onResetTheme: () => {
      setPackId(DEFAULT_COLOR_PACK);
      setMode('light');
    },
    onToggleDisplayMode: () => setDisplayMode((d) => (d === 'tv' ? 'mac' : 'tv')),
  };

  if (isPlay) {
    return <PlayView {...themeProps} />;
  }
  return <TvView {...themeProps} />;
}
