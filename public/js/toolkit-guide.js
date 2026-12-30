(function () {
  'use strict';
  const directory = {
    Recruitment: {
      pipeline: 'Track candidate stages, update recruitment details and edit in bulk.',
      visa: 'Check visa inventory, expiry dates and assignments.',
      operations: 'Review client delivery, overdue follow-ups and deadlines.',
      'client-status': 'Share client updates and export PDF or HTML reports.',
      phase3ClientNav: 'Manage clients, requisitions, agencies and interviews.',
      handover: 'Check arrival and work start dates for each deployment.'
    },
    Insights: {
      wsExecutive: 'Open PROJECT D for executive reports and recruitment trends.',
      wsClaire: 'Open CLAIRE for workspace assistance.'
    },
    Documents: {
      offer: 'Create offer letters from a template and candidate details.',
      nexus: 'PROJECT NEXUS — batch export official CRM PDF offer letters.',
      'offer-signing': 'Sign and stamp a batch of PDF offers.'
    },
    'File utilities': {
      extract: 'Collect selected file types from multiple folders.',
      sort: 'Move each file into a folder with the same name.',
      rename: 'Rename a batch of files together.',
      mkfolders: 'Create a folder for each name in a list.',
      list: 'Inventory the files and folders in a directory.',
      merge: 'Combine PDF files in each folder.',
      convert: 'Convert between Word and PDF formats.',
      'pdf-compress': 'Compress a PDF losslessly or set a target size in MB.',
      'pdf-resize': 'Resize pages to A4, Letter or custom dimensions.',
      'applicant-package': 'Split applicant ZIP files for email and verify reassembly.',
      delete: 'Review Word files before confirming deletion.'
    },
    Administration: {
      'data-quality': 'Review historical client labels and record links.',
      database: 'Manage imports, backups and data health.',
      wsAccounts: 'Review staff account requests.',
      wsHealth: 'Check data health and security settings.',
      wsBackups: 'Review workspace backups and recovery options.'
    }
  };
  const list = document.getElementById('guideTools'), search = document.getElementById('guideSearch');
  const groups = document.getElementById('guideGroups'), count = document.getElementById('guideCount');
  const panel = document.getElementById('panel-guide'), nav = document.querySelector('aside nav');
  if (!list || !search || !nav) return;
  const available = tab => tab && tab.isConnected && !tab.hidden && !tab.disabled &&
    tab.getAttribute('aria-disabled') !== 'true' && tab.getClientRects().length && getComputedStyle(tab).visibility !== 'hidden';
  let selected = 'All tools';
  let tiles = [];
  function filter() {
    const tokens = search.value.trim().toLowerCase().split(/\s+/).filter(Boolean);
    let matches = 0;
    for (const {button, group, keywords} of tiles) {
      button.hidden = (selected !== 'All tools' && selected !== group) || !tokens.every(token => keywords.includes(token));
      if (!button.hidden) matches++;
    }
    if (!groups) list.replaceChildren(...tiles.filter(tile => !tile.button.hidden).map(tile => tile.button));
    count.textContent = matches + (matches === 1 ? ' tool' : ' tools');
    if (groups) {
      for (const chip of groups.children) chip.setAttribute('aria-pressed', String(chip.textContent === selected));
      list.querySelector('.guide-empty').hidden = matches > 0;
    }
  }
  function span(name, text) {
    const node = document.createElement('span');
    node.className = 'guide-' + name;
    node.textContent = text;
    return node;
  }
  const entries = Object.entries(directory).flatMap(([group, entries]) =>
    Object.entries(entries).map(([key, description]) => ({group, key, description})));
  function render() {
    const visible = entries.map(entry => ({
      ...entry, tab: nav.querySelector('[data-tab="' + entry.key + '"],#' + entry.key)
    })).filter(entry => available(entry.tab));
    // Keep focus and animations stable through unrelated workspace class changes.
    if (list.children.length && tiles.length === visible.length && tiles.every((tile, i) => tile.tab === visible[i].tab)) return;
    const sections = new Set(['All tools']);
    const fragment = document.createDocumentFragment();
    tiles = [];
    for (const {group, key, description, tab} of visible) {
      sections.add(group);
      const code = tab.querySelector('.idx')?.textContent.trim() || '';
      const title = tab.textContent.trim().replace(code, '').trim();
      const button = document.createElement('button');
      button.type = 'button';
      button.className = 'guide-tile';
      button.dataset.group = group;
      if (groups) {
        const top = span('top', code || group);
        const icon = tab.querySelector('svg');
        if (icon) top.prepend(icon.cloneNode(true));
        button.append(top, span('title', title), span('description', description));
        fragment.append(button);
      } else {
        // The recovery shell retains its compact text directory.
        button.textContent = tab.textContent.trim();
        const detail = document.createElement('p');
        detail.textContent = description;
        const row = document.createElement('div');
        row.append(button, detail);
        fragment.append(row);
      }
      button.addEventListener('click', () => {
        if (!available(tab)) return render();
        tab.click();
        const heading = document.querySelector('#panel-' + key + '.active h2');
        if (heading) { heading.tabIndex = -1; heading.focus(); }
      });
      tiles.push({tab, button:groups ? button : button.parentElement, group, keywords:[code,title,description,group].join(' ').toLowerCase()});
    }
    if (!sections.has(selected)) selected = 'All tools';
    if (groups) {
      groups.replaceChildren(...Array.from(sections, name => {
        const chip = document.createElement('button');
        chip.type = 'button';
        chip.textContent = name;
        chip.addEventListener('click', () => { selected = name; filter(); });
        return chip;
      }));
      fragment.append(span('empty', 'No matching tools. Try a different search or category.'));
    }
    list.replaceChildren(fragment);
    filter();
  }
  search.addEventListener('input', filter);
  document.querySelector('[data-tab="guide"]').addEventListener('click', render);
  new MutationObserver(() => {
    if (panel.classList.contains('active') && document.body.classList.contains('ent-authenticated')) render();
  }).observe(nav, {subtree:true, attributes:true, attributeFilter:['hidden','disabled','aria-disabled','style']});
  new MutationObserver(() => {
    if (!document.body.classList.contains('ent-authenticated')) {
      list.replaceChildren();
      groups?.replaceChildren();
      count.textContent = search.value = '';
      selected = 'All tools';
      tiles = [];
    } else if (panel.classList.contains('active')) render();
  }).observe(document.body, { attributes: true, attributeFilter: ['class'] });
})();
