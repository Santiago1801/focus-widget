import { useEffect, useLayoutEffect, useRef, useState, type HTMLAttributes, type ReactNode, type RefObject } from 'react';
import { CLOSE, FADE_OUT_MS, OPEN, reducedMotion } from '../motion';

const friendIn = (root: Element) => root.querySelector<HTMLElement>('.friend');

/** The largest pieces of the content that do not include the companion. */
function pieces(root: Element, friend: Element | null): HTMLElement[] {
  return [...root.children].flatMap((el) => {
    if (el === friend) return [];
    return friend && el.contains(friend) ? pieces(el, friend) : [el as HTMLElement];
  });
}

interface Props extends HTMLAttributes<HTMLDivElement> {
  /** Changes when the island shows something different. */
  id: string;
  compact: boolean;
  amber: boolean;
  /** Moves for a moment to be noticed. */
  calling: boolean;
  shell: RefObject<HTMLDivElement | null>;
  children: ReactNode;
}

/**
 * One shape that stretches between contents instead of replacing one card with another.
 * Size changes are CSS transitions, so reversing halfway continues from the current shape.
 */
export function Island({ id, compact, amber, calling, shell, children, ...events }: Props) {
  const [current, setCurrent] = useState(id);
  const [leaving, setLeaving] = useState<{ id: string; node: ReactNode } | null>(null);
  const last = useRef(children);
  const content = useRef<HTMLDivElement>(null);
  const first = useRef(true);

  if (id !== current) {
    setLeaving(reducedMotion() ? null : { id: current, node: last.current });
    setCurrent(id);
  }
  useLayoutEffect(() => {
    last.current = children;
  });

  useLayoutEffect(() => {
    const box = shell.current!;
    const next = content.current!;
    const fit = () => {
      box.style.width = `${next.offsetWidth}px`;
      box.style.height = `${next.offsetHeight}px`;
    };
    const motion = compact ? CLOSE : OPEN;
    box.style.setProperty('--spring', motion.easing);
    box.style.setProperty('--spring-time', `${motion.duration}ms`);

    const old = box.querySelector('.leaving');
    if (!first.current && old && !reducedMotion()) {
      const from = friendIn(old);
      const to = friendIn(next);
      const start = from?.getBoundingClientRect();
      // This content may still be on its way out from a quick reversal.
      next.getAnimations({ subtree: true }).forEach((a) => a.cancel());

      if (from && to && start) {
        const end = to.getBoundingClientRect();
        from.animate({ opacity: [0, 0] }, { duration: FADE_OUT_MS, fill: 'forwards' });
        to.animate(
          {
            transformOrigin: ['0 0', '0 0'],
            transform: [`translate(${start.left - end.left}px, ${start.top - end.top}px) scale(${start.width / end.width})`, 'none'],
          },
          motion,
        );
      }
      for (const el of pieces(old, from)) {
        el.animate({ opacity: 0 }, { duration: FADE_OUT_MS, easing: 'ease-out', fill: 'forwards' });
      }
      pieces(next, to).forEach((el, i) => {
        el.animate(
          { opacity: [0, 1], transform: ['scale(0.9)', 'none'] },
          { duration: 300, delay: 60 + Math.min(i, 5) * 25, easing: 'cubic-bezier(0.2, 0.8, 0.2, 1)', fill: 'backwards' },
        );
      });
    }
    first.current = false;
    fit();
    const watch = new ResizeObserver(fit);
    watch.observe(next);
    return () => watch.disconnect();
  }, [id]);

  useEffect(() => {
    if (!leaving) return;
    const timer = window.setTimeout(() => setLeaving(null), FADE_OUT_MS);
    return () => window.clearTimeout(timer);
  }, [leaving]);

  return (
    <div ref={shell} className={`island${compact ? ' compact' : ''}${amber ? ' amber' : ''}${calling ? ' calling' : ''}`} {...events}>
      {leaving && leaving.id !== id && (
        <div key={leaving.id} className="content leaving" inert>{leaving.node}</div>
      )}
      <div key={id} ref={content} className="content">{children}</div>
    </div>
  );
}
