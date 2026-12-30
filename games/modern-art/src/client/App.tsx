import React, { useEffect, useState } from 'react';
import {
  DEFAULT_COLOR_PACK,
  applyColorThemeToRoot,
  installZeroMeanGrain,
  type ColorMode,
  type ColorPackId,
} from './styles/colorPacks';
import { PlayView } from './views/PlayView';
import { TvView } from './views/TvView';

const PACK_KEY = 'modernArt.theme.pack';
const MODE_KEY = 'modernArt.theme.mode';
const DISPLAY_KEY = 'modernArt.theme.display';

export const App: React.FC = () => {
  const [packId, setPackId] = useState<ColorPackId>(
    () => (localStorage.getItem(PACK_KEY) as ColorPackId | null) ?? DEFAULT_COLOR_PACK
  );
  const [colorMode, setColorMode] = useState<ColorMode>(
    () => (localStorage.getItem(MODE_KEY) === 'dark' ? 'dark' : 'light')
  );
  const [displayMode, setDisplayMode] = useState<'mac' | 'tv'>(
    () => (localStorage.getItem(DISPLAY_KEY) === 'mac' ? 'mac' : 'tv')
  );

  useEffect(() => {
    installZeroMeanGrain();
  }, []);

  useEffect(() => {
    applyColorThemeToRoot(packId, colorMode);
    localStorage.setItem(PACK_KEY, packId);
    localStorage.setItem(MODE_KEY, colorMode);
  }, [packId, colorMode]);

  useEffect(() => {
    localStorage.setItem(DISPLAY_KEY, displayMode);
  }, [displayMode]);

  const handleResetTheme = () => {
    setPackId(DEFAULT_COLOR_PACK);
    setColorMode('light');
  };

  const path = typeof window !== 'undefined' ? window.location.pathname : '/tv';
  const isPlayRoute = path.startsWith('/play');
  const isNarrowRoot = path === '/' && typeof window !== 'undefined' && window.innerWidth < 700;

  if (isPlayRoute || isNarrowRoot) {
    return (
      <PlayView
        packId={packId}
        colorMode={colorMode}
        onChangePack={setPackId}
        onChangeColorMode={setColorMode}
        onResetTheme={handleResetTheme}
      />
    );
  }

  return (
    <TvView
      packId={packId}
      colorMode={colorMode}
      displayMode={displayMode}
      onChangePack={setPackId}
      onChangeColorMode={setColorMode}
      onResetTheme={handleResetTheme}
      onChangeDisplayMode={setDisplayMode}
    />
  );
};
