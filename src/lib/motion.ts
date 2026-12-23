import { gsap } from 'gsap';
import { useLayoutEffect, useRef } from 'react';

const calm = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Kevyt sisääntulo, kun elementti ilmestyy. Käyttäjän "vähennä liikettä" -asetus ohittaa sen. */
export function useReveal<T extends HTMLElement>(from: gsap.TweenVars = { y: 8 }) {
  const ref = useRef<T>(null);
  const vars = useRef(from);
  useLayoutEffect(() => {
    if (!ref.current || calm()) return;
    const tween = gsap.from(ref.current, { opacity: 0, duration: 0.24, ease: 'power2.out', clearProps: 'all', ...vars.current });
    return () => void tween.revert();
  }, []);
  return ref;
}
