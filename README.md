# DFWSubtemp

**DFWSubtemp** est un endless runner 3D zéro-build (HTML5, CSS3, ES2025+, WebGL1) fusionnant **Temple Run** et **Subway Surfers**, intégré à l'écosystème **DFWS (DualsFWShield)**.

## Mécaniques de jeu
- **3 voies + Toits de rames** : évitez rames statiques, rames express en sens inverse, barrières basses/hautes, totems et gouffres de viaduc.
- **Virages à 90° (Temple Run)** : négociez les places de virage (`turn_left`, `turn_right`, `turn_fork`) avec bonus *Virage Parfait* et changement de biome en direct.
- **4 Biomes** : *Ruines du Métro*, *Catacombes Express*, *Viaduc Céleste*, *Sanctuaire DFWS* (synchronisé sur `--dfws-accent`).
- **Progression & Équipement** : 4 coureurs, 4 Hoverboards, 4 améliorations, jauge Relique, missions rotatives augmentant le multiplicateur permanent jusqu'à `×30`, et *Sauvetage Relique* par gemmes.

## Contrôles
- **Clavier** : `←`/`→` ou `Q`/`D` (Voie & Virage 90°), `↑`/`Z` (Saut), `↓`/`S` (Roulade / Fast-Drop Slam), `Espace`/`Shift`/`E` (Hoverboard), `P`/`Échap` (Pause).
- **Tactile** : Glisser gauche/droite/haut/bas, Double-Tap ou bouton dédié pour le Hoverboard.

## Intégration DFWS & Build Android
- Charge `dfws-bootstrap.js`, `dfws-core.css`, `DFWSEngine` et `DFWSShell` (App Switcher, Apparence, thèmes Standard / Liquid Glass / Nothing OS / Flat / Neon, synchronisation cross-app).
- Build statique : `npm run sync:www`
- Sync Capacitor Android : `npm run android:sync`
