// Carries settings saved under the old name over to Kydoo. Must be imported before anything reads them.
for (const store of [localStorage, sessionStorage]) {
  for (const key of Object.keys(store).filter((k) => k.startsWith('gfc.'))) {
    const next = `kydoo.${key.slice(4)}`;
    if (store.getItem(next) === null) store.setItem(next, store.getItem(key));
    store.removeItem(key);
  }
}
