import '@fontsource/dm-mono/500.css';
import '@fontsource/m-plus-rounded-1c/500.css';
import '@fontsource/quicksand/700.css';
import './styles/app.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>
);
