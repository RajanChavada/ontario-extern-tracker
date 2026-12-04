// The home page mascot (mascot() in scripts/site-pages.mjs): it blinks now and then, and with a mouse its pupils
// look toward the pointer, a few px at most. With reduced motion nothing here runs and no listener is added.
const svg = document.querySelector('[data-mascot]');
if (svg && !matchMedia('(prefers-reduced-motion: reduce)').matches) {
  const eyes = svg.querySelectorAll('.eye');
  let blinks = 12; // about a minute of blinking, then it stops: no endless loop
  const blink = () => {
    for (const eye of eyes) eye.animate([{ transform: 'scaleY(1)' }, { transform: 'scaleY(.1)' }, { transform: 'scaleY(1)' }], { duration: 180, easing: 'ease-in-out' });
    if (--blinks) setTimeout(blink, 3000 + Math.random() * 4000);
  };
  setTimeout(blink, 1500);
  if (matchMedia('(pointer: fine)').matches) {
    const pupils = svg.querySelectorAll('.pupil');
    const REACH = 2.5; // viewBox units: about 4px on the 150px mascot
    addEventListener('pointermove', (e) => {
      const r = svg.getBoundingClientRect();
      const dx = e.clientX - (r.left + r.width / 2);
      const dy = e.clientY - (r.top + r.height / 2);
      const k = (REACH * Math.min(1, Math.hypot(dx, dy) / 300)) / (Math.hypot(dx, dy) || 1);
      for (const p of pupils) p.setAttribute('transform', `translate(${(dx * k).toFixed(2)} ${(dy * k).toFixed(2)})`);
    }, { passive: true });
  }
}
