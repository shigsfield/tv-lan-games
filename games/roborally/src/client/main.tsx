import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource/m-plus-rounded-1c/japanese-500.css';
import '@fontsource/m-plus-rounded-1c/latin-500.css';
import '@fontsource/dm-mono/latin-500.css';
import './styles/app.css';
import { App } from './App';

const rootEl = document.getElementById('root');
if (rootEl) {
  createRoot(rootEl).render(
    <React.StrictMode>
      <App />
    </React.StrictMode>
  );
}
