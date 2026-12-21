import React, { lazy, Suspense } from 'react';
import { createRoot } from 'react-dom/client';
import { Provider } from 'react-redux';
import { store } from './auth/store.js';
import AuthBootstrap from './auth/AuthBootstrap.jsx';
import { BrowserRouter, Routes, Route } from 'react-router-dom';
import '@fontsource-variable/manrope';
import '@fontsource-variable/newsreader';
import '@fontsource-variable/noto-sans-arabic';
import './styles.css';
import Landing, { NotFound } from './landing/Landing.jsx';
import { LocaleProvider } from './design-system/locale.jsx';
import { AnimationProvider } from './design-system/motion.jsx';

const DesignStudio = lazy(() => import('./App.jsx'));
const AuthPage = lazy(() => import('./auth/AuthPages.jsx').then(module => ({ default: module.AuthPage })));
const PublicMenu = lazy(() => import('./public-menu/PublicMenu.jsx'));
const OwnerWorkspace = lazy(() => import('./owner/OwnerDashboard.jsx'));
const AdminWorkspace = lazy(() => import('./auth/AuthPages.jsx').then(module => ({ default: module.AdminWorkspace })));

createRoot(document.getElementById('root')).render(
  <React.StrictMode>
    <Provider store={store}>
    <LocaleProvider>
      <AnimationProvider>
        <BrowserRouter>
          <AuthBootstrap>
          <Suspense fallback={null}>
            <Routes>
              <Route path="/" element={<Landing/>}/>
              <Route path="/login" element={<AuthPage key="login" mode="login"/>}/>
              <Route path="/register" element={<AuthPage key="register" mode="register"/>}/>
              <Route path="/dashboard/*" element={<OwnerWorkspace/>}/>
              <Route path="/admin" element={<AdminWorkspace/>}/>
              <Route path="/m/:slug" element={<PublicMenu/>}/>
              <Route path="/design-system" element={<DesignStudio/>}/>
              <Route path="*" element={<NotFound/>}/>
            </Routes>
          </Suspense>
          </AuthBootstrap>
        </BrowserRouter>
      </AnimationProvider>
    </LocaleProvider>
    </Provider>
  </React.StrictMode>,
);
