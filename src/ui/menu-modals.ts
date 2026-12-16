import type { GameId, Role } from '../core/types';
import type { AudioEngine } from '../core/audio';
import { countTotalStars, type BestScores } from '../core/best-scores';
import type { SettingsStore } from '../core/settings';
import { GAME_CATALOG, type GameInfo } from '../games/catalog';
import { starLine } from './stars';

export type ModalKind = 'scores' | 'how-to-play' | 'settings' | 'credits';

export interface MenuModalsDeps {
  bests: BestScores;
  settings: SettingsStore;
  audio: AudioEngine;
  onMuteToggle: () => void;
  onScoresReset: () => void;
  onButtonClick: () => void;
}

const MODAL_TITLES: Record<ModalKind, string> = {
  scores: 'Scores & Stars',
  'how-to-play': 'How to Play',
  settings: 'Settings',
  credits: 'Credits',
};

const GLOBAL_CONTROLS: ReadonlyArray<{ key: string; desc: string }> = [
  { key: 'WASD / Arrows', desc: 'Move' },
  { key: 'Shift', desc: 'Sprint' },
  { key: 'Space / Click', desc: 'Action' },
  { key: 'E', desc: 'Interact' },
  { key: 'Esc', desc: 'Pause / Menu' },
  { key: 'M', desc: 'Mute' },
];

const BOXING_CONTROLS = [
  { key: 'A / D', desc: 'Step out / in' },
  { key: 'W / S', desc: 'Circle · tap twice to slip' },
  { key: 'J / K', desc: 'Lead / rear' },
  { key: 'Shift', desc: 'Hook modifier' },
  { key: 'Ctrl', desc: 'Body modifier' },
  { key: 'L / Space', desc: 'Guard · tap to parry' },
];

const GAME_ENTRIES = Object.entries(GAME_CATALOG) as Array<[GameId, GameInfo]>;

function el<K extends keyof HTMLElementTagNameMap>(
  tag: K,
  className: string,
  parent?: HTMLElement,
): HTMLElementTagNameMap[K] {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (parent) parent.appendChild(node);
  return node;
}

function hexColor(color: number): string {
  return `#${color.toString(16).padStart(6, '0')}`;
}

function roleEntries(info: GameInfo): Array<{ role: Role; label: string; blurb: string }> {
  const list: Array<{ role: Role; label: string; blurb: string }> = [
    { role: 'standard', label: info.roles.standard.label, blurb: info.roles.standard.blurb },
    { role: 'it', label: info.roles.it.label, blurb: info.roles.it.blurb },
  ];
  if (info.roles.rumble) {
    list.push({ role: 'rumble', label: info.roles.rumble.label, blurb: info.roles.rumble.blurb });
  }
  return list;
}

/** Accessible modal host for Scores & Stars, How to Play, Settings, and Credits. */
export class MenuModals {
  private readonly backdrop: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly closeBtn: HTMLButtonElement;
  private readonly bodyEl: HTMLElement;
  private currentKind: ModalKind | null = null;
  private previousFocus: HTMLElement | null = null;
  private muteToggleBtn: HTMLButtonElement | null = null;

