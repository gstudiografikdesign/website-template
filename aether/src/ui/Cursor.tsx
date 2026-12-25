import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { useStore } from '../lib/store';

export function Cursor() {
  const dot = useRef<HTMLDivElement>(null), ring = useRef<HTMLDivElement>(null);
  const drag = useStore((s) => s.mode === 'configure');
  useEffect(() => {
    if (!matchMedia('(hover: hover) and (pointer: fine)').matches) return;
    document.documentElement.classList.add('has-cursor');
    const x = gsap.quickTo(ring.current, 'x', { duration: 0.42, ease: 'power3' }), y = gsap.quickTo(ring.current, 'y', { duration: 0.42, ease: 'power3' });
    const move = (e: PointerEvent) => {
      gsap.set(dot.current, { x: e.clientX, y: e.clientY }); x(e.clientX); y(e.clientY);
      const t = e.target as Element | null;
      ring.current!.dataset.on = t?.closest?.('button,a,input,textarea,label,select') ? '1' : '0';
      ring.current!.dataset.text = t?.closest?.('input,textarea') ? '1' : '0';
      ring.current!.style.opacity = dot.current!.style.opacity = '1';
    };
    const out = () => { ring.current!.style.opacity = dot.current!.style.opacity = '0'; };
    addEventListener('pointermove', move, { passive: true }); document.addEventListener('pointerleave', out);
    return () => { removeEventListener('pointermove', move); document.removeEventListener('pointerleave', out); document.documentElement.classList.remove('has-cursor'); };
  }, []);
  return <div className="cursor" aria-hidden="true"><div ref={ring} className="cursor__ring" data-drag={drag ? 1 : 0} /><div ref={dot} className="cursor__dot" /></div>;
}
