/* ==========================================================================
   Kosha — app logic
   ========================================================================== */
'use strict';

const CATEGORY_ORDER = ['notes','slides','question-bank','assignment','youtube','simulation','other'];
const CATEGORIES = {
  'notes':          { label:'Notes (PDF)',      icon:'📄', cls:'cat-notes',          accept:'.pdf,.txt,.md' },
  'slides':         { label:'Slides (PPT)',      icon:'🖥️', cls:'cat-slides',         accept:'.ppt,.pptx,.pdf' },
  'question-bank':  { label:'Question Bank',     icon:'❓', cls:'cat-question-bank',  accept:'.pdf,.doc,.docx' },
  'assignment':     { label:'Assignment',        icon:'📝', cls:'cat-assignment',     accept:'.pdf,.doc,.docx' },
  'youtube':        { label:'YouTube Link',      icon:'▶️', cls:'cat-youtube',        accept:'' },
  'simulation':     { label:'Simulation Link',   icon:'🧪', cls:'cat-simulation',     accept:'' },
  'other':          { label:'Other',             icon:'📎', cls:'cat-other',          accept:'' },
};
const LINK_ONLY = new Set(['youtube','simulation']);

const SUBJECT_COLORS = [
  { key:'amber',  hex:'#E8C468' },
  { key:'blue',   hex:'#7FA8C9' },
  { key:'pink',   hex:'#D98A8A' },
  { key:'sage',   hex:'#8FBF9F' },
  { key:'violet', hex:'#B39DDB' },
];

const state = {
  subjects: [],
  expanded: new Set(),
  activeSubjectId: null,
  activeUnitId: null,
};

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------
function $(sel, root){ return (root||document).querySelector(sel); }
function $all(sel, root){ return Array.from((root||document).querySelectorAll(sel)); }
function h(html){
  const t = document.createElement('template');
  t.innerHTML = html.trim();
  // Single root element -> return it directly (so callers can query/mutate it).
  // Multiple top-level nodes -> return the DocumentFragment so appendChild still works.
  const kids = Array.from(t.content.childNodes).filter(n => !(n.nodeType === 3 && !n.textContent.trim()));
  return kids.length === 1 && kids[0].nodeType === 1 ? kids[0] : t.content;
}
function escapeHtml(s){
  return String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
}
function fmtBytes(n){
  if (!n) return '0 KB';
  const u = ['B','KB','MB','GB']; let i=0;
  while (n >= 1024 && i < u.length-1){ n/=1024; i++; }
  return `${n.toFixed(i===0?0:1)} ${u[i]}`;
}
function fmtDate(ts){
  try{ return new Date(ts).toLocaleDateString('en-IN', { day:'numeric', month:'short', year:'numeric' }); }
  catch(e){ return ''; }
}
function extractYoutubeId(url){
  if (!url) return null;
  const m = url.match(/(?:youtu\.be\/|youtube\.com\/(?:watch\?v=|embed\/|shorts\/))([A-Za-z0-9_-]{6,})/);
  return m ? m[1] : null;
}
function colorHex(key){ const c = SUBJECT_COLORS.find(c=>c.key===key); return c ? c.hex : SUBJECT_COLORS[0].hex; }
function notify(msg, ms){
  let n = $('#notify-toast');
  if (!n){
    n = h(`<div id="notify-toast" class="toast"><span></span></div>`);
    document.body.appendChild(n);
  }
  $('span', n).textContent = msg;
  n.classList.remove('hidden');
  clearTimeout(n._t);
  n._t = setTimeout(() => n.classList.add('hidden'), ms || 2600);
}

// ---------------------------------------------------------------------------
// Init & routing
// ---------------------------------------------------------------------------
async function init(){
  if ('serviceWorker' in navigator){
    navigator.serviceWorker.register('sw.js').catch(()=>{});
  }
  await reloadSubjects();
  bindGlobalUI();
  route();
  window.addEventListener('hashchange', route);
  refreshStorageMeter();
  setupInstallPrompt();
}

async function reloadSubjects(){
  state.subjects = (await DB.all('subjects')).sort((a,b)=> (a.order||0)-(b.order||0));
  renderSidebar();
}

function route(){
  const hash = location.hash.replace(/^#\/?/, '');
  const parts = hash.split('/').filter(Boolean);
  closeMobileNav();

  if (parts[0] === 'subject' && parts[1]) return viewSubject(parts[1]);
  if (parts[0] === 'unit' && parts[1]) return viewUnit(parts[1]);
  if (parts[0] === 'quiz' && parts[1] && parts[2] === 'edit') return viewQuizEditor(parts[1]);
  if (parts[0] === 'settings') return viewSettings();
  if (parts[0] === 'search') return viewSearch(decodeURIComponent(parts[1]||''));
  return viewDashboard();
}

function navigate(hash){ location.hash = hash; }

// ---------------------------------------------------------------------------
// Global UI bindings (sidebar, search, mobile nav, install)
// ---------------------------------------------------------------------------
function bindGlobalUI(){
  $('#new-subject-btn').addEventListener('click', () => openSubjectModal());
  $('#nav-settings').addEventListener('click', () => navigate('#/settings'));

  const doSearch = (val) => { if (val.trim()) navigate('#/search/' + encodeURIComponent(val.trim())); };
  $('#global-search').addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch(e.target.value); });
  $('#mobile-search-input').addEventListener('keydown', (e) => { if (e.key === 'Enter') doSearch(e.target.value); });

  $('#menu-toggle').addEventListener('click', () => {
    $('#sidebar').classList.add('open'); $('#sidebar-scrim').classList.add('open');
  });
  $('#sidebar-scrim').addEventListener('click', closeMobileNav);
  $('#mobile-search-toggle').addEventListener('click', () => $('#mobile-search').classList.toggle('open'));
}
function closeMobileNav(){
  $('#sidebar').classList.remove('open'); $('#sidebar-scrim').classList.remove('open');
}

async function refreshStorageMeter(){
  const est = await DB.estimateUsage();
  const el = $('#storage-meter');
  if (est && est.quota){
    el.textContent = `${fmtBytes(est.usage)} used`;
  } else {
    el.textContent = '';
  }
}

