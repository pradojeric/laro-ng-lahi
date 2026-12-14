import type { GameResult } from '../core/types';
import type { Best } from '../core/best-scores';
import { starLine } from './stars';

/** A clickable option under the prompt, e.g. a role button. */
export interface PromptChoice {
  label: string;
  onPick: () => void;
}

export interface BestInfo {
  /** Best before this result was recorded. */
  previous: Best | null;
  isNewBest: boolean;
}

function el(tag: string, className: string, parent: HTMLElement): HTMLElement {
  const e = document.createElement(tag);
  e.className = className;
  parent.appendChild(e);
  return e;
}

/** Re-adds a CSS animation class so the animation plays again from the start. */
function restartAnimation(e: HTMLElement, className: string): void {
  e.classList.remove(className);
  void e.offsetWidth; // force reflow
  e.classList.add(className);
}

/** HTML overlay: status panel, banner, toast, interaction prompt, help line and result card. */
export class Hud {
  private readonly root: HTMLElement;
  private readonly status: HTMLElement;
  private readonly banner: HTMLElement;
  private readonly toastEl: HTMLElement;
  private readonly prompt: HTMLElement;
  private readonly help: HTMLElement;
  private readonly result: HTMLElement;
  private readonly countdownEl: HTMLElement;
  private readonly flashEl: HTMLElement;
  private readonly menuButton: HTMLButtonElement;
  private readonly muteButton: HTMLButtonElement;
  private readonly staminaEl: HTMLElement;
  private readonly staminaFill: HTMLElement;
  private onMenuClick: (() => void) | null = null;
  private onMuteClick: (() => void) | null = null;
  private onMuteChange: ((muted: boolean) => void) | null = null;
  private readonly resultTitle: HTMLElement;
  private readonly resultStars: HTMLElement;
  private readonly resultBest: HTMLElement;
  private readonly resultLines: HTMLElement;
  private onClose: (() => void) | null = null;
  private toastTimer = 0;
  private statusKey: string | null = null;
  private promptKey: string | null = null;
  private promptChoices: PromptChoice[] = [];

  constructor(root: HTMLElement) {
    this.root = root;
    this.status = el('div', 'hud-status', root);
    this.banner = el('div', 'hud-banner', root);
    this.toastEl = el('div', 'hud-toast', root);
    this.prompt = el('div', 'hud-prompt', root);
    this.help = el('div', 'hud-help', root);
    this.countdownEl = el('div', 'hud-countdown', root);
    this.flashEl = el('div', 'hud-flash', root);
    this.staminaEl = el('div', 'hud-stamina', root);
    el('span', 'hud-stamina-label', this.staminaEl).textContent = 'Sprint';
    this.staminaFill = el('div', 'hud-stamina-fill', el('div', 'hud-stamina-track', this.staminaEl));
    const topActions = el('div', 'hud-top-actions', root);
    this.menuButton = el('button', 'hud-menu-btn', topActions) as HTMLButtonElement;
    this.menuButton.type = 'button';
    this.menuButton.textContent = 'Menu';
    this.menuButton.setAttribute('aria-label', 'Open menu (Esc)');
    this.menuButton.title = 'Menu (Esc)';
    this.menuButton.addEventListener('click', () => this.onMenuClick?.());
    this.muteButton = el('button', 'hud-mute', topActions) as HTMLButtonElement;
    this.muteButton.type = 'button';
    this.muteButton.addEventListener('click', () => this.onMuteClick?.());
    this.result = el('div', 'hud-result', root);
    const card = el('div', 'hud-result-card', this.result);
    this.resultTitle = el('h2', '', card);
    this.resultStars = el('div', 'hud-result-stars', card);
    this.resultLines = el('div', 'hud-result-lines', card);
    this.resultBest = el('div', 'hud-result-best', card);
    const button = el('button', 'hud-button', card);
    button.textContent = 'Back to the barangay (E)';
    button.addEventListener('click', () => this.closeResult());
    this.reset();
  }

  get resultOpen(): boolean {
    return this.onClose !== null;
  }

  reset(): void {
    this.setStatus('', []);
    this.setBanner(null);
    this.setPrompt(null);
    this.setHelp('');
    this.setCountdown(null);
    this.setStamina(null);
    this.status.classList.remove('urgent');
    this.toastEl.classList.remove('show');
    this.result.classList.remove('show');
  }

  /** urgent: tints the panel red, e.g. when time is almost up. */
  setStatus(title: string, lines: string[], urgent = false): void {
    this.status.classList.toggle('urgent', urgent);
    // Called every frame by scenes; only touch the DOM when the text changes.
    const key = [title, ...lines].join('\n');
    if (key === this.statusKey) return;
    this.statusKey = key;
    this.status.replaceChildren();
    if (!title) {
      this.status.style.display = 'none';
      return;
    }
    this.status.style.display = '';
    el('strong', '', this.status).textContent = title;
    for (const line of lines) el('div', '', this.status).textContent = line;
  }

