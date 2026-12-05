// Every word the game itself says is in copy.json. {name} and the like are filled in here.
let copy = {};
export const loadCopy = async () => { copy = await (await fetch('./copy.json')).json(); };
export const t = (key, vars = {}) => (copy[key] ?? '').replace(/\{(\w+)\}/g, (m, k) => vars[k] ?? m);
