// The saved appearance only controls the splash. No account or record data is used.
(() => {
  const html = document.documentElement;
  try {
    html.toggleAttribute('data-sf-dark', ['dark','black'].includes(localStorage.getItem('safwat.workspace.appearance')));
  } catch {}
  // If the SDK is unreachable, never reveal a workspace by timeout.
  setTimeout(() => {
    if (html.hasAttribute('data-sf-start')) html.dataset.sfStart = 'delayed';
  }, 25000);
})();

// The current history entry belongs to this tab. Keep navigation identifiers
// only, without adding a URL parameter, a history step or any record data.
(() => {
  let saved;
  try {
    if (performance.getEntriesByType('navigation')[0]?.type === 'reload') saved = history.state?.safwatView;
  } catch {}
  window.SafwatView = {
    take() {
      const view = saved;
      saved = undefined;
      return view;
    },
    save(view, leaveClient = false) {
      try {
        const state = {...history.state};
        if (view) state.safwatView = view;
        else delete state.safwatView;
        if (leaveClient && /^#r05(?:\/|$)/.test(location.hash)) {
          delete state.safwatR05;
          history.replaceState(state, '', location.pathname + location.search);
        } else history.replaceState(state, '');
      } catch { /* Navigation still works when history is unavailable. */ }
    }
  };
})();
