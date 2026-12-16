const CDN_BASE =
  typeof window !== 'undefined' && window.__DFWS_CDN_BASE__
    ? String(window.__DFWS_CDN_BASE__).replace(/\/+$/, '')
    : 'https://ui.dualsfwshield.be/DFWS-Core';

export const SWITCHER_ICON_FALLBACK_SVG =
  '<svg class="dfws-launcher-glyph" width="18" height="18" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">' +
  '<rect x="3" y="3" width="4.5" height="4.5" rx="1.2"/>' +
  '<rect x="9.75" y="3" width="4.5" height="4.5" rx="1.2"/>' +
  '<rect x="16.5" y="3" width="4.5" height="4.5" rx="1.2"/>' +
  '<rect x="3" y="9.75" width="4.5" height="4.5" rx="1.2"/>' +
  '<rect x="9.75" y="9.75" width="4.5" height="4.5" rx="1.2"/>' +
  '<rect x="16.5" y="9.75" width="4.5" height="4.5" rx="1.2"/>' +
  '<rect x="3" y="16.5" width="4.5" height="4.5" rx="1.2"/>' +
  '<rect x="9.75" y="16.5" width="4.5" height="4.5" rx="1.2"/>' +
  '<rect x="16.5" y="16.5" width="4.5" height="4.5" rx="1.2"/>' +
  '</svg>';

function hexToRgbNormalized(hex) {
  const clean = String(hex || '').trim().replace('#', '');
  const full =
    clean.length === 3
      ? clean[0] + clean[0] + clean[1] + clean[1] + clean[2] + clean[2]
      : clean;
  if (!/^[0-9a-fA-F]{6}$/.test(full)) {
    return [0.96, 0.75, 0.15];
  }
  return [
    parseInt(full.slice(0, 2), 16) / 255,
    parseInt(full.slice(2, 4), 16) / 255,
    parseInt(full.slice(4, 6), 16) / 255
  ];
}

export function readThemeSnapshot() {
  const root = document.documentElement;
  const computed = getComputedStyle(root);
  const accentHex = computed.getPropertyValue('--dfws-accent').trim() || '#F59E0B';
  const secondaryHex = computed.getPropertyValue('--dfws-accent-secondary').trim() || '#D97706';
  return {
    style: root.getAttribute('data-dfws-style') || 'liquid-glass',
    preset: root.getAttribute('data-dfws-preset') || 'dark-gold',
    scheme: root.getAttribute('data-dfws-scheme') || 'dark',
    reducedMotion: root.getAttribute('data-dfws-motion') === 'reduced',
    perfMode: root.getAttribute('data-dfws-perf') || 'auto',
    accentRgb: hexToRgbNormalized(accentHex),
    secondaryRgb: hexToRgbNormalized(secondaryHex)
  };
}

export async function initDFWSBridge({ onThemeSync } = {}) {
  let DFWSEngine = null;
  let DFWSShell = null;

  try {
    const [engineMod, shellMod] = await Promise.all([
      import(`${CDN_BASE}/js/dfws-engine.js`),
      import(`${CDN_BASE}/js/dfws-shell.js`)
    ]);
    DFWSEngine = engineMod.DFWSEngine;
    DFWSShell = shellMod.DFWSShell;

    DFWSEngine.init({
      appId: 'dfwsubtemp',
      defaultStyle: 'liquid-glass',
      defaultPreset: 'dark-gold',
      accentColor: '#F59E0B',
      syncHubUrl: `${CDN_BASE}/sync-hub.html`
    });

    DFWSShell.init({
      appId: 'dfwsubtemp',
      registryUrl: `${CDN_BASE}/apps-registry.json`
    });

    DFWSEngine.registerGlassTargets([
      {
        selector: '.hud-topbar',
        kind: 'topbar',
        depth: 10,
        strength: 46,
        chromaticAberration: 2.5,
        blur: 2.2,
        saturate: 1.72,
        brightness: 1.04
      },
      {
        selector: '.overlay-card',
        kind: 'modal',
        depth: 14,
        strength: 58,
        chromaticAberration: 3,
        blur: 3.2,
        saturate: 1.78,
        brightness: 1.05
      }
    ]);

    if (typeof onThemeSync === 'function') {
      DFWSEngine.onChange(() => onThemeSync(readThemeSnapshot()));
    }
  } catch {
    // Offline or CDN unreachable: game remains 100% playable with local fallback
  }

  if (typeof onThemeSync === 'function') {
    onThemeSync(readThemeSnapshot());
  }

  return {
    isCoreLoaded: Boolean(DFWSEngine && DFWSShell),
    switcherIconSvg: DFWSShell?.SWITCHER_ICON_SVG || SWITCHER_ICON_FALLBACK_SVG,

    openAppSwitcher() {
      if (DFWSShell) {
        DFWSShell.openAppSwitcher();
      } else {
        window.open('https://ui.dualsfwshield.be/store/', '_blank', 'noopener');
      }
    },

    openAppearanceModal() {
      if (!DFWSShell || !DFWSEngine) {
        this.toast('DFWS-Core hors-ligne : thème local actif.', 'info');
        return;
      }
      const overlay = DFWSShell.openModal({
        title: 'Apparence & Thème DFWS',
        content: '<div id="dfwsubtemp-dfws-panel"></div>',
        footer:
          '<button type="button" class="dfws-btn dfws-btn--primary dfws-btn--sm" data-dfws-modal-close>Fermer</button>',
        size: 'lg'
      });
      const mount = overlay?.querySelector('#dfwsubtemp-dfws-panel');
      if (mount) {
        DFWSEngine.renderSettingsPanel(mount, {
          onToast: (msg, type) => DFWSShell.toast(msg, { type })
        });
      }
    },

    attachSlidingPill(container, opts) {
      if (DFWSShell && container) {
        return DFWSShell.attachSlidingPill(container, opts);
      }
      return null;
    },

    refreshGlass() {
      if (DFWSEngine && typeof DFWSEngine.refreshLiquidGlass === 'function') {
        DFWSEngine.refreshLiquidGlass();
      }
    },

    toast(message, type = 'info', duration = 2600) {
      if (DFWSShell) {
        return DFWSShell.toast(message, { type, duration });
      }
      return null;
    }
  };
}
