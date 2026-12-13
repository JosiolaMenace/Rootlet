// Tests run with the French interface (the source language of the strings).
const store = new Map<string, string>([['rootlet.lang', 'fr']]);
if (typeof (globalThis as any).localStorage === 'undefined' || !(globalThis as any).localStorage?.getItem) {
  (globalThis as any).localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); },
    clear: () => store.clear(),
  };
} else {
  (globalThis as any).localStorage.setItem('rootlet.lang', 'fr');
}