  /** Pops the status panel, e.g. when the score goes up. */
  bump(): void {
    restartAnimation(this.status, 'bump');
  }

  /** Full-screen edge flash: red when hurt, gold for a win or a point. */
  flash(kind: 'danger' | 'gold'): void {
    this.flashEl.classList.remove('danger', 'gold');
    restartAnimation(this.flashEl, kind);
  }

  /** Sprint stamina bar, 0..1; null hides it. exhausted greys it out until sprint recovers. */
  setStamina(value: number | null, exhausted = false): void {
    this.staminaEl.classList.toggle('show', value !== null);
    if (value === null) return;
    this.staminaFill.style.transform = `scaleX(${Math.max(0, Math.min(1, value)).toFixed(3)})`;
    this.staminaEl.classList.toggle('exhausted', exhausted);
  }

  setCountdown(text: string | null): void {
    if (this.countdownEl.textContent === (text ?? '')) return;
    this.countdownEl.textContent = text ?? '';
    if (text) restartAnimation(this.countdownEl, 'show');
    else this.countdownEl.classList.remove('show');
  }

  setMuted(muted: boolean, onClick?: () => void): void {
    if (onClick) this.onMuteClick = onClick;
    this.muteButton.textContent = muted ? '🔇' : '🔊';
    this.muteButton.setAttribute('aria-label', muted ? 'Unmute sound (M)' : 'Mute sound (M)');
    this.muteButton.title = muted ? 'Unmute (M)' : 'Mute (M)';
    this.onMuteChange?.(muted);
  }

  setOnMuteChange(fn: (muted: boolean) => void): void {
    this.onMuteChange = fn;
  }

  setMenuButton(label: 'Menu' | 'Pause', onClick?: () => void): void {
    if (onClick) this.onMenuClick = onClick;
    this.menuButton.textContent = label;
    this.menuButton.setAttribute('aria-label', label === 'Pause' ? 'Pause game (Esc)' : 'Open menu (Esc)');
    this.menuButton.title = `${label} (Esc)`;
  }

  setMenuActive(active: boolean): void {
    this.root.classList.toggle('menu-active', active);
  }

  setBanner(text: string | null): void {
    this.banner.textContent = text ?? '';
    this.banner.classList.toggle('show', text !== null);
  }

  /** Called every frame by scenes; the DOM is only rebuilt when the text or button labels change. */
  setPrompt(text: string | null, choices: PromptChoice[] = []): void {
    this.promptChoices = choices;
    this.prompt.classList.toggle('show', text !== null);
    const key = text === null ? null : [text, ...choices.map((c) => c.label)].join('\n');
    if (key === this.promptKey) return;
    this.promptKey = key;
    this.prompt.replaceChildren();
    if (text === null) return;
    el('div', '', this.prompt).textContent = text;
    if (choices.length === 0) return;
    const row = el('div', 'hud-prompt-choices', this.prompt);
    choices.forEach((c, i) => {
      const b = el('button', 'hud-button hud-choice', row) as HTMLButtonElement;
      b.textContent = c.label;
      b.addEventListener('click', () => this.promptChoices[i]?.onPick());
    });
  }

  setHelp(text: string): void {
    this.help.textContent = text;
  }

  toast(text: string): void {
    this.toastEl.textContent = text;
    this.toastEl.classList.add('show');
    window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => this.toastEl.classList.remove('show'), 1300);
  }

  showResult(result: GameResult, best: BestInfo, onClose: () => void): void {
    this.resultTitle.textContent = result.headline;
    this.resultTitle.className = result.won ? 'won' : 'lost';
    this.resultStars.textContent = starLine(result.stars);
    this.resultStars.setAttribute('aria-label', `${result.stars} of 3 stars`);
    this.resultLines.replaceChildren();
    for (const line of result.lines) el('p', '', this.resultLines).textContent = line;
    if (best.isNewBest) {
      this.resultBest.textContent = best.previous ? `New best! (was ${best.previous.score})` : 'New best!';
      this.resultBest.className = 'hud-result-best new';
    } else {
      this.resultBest.textContent = `Best: ${best.previous?.score ?? 0} ${starLine(best.previous?.stars ?? 0)}`;
      this.resultBest.className = 'hud-result-best';
    }
    this.result.classList.add('show');
    this.onClose = onClose;
  }

  closeResult(): void {
    const cb = this.onClose;
    if (!cb) return;
    this.onClose = null;
    this.result.classList.remove('show');
    cb();
  }
}
