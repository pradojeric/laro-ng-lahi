import { countTotalStars, type BestScores } from '../core/best-scores';
import { GAME_CATALOG } from '../games/catalog';
import type { MenuModals, ModalKind } from './menu-modals';

export interface MainMenuDeps {
  bests: BestScores;
  modals: MenuModals;
  onEnterBarangay: () => void;
  onButtonClick: () => void;
}

const PENNANT_COUNT = 9;
const FEEDBACK_FORM_URL = 'https://forms.gle/53X5HKkAZ7X6uet97';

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

/** Full-screen Polished Barangay Fiesta main menu over the live 3D barangay. */
export class MainMenu {
  private readonly root: HTMLElement;
  private readonly starBadge: HTMLElement;
  private readonly playBtn: HTMLButtonElement;
  private _open = false;
  private isResume = false;

  constructor(private readonly deps: MainMenuDeps) {
    this.root = el('div', 'main-menu hide', document.body);
    this.root.setAttribute('role', 'dialog');
    this.root.setAttribute('aria-modal', 'true');
    this.root.setAttribute('aria-label', 'Laro ng Lahi Main Menu');

    el('div', 'menu-scrim', this.root);

    const card = el('div', 'menu-card', this.root);
    const bunting = el('div', 'menu-bunting', card);
    bunting.setAttribute('aria-hidden', 'true');
    for (let i = 0; i < PENNANT_COUNT; i++) {
      el('span', '', bunting);
    }

    const header = el('header', 'menu-header', card);
    el('h1', 'menu-title', header).textContent = 'Laro ng Lahi';
    el('p', 'menu-subtitle', header).textContent = 'Mga larong kalye ng barangay';
    this.starBadge = el('div', 'menu-star-badge', header);

    const nav = el('nav', 'menu-nav', card);
    nav.setAttribute('aria-label', 'Main menu');

    this.playBtn = el('button', 'menu-btn menu-btn--primary', nav);
    this.playBtn.type = 'button';
    this.playBtn.textContent = 'Enter Barangay';
    this.playBtn.addEventListener('click', () => {
      this.deps.onButtonClick();
      this.deps.onEnterBarangay();
    });

    const subMenus: ReadonlyArray<{ label: string; kind: ModalKind }> = [
      { label: 'Scores & Stars', kind: 'scores' },
      { label: 'How to Play', kind: 'how-to-play' },
      { label: 'Settings', kind: 'settings' },
      { label: 'Credits', kind: 'credits' },
    ];
    for (const item of subMenus) {
      const btn = el('button', 'menu-btn', nav);
      btn.type = 'button';
      btn.textContent = item.label;
      btn.addEventListener('click', () => {
        this.deps.onButtonClick();
        this.deps.modals.open(item.kind);
      });
    }

    const feedbackLink = el('a', 'menu-btn', nav);
    feedbackLink.href = FEEDBACK_FORM_URL;
    feedbackLink.target = '_blank';
    feedbackLink.rel = 'noopener noreferrer';
    feedbackLink.textContent = 'Send Feedback ↗';
    feedbackLink.setAttribute('aria-label', 'Send Feedback (opens in a new tab)');
    feedbackLink.addEventListener('click', () => this.deps.onButtonClick());

    const hint = el('div', 'menu-footer-hint', card);
    hint.textContent = 'WASD / Arrows to move · E to interact · Esc for menu';

    window.addEventListener('keydown', (e) => {
      if (!this._open || this.deps.modals.isOpen) return;
      if (e.code === 'Escape') {
        e.preventDefault();
        e.stopImmediatePropagation();
        if (this.isResume) {
          this.deps.onButtonClick();
          this.deps.onEnterBarangay();
        }
        return;
      }
      if (e.code !== 'KeyM') {
        e.stopImmediatePropagation();
      }
    }, true);

    this.refreshStars();
  }

  get isOpen(): boolean {
    return this._open;
  }

  open(isResume = false): void {
    this.isResume = isResume;
    this._open = true;
    this.playBtn.textContent = isResume ? 'Resume Barangay' : 'Enter Barangay';
    this.refreshStars();
    this.root.classList.remove('hide');
    this.root.setAttribute('aria-hidden', 'false');
    this.playBtn.focus();
  }

  close(): void {
    this._open = false;
    this.root.classList.add('hide');
    this.root.setAttribute('aria-hidden', 'true');
  }

  refreshStars(): void {
    const { earned, max } = countTotalStars(this.deps.bests, GAME_CATALOG);
    this.starBadge.textContent = `★ ${earned} / ${max} Stars`;
    this.starBadge.setAttribute('aria-label', `${earned} of ${max} stars earned`);
  }
}
