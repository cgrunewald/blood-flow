/** Which keys are down. A key code is a key (`Shift`), a code (`Space`), several joined by `+`, or a list of any of these. */
export type KeyCode = string | string[];

export const isMac = () => /mac/i.test(navigator.userAgent);
export const isTyping = (t: EventTarget | null) => !!(t as Element | null)?.closest?.('input,select,textarea,[contenteditable]:not([contenteditable="false"]),.nokey');
const MODIFIERS: Record<string, string> = { Shift: 'Shift', Control: 'Control', Alt: 'Alt', Meta: 'Meta' };

const combos = (code: KeyCode) => [code].flat().map((c) => (c.length > 1 ? c.split(/(?<!^)\+/) : [c]));

export class Keys {
  /** Code to key. */
  private down = new Map<string, string>();

  press(ev: KeyboardEvent) {
    this.drop(ev);
    this.down.set(ev.code || ev.key, ev.key);
  }
  release(ev: KeyboardEvent) {
    this.down.delete(ev.code || ev.key);
    // macOS sends no keyup for other keys while Meta is down.
    if (ev.key === 'Meta') this.down.clear();
  }
  clear() { this.down.clear(); }

  /** Forgets modifiers whose keyup went elsewhere. */
  drop(ev: MouseEvent | KeyboardEvent) {
    for (const [code, key] of this.down) if (MODIFIERS[key] && !ev.getModifierState(key)) this.down.delete(code);
  }

  /** Whether exactly these keys are down. */
  match(code: KeyCode | null | undefined): boolean {
    if (code == null || !this.down.size) return false;
    const has = (k: string) => this.down.has(k) || [...this.down.values()].includes(k);
    return combos(code).some((keys) => keys.length === this.down.size && keys.every(has));
  }

  /** The same for a key held while the pointer is used, which the pointer's event may know better. */
  held(code: KeyCode | null | undefined, ev?: MouseEvent | KeyboardEvent): boolean {
    if (code == null) return false;
    const has = (k: string) => (MODIFIERS[k] && ev ? ev.getModifierState(k) : false) || this.down.has(k) || [...this.down.values()].includes(k);
    return combos(code).some((keys) => keys.every(has));
  }
}
