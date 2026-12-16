const STORAGE_KEY = 'dfwsubtemp_save_v1';

function createInitialMissions(templates, tier = 0) {
  const picked = templates.slice(0, 3);
  return picked.map((tpl) => {
    const idx = Math.min(tier, tpl.targets.length - 1);
    return {
      id: tpl.id,
      stat: tpl.stat,
      mode: tpl.mode,
      label: tpl.label.replace('{target}', String(tpl.targets[idx])),
      target: tpl.targets[idx],
      progress: 0,
      completed: false
    };
  });
}

function defaultState(gameData) {
  return {
    version: 1,
    coins: 150,
    gems: 5,
    hoverboards: 3,
    selectedRunner: 'kael',
    selectedBoard: 'rail_board',
    unlockedRunners: ['kael'],
    unlockedBoards: ['rail_board'],
    upgrades: {
      magnet: 0,
      jetpack: 0,
      sneakers: 0,
      multiplier: 0
    },
    multiplierLevel: 1,
    missionSet: 0,
    activeMissions: createInitialMissions(gameData?.missions || [], 0),
    records: {
      bestScore: 0,
      bestDistance: 0,
      totalRuns: 0,
      totalCoins: 0,
      totalDistance: 0,
      totalPerfectTurns: 0,
      bestNearMissCombo: 0,
      history: []
    },
    prefs: {
      sfxEnabled: true,
      musicEnabled: true,
      hapticsEnabled: true,
      cameraTilt: true
    }
  };
}

export class SaveStore {
  constructor(gameData) {
    this.gameData = gameData;
    this.state = this.load();
  }

