import React from 'react';
import { createRoot } from 'react-dom/client';
import '@fontsource-variable/manrope';
import '@fontsource-variable/newsreader';
import '@fontsource-variable/noto-sans-arabic';
import './styles.css';
import App from './App.jsx';
import { LocaleProvider } from './design-system/locale.jsx';
import { AnimationProvider } from './design-system/motion.jsx';

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <LocaleProvider>
      <AnimationProvider>
        <App />
      </AnimationProvider>
    </LocaleProvider>
  </React.StrictMode>,
);
