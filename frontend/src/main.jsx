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
import './program/program.css';
import './marketing/marketing.css';
import Landing, { NotFound } from './landing/Landing.jsx';
import { LocaleProvider } from './design-system/locale.jsx';
import { AnimationProvider } from './design-system/motion.jsx';

const AuthPage = lazy(() => import('./auth/AuthPages.jsx').then(module => ({ default: module.AuthPage })));
const OwnerWorkspace = lazy(() => import('./loyalty/MerchantWorkspace.jsx').then(module=>({default:module.ProtectedMerchantWorkspace})));
const Customer = lazy(() => import('./program/Customer.jsx'));
const Cashier = lazy(() => import('./program/Cashier.jsx').then(module=>({default:module.CashierWorkspace})));
const AdminWorkspace = lazy(() => import('./admin/AdminDashboard.jsx'));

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
              <Route path="/card/:slug" element={<Customer/>}/>
              <Route path="/cashier" element={<Cashier/>}/>
              <Route path="/admin/*" element={<AdminWorkspace/>}/>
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
