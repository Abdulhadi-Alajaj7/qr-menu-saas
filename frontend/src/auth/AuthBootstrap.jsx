import { useEffect } from 'react';
import { useLocation } from 'react-router-dom';

export default function AuthBootstrap({ children }) {
  const { pathname } = useLocation();
  useEffect(() => {
    if (['/', '/login', '/register', '/dashboard', '/admin', '/cashier'].includes(pathname) || pathname.startsWith('/dashboard/') || pathname.startsWith('/admin/')) {
      // Keep Axios and the session controller out of the initial landing bundle.
      import('./client.js').then(({ ensureSession }) => ensureSession()).catch(() => {});
    }
  }, [pathname]);
  return children;
}
