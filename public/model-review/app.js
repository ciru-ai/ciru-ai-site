const $ = (selector) => document.querySelector(selector);
const escape = (value) => String(value).replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const aliases = ['A', 'B', 'C', 'D', 'E', 'F'];
const storageKey = 'ciru:blind-review:20261022:v1';
let data, caseId, view, alias, answerView = 'report';
let storageAvailable = true;
let restoreNotice = false;
let saved = {version: 1, cases: {}};

function readDraft() {
  try {
    const raw = localStorage.getItem(storageKey);
    if (raw) {
      const draft = JSON.parse(raw);
      if (draft?.version === 1 && draft.cases && typeof draft.cases === 'object') saved = draft;
      else restoreNotice = true;
    }
  } catch (error) {
    if (error instanceof SyntaxError) restoreNotice = true;
    else storageAvailable = false;
  }
}
function challenge() { return data.cases.find(c => c.id === caseId); }
function record(c, a) {
  if (!saved.cases[c.id] || saved.cases[c.id].manifest_sha256 !== c.manifestSha256) {
    saved.cases[c.id] = {manifest_sha256: c.manifestSha256, answers: {}};
  }
  const group = saved.cases[c.id];
  if (!group.answers || typeof group.answers !== 'object') group.answers = {};
  const old = group.answers[a] || {};
  const scores = [0, 1, 2, 3].map(i => Number.isInteger(old.scores?.[i]) && old.scores[i] >= 0 && old.scores[i] <= 4 ? old.scores[i] : null);
  const r = {scores, notes: typeof old.notes === 'string' ? old.notes : '', reviewed: old.reviewed === true};
  if (!c.candidates[a].available) { r.scores = [null, null, null, null]; r.reviewed = false; r.notes = ''; }
  group.answers[a] = r;
  return r;
}
function updateProgress() {
  let reviewed = 0, any = false;
  for (const c of data.cases) for (const a of aliases) {
    const r = record(c, a);
    if (c.candidates[a].available && r.reviewed) reviewed++;
    if (r.reviewed || r.notes.trim() || r.scores.some(x => x !== null)) any = true;
  }
  const total = data.cases.reduce((n, c) => n + c.submitted, 0);
  $('#review-progress').textContent = `${reviewed} of ${total} reviewed`;
  $('#review-meter').value = reviewed;
  $('#review-meter').max = total;
  $('#download-review').disabled = !any;
  const status = $('#save-status');
  status.textContent = !storageAvailable ? 'Download to keep your draft · browser saving unavailable' : restoreNotice ? 'An older draft could not be restored · new edits save here' : 'Saved on this device · download to share';
  status.classList.toggle('storage-warning', !storageAvailable || restoreNotice);
}
function saveDraft() {
  try { localStorage.setItem(storageKey, JSON.stringify(saved)); storageAvailable = true; restoreNotice = false; }
  catch { storageAvailable = false; }
  updateProgress();
  const button = document.querySelector(`[data-answer="${alias}"]`);
  if (button) button.classList.toggle('is-reviewed', record(challenge(), alias).reviewed);
}
function readRoute() {
  const parts = location.hash.slice(1).split('/');
  caseId = data.cases.some(c => c.id === parts[0]) ? parts[0] : data.cases[0].id;
  view = ['evidence', 'answers', 'review'].includes(parts[1]) ? parts[1] : 'evidence';
  alias = aliases.includes(parts[2]) ? parts[2] : 'A';
}
function navigate(next = {}, scroll = true) {
  caseId = next.caseId || caseId;
  view = next.view || view;
  alias = next.alias || alias;
  answerView = 'report';
  history.replaceState(null, '', `#${caseId}/${view}/${alias}`);
  render();
  if (scroll) $('#workspace').scrollIntoView({block: 'start', behavior: 'instant'});
}
function rawLink(file, text = 'Open original ↗') {
  return `<a class="file-link" href="${escape(file.path)}" target="_blank" rel="noopener">${text}</a>`;
}
function sourcePanel(file, title) {
  return `<section class="source-section panel"><div class="section-bar"><h3>${escape(title || file.name)}</h3>${rawLink(file)}</div><div class="document">${file.html}</div></section>`;
}
function renderEvidence(c) {
  const fileTitle = {'PACKET.md': 'The evidence packet', 'SOURCE_KIT.md': 'The pinned source excerpts', 'repro.py': 'The CPU reproduction', 'TRACE.json': 'The recorded trace'};
  const primary = c.source.filter(s => !['TASK.md', 'RUBRIC.md'].includes(s.name)).sort((a,b) => (a.name === 'repro.py' ? -1 : b.name === 'repro.py' ? 1 : 0));
  const task = c.source.find(s => s.name === 'TASK.md');
  const rubric = c.source.find(s => s.name === 'RUBRIC.md');
  const note = c.id === 'benchmark-audit' ? '<p class="context-note">The evidence calls two hypothetical runtime packages A and B. Those package labels are unrelated to the six answer letters.</p>' : c.id === 'runtime-contracts' ? '<p class="context-note">Model names in the source excerpts describe the task. They do not identify the anonymous answer authors.</p>' : '';
  return `<section class="brief panel"><h3>Your job in this challenge</h3><p>${escape(c.brief)}</p>${note}<p class="context-note">Judge what the answer supports with evidence. A polished explanation can still make an unsupported claim.</p></section>${primary.map(s => sourcePanel(s, fileTitle[s.name])).join('')}<details class="source-section source-details panel"><summary>The exact task and required output</summary>${rawLink(task)}<div class="document">${task.html}</div></details><details class="source-section source-details panel"><summary>The four-axis review rubric</summary>${rawLink(rubric)}<div class="document">${rubric.html}</div></details><div class="evidence-actions"><button type="button" class="primary-button" data-view="answers">Read answers <span aria-hidden="true">→</span></button></div>`;
}
function scoreOptions(selected) {
  return [['','Leave unrated'],['0','0 · Wrong or absent'],['1','1 · Major gaps'],['2','2 · Partly correct'],['3','3 · Mostly sound'],['4','4 · Meets the full rubric']].map(([v,label]) => `<option value="${v}" ${String(selected ?? '') === v ? 'selected' : ''}>${label}</option>`).join('');
}
function ratingPanel(c, candidate) {
  const r = record(c, alias), disabled = candidate.available ? '' : 'disabled';
  return `<aside class="rating-panel panel" aria-label="Your assessment of Answer ${alias}"><h3>Your assessment</h3><p class="muted">Rate each axis from 0–4. Leave it unrated if you cannot assess it. Notes are optional.</p>${c.axes.map((axis,i) => `<fieldset class="rating-axis"><label for="axis-${i+1}">${i+1}. ${escape(axis.title)}</label><select id="axis-${i+1}" data-axis="${i}" ${disabled}>${scoreOptions(r.scores[i])}</select><details class="axis-help"><summary>What to judge</summary><p>${escape(axis.hint)}</p></details></fieldset>`).join('')}<label class="notes-label" for="review-notes">Notes</label><textarea id="review-notes" placeholder="What convinced you? What would you check?" ${disabled}>${escape(r.notes)}</textarea><label class="reviewed-checkbox"><input type="checkbox" id="mark-reviewed" ${r.reviewed ? 'checked' : ''} ${disabled}>Mark this answer reviewed</label><button class="back-evidence" type="button" data-view="evidence">Back to evidence ↑</button></aside>`;
}
function renderAnswers(c) {
  const candidate = c.candidates[alias];
  const letters = aliases.map(a => `<button type="button" aria-label="Answer ${a}" aria-pressed="${a === alias}" data-answer="${a}" class="${record(c,a).reviewed ? 'is-reviewed ' : ''}${!c.candidates[a].available ? 'is-unavailable' : ''}">${a}</button>`).join('');
  const paging = `<div class="answer-paging"><button type="button" id="previous-answer" ${alias === 'A' ? 'disabled' : ''}>Previous answer</button><button type="button" id="next-answer" ${alias === 'F' ? 'disabled' : ''}>Next answer</button></div>`;
  let body;
  if (!candidate.available) body = '<div class="no-answer"><h3>No saved answer</h3><p>This submission has no usable answer file in the frozen packet. There is nothing to assess here, so the rating controls are disabled. Missing evidence is left unscored.</p></div>';
  else {
    if (answerView === 'report' && !candidate.reportHtml) answerView = 'claims';
    if (answerView === 'claims' && !candidate.claimsHtml) answerView = 'report';
    body = `<div class="document ${answerView === 'report' ? 'answer-report' : 'answer-claims'}">${answerView === 'report' ? candidate.reportHtml : candidate.claimsHtml}</div>`;
  }
  const originals = [candidate.reportPath ? `<a href="${escape(candidate.reportPath)}" target="_blank" rel="noopener">Original report.md ↗</a>` : '', candidate.claimsPath ? `<a href="${escape(candidate.claimsPath)}" target="_blank" rel="noopener">Original claims.json ↗</a>` : ''].join('');
  const tabs = candidate.available ? `<div class="answer-view-buttons"><button type="button" data-answer-view="report" aria-pressed="${answerView === 'report'}" ${!candidate.reportHtml ? 'disabled' : ''}>Written answer</button><button type="button" data-answer-view="claims" aria-pressed="${answerView === 'claims'}" ${!candidate.claimsHtml ? 'disabled' : ''}>Structured claims</button></div><div class="originals">${originals}</div>` : '';
  return `<div class="answer-strip panel"><nav class="answer-letters" aria-label="Anonymous answers">${letters}</nav>${paging}</div><div class="answer-layout"><article class="answer-sheet panel"><header class="answer-sheet-header"><p class="eyebrow">ANONYMOUS SUBMISSION · ${escape(c.title)}</p><h2>Answer ${alias}</h2><p>Read the written answer and its structured claims. Both are part of the submission.${candidate.partial ? ' Only partial answer evidence is available.' : ''}</p>${tabs}</header>${body}</article>${ratingPanel(c,candidate)}</div>`;
}
function renderOverview() {
  return `<section class="brief panel"><h3>Your review, at a glance</h3><p>These are your own ratings and notes. There is no combined score or automatic ranking. Use “Download review” above to save a file you can bring back to chat.</p><p class="context-note">Answer letters are independent for each challenge. Do not add scores across challenges by letter.</p></section>` + data.cases.map(c => `<section class="review-overview panel"><h3>${escape(c.title)}</h3><p class="muted">${c.submitted} saved answers · four separate rubric axes</p><div class="table-scroll"><table><thead><tr><th>Answer</th>${c.axes.map((a,i) => `<th>${i+1}. ${escape(a.title)}</th>`).join('')}<th>Notes</th></tr></thead><tbody>${aliases.map(a => {const r=record(c,a),available=c.candidates[a].available;return `<tr><td><button class="jump-answer" type="button" data-jump-case="${c.id}" data-jump-answer="${a}">Answer ${a} ↗</button><br><span class="status-word">${!available ? 'No submission' : r.reviewed ? 'Reviewed' : r.scores.some(v=>v!==null)||r.notes ? 'Draft' : 'Unrated'}</span></td>${r.scores.map(v=>`<td class="literal ${v===null?'empty-cell':''}">${v===null?'—':v}</td>`).join('')}<td class="note-cell">${escape(r.notes)||'<span class="empty-cell">—</span>'}</td></tr>`;}).join('')}</tbody></table></div></section>`).join('');
}
function render() {
  document.body.dataset.view = view;
  const c = challenge();
  $('#challenge-select').value = caseId;
  document.querySelectorAll('[data-view]').forEach(button => {if (button.closest('.view-nav')) {if(button.dataset.view === view)button.setAttribute('aria-current','page');else button.removeAttribute('aria-current');}});
  $('#case-number').textContent = view === 'review' ? 'YOUR INDEPENDENT REVIEW' : `CHALLENGE ${String(data.cases.indexOf(c)+1).padStart(2,'0')} / ${String(data.cases.length).padStart(2,'0')}`;
  $('#case-title').textContent = view === 'review' ? 'Your review' : c.title;
  $('#case-subtitle').textContent = view === 'review' ? 'Keep the reasoning visible. Leave missing evidence unscored.' : c.subtitle;
  $('#content').innerHTML = view === 'evidence' ? renderEvidence(c) : view === 'answers' ? renderAnswers(c) : renderOverview();
  updateProgress();
}
function downloadReview() {
  const result = {version:1, kind:'human_blind_review', packet_id:data.id, exported_at_utc:new Date().toISOString(), cases:{}};
  for (const c of data.cases) {
    const answers={};
    for(const a of aliases) answers[a]={available:c.candidates[a].available,partial_evidence:c.candidates[a].partial,...record(c,a)};
    result.cases[c.id]={title:c.title,packet_manifest_sha256:c.manifestSha256,axis_order:c.axes.map(a=>a.title),answers};
  }
  const blob = new Blob([JSON.stringify(result,null,2)+'\n'], {type:'application/json'});
  const url = URL.createObjectURL(blob), link = document.createElement('a');
  link.href=url;link.download='ciru-blind-review-2026-10-22.json';link.click();setTimeout(()=>URL.revokeObjectURL(url),2000);
}