  constructor(private readonly deps: MenuModalsDeps) {
    this.backdrop = el('div', 'menu-modal-backdrop', document.body);
    this.backdrop.setAttribute('aria-hidden', 'true');

    const dialog = el('div', 'menu-modal', this.backdrop);
    dialog.setAttribute('role', 'dialog');
    dialog.setAttribute('aria-modal', 'true');
    dialog.setAttribute('aria-labelledby', 'menu-modal-title');

    const header = el('div', 'menu-modal-header', dialog);
    this.titleEl = el('h2', 'menu-modal-title', header);
    this.titleEl.id = 'menu-modal-title';

    this.closeBtn = el('button', 'menu-modal-close', header);
    this.closeBtn.type = 'button';
    this.closeBtn.textContent = '×';
    this.closeBtn.setAttribute('aria-label', 'Close dialog');
    this.closeBtn.addEventListener('click', () => {
      this.deps.onButtonClick();
      this.close();
    });

    this.bodyEl = el('div', 'menu-modal-body', dialog);

    this.backdrop.addEventListener('click', (e) => {
      if (e.target === this.backdrop) {
        this.deps.onButtonClick();
        this.close();
      }
    });

    window.addEventListener('keydown', (e) => {
      if (!this.isOpen) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        this.deps.onButtonClick();
        this.close();
        return;
      }
      if (e.code !== 'KeyM') {
        e.stopImmediatePropagation();
      }
    }, true);
  }

  get isOpen(): boolean {
    return this.currentKind !== null;
  }

  open(kind: ModalKind, initialGameId?: GameId): void {
    if (!this.isOpen && document.activeElement instanceof HTMLElement) {
      this.previousFocus = document.activeElement;
    }
    this.currentKind = kind;
    this.muteToggleBtn = null;
    this.titleEl.textContent = MODAL_TITLES[kind];
    this.bodyEl.replaceChildren();

    switch (kind) {
      case 'scores':
        this.renderScores();
        break;
      case 'how-to-play':
        this.renderHowToPlay(initialGameId);
        break;
      case 'settings':
        this.renderSettings();
        break;
      case 'credits':
        this.renderCredits();
        break;
    }

    this.backdrop.classList.add('open');
    this.backdrop.setAttribute('aria-hidden', 'false');
    this.closeBtn.focus();
  }

  close(): void {
    if (!this.isOpen) return;
    this.currentKind = null;
    this.muteToggleBtn = null;
    this.backdrop.classList.remove('open');
    this.backdrop.setAttribute('aria-hidden', 'true');
    if (this.previousFocus && this.previousFocus.isConnected) {
      this.previousFocus.focus();
    }
    this.previousFocus = null;
  }

  syncMuteState(): void {
    if (!this.muteToggleBtn) return;
    this.applyToggleState(this.muteToggleBtn, this.deps.audio.muted, 'Muted', 'Sound On');
  }

  private renderScores(): void {
    const { earned, max } = countTotalStars(this.deps.bests, GAME_CATALOG);
    const pct = max > 0 ? Math.round((earned / max) * 100) : 0;

    const summary = el('div', 'scores-summary', this.bodyEl);
    const label = el('div', '', summary);
    label.textContent = `★ ${earned} / ${max} Stars Earned (${pct}%)`;
    const track = el('div', 'scores-progress-track', summary);
    track.setAttribute('role', 'progressbar');
    track.setAttribute('aria-valuemin', '0');
    track.setAttribute('aria-valuemax', String(max));
    track.setAttribute('aria-valuenow', String(earned));
    const fill = el('div', 'scores-progress-fill', track);
    fill.style.width = `${pct}%`;

    const grid = el('div', 'scores-grid', this.bodyEl);
    for (const [gameId, info] of GAME_ENTRIES) {
      const card = el('section', 'score-game-card', grid);
      const header = el('div', 'score-game-header', card);
      const swatch = el('span', 'score-game-swatch', header);
      swatch.style.backgroundColor = hexColor(info.color);
      swatch.setAttribute('aria-hidden', 'true');
      el('span', '', header).textContent = info.title;

      const list = el('div', 'score-role-list', card);
      for (const entry of roleEntries(info)) {
        const best = this.deps.bests.get(gameId, entry.role);
        const row = el('div', 'score-role-row', list);
        el('span', 'score-role-name', row).textContent = entry.label;
        const meta = el('span', 'score-role-meta', row);
        el('span', '', meta).textContent = best ? `Best: ${best.score}` : 'Not played';
        const stars = el('span', 'score-stars', meta);
        const count = best?.stars ?? 0;
        stars.textContent = starLine(count);
        stars.setAttribute('aria-label', `${count} of 3 stars`);
      }
    }
  }

  private renderHowToPlay(initialGameId?: GameId): void {
    const controlsGrid = el('div', 'controls-grid', this.bodyEl);
    const tabs = el('div', 'howto-tabs', this.bodyEl);
    tabs.setAttribute('role', 'tablist');
    tabs.setAttribute('aria-label', 'Barangay games');

    const panel = el('div', 'howto-panel', this.bodyEl);
    panel.setAttribute('role', 'tabpanel');

    const tabButtons = new Map<GameId, HTMLButtonElement>();
    const selectGame = (gameId: GameId) => {
      for (const [id, btn] of tabButtons) {
        const active = id === gameId;
        btn.classList.toggle('active', active);
        btn.setAttribute('aria-selected', active ? 'true' : 'false');
      }
      controlsGrid.replaceChildren();
      for (const ctrl of gameId === 'street-boxing' ? BOXING_CONTROLS : GLOBAL_CONTROLS) {
        const chip = el('div', 'control-chip', controlsGrid);
        el('kbd', 'control-key', chip).textContent = ctrl.key;
        el('span', 'control-desc', chip).textContent = ctrl.desc;
      }
      const info = GAME_CATALOG[gameId];
      panel.replaceChildren();
      const header = el('div', 'score-game-header', panel);
      const swatch = el('span', 'score-game-swatch', header);
      swatch.style.backgroundColor = hexColor(info.color);
      swatch.setAttribute('aria-hidden', 'true');
      el('h3', '', header).textContent = info.title;

      if (gameId === 'street-boxing') {
        el('p', '', panel).textContent = 'Hold W or S to circle. Double-tap the same direction to slip. Hold Guard and punch for an uppercut. Hold Guard and Body to block low. Hold any punch except a jab to charge a haymaker.';
      }
      const rolesEl = el('div', 'howto-roles', panel);
      for (const entry of roleEntries(info)) {
        const item = el('div', 'howto-role-item', rolesEl);
        el('strong', '', item).textContent = entry.label;
        el('p', '', item).textContent = entry.blurb;
      }
    };

    for (const [gameId, info] of GAME_ENTRIES) {
      const btn = el('button', 'howto-tab', tabs);
      btn.type = 'button';
      btn.setAttribute('role', 'tab');
      btn.textContent = info.title;
      btn.addEventListener('click', () => {
        this.deps.onButtonClick();
        selectGame(gameId);
      });
      tabButtons.set(gameId, btn);
    }

    const startId = initialGameId && initialGameId in GAME_CATALOG ? initialGameId : GAME_ENTRIES[0][0];
    selectGame(startId);
  }

  private renderSettings(): void {
    const current = this.deps.settings.get();
    const list = el('div', 'settings-list', this.bodyEl);

    this.addVolumeRow(list, 'Music Volume', current.musicVolume, (v) => {
      this.deps.settings.setMusicVolume(v);
      this.deps.audio.setMusicVolume(v);
    });

    this.addVolumeRow(list, 'SFX Volume', current.sfxVolume, (v) => {
      this.deps.settings.setSfxVolume(v);
      this.deps.audio.setSfxVolume(v);
    }, true);

    const muteRow = el('div', 'setting-row', list);
    el('span', 'setting-label', muteRow).textContent = 'Mute All Audio';
    const muteBtn = el('button', 'setting-toggle', muteRow);
    muteBtn.type = 'button';
    this.muteToggleBtn = muteBtn;
    this.applyToggleState(muteBtn, this.deps.audio.muted, 'Muted', 'Sound On');
    muteBtn.addEventListener('click', () => {
      this.deps.onMuteToggle();
      this.syncMuteState();
    });

    const motionRow = el('div', 'setting-row', list);
    el('span', 'setting-label', motionRow).textContent = 'Reduced Motion';
    const motionBtn = el('button', 'setting-toggle', motionRow);
    motionBtn.type = 'button';
    this.applyToggleState(motionBtn, current.reducedMotion, 'On', 'Off');
    motionBtn.addEventListener('click', () => {
      this.deps.onButtonClick();
      const next = !this.deps.settings.get().reducedMotion;
      this.deps.settings.setReducedMotion(next);
      this.applyToggleState(motionBtn, next, 'On', 'Off');
    });

    const danger = el('div', 'settings-danger-zone', this.bodyEl);
    this.renderResetControl(danger);
  }

  private addVolumeRow(
    parent: HTMLElement,
    labelText: string,
    initial: number,
    onChange: (value: number) => void,
    previewClick = false,
  ): void {
    const row = el('div', 'setting-row', parent);
    const id = `setting-${labelText.toLowerCase().replace(/\s+/g, '-')}`;
    const label = el('label', 'setting-label', row);
    label.htmlFor = id;
    label.textContent = labelText;

    const valueEl = el('span', 'setting-value', row);
    valueEl.textContent = `${Math.round(initial * 100)}%`;

    const slider = el('input', 'setting-slider', row);
    slider.id = id;
    slider.type = 'range';
    slider.min = '0';
    slider.max = '100';
    slider.step = '1';
    slider.value = String(Math.round(initial * 100));

    slider.addEventListener('input', () => {
      const pct = Number(slider.value);
      valueEl.textContent = `${pct}%`;
      onChange(pct / 100);
    });
    if (previewClick) {
      slider.addEventListener('change', () => {
        this.deps.onButtonClick();
      });
    }
  }

  private renderResetControl(container: HTMLElement, feedback?: string): void {
    container.replaceChildren();
    if (feedback) {
      el('p', '', container).textContent = feedback;
    }
    const resetBtn = el('button', 'menu-btn menu-btn--danger', container);
    resetBtn.type = 'button';
    resetBtn.textContent = 'Reset Best Scores';
    resetBtn.addEventListener('click', () => {
      this.deps.onButtonClick();
      this.renderResetConfirm(container);
    });
  }

  private renderResetConfirm(container: HTMLElement): void {
    container.replaceChildren();
    el('p', '', container).textContent = 'Clear all saved scores and stars?';
    const row = el('div', 'settings-confirm-row', container);

    const confirmBtn = el('button', 'menu-btn menu-btn--danger', row);
    confirmBtn.type = 'button';
    confirmBtn.textContent = 'Confirm Reset';
    confirmBtn.addEventListener('click', () => {
      this.deps.onButtonClick();
      this.deps.bests.reset();
      this.deps.onScoresReset();
      this.renderResetControl(container, 'All best scores cleared.');
    });

    const cancelBtn = el('button', 'menu-btn', row);
    cancelBtn.type = 'button';
    cancelBtn.textContent = 'Cancel';
    cancelBtn.addEventListener('click', () => {
      this.deps.onButtonClick();
      this.renderResetControl(container);
    });
    cancelBtn.focus();
  }

  private applyToggleState(btn: HTMLButtonElement, isOn: boolean, onLabel: string, offLabel: string): void {
    btn.classList.toggle('on', isOn);
    btn.setAttribute('aria-pressed', isOn ? 'true' : 'false');
    btn.textContent = isOn ? onLabel : offLabel;
  }

  private renderCredits(): void {
    const box = el('div', 'credits-box', this.bodyEl);
    el('div', 'credits-badge', box).textContent = 'Laro ng Lahi';

    const about = el('p', '', box);
    about.textContent =
      'A playable tribute to traditional Filipino street games — Patintero, Tumbang Preso, Taguan, Agawan Base, Sipa, and Sipa Ball — brought together in a lively 3D barangay plaza.';

    const list = el('ul', 'credits-list', box);
    const items = [
      '3D Barangay & Mini-Games built with Three.js and TypeScript',
      'All fiesta tunes & sound effects synthesized live with the Web Audio API',
      'Designed for crisp keyboard & mouse play right in your browser',
    ];
    for (const text of items) {
      el('li', '', list).textContent = text;
    }

    el('div', 'credits-version', box).textContent = 'Version 0.1.0';
  }
}
