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