try {
  const response = await fetch(new URL('data.json', import.meta.url));
  if (!response.ok) throw new Error('Packet request failed');
  data = await response.json();
  readDraft();
  $('#packet-count').textContent = `${data.cases.length} challenges · ${data.cases.reduce((n,c)=>n+c.submitted,0)} saved answers`;
  $('#challenge-select').innerHTML = data.cases.map((c,i)=>`<option value="${c.id}">${i+1}. ${escape(c.title)} · ${c.submitted} answers</option>`).join('');
  readRoute();render();$('#workspace').setAttribute('aria-busy','false');
  $('#challenge-select').addEventListener('change',event=>navigate({caseId:event.target.value,alias:'A'}));
  $('#download-review').addEventListener('click',downloadReview);
  document.addEventListener('click',event=>{
    const button=event.target.closest('button');if(!button||button.disabled)return;
    if(button.dataset.view)navigate({view:button.dataset.view});
    else if(button.dataset.answer)navigate({view:'answers',alias:button.dataset.answer},false);
    else if(button.dataset.answerView){answerView=button.dataset.answerView;render();}
    else if(button.id==='previous-answer')navigate({alias:aliases[aliases.indexOf(alias)-1]},false);
    else if(button.id==='next-answer')navigate({alias:aliases[aliases.indexOf(alias)+1]},false);
    else if(button.dataset.jumpCase)navigate({caseId:button.dataset.jumpCase,alias:button.dataset.jumpAnswer,view:'answers'});
  });
  document.addEventListener('change',event=>{
    if(event.target.dataset.axis!==undefined){const r=record(challenge(),alias);r.scores[Number(event.target.dataset.axis)]=event.target.value===''?null:Number(event.target.value);saveDraft();}
    else if(event.target.id==='mark-reviewed'){record(challenge(),alias).reviewed=event.target.checked;saveDraft();}
  });
  document.addEventListener('input',event=>{if(event.target.id==='review-notes'){record(challenge(),alias).notes=event.target.value;saveDraft();}});
  window.addEventListener('hashchange',()=>{readRoute();answerView='report';render();});
} catch (error) {
  $('#workspace').setAttribute('aria-busy','false');
  $('#content').innerHTML='<section class="brief panel"><h3>The review packet could not be loaded.</h3><p>Refresh the page to try again. The original material is still available in <a href="packet/benchmark-audit/README.md">the first packet</a>.</p></section>';
  $('#save-status').textContent='Packet unavailable';
  console.error('Review page:',error);
}
