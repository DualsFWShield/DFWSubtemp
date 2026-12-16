const PATTERNS = {
  lane: { native: 'tick', web: 8, minInterval: 35, priority: 0 },
  coin: { native: 'tick', web: 6, minInterval: 40, priority: 0 },
  jump: { native: 'click', web: 12, minInterval: 50, priority: 1 },
  perfectTurn: { native: 'double_click', web: [14, 24, 22], minInterval: 80, priority: 2 },
  nearMiss: { native: 'click', web: [10, 20, 14], minInterval: 70, priority: 2 },
  stumble: { native: 'warning', web: [26, 35, 26], minInterval: 120, priority: 3 },
  shield: { native: 'heavy_click', web: [18, 28, 28], minInterval: 100, priority: 3 },
  crash: { native: 'warning', web: [34, 42, 46], minInterval: 160, priority: 4 },
  mission: { native: 'success', web: [14, 28, 24, 28, 36], minInterval: 120, priority: 3 },
  ui: { native: 'tick', web: 8, minInterval: 35, priority: 1 }
};

export class HapticsEngine {
  constructor() {
    this.enabled = true;
    this.lastTriggerAt = 0;
    this.lastPriorityZeroAt = 0;
  }

  setEnabled(enabled) {
    this.enabled = enabled !== false;
  }

  getNativePlugin() {
    const plugin = typeof window !== 'undefined' ? window.Capacitor?.Plugins?.DFWSLauncher : null;
    return plugin && typeof plugin.haptic === 'function' ? plugin : null;
  }

  trigger(type = 'ui') {
    if (!this.enabled) return false;
    const def = PATTERNS[type] || PATTERNS.ui;
    const now = typeof performance !== 'undefined' ? performance.now() : Date.now();

    if (def.priority === 0) {
      if (now - this.lastPriorityZeroAt < def.minInterval) return false;
      this.lastPriorityZeroAt = now;
    } else if (def.priority < 3 && now - this.lastTriggerAt < def.minInterval) {
      return false;
    }
    this.lastTriggerAt = now;

    const nativePlugin = this.getNativePlugin();
    if (nativePlugin) {
      try {
        const patternArray = Array.isArray(def.web) ? def.web : [def.web];
        nativePlugin.haptic({ style: def.native, pattern: patternArray }).catch(() => {});
        return true;
      } catch {
        // Fall back to Web Vibration API
      }
    }

    if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
      try {
        return Boolean(navigator.vibrate(def.web));
      } catch {
        return false;
      }
    }
    return false;
  }
}
