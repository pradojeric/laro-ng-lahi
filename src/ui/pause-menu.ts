import type { GameId, Role } from '../core/types';
import { GAME_CATALOG } from '../games/catalog';
import type { MenuModals } from './menu-modals';

export interface PauseMenuDeps {
  modals: MenuModals;
  onResume: () => void;
  onRestart: () => void;
  onBackToHub: () => void;
  onMainMenu: () => void;
  onButtonClick: () => void;
}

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

function roleLabel(gameId: GameId, role: Role): string {
  const info = GAME_CATALOG[gameId];
  if (role === 'rumble' && info.roles.rumble) return info.roles.rumble.label;
  if (role === 'it') return info.roles.it.label;
  return info.roles.standard.label;
}

/** In-game Pause Menu overlay. */
export class PauseMenu {
  private readonly overlay: HTMLElement;
  private readonly titleEl: HTMLElement;
  private readonly resumeBtn: HTMLButtonElement;
  private _open = false;
  private currentGameId: GameId | null = null;

  constructor(private readonly deps: PauseMenuDeps) {
    this.overlay = el('div', 'pause-overlay', document.body);
    this.overlay.setAttribute('aria-hidden', 'true');

    const card = el('div', 'pause-card', this.overlay);
    card.setAttribute('role', 'dialog');
    card.setAttribute('aria-modal', 'true');
    card.setAttribute('aria-labelledby', 'pause-menu-title');

    el('div', 'pause-eyebrow', card).textContent = 'Paused';
    this.titleEl = el('h2', 'pause-title', card);
    this.titleEl.id = 'pause-menu-title';

    const actions = el('div', 'pause-actions', card);

    this.resumeBtn = this.makeButton(actions, 'Resume', 'menu-btn menu-btn--primary', () => {
      this.deps.onResume();
    });

    this.makeButton(actions, 'Restart', 'menu-btn', () => {
      this.deps.onRestart();
    });

    this.makeButton(actions, 'How to Play', 'menu-btn', () => {
      this.deps.modals.open('how-to-play', this.currentGameId ?? undefined);
    });

    this.makeButton(actions, 'Settings', 'menu-btn', () => {
      this.deps.modals.open('settings');
    });

    this.makeButton(actions, 'Back to Hub', 'menu-btn menu-btn--secondary', () => {
      this.deps.onBackToHub();
    });

    this.makeButton(actions, 'Main Menu', 'menu-btn', () => {
      this.deps.onMainMenu();
    });

    window.addEventListener('keydown', (e) => {
      if (!this._open || this.deps.modals.isOpen) return;
      if (e.code !== 'Escape' && e.code !== 'KeyM') {
        e.stopImmediatePropagation();
      }
    }, true);
  }

  get isOpen(): boolean {
    return this._open;
  }

  open(active: { id: GameId; role: Role }): void {
    this._open = true;
    this.currentGameId = active.id;
    const game = GAME_CATALOG[active.id];
    this.titleEl.textContent = `${game.title} — ${roleLabel(active.id, active.role)}`;
    this.overlay.classList.add('open');
    this.overlay.setAttribute('aria-hidden', 'false');
    this.resumeBtn.focus();
  }

  close(): void {
    if (!this._open) return;
    this._open = false;
    this.overlay.classList.remove('open');
    this.overlay.setAttribute('aria-hidden', 'true');
  }

  private makeButton(
    parent: HTMLElement,
    label: string,
    className: string,
    onClick: () => void,
  ): HTMLButtonElement {
    const btn = el('button', className, parent);
    btn.type = 'button';
    btn.textContent = label;
    btn.addEventListener('click', () => {
      this.deps.onButtonClick();
      onClick();
    });
    return btn;
  }
}