  load() {
    const base = defaultState(this.gameData);
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return base;
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object') return base;
      const merged = {
        ...base,
        ...parsed,
        upgrades: { ...base.upgrades, ...(parsed.upgrades || {}) },
        records: {
          ...base.records,
          ...(parsed.records || {}),
          history: Array.isArray(parsed.records?.history) ? parsed.records.history.slice(0, 10) : []
        },
        prefs: { ...base.prefs, ...(parsed.prefs || {}) }
      };
      if (!Array.isArray(merged.unlockedRunners) || !merged.unlockedRunners.includes('kael')) {
        merged.unlockedRunners = ['kael'];
      }
      if (!Array.isArray(merged.unlockedBoards) || !merged.unlockedBoards.includes('rail_board')) {
        merged.unlockedBoards = ['rail_board'];
      }
      if (!Array.isArray(merged.activeMissions) || merged.activeMissions.length !== 3) {
        merged.activeMissions = createInitialMissions(this.gameData?.missions || [], merged.missionSet || 0);
      }
      return merged;
    } catch {
      return base;
    }
  }

  save() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(this.state));
    } catch {
      // Ignore quota errors in private browsing
    }
  }

  getUpgradeLevel(id) {
    return Math.max(0, Math.min(5, Number(this.state.upgrades[id] || 0)));
  }

  getPowerupDuration(id) {
    const def = this.gameData.upgrades.find((u) => u.id === id);
    if (!def) return 7;
    const lvl = this.getUpgradeLevel(id);
    let dur = def.baseDuration + lvl * def.durationPerLevel;
    const runner = this.getEquippedRunner();
    if (id === 'magnet' && runner?.bonuses?.magnetDurationMult) {
      dur *= runner.bonuses.magnetDurationMult;
    }
    return dur;
  }

  getEquippedRunner() {
    return (
      this.gameData.runners.find((r) => r.id === this.state.selectedRunner) ||
      this.gameData.runners[0]
    );
  }

  getEquippedBoard() {
    return (
      this.gameData.boards.find((b) => b.id === this.state.selectedBoard) ||
      this.gameData.boards[0]
    );
  }

  buyOrSelectRunner(runnerId) {
    const def = this.gameData.runners.find((r) => r.id === runnerId);
    if (!def) return { ok: false, reason: 'Coureur introuvable.' };
    if (this.state.unlockedRunners.includes(runnerId)) {
      this.state.selectedRunner = runnerId;
      this.save();
      return { ok: true, action: 'equipped', item: def };
    }
    const balanceKey = def.costCurrency === 'gems' ? 'gems' : 'coins';
    if (this.state[balanceKey] < def.cost) {
      return {
        ok: false,
        reason: def.costCurrency === 'gems' ? 'Pas assez de gemmes.' : 'Pas assez de pièces.'
      };
    }
    this.state[balanceKey] -= def.cost;
    this.state.unlockedRunners.push(runnerId);
    this.state.selectedRunner = runnerId;
    this.save();
    return { ok: true, action: 'unlocked', item: def };
  }

  buyOrSelectBoard(boardId) {
    const def = this.gameData.boards.find((b) => b.id === boardId);
    if (!def) return { ok: false, reason: 'Planche introuvable.' };
    if (this.state.unlockedBoards.includes(boardId)) {
      this.state.selectedBoard = boardId;
      this.save();
      return { ok: true, action: 'equipped', item: def };
    }
    const balanceKey = def.costCurrency === 'gems' ? 'gems' : 'coins';
    if (this.state[balanceKey] < def.cost) {
      return {
        ok: false,
        reason: def.costCurrency === 'gems' ? 'Pas assez de gemmes.' : 'Pas assez de pièces.'
      };
    }
    this.state[balanceKey] -= def.cost;
    this.state.unlockedBoards.push(boardId);
    this.state.selectedBoard = boardId;
    this.save();
    return { ok: true, action: 'unlocked', item: def };
  }

  buyUpgrade(upgradeId) {
    const def = this.gameData.upgrades.find((u) => u.id === upgradeId);
    if (!def) return { ok: false, reason: 'Amélioration introuvable.' };
    const lvl = this.getUpgradeLevel(upgradeId);
    if (lvl >= def.maxLevel) {
      return { ok: false, reason: 'Niveau maximum déjà atteint.' };
    }
    const cost = def.costs[lvl];
    if (this.state.coins < cost) {
      return { ok: false, reason: 'Pas assez de pièces.' };
    }
    this.state.coins -= cost;
    this.state.upgrades[upgradeId] = lvl + 1;
    this.save();
    return { ok: true, level: lvl + 1, item: def };
  }

  buyHoverboardPack(count = 1, cost = 60) {
    if (this.state.coins < cost) {
      return { ok: false, reason: 'Pas assez de pièces.' };
    }
    this.state.coins -= cost;
    this.state.hoverboards += count;
    this.save();
    return { ok: true, hoverboards: this.state.hoverboards };
  }

  resetRunMissions() {
    for (const m of this.state.activeMissions) {
      if (!m.completed && m.mode === 'run') {
        m.progress = 0;
      }
    }
  }

  applyMissionProgress(runStats, totalDeltas) {
    const newlyCompleted = [];
    for (const m of this.state.activeMissions) {
      if (m.completed) continue;
      if (m.mode === 'run') {
        const val = Number(runStats[m.stat] || 0);
        m.progress = Math.max(m.progress, val);
      } else {
        const delta = Number(totalDeltas[m.stat] || 0);
        m.progress += delta;
      }
      if (m.progress >= m.target) {
        m.progress = m.target;
        m.completed = true;
        newlyCompleted.push(m);
      }
    }

    let leveledUpMultiplier = false;
    if (this.state.activeMissions.every((m) => m.completed)) {
      this.state.missionSet += 1;
      this.state.multiplierLevel = Math.min(30, this.state.multiplierLevel + 1);
      leveledUpMultiplier = true;
      const templates = this.gameData.missions || [];
      const offset = (this.state.missionSet * 3) % templates.length;
      const rotated = [
        templates[offset % templates.length],
        templates[(offset + 1) % templates.length],
        templates[(offset + 2) % templates.length]
      ];
      const tier = Math.min(3, Math.floor(this.state.missionSet / 2));
      this.state.activeMissions = createInitialMissions(rotated, tier);
    }

    if (newlyCompleted.length > 0 || leveledUpMultiplier) {
      this.save();
    }
    return { newlyCompleted, leveledUpMultiplier, multiplierLevel: this.state.multiplierLevel };
  }

  recordRunEnd(summary) {
    this.state.coins += summary.coins;
    this.state.gems += summary.gems;
    this.state.records.totalRuns += 1;
    this.state.records.totalCoins += summary.coins;
    this.state.records.totalDistance += Math.floor(summary.distance);
    this.state.records.totalPerfectTurns += summary.perfectTurns;
    this.state.records.bestScore = Math.max(this.state.records.bestScore, summary.score);
    this.state.records.bestDistance = Math.max(
      this.state.records.bestDistance,
      Math.floor(summary.distance)
    );
    this.state.records.bestNearMissCombo = Math.max(
      this.state.records.bestNearMissCombo,
      summary.bestNearMissCombo
    );
    this.state.records.history.unshift({
      date: new Date().toISOString(),
      score: summary.score,
      distance: Math.floor(summary.distance),
      coins: summary.coins,
      biome: summary.biomeName
    });
    this.state.records.history = this.state.records.history.slice(0, 10);
    this.save();
  }

  exportSaveJSON() {
    return JSON.stringify(this.state, null, 2);
  }

  async downloadSaveFile() {
    const json = this.exportSaveJSON();
    const filename = `dfwsubtemp-save-${new Date().toISOString().slice(0, 10)}.json`;
    const nativeLauncher =
      typeof window !== 'undefined' ? window.Capacitor?.Plugins?.DFWSLauncher : null;
    if (nativeLauncher && typeof nativeLauncher.saveFile === 'function') {
      await nativeLauncher.saveFile({
        filename,
        mimeType: 'application/json',
        data: json,
        encoding: 'utf8'
      });
      return true;
    }
    const blob = new Blob([json], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
    return true;
  }

  importSaveJSON(raw) {
    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== 'object' || typeof parsed.coins !== 'number') {
        return { ok: false, reason: 'Fichier de sauvegarde invalide.' };
      }
      localStorage.setItem(STORAGE_KEY, JSON.stringify(parsed));
      this.state = this.load();
      this.save();
      return { ok: true };
    } catch {
      return { ok: false, reason: 'JSON invalide.' };
    }
  }
}