function setupInstallPrompt(){
  let deferred = null;
  window.addEventListener('beforeinstallprompt', (e) => {
    e.preventDefault(); deferred = e;
    if (!localStorage.getItem('kosha-install-dismissed')) $('#install-toast').classList.remove('hidden');
  });
  $('#install-btn').addEventListener('click', async () => {
    $('#install-toast').classList.add('hidden');
    if (deferred){ deferred.prompt(); await deferred.userChoice; deferred = null; }
  });
  $('#install-dismiss').addEventListener('click', () => {
    $('#install-toast').classList.add('hidden');
    localStorage.setItem('kosha-install-dismissed', '1');
  });
}

// ---------------------------------------------------------------------------
// Sidebar
// ---------------------------------------------------------------------------
function renderSidebar(){
  const nav = $('#subject-nav');
  nav.innerHTML = '';
  if (!state.subjects.length){
    nav.appendChild(h(`<div class="subject-nav-empty">No subjects yet. Add your first B.Sc. paper to start building its unit-wise repository.</div>`));
    return;
  }
  state.subjects.forEach((subj) => {
    const open = state.expanded.has(subj.id);
    const item = h(`
      <div class="subject-item ${open?'open':''}" data-id="${subj.id}">
        <div class="subject-item-head ${state.activeSubjectId===subj.id?'active':''}">
          <span class="subject-dot" style="background:${colorHex(subj.color)}"></span>
          <span class="subject-item-name">${escapeHtml(subj.name)}</span>
          <span class="subject-item-caret">▶</span>
        </div>
        <div class="unit-sublist"></div>
      </div>
    `);
    const headEl = $('.subject-item-head', item);
    headEl.addEventListener('click', (e) => {
      state.expanded.has(subj.id) ? state.expanded.delete(subj.id) : state.expanded.add(subj.id);
      navigate('#/subject/' + subj.id);
      renderSidebar();
    });
    const sublist = $('.unit-sublist', item);
    DB.byIndex('units', 'subjectId', subj.id).then((units) => {
      units.sort((a,b)=>(a.order||0)-(b.order||0));
      units.forEach((u) => {
        const uEl = h(`<div class="unit-sublist-item ${state.activeUnitId===u.id?'active':''}">${escapeHtml(u.title)}</div>`);
        uEl.addEventListener('click', (e) => { e.stopPropagation(); navigate('#/unit/' + u.id); });
        sublist.appendChild(uEl);
      });
      const addEl = h(`<div class="unit-sublist-add">+ Add unit</div>`);
      addEl.addEventListener('click', (e) => { e.stopPropagation(); openUnitModal(subj.id); });
      sublist.appendChild(addEl);
    });
    nav.appendChild(item);
  });
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------
async function viewDashboard(){
  state.activeSubjectId = null; state.activeUnitId = null; renderSidebar();
  const main = $('#main-view');
  $('#mobile-title').textContent = 'Kosha';

  const allUnits = await DB.all('units');
  const allResources = await DB.all('resources');
  const allQuizzes = await DB.all('quizzes');

  main.innerHTML = '';
  main.appendChild(h(`
    <div class="page-head">
      <div>
        <h1 class="page-title">Your Subjects</h1>
        <div class="page-sub">${state.subjects.length} subject${state.subjects.length===1?'':'s'} · ${allUnits.length} units · ${allResources.length} resources · ${allQuizzes.length} quizzes</div>
      </div>
      <div class="page-actions">
        <button class="btn-amber" id="dash-new-subject">+ New Subject</button>
      </div>
    </div>
  `));
  $('#dash-new-subject').addEventListener('click', () => openSubjectModal());

  if (!state.subjects.length){
    main.appendChild(h(`
      <div class="empty-state">
        <div class="empty-state-title">The board is empty</div>
        <p>Create a subject for each B.Sc. paper you teach — e.g. "Thermodynamics" or "Electromagnetism" — then build it out unit by unit with notes, slides, question banks, assignments, links and quizzes.</p>
        <button class="btn-amber" id="empty-new-subject">+ Add your first subject</button>
      </div>
    `));
    $('#empty-new-subject').addEventListener('click', () => openSubjectModal());
    return;
  }

  const grid = h(`<div class="card-grid" id="subject-grid"></div>`);
  main.appendChild(grid);

  for (const subj of state.subjects){
    const units = allUnits.filter(u => u.subjectId === subj.id);
    const card = h(`
      <div class="pin-card subject-card c-${subj.color}">
        <div class="pin-card-eyebrow">${escapeHtml(subj.semester || 'Subject')}</div>
        <h3 class="subject-card-name">${escapeHtml(subj.name)}</h3>
        <div class="subject-card-code">${escapeHtml(subj.code || '')}</div>
        <div class="pin-card-meta">
          <span class="pin-card-count">${units.length} unit${units.length===1?'':'s'}</span>
          <span>Open →</span>
        </div>
      </div>
    `);
    card.addEventListener('click', () => navigate('#/subject/' + subj.id));
    grid.appendChild(card);
  }
}

// ---------------------------------------------------------------------------
// Subject page (unit list)
// ---------------------------------------------------------------------------
async function viewSubject(subjectId){
  const subj = await DB.get('subjects', subjectId);
  if (!subj) return navigate('#/');
  state.activeSubjectId = subjectId; state.activeUnitId = null;
  state.expanded.add(subjectId);
  renderSidebar();

  const units = (await DB.byIndex('units', 'subjectId', subjectId)).sort((a,b)=>(a.order||0)-(b.order||0));
  const main = $('#main-view');
  $('#mobile-title').textContent = subj.name;
  main.innerHTML = '';
  main.appendChild(h(`
    <div class="crumb"><a href="#/">Kosha</a> / ${escapeHtml(subj.name)}</div>
    <div class="page-head">
      <div>
        <h1 class="page-title">${escapeHtml(subj.name)}</h1>
        <div class="page-sub">${escapeHtml(subj.semester||'')}${subj.code ? ' · ' + escapeHtml(subj.code) : ''}</div>
      </div>
      <div class="page-actions">
        <button class="btn-outline" id="edit-subject">Edit Subject</button>
        <button class="btn-danger" id="del-subject">Delete</button>
        <button class="btn-amber" id="new-unit">+ New Unit</button>
      </div>
    </div>
  `));
  $('#edit-subject').addEventListener('click', () => openSubjectModal(subj));
  $('#del-subject').addEventListener('click', () => confirmDialog(
    `Delete "${subj.name}"?`,
    `This removes all its units, resources and quizzes permanently. This cannot be undone.`,
    async () => { await DB.deleteSubjectCascade(subjectId); await reloadSubjects(); navigate('#/'); notify('Subject deleted'); }
  ));
  $('#new-unit').addEventListener('click', () => openUnitModal(subjectId));

  if (!units.length){
    main.appendChild(h(`
      <div class="empty-state">
        <div class="empty-state-title">No units yet</div>
        <p>Break this subject into teaching units or chapters — the way you'd plan your syllabus — then add notes, slides, question banks, assignments, links and quizzes to each one.</p>
        <button class="btn-amber" id="empty-new-unit">+ Add first unit</button>
      </div>
    `));
    $('#empty-new-unit').addEventListener('click', () => openUnitModal(subjectId));
    return;
  }

  const grid = h(`<div class="card-grid"></div>`);
  main.appendChild(grid);
  for (const u of units){
    const resources = await DB.byIndex('resources', 'unitId', u.id);
    const quizzes = await DB.byIndex('quizzes', 'unitId', u.id);
    const card = h(`
      <div class="pin-card c-${subj.color}">
        <div class="pin-card-eyebrow">Unit</div>
        <h3 class="pin-card-title">${escapeHtml(u.title)}</h3>
        <div class="pin-card-desc">${resources.length} resource${resources.length===1?'':'s'}${quizzes.length ? ' · ' + quizzes.length + ' quiz' + (quizzes.length===1?'':'zes') : ''}</div>
        <div class="pin-card-meta"><span></span><span>Open →</span></div>
      </div>
    `);
    card.addEventListener('click', () => navigate('#/unit/' + u.id));
    grid.appendChild(card);
  }
}

// ---------------------------------------------------------------------------
// Unit page (resources grouped by category + quizzes)
// ---------------------------------------------------------------------------
async function viewUnit(unitId){
  const unit = await DB.get('units', unitId);
  if (!unit) return navigate('#/');
  const subj = await DB.get('subjects', unit.subjectId);
  state.activeSubjectId = unit.subjectId; state.activeUnitId = unitId;
  state.expanded.add(unit.subjectId);
  renderSidebar();

  const resources = await DB.byIndex('resources', 'unitId', unitId);
  const quizzes = await DB.byIndex('quizzes', 'unitId', unitId);
  const main = $('#main-view');
  $('#mobile-title').textContent = unit.title;
  main.innerHTML = '';
  main.appendChild(h(`
    <div class="crumb"><a href="#/">Kosha</a> / <a href="#/subject/${subj.id}">${escapeHtml(subj.name)}</a> / ${escapeHtml(unit.title)}</div>
    <div class="page-head">
      <div>
        <h1 class="page-title">${escapeHtml(unit.title)}</h1>
        <div class="page-sub">${resources.length} resources · ${quizzes.length} quizzes</div>
      </div>
      <div class="page-actions">
        <button class="btn-outline" id="edit-unit">Edit</button>
        <button class="btn-danger" id="del-unit">Delete</button>
        <button class="btn" id="present-unit">▶ Present This Unit</button>
      </div>
    </div>
  `));
  $('#edit-unit').addEventListener('click', () => openUnitModal(unit.subjectId, unit));
  $('#del-unit').addEventListener('click', () => confirmDialog(
    `Delete "${unit.title}"?`, `This removes all its resources and quizzes permanently.`,
    async () => { await DB.deleteUnitCascade(unitId); navigate('#/subject/' + unit.subjectId); notify('Unit deleted'); }
  ));
  $('#present-unit').addEventListener('click', () => openPresent(unitId));

  if (!resources.length && !quizzes.length){
    main.appendChild(h(`
      <div class="empty-state">
        <div class="empty-state-title">Nothing filed here yet</div>
        <p>Add PDF notes, slide decks, a question bank, an assignment, a YouTube video, a simulation link, or build a quiz — everything for this unit lives in one place, ready to present in class.</p>
      </div>
    `));
  }

  for (const cat of CATEGORY_ORDER){
    const items = resources.filter(r => r.category === cat);
    const meta = CATEGORIES[cat];
    const block = h(`
      <div class="section-block">
        <div class="section-head">
          <h3>${meta.icon} ${meta.label}</h3>
          <span class="count">${items.length}</span>
          <button class="btn-sm btn-outline section-add">+ Add</button>
        </div>
        <div class="card-grid section-grid"></div>
      </div>
    `);
    $('.section-add', block).addEventListener('click', () => openResourceModal(unitId, null, cat));
    const grid = $('.section-grid', block);
    if (!items.length){
      grid.appendChild(h(`<div class="pin-card-desc" style="grid-column:1/-1;color:var(--ink-dim);font-size:12.5px;">Nothing added yet.</div>`));
    }
    items.forEach((r) => grid.appendChild(renderResourceCard(r)));
    main.appendChild(block);
  }

  // Quizzes section
  const qBlock = h(`
    <div class="section-block">
      <div class="section-head">
        <h3>🧠 Quizzes</h3>
        <span class="count">${quizzes.length}</span>
        <button class="btn-sm btn-outline section-add">+ New Quiz</button>
      </div>
      <div class="card-grid section-grid"></div>
    </div>
  `);
  $('.section-add', qBlock).addEventListener('click', () => createQuiz(unitId));
  const qGrid = $('.section-grid', qBlock);
  if (!quizzes.length){
    qGrid.appendChild(h(`<div class="pin-card-desc" style="grid-column:1/-1;color:var(--ink-dim);font-size:12.5px;">No quizzes yet — build one to run live in class.</div>`));
  }
  quizzes.forEach((q) => {
    const card = h(`
      <div class="pin-card c-violet">
        <span class="category-tag cat-quiz">Quiz</span>
        <h3 class="pin-card-title" style="margin-top:8px;">${escapeHtml(q.title)}</h3>
        <div class="pin-card-desc">${(q.questions||[]).length} question${(q.questions||[]).length===1?'':'s'}</div>
        <div class="res-card-actions">
          <button class="btn-sm btn-outline qz-edit">Edit</button>
          <button class="btn-sm btn-amber qz-play">▶ Play</button>
        </div>
      </div>
    `);
    $('.qz-edit', card).addEventListener('click', (e) => { e.stopPropagation(); navigate('#/quiz/' + q.id + '/edit'); });
    $('.qz-play', card).addEventListener('click', (e) => { e.stopPropagation(); openQuizPlayStandalone(q); });
    qGrid.appendChild(card);
  });
  main.appendChild(qBlock);
}

function renderResourceCard(r){
  const meta = CATEGORIES[r.category];
  const srcLine = r.sourceType === 'file'
    ? `${escapeHtml(r.fileName||'file')} · ${fmtBytes(r.fileSize||0)}`
    : (r.url ? new URL(r.url, location.href).hostname.replace('www.','') : '');
  const card = h(`
    <div class="pin-card">
      <span class="category-tag ${meta.cls}">${meta.icon} ${meta.label}</span>
      <h3 class="pin-card-title" style="margin-top:8px;">${escapeHtml(r.title)}</h3>
      ${r.description ? `<div class="pin-card-desc">${escapeHtml(r.description)}</div>` : ''}
      <div class="pin-card-meta"><span>${srcLine}</span><span>${fmtDate(r.createdAt)}</span></div>
      <div class="res-card-actions">
        <button class="btn-sm btn-outline res-edit">Edit</button>
        <button class="btn-sm btn-amber res-open">Open</button>
      </div>
    </div>
  `);
  $('.res-open', card).addEventListener('click', (e) => { e.stopPropagation(); openResourceContent(r); });
  $('.res-edit', card).addEventListener('click', (e) => { e.stopPropagation(); openResourceModal(r.unitId, r); });
  card.addEventListener('click', () => openResourceContent(r));
  return card;
}

function openResourceContent(r){
  if (r.sourceType === 'file' && r.fileBlob){
    const url = URL.createObjectURL(r.fileBlob);
    window.open(url, '_blank');
  } else if (r.url){
    if (r.category === 'youtube'){
      const id = extractYoutubeId(r.url);
      if (id) return openVideoModal(id, r.title);
    }
    window.open(r.url, '_blank', 'noopener');
  } else {
    notify('No file or link attached to this resource yet.');
  }
}

function openVideoModal(videoId, title){
  const scrim = h(`
    <div class="modal-scrim" id="video-scrim">
      <div class="modal wide" style="padding:0;overflow:hidden;">
        <button class="modal-close" id="video-close" style="z-index:2;color:#fff;">✕</button>
        <div style="position:relative;padding-top:56.25%;background:#000;">
          <iframe src="https://www.youtube.com/embed/${videoId}?rel=0&autoplay=1" title="${escapeHtml(title)}"
            style="position:absolute;top:0;left:0;width:100%;height:100%;border:0;"
            allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture" allowfullscreen></iframe>
        </div>
      </div>
    </div>
  `);
  document.body.appendChild(scrim);
  $('#video-close', scrim).addEventListener('click', () => scrim.remove());
  scrim.addEventListener('click', (e) => { if (e.target === scrim) scrim.remove(); });
}

// ---------------------------------------------------------------------------
// Modals — Subject / Unit / Resource
// ---------------------------------------------------------------------------
function openModal(node){
  const scrim = h(`<div class="modal-scrim"></div>`);
  scrim.appendChild(node);
  scrim.addEventListener('click', (e) => { if (e.target === scrim) scrim.remove(); });
  document.body.appendChild(scrim);
  return scrim;
}
function closeModal(scrim){ if (scrim) scrim.remove(); }

function openSubjectModal(existing){
  const isEdit = !!existing;
  const modal = h(`
    <div class="modal">
      <button class="modal-close">✕</button>
      <h2>${isEdit ? 'Edit Subject' : 'New Subject'}</h2>
      <div class="field"><label>Subject name</label>
        <input type="text" id="f-name" placeholder="e.g. Thermodynamics" value="${isEdit?escapeHtml(existing.name):''}"></div>
      <div class="field-row">
        <div class="field"><label>Code (optional)</label>
          <input type="text" id="f-code" placeholder="e.g. PHY301" value="${isEdit?escapeHtml(existing.code||''):''}"></div>
        <div class="field"><label>Semester / class</label>
          <input type="text" id="f-sem" placeholder="e.g. III Sem B.Sc." value="${isEdit?escapeHtml(existing.semester||''):''}"></div>
      </div>
      <div class="field"><label>Colour tab</label>
        <div class="color-picker" id="f-color-picker">
          ${SUBJECT_COLORS.map(c => `<span class="color-swatch" data-key="${c.key}" style="background:${c.hex}"></span>`).join('')}
        </div>
      </div>
      <div class="modal-actions">
        ${isEdit ? '<button class="btn-danger" id="f-delete" style="margin-right:auto;">Delete</button>' : ''}
        <button class="btn-outline" id="f-cancel">Cancel</button>
        <button class="btn-amber" id="f-save">${isEdit?'Save':'Create Subject'}</button>
      </div>
    </div>
  `);
  let chosenColor = isEdit ? (existing.color || 'amber') : SUBJECT_COLORS[state.subjects.length % SUBJECT_COLORS.length].key;
  const paint = () => $all('.color-swatch', modal).forEach(sw => sw.classList.toggle('selected', sw.dataset.key === chosenColor));
  paint();
  $all('.color-swatch', modal).forEach(sw => sw.addEventListener('click', () => { chosenColor = sw.dataset.key; paint(); }));

  const scrim = openModal(modal);
  $('.modal-close', modal).addEventListener('click', () => closeModal(scrim));
  $('#f-cancel', modal).addEventListener('click', () => closeModal(scrim));
  if (isEdit) $('#f-delete', modal).addEventListener('click', () => {
    closeModal(scrim);
    confirmDialog(`Delete "${existing.name}"?`, 'This removes all its units, resources and quizzes.', async () => {
      await DB.deleteSubjectCascade(existing.id); await reloadSubjects(); navigate('#/'); notify('Subject deleted');
    });
  });
  $('#f-save', modal).addEventListener('click', async () => {
    const name = $('#f-name', modal).value.trim();
    if (!name) return notify('Please enter a subject name');
    const obj = isEdit ? existing : { id: DB.uid(), order: Date.now(), createdAt: Date.now() };
    obj.name = name;
    obj.code = $('#f-code', modal).value.trim();
    obj.semester = $('#f-sem', modal).value.trim();
    obj.color = chosenColor;
    await DB.put('subjects', obj);
    await reloadSubjects();
    closeModal(scrim);
    navigate('#/subject/' + obj.id);
    notify(isEdit ? 'Subject updated' : 'Subject created');
  });
}

function openUnitModal(subjectId, existing){
  const isEdit = !!existing;
  const modal = h(`
    <div class="modal">
      <button class="modal-close">✕</button>
      <h2>${isEdit ? 'Edit Unit' : 'New Unit'}</h2>
      <div class="field"><label>Unit / chapter title</label>
        <input type="text" id="f-title" placeholder="e.g. Unit 1 — Kinetic Theory of Gases" value="${isEdit?escapeHtml(existing.title):''}"></div>
      <div class="modal-actions">
        <button class="btn-outline" id="f-cancel">Cancel</button>
        <button class="btn-amber" id="f-save">${isEdit?'Save':'Create Unit'}</button>
      </div>
    </div>
  `);
  const scrim = openModal(modal);
  $('.modal-close', modal).addEventListener('click', () => closeModal(scrim));
  $('#f-cancel', modal).addEventListener('click', () => closeModal(scrim));
  $('#f-title', modal).focus();
  $('#f-save', modal).addEventListener('click', async () => {
    const title = $('#f-title', modal).value.trim();
    if (!title) return notify('Please enter a title');
    const obj = isEdit ? existing : { id: DB.uid(), subjectId, order: Date.now(), createdAt: Date.now() };
    obj.title = title;
    await DB.put('units', obj);
    closeModal(scrim);
    renderSidebar();
    navigate('#/unit/' + obj.id);
    notify(isEdit ? 'Unit updated' : 'Unit created');
  });
}

function openResourceModal(unitId, existing, presetCategory){
  const isEdit = !!existing;
  const category0 = isEdit ? existing.category : (presetCategory || 'notes');
  let sourceType = isEdit ? existing.sourceType : (LINK_ONLY.has(category0) ? 'link' : 'file');
  let pickedFile = null;

  const modal = h(`
    <div class="modal">
      <button class="modal-close">✕</button>
      <h2>${isEdit ? 'Edit Resource' : 'Add Resource'}</h2>
      <div class="field"><label>Category</label>
        <select id="f-cat">
          ${CATEGORY_ORDER.map(c => `<option value="${c}" ${c===category0?'selected':''}>${CATEGORIES[c].icon} ${CATEGORIES[c].label}</option>`).join('')}
        </select>
      </div>
      <div class="field"><label>Title</label>
        <input type="text" id="f-title" placeholder="e.g. Unit 1 Notes — Kinetic Theory" value="${isEdit?escapeHtml(existing.title):''}"></div>
      <div class="field"><label>Description (optional)</label>
        <textarea id="f-desc" placeholder="What's in this file / link?">${isEdit?escapeHtml(existing.description||''):''}</textarea></div>
      <div class="field">
        <label>Source</label>
        <div class="source-toggle">
          <button type="button" class="btn-outline" id="tog-file">Upload File</button>
          <button type="button" class="btn-outline" id="tog-link">Add Link</button>
        </div>
        <div id="file-area">
          <label class="file-drop" id="file-drop">
            <span id="file-drop-label">${isEdit && existing.sourceType==='file' ? `Current file: ${escapeHtml(existing.fileName||'file')} (${fmtBytes(existing.fileSize||0)}) — tap to replace` : 'Tap to choose a PDF / PPT / DOC file'}</span>
            <input type="file" id="f-file">
          </label>
        </div>
        <div id="link-area">
          <input type="url" id="f-url" placeholder="https://…" value="${isEdit && existing.url ? escapeHtml(existing.url) : ''}">
        </div>
      </div>
      <div class="modal-actions">
        ${isEdit ? '<button class="btn-danger" id="f-delete" style="margin-right:auto;">Delete</button>' : ''}
        <button class="btn-outline" id="f-cancel">Cancel</button>
        <button class="btn-amber" id="f-save">${isEdit?'Save':'Add Resource'}</button>
      </div>
    </div>
  `);

  function paintSource(){
    $('#tog-file', modal).classList.toggle('active', sourceType==='file');
    $('#tog-link', modal).classList.toggle('active', sourceType==='link');
    $('#file-area', modal).classList.toggle('hidden', sourceType!=='file');
    $('#link-area', modal).classList.toggle('hidden', sourceType!=='link');
  }
  paintSource();
  $('#tog-file', modal).addEventListener('click', () => { sourceType='file'; paintSource(); });
  $('#tog-link', modal).addEventListener('click', () => { sourceType='link'; paintSource(); });
  $('#f-cat', modal).addEventListener('change', (e) => {
    if (LINK_ONLY.has(e.target.value)) { sourceType = 'link'; paintSource(); }
  });
  $('#f-file', modal).addEventListener('change', (e) => {
    const file = e.target.files[0];
    if (file){
      pickedFile = file;
      $('#file-drop-label', modal).textContent = `${file.name} (${fmtBytes(file.size)})`;
      $('#file-drop', modal).classList.add('has-file');
    }
  });

  const scrim = openModal(modal);
  $('.modal-close', modal).addEventListener('click', () => closeModal(scrim));
  $('#f-cancel', modal).addEventListener('click', () => closeModal(scrim));
  if (isEdit) $('#f-delete', modal).addEventListener('click', () => {
    closeModal(scrim);
    confirmDialog(`Delete "${existing.title}"?`, 'This cannot be undone.', async () => {
      await DB.delete('resources', existing.id); viewUnit(unitId); notify('Resource deleted');
    });
  });
  $('#f-save', modal).addEventListener('click', async () => {
    const title = $('#f-title', modal).value.trim();
    if (!title) return notify('Please enter a title');
    const obj = isEdit ? existing : { id: DB.uid(), unitId, createdAt: Date.now() };
    obj.title = title;
    obj.category = $('#f-cat', modal).value;
    obj.description = $('#f-desc', modal).value.trim();
    obj.sourceType = sourceType;
    if (sourceType === 'link'){
      const url = $('#f-url', modal).value.trim();
      if (!url) return notify('Please add a link, or switch to Upload File');
      obj.url = url; obj.fileBlob = undefined; obj.fileName = undefined; obj.fileSize = undefined; obj.fileMime = undefined;
    } else {
      if (pickedFile){
        obj.fileBlob = pickedFile; obj.fileName = pickedFile.name; obj.fileSize = pickedFile.size; obj.fileMime = pickedFile.type;
        obj.url = undefined;
      } else if (!isEdit || !existing.fileBlob){
        return notify('Please choose a file to upload');
      }
    }
    await DB.put('resources', obj);
    closeModal(scrim);
    viewUnit(unitId);
    refreshStorageMeter();
    notify(isEdit ? 'Resource updated' : 'Resource added');
  });
}

// ---------------------------------------------------------------------------
// Confirm dialog
// ---------------------------------------------------------------------------
function confirmDialog(title, body, onConfirm){
  const modal = h(`
    <div class="modal">
      <h2>${escapeHtml(title)}</h2>
      <p style="font-size:13.5px;color:var(--ink-dim);line-height:1.5;margin:-8px 0 18px;">${escapeHtml(body)}</p>
      <div class="modal-actions">
        <button class="btn-outline" id="c-cancel">Cancel</button>
        <button class="btn-danger" id="c-ok" style="background:var(--danger);color:#fff;">Delete</button>
      </div>
    </div>
  `);
  const scrim = openModal(modal);
  $('#c-cancel', modal).addEventListener('click', () => closeModal(scrim));
  $('#c-ok', modal).addEventListener('click', () => { closeModal(scrim); onConfirm(); });
}

// ---------------------------------------------------------------------------
// Quiz builder (full page)
// ---------------------------------------------------------------------------
async function createQuiz(unitId){
  const q = { id: DB.uid(), unitId, title: 'Untitled Quiz', questions: [], createdAt: Date.now() };
  await DB.put('quizzes', q);
  navigate('#/quiz/' + q.id + '/edit');
}

async function viewQuizEditor(quizId){
  const quiz = await DB.get('quizzes', quizId);
  if (!quiz) return navigate('#/');
  const unit = await DB.get('units', quiz.unitId);
  const subj = await DB.get('subjects', unit.subjectId);
  state.activeSubjectId = unit.subjectId; state.activeUnitId = unit.id;
  state.expanded.add(unit.subjectId);
  renderSidebar();

  quiz.questions = quiz.questions || [];
  const main = $('#main-view');
  $('#mobile-title').textContent = quiz.title;
  main.innerHTML = '';
  main.appendChild(h(`
    <div class="crumb"><a href="#/">Kosha</a> / <a href="#/subject/${subj.id}">${escapeHtml(subj.name)}</a> / <a href="#/unit/${unit.id}">${escapeHtml(unit.title)}</a> / Quiz</div>
    <div class="page-head">
      <div>
        <div class="field" style="max-width:420px;"><input type="text" id="q-title" value="${escapeHtml(quiz.title)}" style="font-family:var(--font-display);font-size:26px;border:none;border-bottom:3px dashed var(--amber);padding:4px 2px;background:transparent;"></div>
      </div>
      <div class="page-actions">
        <button class="btn-danger" id="q-delete">Delete Quiz</button>
        <button class="btn" id="q-play">▶ Play</button>
        <button class="btn-amber" id="q-save">Save Quiz</button>
      </div>
    </div>
    <div id="q-list"></div>
    <button class="btn-outline" id="q-add">+ Add Question</button>
  `));

  const listEl = $('#q-list');
  function renderQuestions(){
    listEl.innerHTML = '';
    quiz.questions.forEach((q, idx) => {
      const item = h(`
        <div class="qb-item" data-idx="${idx}">
          <div class="field"><label>Question ${idx+1}</label>
            <textarea class="qb-text" placeholder="Type the question…">${escapeHtml(q.text||'')}</textarea></div>
          <label style="font-size:12.5px;font-weight:600;color:var(--ink-dim);">Options (mark the correct one)</label>
          ${[0,1,2,3].map(oi => `
            <div class="qb-opt-row">
              <input type="radio" name="correct-${idx}" class="qb-correct" value="${oi}" ${q.correctIndex===oi?'checked':''}>
              <input type="text" class="qb-opt" data-oi="${oi}" placeholder="Option ${oi+1}" value="${escapeHtml((q.options&&q.options[oi])||'')}">
            </div>
          `).join('')}
          <div class="field" style="margin-top:8px;"><label>Explanation shown after answering (optional)</label>
            <textarea class="qb-explain" placeholder="Why is this the correct answer?">${escapeHtml(q.explanation||'')}</textarea></div>
          <button class="qb-remove" type="button">Remove question</button>
        </div>
      `);
      $('.qb-remove', item).addEventListener('click', () => { quiz.questions.splice(idx,1); renderQuestions(); });
      listEl.appendChild(item);
    });
  }
  renderQuestions();

  $('#q-add').addEventListener('click', () => {
    quiz.questions.push({ id: DB.uid(), text:'', options:['','','',''], correctIndex:0, explanation:'' });
    renderQuestions();
  });

  async function collectAndSave(){
    quiz.title = $('#q-title').value.trim() || 'Untitled Quiz';
    $all('.qb-item', listEl).forEach((item) => {
      const idx = Number(item.dataset.idx);
      quiz.questions[idx].text = $('.qb-text', item).value.trim();
      quiz.questions[idx].options = $all('.qb-opt', item).map(i => i.value.trim());
      const checked = $('input[type=radio]:checked', item);
      quiz.questions[idx].correctIndex = checked ? Number(checked.value) : 0;
      quiz.questions[idx].explanation = $('.qb-explain', item).value.trim();
    });
    await DB.put('quizzes', quiz);
  }

  $('#q-save').addEventListener('click', async () => { await collectAndSave(); notify('Quiz saved'); viewUnit(unit.id); });
  $('#q-delete').addEventListener('click', () => confirmDialog(`Delete "${quiz.title}"?`, 'This cannot be undone.', async () => {
    await DB.delete('quizzes', quiz.id); navigate('#/unit/' + unit.id); notify('Quiz deleted');
  }));
  $('#q-play').addEventListener('click', async () => { await collectAndSave(); openQuizPlayStandalone(quiz); });
}

// ---------------------------------------------------------------------------
// Presentation mode
// ---------------------------------------------------------------------------
async function openPresent(unitId){
  const unit = await DB.get('units', unitId);
  const subj = await DB.get('subjects', unit.subjectId);
  const resources = await DB.byIndex('resources', 'unitId', unitId);
  const quizzes = await DB.byIndex('quizzes', 'unitId', unitId);

  const overlay = $('#present-overlay');
  overlay.innerHTML = '';
  overlay.classList.remove('hidden');
  overlay.appendChild(h(`
    <div class="present-top">
      <div>
        <div class="crumb">${escapeHtml(subj.name)}</div>
        <h1>${escapeHtml(unit.title)}</h1>
      </div>
      <button class="present-close" id="p-close">✕ Exit</button>
    </div>
    <div class="present-body" id="p-body"></div>
  `));
  $('#p-close', overlay).addEventListener('click', closePresent);

  const body = $('#p-body', overlay);
  if (!resources.length && !quizzes.length){
    body.appendChild(h(`<div class="present-empty">Nothing filed in this unit yet. Exit and add notes, slides, links or a quiz first.</div>`));
    return;
  }

  for (const cat of CATEGORY_ORDER){
    const items = resources.filter(r => r.category === cat);
    if (!items.length) continue;
    body.appendChild(h(`<div class="present-section-title">${CATEGORIES[cat].icon} ${CATEGORIES[cat].label}</div>`));
    const grid = h(`<div class="present-grid"></div>`);
    items.forEach((r) => {
      const tile = h(`
        <div class="present-tile">
          <span class="icon">${CATEGORIES[r.category].icon}</span>
          <div class="t-title">${escapeHtml(r.title)}</div>
          <div class="t-cat">${r.sourceType==='file' ? escapeHtml(r.fileName||'') : 'link'}</div>
        </div>
      `);
      tile.addEventListener('click', () => openResourceContent(r));
      grid.appendChild(tile);
    });
    body.appendChild(grid);
  }

  if (quizzes.length){
    body.appendChild(h(`<div class="present-section-title">🧠 Quizzes</div>`));
    const grid = h(`<div class="present-grid"></div>`);
    quizzes.forEach((q) => {
      const tile = h(`
        <div class="present-tile">
          <span class="icon">🧠</span>
          <div class="t-title">${escapeHtml(q.title)}</div>
          <div class="t-cat">${(q.questions||[]).length} questions</div>
        </div>
      `);
      tile.addEventListener('click', () => runQuizInOverlay(q, () => openPresent(unitId)));
      grid.appendChild(tile);
    });
    body.appendChild(grid);
  }
}

function closePresent(){ $('#present-overlay').classList.add('hidden'); $('#present-overlay').innerHTML=''; }

function openQuizPlayStandalone(quiz){
  runQuizInOverlay(quiz, closePresent, true);
}

function runQuizInOverlay(quiz, onExit, standalone){
  const overlay = $('#present-overlay');
  overlay.classList.remove('hidden');
  const qs = quiz.questions || [];
  let i = 0, score = 0, answered = false;

  function render(){
    overlay.innerHTML = '';
    overlay.appendChild(h(`
      <div class="present-top">
        <div><div class="crumb">Quiz</div><h1>${escapeHtml(quiz.title)}</h1></div>
        <button class="present-close" id="p-exit">✕ Exit</button>
      </div>
      <div class="present-body"><div class="quiz-play" id="quiz-body"></div></div>
    `));
    $('#p-exit', overlay).addEventListener('click', onExit);
    const qb = $('#quiz-body', overlay);

    if (!qs.length){
      qb.appendChild(h(`<div class="present-empty">This quiz has no questions yet. Exit and add some from the quiz editor.</div>`));
      return;
    }
    if (i >= qs.length){
      qb.appendChild(h(`
        <div class="quiz-score">
          <div class="big">${score} / ${qs.length}</div>
          <p style="color:var(--chalk-dim);margin-top:6px;">Quiz complete</p>
          <button class="btn-amber" id="qz-restart" style="margin-top:16px;">Play Again</button>
        </div>
      `));
      $('#qz-restart', qb).addEventListener('click', () => { i=0; score=0; render(); });
      return;
    }

    const q = qs[i];
    qb.appendChild(h(`<div class="quiz-progress">Question ${i+1} of ${qs.length}</div>`));
    qb.appendChild(h(`<div class="quiz-q">${escapeHtml(q.text || '(empty question)')}</div>`));
    const opts = h(`<div class="quiz-opts"></div>`);
    (q.options||[]).forEach((optText, oi) => {
      if (!optText) return;
      const btn = h(`<button type="button" class="quiz-opt">${escapeHtml(optText)}</button>`);
      btn.addEventListener('click', () => {
        if (answered) return;
        answered = true;
        if (oi === q.correctIndex){ btn.classList.add('correct'); score++; }
        else {
          btn.classList.add('wrong');
          $all('.quiz-opt', opts)[q.correctIndex] && $all('.quiz-opt', opts)[q.correctIndex].classList.add('correct');
        }
        if (q.explanation) qb.appendChild(h(`<div class="quiz-explain">${escapeHtml(q.explanation)}</div>`));
        nav.appendChild(nextBtn);
      });
      opts.appendChild(btn);
    });
    qb.appendChild(opts);
    const nav = h(`<div class="quiz-nav"><span></span></div>`);
    const nextBtn = h(`<button class="btn-amber">${i===qs.length-1?'Finish':'Next →'}</button>`);
    nextBtn.addEventListener('click', () => { i++; answered=false; render(); });
    qb.appendChild(nav);
  }
  render();
}

// ---------------------------------------------------------------------------
// Search
// ---------------------------------------------------------------------------
async function viewSearch(query){
  state.activeSubjectId = null; state.activeUnitId = null; renderSidebar();
  const main = $('#main-view');
  $('#mobile-title').textContent = 'Search';
  main.innerHTML = '';
  main.appendChild(h(`
    <div class="page-head"><div><h1 class="page-title">Search: “${escapeHtml(query)}”</h1></div></div>
    <div id="search-results"></div>
  `));
  const resultsEl = $('#search-results');
  const q = query.toLowerCase();
  if (!q){ resultsEl.appendChild(h(`<div class="empty-state"><p>Type something to search across subjects, units, resources and quizzes.</p></div>`)); return; }

  const [subjects, units, resources, quizzes] = await Promise.all([DB.all('subjects'), DB.all('units'), DB.all('resources'), DB.all('quizzes')]);
  const subjMap = Object.fromEntries(subjects.map(s=>[s.id,s]));
  const unitMap = Object.fromEntries(units.map(u=>[u.id,u]));

  const results = [];
  subjects.forEach(s => { if ((s.name+s.code+s.semester).toLowerCase().includes(q)) results.push({kind:'Subject', title:s.name, go:'#/subject/'+s.id}); });
  units.forEach(u => { if (u.title.toLowerCase().includes(q)) results.push({kind:'Unit', title:u.title, sub: subjMap[u.subjectId]?.name, go:'#/unit/'+u.id}); });
  resources.forEach(r => { if ((r.title+' '+(r.description||'')).toLowerCase().includes(q)) results.push({kind: CATEGORIES[r.category].label, title:r.title, sub: unitMap[r.unitId]?.title, go:'#/unit/'+r.unitId}); });
  quizzes.forEach(qz => { if (qz.title.toLowerCase().includes(q)) results.push({kind:'Quiz', title:qz.title, sub: unitMap[qz.unitId]?.title, go:'#/unit/'+qz.unitId}); });

  if (!results.length){ resultsEl.appendChild(h(`<div class="empty-state"><div class="empty-state-title">No matches</div><p>Try a different word, or check the spelling.</p></div>`)); return; }
  results.forEach(r => {
    const row = h(`<div class="search-result"><span class="search-result-kind">${escapeHtml(r.kind)}</span><div class="pin-card-title">${escapeHtml(r.title)}</div>${r.sub ? `<div class="pin-card-desc">in ${escapeHtml(r.sub)}</div>` : ''}</div>`);
    row.addEventListener('click', () => navigate(r.go));
    resultsEl.appendChild(row);
  });
}

// ---------------------------------------------------------------------------
// Settings — backup / restore
// ---------------------------------------------------------------------------
async function viewSettings(){
  state.activeSubjectId = null; state.activeUnitId = null; renderSidebar();
  const main = $('#main-view');
  $('#mobile-title').textContent = 'Settings';
  const est = await DB.estimateUsage();
  main.innerHTML = '';
  main.appendChild(h(`
    <div class="page-head"><div><h1 class="page-title">Settings &amp; Backup</h1>
      <div class="page-sub">Kosha stores everything on this device. Use backup to move your library between desktop and phone, or to keep a safety copy.</div></div></div>

    <div class="settings-block">
      <h3>📦 Full backup (recommended)</h3>
      <p>Bundles every subject, unit, resource, link and quiz — including uploaded PDF/PPT files — into one .kosha.zip file you can save to Drive or transfer to another device.</p>
      <button class="btn-amber" id="export-full">Export Full Backup</button>
    </div>

    <div class="settings-block">
      <h3>⤴ Restore from backup</h3>
      <p>Choose a .kosha.zip file exported from Kosha. Restoring merges it into your current library (existing items with the same ID are updated).</p>
      <input type="file" id="import-file" accept=".zip" style="margin-bottom:10px;display:block;">
      <button class="btn-outline" id="import-btn">Restore Backup</button>
    </div>

    <div class="settings-block">
      <h3>Storage on this device</h3>
      <p>${est && est.quota ? `Using ${fmtBytes(est.usage)} of an available ${fmtBytes(est.quota)}.` : 'Storage estimate not available on this browser.'}</p>
    </div>

    <div class="settings-block">
      <h3 style="color:var(--danger);">Reset Kosha</h3>
      <p>Deletes every subject, unit, resource and quiz on this device. Export a backup first — this cannot be undone.</p>
      <button class="btn-danger" id="reset-all" style="background:transparent;">Erase Everything</button>
    </div>
  `));

  $('#export-full').addEventListener('click', exportFullBackup);
  $('#import-btn').addEventListener('click', () => {
    const f = $('#import-file').files[0];
    if (!f) return notify('Choose a .kosha.zip file first');
    importBackup(f);
  });
  $('#reset-all').addEventListener('click', () => confirmDialog('Erase everything?', 'This deletes all subjects, units, resources and quizzes on this device permanently.', async () => {
    await DB.clearAll(); await reloadSubjects(); navigate('#/'); notify('All data erased');
  }));
}

async function exportFullBackup(){
  notify('Preparing backup…', 60000);
  try{
    const [subjects, units, resources, quizzes] = await Promise.all([DB.all('subjects'), DB.all('units'), DB.all('resources'), DB.all('quizzes')]);
    const zip = new JSZip();
    const manifest = { version:1, exportedAt: Date.now(), subjects, units, quizzes, resources: [] };
    const filesFolder = zip.folder('files');
    for (const r of resources){
      const rCopy = { ...r };
      if (r.sourceType === 'file' && r.fileBlob){
        const fname = r.id + '__' + (r.fileName || 'file');
        filesFolder.file(fname, r.fileBlob);
        rCopy.fileRef = fname;
        delete rCopy.fileBlob;
      }
      manifest.resources.push(rCopy);
    }
    zip.file('manifest.json', JSON.stringify(manifest, null, 2));
    const blob = await zip.generateAsync({ type:'blob' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    const stamp = new Date().toISOString().slice(0,10);
    a.href = url; a.download = `kosha-backup-${stamp}.kosha.zip`;
    document.body.appendChild(a); a.click(); a.remove();
    notify('Backup downloaded', 3000);
  } catch(e){
    console.error(e);
    notify('Backup failed — see console for details', 4000);
  }
}

async function importBackup(file){
  notify('Restoring backup…', 60000);
  try{
    const zip = await JSZip.loadAsync(file);
    const manifestText = await zip.file('manifest.json').async('string');
    const manifest = JSON.parse(manifestText);

    for (const s of manifest.subjects || []) await DB.put('subjects', s);
    for (const u of manifest.units || []) await DB.put('units', u);
    for (const q of manifest.quizzes || []) await DB.put('quizzes', q);
    for (const r of manifest.resources || []){
      const rCopy = { ...r };
      if (rCopy.fileRef){
        const fileEntry = zip.file('files/' + rCopy.fileRef);
        if (fileEntry) rCopy.fileBlob = await fileEntry.async('blob');
        delete rCopy.fileRef;
      }
      await DB.put('resources', rCopy);
    }
    await reloadSubjects();
    refreshStorageMeter();
    notify('Backup restored', 3000);
    navigate('#/');
  } catch(e){
    console.error(e);
    notify('Restore failed — is this a valid Kosha backup file?', 4500);
  }
}

// ---------------------------------------------------------------------------
document.addEventListener('DOMContentLoaded', init);
