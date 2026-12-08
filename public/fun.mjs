// Little celebrations for the page: emoji that burst out of a spot, and a quick "pop".
// Looks only. Nothing here saves data or changes any text on the page.
const calm = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;

// Shoot a few emoji out of the middle of `from` (an element, or a box from getBoundingClientRect()).
export function burst(from, emojis, { count = 14, spread = 160 } = {}) {
  if (calm() || !from || !document.body.animate) return;
  const box = from.getBoundingClientRect ? from.getBoundingClientRect() : from;
  const x = box.left + box.width / 2;
  const y = box.top + box.height / 2;
  for (let i = 0; i < count; i++) {
    const bit = document.createElement('span');
    bit.className = 'fun-bit';
    bit.setAttribute('aria-hidden', 'true');
    bit.textContent = emojis[i % emojis.length];
    Object.assign(bit.style, {
      position: 'fixed', left: x + 'px', top: y + 'px', zIndex: 50, pointerEvents: 'none',
      fontSize: 18 + Math.random() * 16 + 'px', lineHeight: 1, translate: '-50% -50%',
    });
    document.body.append(bit);
    const angle = -Math.PI / 2 + (Math.random() - 0.5) * Math.PI * 1.3;
    const far = spread * (0.45 + Math.random() * 0.75);
    const dx = Math.cos(angle) * far;
    const dy = Math.sin(angle) * far;
    const turn = (Math.random() - 0.5) * 540;
    bit
      .animate(
        [
          { transform: 'translate(0, 0) scale(.4) rotate(0deg)', opacity: 1 },
          { transform: `translate(${dx}px, ${dy}px) scale(1.15) rotate(${turn / 2}deg)`, opacity: 1, offset: 0.55 },
          { transform: `translate(${dx * 1.15}px, ${dy + 90}px) scale(.9) rotate(${turn}deg)`, opacity: 0 },
        ],
        { duration: 900 + Math.random() * 500, easing: 'cubic-bezier(.2,.7,.3,1)' },
      )
      .finished.finally(() => bit.remove());
  }
}

// Give an element a quick bounce.
export function pop(target) {
  if (calm() || !target?.animate) return;
  target.animate(
    [{ transform: 'scale(1)' }, { transform: 'scale(1.025)' }, { transform: 'scale(1)' }],
    { duration: 380, easing: 'cubic-bezier(.3,1.6,.5,1)' },
  );
}
