import { useRef, type ButtonHTMLAttributes } from 'react';
import gsap from 'gsap';

/** Button that leans toward the pointer. The label moves a little further than its body. */
export function Magnetic({ children, className = '', strength = 0.28, ...rest }: ButtonHTMLAttributes<HTMLButtonElement> & { strength?: number }) {
  const ref = useRef<HTMLButtonElement>(null), inner = useRef<HTMLSpanElement>(null);
  const move = (e: React.PointerEvent) => {
    if (e.pointerType !== 'mouse' || document.documentElement.classList.contains('is-reduced')) return;
    const r = ref.current!.getBoundingClientRect(), x = e.clientX - r.left - r.width / 2, y = e.clientY - r.top - r.height / 2;
    gsap.to(ref.current, { x: x * strength, y: y * strength, duration: 0.5, ease: 'power3.out' });
    gsap.to(inner.current, { x: x * strength * 0.4, y: y * strength * 0.4, duration: 0.5, ease: 'power3.out' });
  };
  const leave = () => gsap.to([ref.current, inner.current], { x: 0, y: 0, duration: 0.9, ease: 'power4.out' });
  return <button ref={ref} type="button" className={className} onPointerMove={move} onPointerLeave={leave} {...rest}><span ref={inner} className="mag">{children}</span></button>;
}
