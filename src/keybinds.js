// Rebindable action map shared by the input layer and the pause menu.
export const keybindActions = [
  { key: 'forward', label: '前进', code: 'KeyW' },
  { key: 'back', label: '后退', code: 'KeyS' },
  { key: 'left', label: '左移', code: 'KeyA' },
  { key: 'right', label: '右移', code: 'KeyD' },
  { key: 'walk', label: '慢走', code: 'ShiftRight' },
  { key: 'sprint', label: '冲刺', code: 'ShiftLeft' },
  { key: 'crouch', label: '蹲下', code: 'KeyC' },
  { key: 'jump', label: '跳跃', code: 'Space' },
  { key: 'reload', label: '换弹', code: 'KeyR' },
  { key: 'interact', label: '互动', code: 'KeyE' },
  { key: 'drop', label: '捡枪 / 扔枪', code: 'KeyG' },
  { key: 'throwable', label: '投掷物', code: 'KeyQ' },
  { key: 'cycleThrowable', label: '切换投掷物', code: 'Digit4' },
  { key: 'primary', label: '主武器', code: 'Digit1' },
  { key: 'secondary', label: '副武器', code: 'Digit2' },
  { key: 'melee', label: '近战', code: 'Digit3' },
];

const storageKey = 'range60.keybinds.v1';
const reserved = new Set(['Escape', 'F3', 'F4', 'Tab']);

export const keybindDefaults = Object.freeze(
  Object.fromEntries(keybindActions.map(action => [action.key, action.code])),
);

export function readKeybinds() {
  let stored = {};
  try { stored = JSON.parse(localStorage.getItem(storageKey)) ?? {}; } catch { /* defaults */ }
  const binds = { ...keybindDefaults };
  for (const action of keybindActions) {
    const code = stored[action.key];
    if (typeof code === 'string' && code && !reserved.has(code)) binds[action.key] = code;
  }
  return binds;
}

export function saveKeybinds(binds) {
  try { localStorage.setItem(storageKey, JSON.stringify(binds)); } catch { /* session only */ }
}

export function keyLabel(code) {
  if (!code) return '—';
  if (code.startsWith('Key')) return code.slice(3);
  if (code.startsWith('Digit')) return code.slice(5);
  if (code.startsWith('Numpad')) return '小键盘 ' + code.slice(6);
  const labels = {
    Space: '空格', ShiftLeft: '左 Shift', ShiftRight: '右 Shift',
    ControlLeft: '左 Ctrl', ControlRight: '右 Ctrl', AltLeft: '左 Alt', AltRight: '右 Alt',
    ArrowUp: '↑', ArrowDown: '↓', ArrowLeft: '←', ArrowRight: '→',
    Backquote: '~', Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']',
    Semicolon: ';', Quote: "'", Comma: ',', Period: '.', Slash: '/', Backslash: '\\',
  };
  return labels[code] ?? code;
}

export function assignKeybind(binds, action, code) {
  if (!code || reserved.has(code)) return false;
  // One physical key belongs to one action; clear duplicates first.
  for (const key of Object.keys(binds)) if (binds[key] === code) binds[key] = '';
  binds[action] = code;
  return true;
}
