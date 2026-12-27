// Scroll reveal and count-up. Content stays visible if motion is turned off.
const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
const observer = !calm && 'IntersectionObserver' in window && new IntersectionObserver(entries => {
  let order = 0;
  for (const e of entries) {
    if (!e.isIntersecting) continue;
    observer.unobserve(e.target);
    e.target.style.animationDelay = `${Math.min(order++, 12) * 45}ms`;
    e.target.classList.replace('wait', 'in');
    e.target.addEventListener('animationend', function done(ev) {
      if (ev.target !== this) return;
      this.classList.remove('in');
      this.removeEventListener('animationend', done);
    });
    e.target.querySelectorAll('.count').forEach(countUp);
  }
}, { threshold: 0.08 });

function countUp(el) {
  const end = Number(el.textContent);
  if (!Number.isFinite(end)) return;
  const start = performance.now(), digits = (el.textContent.split('.')[1] || '').length;
  const step = now => {
    const t = Math.min(1, (now - start) / 800);
    el.textContent = (end * (1 - (1 - t) ** 3)).toFixed(digits);
    if (t < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

export function watch(root) {
  if (!observer) return;
  root.querySelectorAll('.card, .tile, .reveal').forEach(el => {
    if (el.dataset.seen) return;
    el.dataset.seen = 1;
    el.classList.add('wait');
    observer.observe(el);
  });
}
// Anything added to the page later is picked up automatically.
export const autoWatch = root => new MutationObserver(() => watch(root)).observe(root, { childList: true, subtree: true });

// Cards light up where the pointer is.
export function spotlight() {
  if (calm || !matchMedia('(hover: hover)').matches) return;
  addEventListener('pointermove', e => {
    const card = e.target.closest?.('.card, .tile, .auth');
    if (!card) return;
    const box = card.getBoundingClientRect();
    card.style.setProperty('--mx', `${e.clientX - box.left}px`);
    card.style.setProperty('--my', `${e.clientY - box.top}px`);
  }, { passive: true });
}
