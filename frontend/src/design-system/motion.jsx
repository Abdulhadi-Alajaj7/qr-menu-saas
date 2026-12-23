import { createContext, useContext, useEffect, useMemo, useState } from 'react';
import { LazyMotion, MotionConfig, domAnimation } from 'motion/react';

const MotionContext = createContext(null);
const storageKey = 'vefa-loyalty.reduce-motion';

export const timing = { feedback: 0.16, transition: 0.32, entrance: 0.56 };
export const curves = { standard: [0.22, 1, 0.36, 1], exit: [0.4, 0, 1, 1] };
export const spring = { type: 'spring', stiffness: 360, damping: 28, mass: 0.7 };

export function AnimationProvider({ children }) {
  // Follow OS changes while the app is open, not just the initial preference.
  const [systemReduced, setSystemReduced] = useState(() => typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches === true);
  useEffect(() => {
    const query = window.matchMedia?.('(prefers-reduced-motion: reduce)');
    if (!query) return;
    const update = () => setSystemReduced(query.matches);
    update();
    query.addEventListener('change', update);
    return () => query.removeEventListener('change', update);
  }, []);
  const [preference, setPreference] = useState(() => {
    try { return localStorage.getItem(storageKey) === 'true'; } catch { return false; }
  });
  const reduced = systemReduced || preference;
  useEffect(() => {
    document.documentElement.dataset.motion = reduced ? 'reduced' : 'full';
    try { localStorage.setItem(storageKey, String(preference)); } catch { /* optional */ }
  }, [reduced, preference]);
  const value = useMemo(() => ({
    reduced, systemReduced, setPreference,
    reveal: (delay = 0) => ({
      initial: reduced ? { opacity: 1 } : { opacity: 0, y: 18 },
      animate: { opacity: 1, y: 0 },
      transition: { duration: reduced ? 0 : timing.entrance, delay: reduced ? 0 : delay, ease: curves.standard },
    }),
    press: reduced ? {} : { whileHover: { y: -2 }, whileTap: { scale: 0.96, y: 0 }, transition: spring },
  }), [reduced, systemReduced]);
  return (
    <MotionContext.Provider value={value}>
      <LazyMotion features={domAnimation} strict>
        <MotionConfig reducedMotion={reduced ? 'always' : 'never'}>{children}</MotionConfig>
      </LazyMotion>
    </MotionContext.Provider>
  );
}

export function useAnimation() {
  const value = useContext(MotionContext);
  if (!value) throw new Error('AnimationProvider is required');
  return value;
}
