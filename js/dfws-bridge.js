/**
 * dfws-bridge.js — Optional DFWS-Core Liquid Glass & Switcher Bridge for DFWMeteo
 * Gracefully degrades if CDN is unreachable.
 */

const CDN_BASE = (typeof window !== 'undefined' && window.__DFWS_CDN_BASE__)
  ? String(window.__DFWS_CDN_BASE__).replace(/\/+$/, '')
  : 'https://ui.dualsfwshield.be/DFWS-Core';

let DFWSEngine = null;
let DFWSShell = null;

async function ensureCoreLoaded() {
  if (DFWSEngine && DFWSShell) return true;
  try {
    const [engMod, shellMod] = await Promise.all([
      import(`${CDN_BASE}/js/dfws-engine.js`),
      import(`${CDN_BASE}/js/dfws-shell.js`)
    ]);
    DFWSEngine = engMod.DFWSEngine;
    DFWSShell = shellMod.DFWSShell;
    DFWSShell.init({
      appId: 'dfwmeteo',
      registryUrl: `${CDN_BASE}/apps-registry.json`
    });
    return true;
  } catch (_) {
    return false;
  }
}

function syncTheme(theme) {
  const root = document.documentElement;
  if (theme === 'liquid-glass') {
    root.setAttribute('data-dfws-style', 'liquid-glass');
    if (DFWSEngine && typeof DFWSEngine.registerGlassTargets === 'function') {
      DFWSEngine.registerGlassTargets([
        { selector: '.topbar-inner', kind: 'header', depth: 11, strength: 54, chromaticAberration: 3, blur: 2.5, saturate: 1.85, brightness: 1.07 },
        { selector: '.hero', kind: 'card', depth: 10, strength: 42, chromaticAberration: 2, blur: 2.5, saturate: 1.78, brightness: 1.05 },
        { selector: '.modal-dialog', kind: 'modal', depth: 14, strength: 64, chromaticAberration: 3, blur: 3.5, saturate: 1.85, brightness: 1.06 }
      ]);
    }
  } else {
    root.setAttribute('data-dfws-style', 'standard');
  }
}

function attachPills(theme) {
  if (theme !== 'liquid-glass' || !DFWSShell?.attachSlidingPill) return;
  document.querySelectorAll('.segmented, .metric-switch').forEach((el) => {
    DFWSShell.attachSlidingPill(el, {
      itemSelector: 'button',
      activeClass: 'is-active',
      pillClass: 'dfws-sliding-pill'
    });
  });
}

window.DFWMeteoGlass = {
  async syncTheme(theme) {
    if (theme === 'liquid-glass') await ensureCoreLoaded();
    syncTheme(theme);
  },
  async afterRender(theme) {
    if (theme === 'liquid-glass') await ensureCoreLoaded();
    syncTheme(theme);
    attachPills(theme);
  },
  async openSwitcher() {
    const ok = await ensureCoreLoaded();
    if (ok && DFWSShell?.openAppSwitcher) {
      DFWSShell.openAppSwitcher();
    } else {
      window.open('https://ui.dualsfwshield.be/', '_blank', 'noopener,noreferrer');
    }
  }
};

ensureCoreLoaded().then((ok) => {
  if (!ok) return;
  const currentTheme = document.documentElement.dataset.theme;
  syncTheme(currentTheme);
  attachPills(currentTheme);
});
