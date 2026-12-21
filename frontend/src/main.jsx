import React, { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import '@fontsource-variable/manrope';
import '@fontsource-variable/newsreader';
import '@fontsource-variable/noto-sans-arabic';
import './styles.css';
import Landing, { NotFound } from './landing/Landing.jsx';
import { LocaleProvider } from './design-system/locale.jsx';
import { AnimationProvider } from './design-system/motion.jsx';

const DesignStudio = lazy(() => import('./App.jsx'));

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <LocaleProvider>
      <AnimationProvider>
        <BrowserRouter>
          <Suspense fallback={null}>
            <Routes>
              <Route path="/" element={<Landing/>}/>
              <Route path="/design-system" element={<DesignStudio/>}/>
              <Route path="*" element={<NotFound/>}/>
            </Routes>
          </Suspense>
        </BrowserRouter>
      </AnimationProvider>
    </LocaleProvider>
  </React.StrictMode>,
);
