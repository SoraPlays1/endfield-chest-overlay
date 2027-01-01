// The keys of the overlay: what each does, the default, and how a pressed key is written down. Used by the app and by its window.
const ACTIONS = {
  found: ['Mark the nearest one as found', 'Alt+.'],
  undo: ['Undo the last mark', 'Alt+,'],
  skip: ['Skip this one, or a teleport point you do not have', 'Alt+/'],
  route: ['Turn the chest route on or off', 'Alt+\\'],
  solve: ['Show the puzzle solution, then its next step', 'Alt+]'],
  back: ['Go one step back, or close the solution', 'Alt+['],
  map: ['Open or close the full map', "Alt+'"],
  show: ['Hide or show the panel', 'Alt+;'],
  closer: ['Zoom the map in', 'Alt+='],
  wider: ['Zoom the map out', 'Alt+-'],
  up: ['Move the panel up', 'Alt+Up'], down: ['Move the panel down', 'Alt+Down'], left: ['Move the panel left', 'Alt+Left'], right: ['Move the panel right', 'Alt+Right'],
};
// The player's own keys, with the default for an action that is new in this version, or a free key if that one is taken.
const complete = own => { const keys = { ...own }; for (const [name, a] of Object.entries(ACTIONS)) keys[name] ??= [a[1], 'Alt+P', 'Alt+N', 'Alt+O', 'Alt+I'].find(k => !Object.values(keys).includes(k)) || a[1]; return keys; };
const defaults = () => Object.fromEntries(Object.entries(ACTIONS).map(([name, a]) => [name, a[1]]));
const GAME = new Set('W A S D Q E F R T Y G J H V M K B C 1 2 3 4 F1 F4 F5 F7 F8 F9 F10 Tab Space'.split(' ')); // seen on the game's own screen
const NAMED = { Minus: '-', Equal: '=', BracketLeft: '[', BracketRight: ']', Semicolon: ';', Quote: "'", Backquote: '`', Backslash: '\\', Comma: ',', Period: '.', Slash: '/', ArrowUp: 'Up', ArrowDown: 'Down', ArrowLeft: 'Left', ArrowRight: 'Right', Enter: 'Return', Space: 'Space', Tab: 'Tab', Backspace: 'Backspace', Insert: 'Insert', Delete: 'Delete', Home: 'Home', End: 'End', PageUp: 'PageUp', PageDown: 'PageDown', NumpadAdd: 'numadd', NumpadSubtract: 'numsub', NumpadMultiply: 'nummult', NumpadDivide: 'numdiv', NumpadDecimal: 'numdec' };
// A key press in the window -> "Alt+X". Null while only Alt, Ctrl or Shift is down; false when the key cannot be used.
function fromPress(e) {
  if (['Alt', 'AltGraph', 'Control', 'Shift', 'Meta'].includes(e.key)) return null;
  const key = e.keyCode >= 65 && e.keyCode <= 90 || e.keyCode >= 48 && e.keyCode <= 57 ? String.fromCharCode(e.keyCode) : /^F([1-9]|1\d|2[0-4])$/.test(e.code) ? e.code : /^Numpad\d$/.test(e.code) ? 'num' + e.code.slice(6) : NAMED[e.code];
  if (!key || e.metaKey) return false;
  return (e.ctrlKey ? 'Control+' : '') + (e.altKey ? 'Alt+' : '') + (e.shiftKey ? 'Shift+' : '') + key;
}
const base = k => k.replace(/^((Control|Alt|Shift)\+)*/, '');
const SHOWN = { Up: '↑', Down: '↓', Left: '←', Right: '→', Return: 'Enter', PageUp: 'Page Up', PageDown: 'Page Down', numadd: 'Num +', numsub: 'Num -', nummult: 'Num *', numdiv: 'Num /', numdec: 'Num .' };
const label = k => { const b = base(k); return k.slice(0, k.length - b.length).replace('Control', 'Ctrl') + (SHOWN[b] || b.replace(/^num(\d)$/, 'Num $1')); };
const gameUses = k => GAME.has(base(k));
// Give an action a key. If another action has it, the two trade places, so nothing is ever left without a key.
function assign(keys, action, key) { const next = { ...keys }, other = Object.keys(next).find(a => a !== action && next[a] === key); if (other) next[other] = next[action]; next[action] = key; return next; }
if (typeof module !== 'undefined') module.exports = { ACTIONS, defaults, complete, label, gameUses, assign, base, fromPress };
