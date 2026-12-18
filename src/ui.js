const RUNNER_SVGS = {
  kael:
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
    '<path d="M5 11a7 7 0 0 1 14 0H5z"/><path d="M18 11h3"/><rect x="7" y="13" width="10" height="4" rx="2"/>' +
    '</svg>',
  nyx:
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
    '<path d="M6 15V9l6-5 6 5v6"/><path d="M4 9l3-3"/><path d="M20 9l-3-3"/><path d="M8 14h8"/>' +
    '</svg>',
  tarek:
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
    '<path d="M3 13h18"/><path d="M7 13a5 5 0 0 1 10 0"/><circle cx="9.5" cy="17" r="2"/><circle cx="14.5" cy="17" r="2"/>' +
    '</svg>',
  aegis09:
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
    '<path d="M12 2l7 4v6c0 5-3.5 8.5-7 10-3.5-1.5-7-5-7-10V6l7-4z"/><line x1="9" y1="11" x2="15" y2="11"/>' +
    '</svg>'
};

const BOARD_SVGS = {
  rail_board:
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
    '<rect x="3" y="9" width="18" height="6" rx="3"/><line x1="7" y1="12" x2="17" y2="12"/>' +
    '</svg>',
  solar_aegis:
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
    '<polygon points="12 4 21 15 15 15 12 20 9 15 3 15 12 4"/>' +
    '</svg>',
  phantom_blade:
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
    '<polygon points="2 12 18 7 22 12 18 17 2 12"/>' +
    '</svg>',
  dfws_core:
    '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" aria-hidden="true">' +
    '<circle cx="12" cy="12" r="8"/><circle cx="12" cy="12" r="3"/>' +
    '</svg>'
};

const UPGRADE_SVGS = {
  magnet:
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" aria-hidden="true"><path d="M6 15a6 6 0 1 0 12 0V4h-4v11a2 2 0 1 1-4 0V4H6z"/></svg>',
  jetpack:
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" aria-hidden="true"><path d="M12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2"/></svg>',
  sneakers:
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" aria-hidden="true"><path d="M13 2L3 14h9l-1 8 10-12h-9l1-8z"/></svg>',
  multiplier:
    '<svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.1" aria-hidden="true"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>'
};

export class GameUI {
  constructor({ gameData, store, engine, audio, haptics, dfws }) {
    this.gameData = gameData;
    this.store = store;
    this.engine = engine;
    this.audio = audio;
    this.haptics = haptics;
    this.dfws = dfws;

    this.activeShopTab = 'runners';
    this.previewRunnerId = null;
    this.previewBoardId = null;
    this.lastTapAt = 0;
    this.swipeState = null;
    this._hudCache = {};
    this._coachOverride = null;

    this.el = {
      canvas: document.getElementById('game-canvas'),
      speedLines: document.getElementById('speed-lines'),
      dangerVignette: document.getElementById('danger-vignette'),
      hudBiome: document.getElementById('hud-biome'),
      mobileBiomePill: document.getElementById('mobile-biome-pill'),
      hudMult: document.getElementById('hud-mult'),
      hudScoreCluster: document.getElementById('hud-score-cluster'),
      hudScore: document.getElementById('hud-score'),
      hudDistance: document.getElementById('hud-distance'),
      hudCoins: document.getElementById('hud-coins'),
      btnPause: document.getElementById('btn-pause'),
      btnAppearance: document.getElementById('btn-appearance'),
      btnSwitcher: document.getElementById('btn-switcher'),

      inrunLayer: document.getElementById('inrun-layer'),
      turnBanner: document.getElementById('turn-banner'),
      turnBannerText: document.getElementById('turn-banner-text'),
      coachPill: document.getElementById('coach-pill'),
      coachPillTag: document.getElementById('coach-pill-tag'),
      coachPillText: document.getElementById('coach-pill-text'),
      recordChase: document.getElementById('record-chase'),
      recordChaseLabel: document.getElementById('record-chase-label'),
      recordChasePct: document.getElementById('record-chase-pct'),
      recordChaseFill: document.getElementById('record-chase-fill'),
      popupStack: document.getElementById('popup-stack'),
      btnHoverboard: document.getElementById('btn-hoverboard'),
      hoverboardStock: document.getElementById('hoverboard-stock'),
      hoverboardTimerTrack: document.getElementById('hoverboard-timer-track'),
      hoverboardTimerFill: document.getElementById('hoverboard-timer-fill'),
      relicPct: document.getElementById('relic-pct'),
      relicFill: document.getElementById('relic-fill'),

      puMagnet: document.getElementById('pu-magnet'),
      puMagnetFill: document.getElementById('pu-magnet-fill'),
      puMagnetTime: document.getElementById('pu-magnet-time'),
      puJetpack: document.getElementById('pu-jetpack'),
      puJetpackFill: document.getElementById('pu-jetpack-fill'),
      puJetpackTime: document.getElementById('pu-jetpack-time'),
      puSneakers: document.getElementById('pu-sneakers'),
      puSneakersFill: document.getElementById('pu-sneakers-fill'),
      puSneakersTime: document.getElementById('pu-sneakers-time'),
      puMultiplier: document.getElementById('pu-multiplier'),
      puMultiplierFill: document.getElementById('pu-multiplier-fill'),
      puMultiplierTime: document.getElementById('pu-multiplier-time'),

      overlayMenu: document.getElementById('overlay-menu'),
      menuRunnerName: document.getElementById('menu-runner-name'),
      menuCoins: document.getElementById('menu-coins'),
      menuGems: document.getElementById('menu-gems'),
      menuBoards: document.getElementById('menu-boards'),
      menuBest: document.getElementById('menu-best'),

      btnOpenChest: document.getElementById('btn-open-chest'),
      chestReadyDot: document.getElementById('chest-ready-dot'),
      overlayChest: document.getElementById('overlay-chest'),
      chestVisual: document.getElementById('chest-visual'),
      chestStreakLabel: document.getElementById('chest-streak-label'),
      chestRewards: document.getElementById('chest-rewards'),
      chestDesc: document.getElementById('chest-desc'),
      btnClaimChest: document.getElementById('btn-claim-chest'),

      overlayShop: document.getElementById('overlay-shop'),
      shopWallet: document.getElementById('shop-wallet'),
      shopTabs: document.getElementById('shop-tabs'),
      shopGrid: document.getElementById('shop-grid'),

      overlayMissions: document.getElementById('overlay-missions'),
      missionsMultLabel: document.getElementById('missions-mult-label'),
      missionsList: document.getElementById('missions-list'),

      overlayRecords: document.getElementById('overlay-records'),
      recordsStats: document.getElementById('records-stats'),
      prefSfx: document.getElementById('pref-sfx'),
      prefMusic: document.getElementById('pref-music'),
      prefHaptics: document.getElementById('pref-haptics'),
      prefTilt: document.getElementById('pref-tilt'),
      btnExportSave: document.getElementById('btn-export-save'),
      inputImportSave: document.getElementById('input-import-save'),

      overlayPause: document.getElementById('overlay-pause'),
      overlayRevive: document.getElementById('overlay-revive'),
      reviveGemsBalance: document.getElementById('revive-gems-balance'),
      reviveCountdown: document.getElementById('revive-countdown'),
      reviveBarFill: document.getElementById('revive-bar-fill'),
      reviveCostLabel: document.getElementById('revive-cost-label'),
      btnReviveConfirm: document.getElementById('btn-revive-confirm'),

      overlayGameover: document.getElementById('overlay-gameover'),
      gameoverReason: document.getElementById('gameover-reason'),
      gameoverRecordBadge: document.getElementById('gameover-record-badge'),
      goScore: document.getElementById('go-score'),
      goDistance: document.getElementById('go-distance'),
      goCoins: document.getElementById('go-coins'),
      goTurns: document.getElementById('go-turns')
    };

    this._bindEvents();
    this.syncMenuWallet();
    this.syncState('menu');
  }

  _bindEvents() {
    this.el.btnSwitcher.innerHTML = this.dfws.switcherIconSvg;

    this.el.btnSwitcher.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.haptics.trigger('ui');
      if (this.engine.state === 'playing') {
        this.engine.togglePause();
      }
      this.dfws.openAppSwitcher();
    });

    this.el.btnAppearance.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.haptics.trigger('ui');
      if (this.engine.state === 'playing') {
        this.engine.togglePause();
      }
      this.dfws.openAppearanceModal();
    });

    this.el.btnPause.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.haptics.trigger('ui');
      this.engine.togglePause();
    });

    document.getElementById('btn-play').addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.haptics.trigger('ui');
      this.engine.startRun();
    });

    document.getElementById('btn-resume').addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.haptics.trigger('ui');
      this.engine.togglePause();
    });

    document.getElementById('btn-restart-pause').addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.haptics.trigger('ui');
      this.engine.startRun();
    });

    document.getElementById('btn-quit-menu').addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.haptics.trigger('ui');
      this.engine.returnToMenu();
    });

    document.getElementById('btn-play-again').addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.haptics.trigger('ui');
      this.engine.startRun();
    });

    document.getElementById('btn-go-shop')?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.haptics.trigger('ui');
      this.engine.returnToMenu();
      this.previewRunnerId = null;
      this.previewBoardId = null;
      this._openSubOverlay('overlay-shop');
      this.engine.setShopPreview(true, null, null, this.activeShopTab);
      this.renderShop();
    });

    document.getElementById('btn-go-menu').addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.haptics.trigger('ui');
      this.engine.returnToMenu();
    });

    this.el.btnReviveConfirm.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.haptics.trigger('ui');
      this.engine.reviveWithGems();
    });

    document.getElementById('btn-revive-skip').addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.haptics.trigger('ui');
      this.engine.skipRevive();
    });

    this.el.btnHoverboard.addEventListener('click', (e) => {
      e.stopPropagation();
      this.engine.activateHoverboard();
    });

    document.getElementById('btn-open-shop').addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.haptics.trigger('ui');
      this.previewRunnerId = null;
      this.previewBoardId = null;
      this._openSubOverlay('overlay-shop');
      this.engine.setShopPreview(true, null, null, this.activeShopTab);
      this.renderShop();
    });

    document.getElementById('btn-open-missions').addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.haptics.trigger('ui');
      this._openSubOverlay('overlay-missions');
      this.renderMissions();
    });

    document.getElementById('btn-open-records').addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.haptics.trigger('ui');
      this._openSubOverlay('overlay-records');
      this.renderRecords();
    });

    this.el.btnOpenChest?.addEventListener('click', () => {
      this.audio.unlock();
      this.audio.playUiClick();
      this.haptics.trigger('ui');
      this._openSubOverlay('overlay-chest');
      this.renderChest();
    });

    this.el.btnClaimChest?.addEventListener('click', () => {
      this.audio.unlock();
      const res = this.store.claimDailyChest();
      if (!res.ok) {
        this.dfws.toast(res.reason, 'warning');
        this.renderChest();
        return;
      }
      this.audio.playChestOpen();
      this.haptics.trigger('mission');
      this.renderChest(true);
      this.syncMenuWallet();
      this.dfws.toast(
        `Coffre ouvert : +${res.reward.coins} pièces, +${res.reward.gems} gemme, +${res.reward.hoverboards} hoverboard !`,
        'success',
        3600
      );
    });

    document.querySelectorAll('[data-close-overlay]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.playUiClick();
        this.haptics.trigger('ui');
        const id = btn.getAttribute('data-close-overlay');
        document.getElementById(id).hidden = true;
        this.previewRunnerId = null;
        this.previewBoardId = null;
        this.engine.setShopPreview(false);
        this.el.overlayMenu.hidden = false;
        this.syncMenuWallet();
        this.dfws.refreshGlass();
      });
    });

    this.dfws.attachSlidingPill(this.el.shopTabs, {
      itemSelector: '.dfws-segmented-btn',
      activeClass: 'is-active',
      pillClass: 'dfws-sliding-pill'
    });

    this.el.shopTabs.addEventListener('click', (e) => {
      const btn = e.target.closest('[data-shop-tab]');
      if (!btn) return;
      this.audio.unlock();
      this.audio.playUiClick();
      this.haptics.trigger('ui');
      this.activeShopTab = btn.getAttribute('data-shop-tab');
      this.el.shopTabs.querySelectorAll('[data-shop-tab]').forEach((b) => {
        const active = b === btn;
        b.classList.toggle('is-active', active);
        b.setAttribute('aria-selected', active ? 'true' : 'false');
      });
      this.engine.setShopPreview(true, this.previewRunnerId, this.previewBoardId, this.activeShopTab);
      this.renderShop();
    });

    const prefs = this.store.state.prefs;
    this.el.prefSfx.checked = prefs.sfxEnabled;
    this.el.prefMusic.checked = prefs.musicEnabled;
    this.el.prefHaptics.checked = prefs.hapticsEnabled;
    this.el.prefTilt.checked = prefs.cameraTilt !== false;

    const pauseSfx = document.getElementById('pause-sfx');
    const pauseMusic = document.getElementById('pause-music');
    if (pauseSfx) {
      pauseSfx.checked = prefs.sfxEnabled;
      pauseSfx.addEventListener('change', () => {
        this.store.state.prefs.sfxEnabled = pauseSfx.checked;
        this.el.prefSfx.checked = pauseSfx.checked;
        this.audio.setPrefs(this.store.state.prefs);
        this.store.save();
      });
    }
    if (pauseMusic) {
      pauseMusic.checked = prefs.musicEnabled;
      pauseMusic.addEventListener('change', () => {
        this.store.state.prefs.musicEnabled = pauseMusic.checked;
        this.el.prefMusic.checked = pauseMusic.checked;
        this.audio.setPrefs(this.store.state.prefs);
        this.store.save();
      });
    }

    this.el.prefSfx.addEventListener('change', () => {
      this.store.state.prefs.sfxEnabled = this.el.prefSfx.checked;
      if (pauseSfx) pauseSfx.checked = this.el.prefSfx.checked;
      this.audio.setPrefs(this.store.state.prefs);
      this.store.save();
    });

    this.el.prefMusic.addEventListener('change', () => {
      this.store.state.prefs.musicEnabled = this.el.prefMusic.checked;
      if (pauseMusic) pauseMusic.checked = this.el.prefMusic.checked;
      this.audio.setPrefs(this.store.state.prefs);
      this.store.save();
    });

    this.el.prefHaptics.addEventListener('change', () => {
      this.store.state.prefs.hapticsEnabled = this.el.prefHaptics.checked;
      this.haptics.setEnabled(this.store.state.prefs.hapticsEnabled);
      this.store.save();
    });

    this.el.prefTilt.addEventListener('change', () => {
      this.store.state.prefs.cameraTilt = this.el.prefTilt.checked;
      this.store.save();
    });

    this.el.btnExportSave.addEventListener('click', async () => {
      await this.store.downloadSaveFile();
      this.dfws.toast('Sauvegarde exportée.', 'success');
    });

    this.el.inputImportSave.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      const text = await file.text();
      const res = this.store.importSaveJSON(text);
      if (res.ok) {
        const p = this.store.state.prefs;
        this.el.prefSfx.checked = p.sfxEnabled;
        this.el.prefMusic.checked = p.musicEnabled;
        this.el.prefHaptics.checked = p.hapticsEnabled;
        this.el.prefTilt.checked = p.cameraTilt !== false;
        if (pauseSfx) pauseSfx.checked = p.sfxEnabled;
        if (pauseMusic) pauseMusic.checked = p.musicEnabled;
        this.audio.setPrefs(p);
        this.haptics.setEnabled(p.hapticsEnabled);
        this.dfws.toast('Sauvegarde importée !', 'success');
        this.renderRecords();
        this.syncMenuWallet();
      } else {
        this.dfws.toast(res.reason, 'danger');
      }
      e.target.value = '';
    });

    window.addEventListener('keydown', (e) => {
      const key = e.key.toLowerCase();
      if (this.engine.state === 'playing') {
        if (key === 'arrowleft' || key === 'q' || key === 'a') {
          e.preventDefault();
          this.engine.steerLeft();
        } else if (key === 'arrowright' || key === 'd') {
          e.preventDefault();
          this.engine.steerRight();
        } else if (key === 'arrowup' || key === 'z' || key === 'w') {
          e.preventDefault();
          this.engine.jump();
        } else if (key === 'arrowdown' || key === 's') {
          e.preventDefault();
          this.engine.rollOrSlam();
        } else if (key === ' ' || key === 'shift' || key === 'e') {
          e.preventDefault();
          this.engine.activateHoverboard();
        } else if (key === 'p' || key === 'escape') {
          e.preventDefault();
          this.engine.togglePause();
        }
      } else if (this.engine.state === 'paused') {
        if (key === 'p' || key === 'escape') {
          e.preventDefault();
          this.engine.togglePause();
        }
      } else if (this.engine.state === 'gameover') {
        if (key === ' ' || key === 'enter') {
          e.preventDefault();
          this.engine.startRun();
        }
      }
    });

    this.el.canvas.addEventListener('pointerdown', (e) => {
      if (this.engine.state !== 'playing') return;
      this.audio.unlock();
      this.swipeState = { id: e.pointerId, startX: e.clientX, startY: e.clientY, downAt: performance.now(), fired: false };
    });

    this.el.canvas.addEventListener('pointermove', (e) => {
      if (!this.swipeState || this.swipeState.fired || this.swipeState.id !== e.pointerId) return;
      const dx = e.clientX - this.swipeState.startX;
      const dy = e.clientY - this.swipeState.startY;
      if (Math.hypot(dx, dy) < 24) return;
      this.swipeState.fired = true;
      if (Math.abs(dx) > Math.abs(dy)) {
        if (dx < 0) this.engine.steerLeft();
        else this.engine.steerRight();
      } else {
        if (dy < 0) this.engine.jump();
        else this.engine.rollOrSlam();
      }
    });

    this.el.canvas.addEventListener('pointerup', (e) => {
      if (this.engine.state === 'playing' && this.swipeState && !this.swipeState.fired && this.swipeState.id === e.pointerId) {
        const now = performance.now();
        if (now - this.swipeState.downAt < 220) {
          if (now - this.lastTapAt < 270) {
            this.engine.activateHoverboard();
            this.lastTapAt = 0;
          } else {
            this.lastTapAt = now;
          }
        }
      }
      this.swipeState = null;
    });
    this.el.canvas.addEventListener('pointercancel', () => {
      this.swipeState = null;
    });
  }

  _openSubOverlay(id) {
    this.el.overlayMenu.hidden = true;
    this.el.overlayChest.hidden = id !== 'overlay-chest';
    this.el.overlayShop.hidden = id !== 'overlay-shop';
    this.el.overlayMissions.hidden = id !== 'overlay-missions';
    this.el.overlayRecords.hidden = id !== 'overlay-records';
    this.dfws.refreshGlass();
  }

  syncState(state) {
    this.el.overlayMenu.hidden = state !== 'menu';
    this.el.overlayChest.hidden = true;
    this.el.overlayShop.hidden = true;
    this.el.overlayMissions.hidden = true;
    this.el.overlayRecords.hidden = true;
    this.el.overlayPause.hidden = state !== 'paused';
    this.el.overlayRevive.hidden = state !== 'revive';
    this.el.overlayGameover.hidden = state !== 'gameover';

    const inRun = state === 'playing' || state === 'paused' || state === 'crashing' || state === 'revive';
    document.body.classList.toggle('is-inrun', inRun);
    document.body.classList.toggle('is-menu', state === 'menu');
    document.body.classList.toggle('is-gameover', state === 'gameover');
    this.el.inrunLayer.hidden = !inRun;
    this.el.hudScoreCluster.hidden = !inRun;
    this.el.btnPause.hidden = state !== 'playing' && state !== 'paused';
    if (!inRun) {
      this.el.speedLines.style.opacity = '0';
      if (this.el.dangerVignette) this.el.dangerVignette.style.opacity = '0';
    }

    if (state === 'menu') {
      this.syncMenuWallet();
    } else if (state === 'gameover') {
      const snap = this.engine.getHudSnapshot();
      this.el.gameoverReason.textContent = snap.deathReason || 'Course terminée';
      this.el.gameoverRecordBadge.hidden = !snap.isNewRecord;
      this.el.goScore.textContent = snap.score.toLocaleString('fr-FR');
      this.el.goDistance.textContent = `${snap.distance} m`;
      this.el.goCoins.textContent = String(snap.coins);
      const goGems = document.getElementById('go-gems');
      if (goGems) goGems.textContent = String(snap.gems ?? 0);
      this.el.goTurns.textContent = String(snap.perfectTurns);
      const goNear = document.getElementById('go-nearmiss');
      if (goNear) goNear.textContent = `×${snap.bestNearMissCombo ?? 0}`;
      const goMissions = document.getElementById('go-missions-strip');
      if (goMissions) {
        goMissions.innerHTML = this.store.state.activeMissions
          .map((m) => {
            const pct = Math.min(100, Math.round((m.progress / Math.max(1, m.target)) * 100));
            return (
              `<div class="go-mission-row">` +
              `<div class="go-mission-head"><span>${m.label}</span><span class="hud-mono">${Math.floor(m.progress)}/${m.target}</span></div>` +
              `<div class="go-mission-bar"><div class="go-mission-fill" style="width:${pct}%"></div></div>` +
              `</div>`
            );
          })
          .join('');
      }
    }

    this.dfws.refreshGlass();
  }

  syncMenuWallet() {
    const s = this.store.state;
    if (this.el.menuRunnerName) {
      this.el.menuRunnerName.textContent = `${this.store.getEquippedRunner().name} · ${this.store.getEquippedBoard().name}`;
    }
    this.el.menuCoins.textContent = s.coins.toLocaleString('fr-FR');
    this.el.menuGems.textContent = String(s.gems);
    this.el.menuBoards.textContent = String(s.hoverboards);
    this.el.menuBest.textContent = s.records.bestScore.toLocaleString('fr-FR');
    this._syncChestBadge();
  }

  _syncChestBadge() {
    const ready = this.store.getDailyChestStatus().ready;
    if (this.el.chestReadyDot) this.el.chestReadyDot.hidden = !ready;
    if (this.el.btnOpenChest) this.el.btnOpenChest.classList.toggle('is-ready', ready);
  }

  renderChest(opened = false) {
    const status = this.store.getDailyChestStatus();
    const s = this.store.state;
    const shownStreak = status.claimedToday ? Math.max(1, s.dailyChest?.streak || 1) : status.streak;
    this.el.chestStreakLabel.textContent = `Série : ${shownStreak} jour${shownStreak > 1 ? 's' : ''}`;
    this.el.chestRewards.innerHTML =
      `<span class="chest-reward-chip"><strong class="hud-mono">+${status.coins}</strong><small>pièces</small></span>` +
      `<span class="chest-reward-chip"><strong class="hud-mono">+${status.gems}</strong><small>gemme</small></span>` +
      `<span class="chest-reward-chip"><strong class="hud-mono">+${status.hoverboards}</strong><small>hoverboard</small></span>`;
    this.el.chestVisual.classList.toggle('is-open', opened);
    const totalChests = s.records.totalChests || 0;
    if (opened) {
      this.el.chestDesc.textContent = `Coffre ouvert ! Vous totalisez ${totalChests} coffre${totalChests > 1 ? 's' : ''} ouvert${totalChests > 1 ? 's' : ''}. Revenez demain pour prolonger votre série.`;
      this.el.btnClaimChest.disabled = true;
      this.el.btnClaimChest.textContent = 'Coffre ouvert ✓';
    } else if (status.ready) {
      this.el.chestDesc.textContent = 'Ouvrez le coffre pour recevoir votre récompense du jour. Revenez chaque jour pour augmenter le bonus de pièces.';
      this.el.btnClaimChest.disabled = false;
      this.el.btnClaimChest.textContent = 'Ouvrir le coffre';
    } else {
      this.el.chestDesc.textContent = "Vous avez déjà ouvert le coffre aujourd'hui. Revenez demain pour un nouveau butin !";
      this.el.btnClaimChest.disabled = true;
      this.el.btnClaimChest.textContent = 'Revenez demain';
    }
    this._syncChestBadge();
  }

  _updatePowerupChip(key, chipEl, fillEl, timeEl, val, max) {
    const c = this._hudCache;
    const isVisible = val > 0;
    if (c[`${key}_vis`] !== isVisible) {
      c[`${key}_vis`] = isVisible;
      chipEl.hidden = !isVisible;
    }
    if (isVisible) {
      const pct = `${Math.min(100, Math.round((val / max) * 100))}%`;
      if (c[`${key}_pct`] !== pct) {
        c[`${key}_pct`] = pct;
        fillEl.style.width = pct;
      }
      const txt = `${val.toFixed(1)}s`;
      if (c[`${key}_txt`] !== txt) {
        c[`${key}_txt`] = txt;
        timeEl.textContent = txt;
      }
    }
  }

  updateHud(snap) {
    const c = this._hudCache;
    if (c.biome !== snap.biomeName) {
      c.biome = snap.biomeName;
      this.el.hudBiome.textContent = snap.biomeName;
      this.el.mobileBiomePill.textContent = snap.biomeName;
    }
    if (c.mult !== snap.multiplier) {
      c.mult = snap.multiplier;
      this.el.hudMult.textContent = `×${snap.multiplier}`;
    }

    if (snap.state === 'playing' || snap.state === 'paused' || snap.state === 'crashing' || snap.state === 'revive') {
      if (c.score !== snap.score) {
        c.score = snap.score;
        this.el.hudScore.textContent = snap.score.toLocaleString('fr-FR');
      }
      if (c.dist !== snap.distance) {
        c.dist = snap.distance;
        this.el.hudDistance.textContent = `${snap.distance} m`;
      }
      if (c.coins !== snap.coins) {
        c.coins = snap.coins;
        this.el.hudCoins.textContent = String(snap.coins);
      }

      const speedOp = (
        snap.jetpackTimer > 0
          ? 0.80
          : snap.hoverboardTimer > 0
          ? 0.62
          : Math.max(0, (snap.speedRatio - 0.3) * 0.75)
      ).toFixed(2);
      if (c.speedOp !== speedOp) {
        c.speedOp = speedOp;
        this.el.speedLines.style.opacity = speedOp;
      }
      const dangerOp = snap.stumbleTimer > 0 ? '0.85' : '0';
      if (this.el.dangerVignette && c.dangerOp !== dangerOp) {
        c.dangerOp = dangerOp;
        this.el.dangerVignette.style.opacity = dangerOp;
      }

      const boardActive = snap.hoverboardTimer > 0;
      if (c.boardActive !== boardActive) {
        c.boardActive = boardActive;
        this.el.btnHoverboard.classList.toggle('is-active', boardActive);
        if (this.el.hoverboardTimerTrack) this.el.hoverboardTimerTrack.hidden = !boardActive;
      }
      if (boardActive && this.el.hoverboardTimerFill) {
        const boardPct = `${Math.min(100, Math.max(0, Math.round((snap.hoverboardTimer / 10) * 100)))}%`;
        if (c.boardPct !== boardPct) {
          c.boardPct = boardPct;
          this.el.hoverboardTimerFill.style.width = boardPct;
        }
      }
      const boardText = boardActive ? `${snap.hoverboardTimer.toFixed(1)} s` : `${snap.hoverboardsStock} dispo`;
      if (c.boardText !== boardText) {
        c.boardText = boardText;
        this.el.hoverboardStock.textContent = boardText;
      }
      if (c.relic !== snap.relicGauge) {
        c.relic = snap.relicGauge;
        this.el.relicPct.textContent = `${snap.relicGauge}%`;
        this.el.relicFill.style.width = `${snap.relicGauge}%`;
      }

      const turnVis = Boolean(snap.turnAlert);
      if (c.turnVis !== turnVis) {
        c.turnVis = turnVis;
        this.el.turnBanner.hidden = !turnVis;
      }
      if (turnVis) {
        const urgent = Boolean(snap.turnAlert.urgent);
        if (c.turnUrgent !== urgent) {
          c.turnUrgent = urgent;
          this.el.turnBanner.classList.toggle('is-urgent', urgent);
        }
        let turnTxt;
        if (snap.turnAlert.type === 'turn_left') {
          turnTxt = '← VIRAGE À GAUCHE';
        } else if (snap.turnAlert.type === 'turn_right') {
          turnTxt = 'VIRAGE À DROITE →';
        } else {
          const lName = window.innerWidth <= 480 ? snap.turnAlert.leftName.split(' ')[0] : snap.turnAlert.leftName;
          const rName = window.innerWidth <= 480 ? snap.turnAlert.rightName.split(' ')[0] : snap.turnAlert.rightName;
          turnTxt = `← ${lName} | ${rName} →`;
        }
        if (c.turnTxt !== turnTxt) {
          c.turnTxt = turnTxt;
          this.el.turnBannerText.textContent = turnTxt;
        }
      }

      this._updatePowerupChip('mag', this.el.puMagnet, this.el.puMagnetFill, this.el.puMagnetTime, snap.magnetTimer, snap.magnetMax || 14);
      this._updatePowerupChip('jet', this.el.puJetpack, this.el.puJetpackFill, this.el.puJetpackTime, snap.jetpackTimer, snap.jetpackMax || 12);
      this._updatePowerupChip('snk', this.el.puSneakers, this.el.puSneakersFill, this.el.puSneakersTime, snap.sneakersTimer, snap.sneakersMax || 15);
      this._updatePowerupChip('mul', this.el.puMultiplier, this.el.puMultiplierFill, this.el.puMultiplierTime, snap.multiplierTimer, snap.multiplierMax || 16);

      // Contextual first-run coach pill
      let coachText = snap.coach ? snap.coach.text : null;
      let coachTag = snap.coach ? `Astuce ${snap.coach.step}/${snap.coach.total}` : '';
      if (this._coachOverride && performance.now() < this._coachOverride.until) {
        coachText = this._coachOverride.text;
        coachTag = this._coachOverride.tag;
      } else if (this._coachOverride) {
        this._coachOverride = null;
      }
      const coachShow = Boolean(coachText) && snap.state === 'playing';
      const coachKey = coachText ? `${coachTag}|${coachText}` : '';
      if (c.coachShow !== coachShow) {
        c.coachShow = coachShow;
        this.el.coachPill.hidden = !coachShow;
      }
      if (coachShow && c.coachKey !== coachKey) {
        c.coachKey = coachKey;
        this.el.coachPillTag.textContent = coachTag;
        this.el.coachPillText.textContent = coachText;
        this.el.coachPill.classList.toggle('is-done', Boolean(this._coachOverride));
      }

      // Live record chase bar
      const recShow = Boolean(snap.recordActive);
      if (c.recShow !== recShow) {
        c.recShow = recShow;
        this.el.recordChase.hidden = !recShow;
      }
      if (recShow) {
        const beaten = Boolean(snap.recordBeaten);
        const pct = beaten ? 100 : Math.min(100, Math.round((snap.recordProgress || 0) * 100));
        const recKey = `${beaten}|${pct}|${snap.recordTarget}`;
        if (c.recKey !== recKey) {
          c.recKey = recKey;
          this.el.recordChase.classList.toggle('is-beaten', beaten);
          this.el.recordChase.classList.toggle('is-hot', pct >= 70 && !beaten);
          this.el.recordChaseFill.style.width = `${pct}%`;
          this.el.recordChaseLabel.textContent = beaten
            ? 'RECORD BATTU !'
            : `RECORD ${snap.recordTarget.toLocaleString('fr-FR')}`;
          this.el.recordChasePct.textContent = beaten ? '★' : `${pct}%`;
        }
      }
    }

    if (snap.state === 'revive') {
      const gemsStr = String(snap.gemsBalance);
      if (c.revGems !== gemsStr) {
        c.revGems = gemsStr;
        this.el.reviveGemsBalance.textContent = gemsStr;
      }
      const revTxt = `${Math.max(0, snap.reviveTimer).toFixed(1)} s`;
      if (c.revTxt !== revTxt) {
        c.revTxt = revTxt;
        this.el.reviveCountdown.textContent = revTxt;
      }
      const revW = `${Math.min(100, Math.max(0, Math.round((snap.reviveTimer / 4.2) * 100)))}%`;
      if (c.revW !== revW) {
        c.revW = revW;
        this.el.reviveBarFill.style.width = revW;
      }
      const revCost = String(snap.reviveCost);
      if (c.revCost !== revCost) {
        c.revCost = revCost;
        this.el.reviveCostLabel.textContent = revCost;
      }
    }
  }

  handleEngineEvent(ev) {
    if (ev.type === 'popup') {
      const node = document.createElement('div');
      node.className = `run-popup ${ev.tone === 'warning' ? 'is-warning' : ''}`;
      node.textContent = ev.text;
      this.el.popupStack.appendChild(node);
      setTimeout(() => node.remove(), 1250);
    } else if (ev.type === 'mission') {
      this.dfws.toast(ev.text, 'success', 3000);
    } else if (ev.type === 'coach-done') {
      this._coachOverride = {
        text: ev.finished ? 'Tutoriel terminé — bonne course !' : `✓ ${ev.text}`,
        tag: ev.finished ? 'Prêt !' : 'Réussi',
        until: performance.now() + (ev.finished ? 2600 : 1500)
      };
      const c = this._hudCache;
      c.coachShow = true;
      c.coachKey = '';
      this.el.coachPill.hidden = this.engine.state !== 'playing';
      this.el.coachPill.classList.add('is-done');
      this.el.coachPillTag.textContent = this._coachOverride.tag;
      this.el.coachPillText.textContent = this._coachOverride.text;
    } else if (ev.type === 'record') {
      if (ev.beaten) {
        this.el.recordChase.classList.add('is-beaten');
        this.el.recordChase.classList.remove('is-hot');
      } else {
        this.el.recordChase.classList.add('is-hot');
      }
    }
  }

  renderShop() {
    const s = this.store.state;
    this.el.shopWallet.textContent = `${s.coins.toLocaleString('fr-FR')} pièces · ${s.gems} gemmes`;

    if (this.activeShopTab === 'runners') {
      this.el.shopGrid.innerHTML = this.gameData.runners
        .map((r) => {
          const unlocked = s.unlockedRunners.includes(r.id);
          const equipped = s.selectedRunner === r.id;
          const previewed = !equipped && this.previewRunnerId === r.id;
          const btnLabel = equipped
            ? 'Équipé'
            : unlocked
            ? 'Équiper'
            : `${r.cost} ${r.costCurrency === 'gems' ? 'gemmes' : 'pièces'}`;
          return (
            `<article class="shop-item ${equipped ? 'is-equipped' : ''} ${previewed ? 'is-previewed' : ''}" data-preview-runner="${r.id}">` +
            `<div>` +
            `<div class="shop-item-head"><span class="shop-item-badge">${RUNNER_SVGS[r.id] || RUNNER_SVGS.kael}</span><div><h3 class="shop-item-title">${r.name}</h3><p class="shop-item-perk">${r.perkLabel}</p></div>${previewed ? '<span class="dfws-badge dfws-badge--info shop-preview-pill">Aperçu</span>' : ''}</div>` +
            `<p class="shop-item-desc">${r.description}</p>` +
            `</div>` +
            `<button type="button" class="dfws-btn ${equipped ? 'dfws-btn--primary' : 'dfws-btn--secondary'} dfws-btn--sm" data-buy-runner="${r.id}" ${equipped ? 'disabled' : ''}>${btnLabel}</button>` +
            `</article>`
          );
        })
        .join('');

      this.el.shopGrid.querySelectorAll('[data-preview-runner]').forEach((card) => {
        card.addEventListener('click', (e) => {
          if (e.target.closest('button')) return;
          this.audio.unlock();
          this.audio.playUiClick();
          this.previewRunnerId = card.getAttribute('data-preview-runner');
          this.engine.setShopPreview(true, this.previewRunnerId, this.previewBoardId, this.activeShopTab);
          this.haptics.trigger('ui');
          this.renderShop();
        });
      });

      this.el.shopGrid.querySelectorAll('[data-buy-runner]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.audio.unlock();
          this.audio.playUiClick();
          const id = btn.getAttribute('data-buy-runner');
          this.previewRunnerId = id;
          const res = this.store.buyOrSelectRunner(id);
          this.engine.setShopPreview(true, this.previewRunnerId, this.previewBoardId, this.activeShopTab);
          this.haptics.trigger('ui');
          if (!res.ok) this.dfws.toast(res.reason, 'warning');
          this.renderShop();
        });
      });
    } else if (this.activeShopTab === 'boards') {
      this.el.shopGrid.innerHTML = this.gameData.boards
        .map((b) => {
          const unlocked = s.unlockedBoards.includes(b.id);
          const equipped = s.selectedBoard === b.id;
          const previewed = !equipped && this.previewBoardId === b.id;
          const btnLabel = equipped
            ? 'Équipée'
            : unlocked
            ? 'Équiper'
            : `${b.cost} ${b.costCurrency === 'gems' ? 'gemmes' : 'pièces'}`;
          return (
            `<article class="shop-item ${equipped ? 'is-equipped' : ''} ${previewed ? 'is-previewed' : ''}" data-preview-board="${b.id}">` +
            `<div>` +
            `<div class="shop-item-head"><span class="shop-item-badge">${BOARD_SVGS[b.id] || BOARD_SVGS.rail_board}</span><div><h3 class="shop-item-title">${b.name}</h3><p class="shop-item-perk">${b.perkLabel}</p></div>${previewed ? '<span class="dfws-badge dfws-badge--info shop-preview-pill">Aperçu</span>' : ''}</div>` +
            `<p class="shop-item-desc">${b.description}</p>` +
            `</div>` +
            `<button type="button" class="dfws-btn ${equipped ? 'dfws-btn--primary' : 'dfws-btn--secondary'} dfws-btn--sm" data-buy-board="${b.id}" ${equipped ? 'disabled' : ''}>${btnLabel}</button>` +
            `</article>`
          );
        })
        .join('');

      this.el.shopGrid.querySelectorAll('[data-preview-board]').forEach((card) => {
        card.addEventListener('click', (e) => {
          if (e.target.closest('button')) return;
          this.audio.unlock();
          this.audio.playUiClick();
          this.previewBoardId = card.getAttribute('data-preview-board');
          this.engine.setShopPreview(true, this.previewRunnerId, this.previewBoardId, this.activeShopTab);
          this.haptics.trigger('ui');
          this.renderShop();
        });
      });

      this.el.shopGrid.querySelectorAll('[data-buy-board]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.audio.unlock();
          this.audio.playUiClick();
          const id = btn.getAttribute('data-buy-board');
          this.previewBoardId = id;
          const res = this.store.buyOrSelectBoard(id);
          this.engine.setShopPreview(true, this.previewRunnerId, this.previewBoardId, this.activeShopTab);
          this.haptics.trigger('ui');
          if (!res.ok) this.dfws.toast(res.reason, 'warning');
          this.renderShop();
        });
      });
    } else {
      const upgradeCards = this.gameData.upgrades
        .map((u) => {
          const lvl = this.store.getUpgradeLevel(u.id);
          const maxed = lvl >= u.maxLevel;
          const cost = maxed ? 0 : u.costs[lvl];
          return (
            `<article class="shop-item">` +
            `<div>` +
            `<div class="shop-item-head"><span class="shop-item-badge">${UPGRADE_SVGS[u.id] || UPGRADE_SVGS.magnet}</span><div><h3 class="shop-item-title">${u.name}</h3><p class="shop-item-perk">Niveau ${lvl}/${u.maxLevel}</p></div></div>` +
            `<p class="shop-item-desc">${u.description}</p>` +
            `</div>` +
            `<button type="button" class="dfws-btn dfws-btn--secondary dfws-btn--sm" data-buy-upgrade="${u.id}" ${maxed ? 'disabled' : ''}>${maxed ? 'Max' : `${cost} pièces`}</button>` +
            `</article>`
          );
        })
        .join('');

      const packCard =
        `<article class="shop-item">` +
        `<div>` +
        `<div class="shop-item-head"><span class="shop-item-badge">${BOARD_SVGS.rail_board}</span><div><h3 class="shop-item-title">Pack +3 Hoverboards</h3><p class="shop-item-perk">En stock : ${s.hoverboards}</p></div></div>` +
        `<p class="shop-item-desc">Ajoute 3 boucliers Hoverboard pour vos prochaines courses.</p>` +
        `</div>` +
        `<button type="button" class="dfws-btn dfws-btn--primary dfws-btn--sm" id="btn-buy-board-pack">150 pièces</button>` +
        `</article>`;

      this.el.shopGrid.innerHTML = packCard + upgradeCards;

      document.getElementById('btn-buy-board-pack')?.addEventListener('click', () => {
        this.audio.unlock();
        this.audio.playUiClick();
        const res = this.store.buyHoverboardPack(3, 150);
        this.haptics.trigger('ui');
        if (!res.ok) this.dfws.toast(res.reason, 'warning');
        this.renderShop();
      });

      this.el.shopGrid.querySelectorAll('[data-buy-upgrade]').forEach((btn) => {
        btn.addEventListener('click', () => {
          this.audio.unlock();
          this.audio.playUiClick();
          const res = this.store.buyUpgrade(btn.getAttribute('data-buy-upgrade'));
          this.haptics.trigger('ui');
          if (!res.ok) this.dfws.toast(res.reason, 'warning');
          this.renderShop();
        });
      });
    }
  }

  renderMissions() {
    const s = this.store.state;
    this.el.missionsMultLabel.textContent = `×${s.multiplierLevel}`;
    this.el.missionsList.innerHTML = s.activeMissions
      .map((m) => {
        const pct = Math.min(100, Math.round((m.progress / Math.max(1, m.target)) * 100));
        return (
          `<article class="mission-card ${m.completed ? 'is-done' : ''}">` +
          `<div class="mission-row">` +
          `<strong>${m.label}</strong>` +
          `<span class="hud-mono">${Math.floor(m.progress)} / ${m.target}</span>` +
          `</div>` +
          `<div class="mission-bar"><div class="mission-bar-fill" style="width:${pct}%"></div></div>` +
          `</article>`
        );
      })
      .join('');
  }

  renderRecords() {
    const r = this.store.state.records;
    this.el.recordsStats.innerHTML =
      `<div class="stat-box"><span class="stat-box-label">Meilleur Score</span><strong class="hud-mono">${r.bestScore.toLocaleString('fr-FR')}</strong></div>` +
      `<div class="stat-box"><span class="stat-box-label">Meilleure Distance</span><strong class="hud-mono">${r.bestDistance} m</strong></div>` +
      `<div class="stat-box"><span class="stat-box-label">Courses Jouées</span><strong class="hud-mono">${r.totalRuns}</strong></div>` +
      `<div class="stat-box"><span class="stat-box-label">Virages Parfaits</span><strong class="hud-mono">${r.totalPerfectTurns}</strong></div>`;
  }
}
