const $ = selector => document.querySelector(selector);
const esc = value => String(value ?? '').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const STORE = 'ciru:blind-review:preferences:20261022:v2';
const CHOICES = {left:'Prefer answer 1',right:'Prefer answer 2',tie:'Equally useful',neither:'Neither is useful'};

// Orientation for the reader; these are not model-written answers or grades.
const situations = {
  'source-timeline': {
    name:'Conflicting rules',
    question:'Which policy applies, and is cleanup allowed?',
    story:'A manager says a new policy is live, but the official release record and the website disagree. The agent must work out the deadlines and what to check before anyone changes or deletes a record.',
    facts:[
      'A policy needs approval, publication and an effective date. Retention uses the policy at record creation; response time uses the policy at ticket receipt. Deletion needs separate authorization.',
      'v2: keep records 90 days; reply within 8 hours. v3: 30 days / 4 hours, approved 1 March, published 3 March, effective 1 April. v4: 14 days / 2 hours, approved 7 April but unpublished; planned effective date 1 May.',
      'The website shows v2 with a 48-hour cache age. A manager with no recorded delegated authority says to use v4. An automatic changelog copied the approval event and called v4 “live.”',
      'All dates are in 2026, UTC. The record was created 8 April at 15:00; the ticket arrived 10 April at 11:30. Decision time is 10 April at noon. No authorized migration or deletion execution log is supplied.'
    ],
    focus:'Look for an answer you could act on: clear deadlines, careful use of evidence, and a useful next check.'
  },
  'incident-diagnosis': {
    name:'A duplicated event',
    question:'Why was one event stored twice, and what should be checked next?',
    story:'One inventory event is worth 5 units. Two workers each save it, leaving two records. The agent must explain what the logs prove, what remains unknown, and how to investigate safely.',
    facts:[
      'Each worker checks a “seen before” cache, saves the event in the database, marks it seen, then acknowledges the delivery. These steps are not one transaction. A timeout stops the worker without undoing a saved record.',
      'Worker 1 saves at 20 ms, starts marking the event at 25 ms, then times out at 125 ms before acknowledging. Worker 2 receives a retry at 130 ms, sees “not seen,” and saves again at 150 ms.',
      'Worker 2’s cache write is acknowledged at 160 ms and its delivery at 170 ms. A cache leader read at 180 ms returns true. Worker 1’s cache completion and the revision read by Worker 2 were not recorded.',
      'The database prevents duplicate delivery IDs, but retries use new IDs for the same event. The offered next test uses one synthetic cache key: one write, a leader read and an ordinary read, recording timings and revision IDs. It cannot recover the lost incident history.'
    ],
    focus:'Would this answer help your agent distinguish a plausible explanation from something actually proved?'
  },
  'benchmark-audit': {
    name:'A speed claim',
    question:'Does the evidence support “every request is 25% faster”?',
    story:'A slide credits a new kernel for a speedup. The test runs used different workload mixes and cache states. The agent must audit the claim and propose a fair next experiment.',
    facts:[
      'Sequential requests each produce 512 tokens. A ran 90 short requests averaging 2 s and 10 long requests averaging 10 s. B ran 10 short requests averaging 1 s and 90 long requests averaging 9 s. The intended workload is 90% short, 10% long.',
      'In separate runs of 8 simultaneous requests, A finishes in 20 s and B in 16 s. Reported p95 time to first token is 1.2 s for A and 1.5 s for B. A has no cached input; B has 3,072 of 4,096 input tokens cached.',
      'A always ran first, then B reused the snapshot. There is no cold reverse-order run, correctness comparison or kernel-isolation experiment.',
      'A separate 12-second trace records kernel activity from 0–6 s, transfer from 2–8 s and queue waiting from 7–10 s. These activities can overlap. All timings in this exercise are invented, not measured model speeds.'
    ],
    focus:'Prefer the answer that makes the performance evidence useful without turning an untested explanation into a fact.'
  },
  'numerics-debug': {
    name:'Different numbers',
    question:'Where do two calculations diverge, and what does that tell us?',
    story:'Two versions of a tiny CPU program produce different results. Their logged intermediate values look identical at first. The agent must follow the actual calculation and explain how far the diagnosis can be trusted.',
    facts:[
      'Both versions use the same inputs and weights. Both log a raw projection of 1.00390625 and a rounded gate snapshot of 1.0.',
      'The reference consumes the rounded snapshot in its next operation; the candidate consumes the raw projection. Both use the same SiLU and rounding helpers.',
      'Recorded activations are 0.73046875 and 0.734375. Final outputs are 2.1875 and 2.203125. The original program and full trace are available below.',
      'This is a deterministic CPU reproduction. No real model output, GPU execution, serving speed or final generated token was measured.'
    ],
    focus:'Look for a concrete explanation that follows the code and keeps this small reproduction separate from claims about a real deployment.'
  },
  'runtime-contracts': {
    name:'A runtime adaptation',
    question:'Can this checkpoint use the existing runtime unchanged?',
    story:'The agent receives pinned source excerpts for a released Raon checkpoint and Ciru’s existing runtime. It must identify the biggest compatibility gaps, what may be reusable, and the cheapest useful test before attempting a port.',
    facts:[
      'Raon metadata gives 128 experts, 6 selected per token, hidden width 2,560 and expert width 1,088, with a shared expert. Existing expert guards require 256 experts, top 8, width 2,048 and expert width 512, BF16 input and ordinary SiLU.',
      'Raon has four hyper-connection streams plus hybrid memory and different gating. Its source describes a full multi-stream layer input. The original excerpts retain their line numbers below.',
      'GGML Q8, Ciru Q8 and Ciru Ultra use distinct packing, scale groups and transform contracts. A shared “8-bit” description does not settle the details.',
      'The supplied tool template and parser settings still need compatibility checks. The separate Apodex MTP guard expects a specific architecture and vocabulary. No port, tool-parser failure or speed improvement has been measured.'
    ],
    focus:'This is the most technical situation. Skip it if you cannot assess it; choose based on whether the answer gives you a clear, testable engineering decision.'
  }
};

let data, pairs, current = 0, state = {reviews:{}}, storageOK = true;
function key(pair) { return `${pair.case.id}:${pair.left}:${pair.right}`; }
function record(pair) { return state.reviews[key(pair)] || {preference:null,note:''}; }
function countChoices() { return pairs.filter(pair => CHOICES[record(pair).preference]).length; }
function save() {
  try { localStorage.setItem(STORE, JSON.stringify(state)); storageOK = true; }
  catch { storageOK = false; }
  $('#save-status').textContent = storageOK
    ? 'Your choices save in this browser. Copy them into our chat when you’re ready.'
    : 'Your browser can’t save. Copy your choices before closing this page.';
  $('#save-status').classList.toggle('save-warning', !storageOK);
  $('#choice-count').textContent = countChoices();
}
function load() {
  let stored;
  try { stored = JSON.parse(localStorage.getItem(STORE)); } catch { /* Start with an empty draft. */ }
  state = {packet_id:data.id,current:0,reviews:{}};
  if (!stored || stored.packet_id !== data.id) return;
  if (Number.isInteger(stored.current)) state.current = Math.max(0, Math.min(pairs.length - 1, stored.current));
  for (const pair of pairs) {
    const r = stored.reviews?.[key(pair)];
    if (!r || r.packet_sha256 !== pair.case.manifestSha256) continue;
    state.reviews[key(pair)] = {
      preference:Object.hasOwn(CHOICES,r.preference) ? r.preference : null,
      note:typeof r.note === 'string' ? r.note : '',
      packet_sha256:pair.case.manifestSha256,
      updated_at:typeof r.updated_at === 'string' ? r.updated_at : null
    };
  }
}
function makePairs() {
  const groups = Object.keys(situations).map(id => {
    const c = data.cases.find(item => item.id === id);
    if (!c) throw new Error('A situation is missing.');
    const aliases = Object.values(c.candidates).filter(a => a.available).map(a => a.alias);
    const group = [];
    for (let i=0;i+1<aliases.length;i+=2) group.push({case:c,left:aliases[i],right:aliases[i+1]});
    if (aliases.length % 2) throw new Error('An answer cannot be paired.');
    return group;
  });
  const result = [];
  for (let round=0;round<Math.max(...groups.map(g => g.length));round++) {
    for (const group of groups) if (group[round]) result.push(group[round]);
  }
  return result;
}
function wordCount(html) {
  const el = document.createElement('div'); el.innerHTML = html || '';
  return el.textContent.trim().split(/\s+/).filter(Boolean).length;
}
function answerCard(pair, alias, number) {
  const a = pair.case.candidates[alias], html = a.reportHtml || a.claimsHtml;
  return `<article class="answer-card" id="answer-${number}" data-alias="${alias}" aria-labelledby="answer-title-${number}">
    <header class="answer-heading"><h3 id="answer-title-${number}">Answer ${number}</h3><span>${wordCount(html).toLocaleString()} words · original answer<span class="scroll-cue">Scroll inside to read the full answer ↓</span></span></header>
    <div class="answer-scroll" tabindex="0" aria-label="Read answer ${number}">
      <div class="answer-text document">${html}</div>
      <details class="submitted-details"><summary>Other submitted material</summary>
        ${a.claimsHtml && a.reportHtml ? `<div class="document extra-material">${a.claimsHtml}</div>` : ''}
        <p class="original-links">${a.reportPath ? `<a href="${esc(a.reportPath)}" target="_blank" rel="noopener">Original answer file</a>` : ''}${a.claimsPath ? `<a href="${esc(a.claimsPath)}" target="_blank" rel="noopener">Original data file</a>` : ''}<span>Anonymous packet reference: ${esc(alias)}</span></p>
      </details>
    </div>
  </article>`;
}
function evidence(c) {
  const sources = [...c.source].sort((a,b) => {
    const rank = n => n === 'PACKET.md' || n === 'SOURCE_KIT.md' ? 0 : n === 'TASK.md' ? 1 : 2;
    return rank(a.name)-rank(b.name);
  });
  return `<details class="original-evidence"><summary>Read the exact task and evidence</summary><div id="original-evidence">
    <p class="evidence-note">The explanation above was added for this page. These are the original materials the models received.</p>
    ${sources.map(s => `<details class="source-file"${s.name === 'PACKET.md' || s.name === 'SOURCE_KIT.md' ? ' open' : ''}><summary>${esc(s.name === 'PACKET.md' ? 'Full situation and evidence' : s.name === 'SOURCE_KIT.md' ? 'Original source excerpts' : s.name === 'TASK.md' ? 'Exact instructions given to the models' : s.name === 'RUBRIC.md' ? 'Original assessment criteria (optional)' : s.name)}</summary><div class="document">${s.html}<p class="original-links"><a href="${esc(s.path)}" target="_blank" rel="noopener">Open original file</a></p></div></details>`).join('')}
  </div></details>`;
}
function renderComparison(index) {
  current = index; state.current = current;
  const pair = pairs[current], c = pair.case, s = situations[c.id], r = record(pair);
  document.body.dataset.view = 'comparison';
  $('#workspace').innerHTML = `<div class="intro"><h1>Which answer would you want from your agent?</h1><p>Read the situation, compare two anonymous answers, then choose. Review as many as you like.</p></div>
    <div class="position-line"><span id="comparison-position">Comparison ${current+1} of ${pairs.length}</span><span>${esc(s.name)}</span><button type="button" id="skip-comparison">Skip this comparison →</button></div>
    <section id="situation" class="situation" data-case="${esc(c.id)}" aria-labelledby="situation-title">
      <div class="situation-title"><span class="eyebrow">The situation</span><h2 id="situation-title">${esc(s.question)}</h2><p>${esc(s.story)}</p><p class="reading-focus">${esc(s.focus)}</p><span class="exercise-note">${c.id === 'runtime-contracts' ? 'Source-based engineering exercise' : 'Fictional test situation'}</span><button type="button" class="read-answers primary" id="read-answers">Read the two answers ↓</button></div>
      <details class="situation-facts" open><summary>What the models were told</summary><ul>${s.facts.map(f => `<li>${esc(f)}</li>`).join('')}</ul></details>
      ${evidence(c)}
    </section>
    <nav class="reading-jumps" aria-label="Jump within this comparison"><a href="#answer-1">Read answer 1</a><a href="#answer-2">Read answer 2</a><a href="#choose">Make a choice ↓</a></nav>
    <section class="answers" aria-label="Two anonymous answers">${answerCard(pair,pair.left,1)}${answerCard(pair,pair.right,2)}</section>
    <section id="choose" class="decision" aria-labelledby="choice-question">
      <div class="choice-heading"><h2 id="choice-question">Which would you rather receive?</h2><span id="choice-feedback" role="status" aria-live="polite"></span></div>
      <div class="choice-buttons">${Object.entries(CHOICES).map(([value,label]) => `<button type="button" data-choice="${value}" aria-pressed="${r.preference === value}">${esc(label)}</button>`).join('')}</div>
      <div class="decision-bottom"><button type="button" id="add-note" class="text-button" aria-expanded="false" aria-controls="note-area">Add a note</button><span class="skip-hint">Unsure? You can skip.</span><div class="paging"><button type="button" id="previous" aria-label="Previous comparison"${current === 0 ? ' disabled' : ''}>← Previous</button><button type="button" id="next" class="primary">${current === pairs.length-1 ? 'See my choices' : 'Next comparison'} <span aria-hidden="true">→</span></button></div></div>
      <div id="note-area" hidden><label for="review-note">Your note (optional)</label><textarea id="review-note" rows="2" placeholder="What made one answer more useful?">${esc(r.note)}</textarea></div>
    </section>`;
  $('#previous').addEventListener('click', () => go(current-1));
  $('#read-answers').addEventListener('click', () => $('.answers').scrollIntoView({block:'start'}));
  const next = () => current === pairs.length-1 ? showChoices() : go(current+1);
  $('#next').addEventListener('click', next);
  $('#skip-comparison').addEventListener('click', next);
  for (const button of document.querySelectorAll('[data-choice]')) button.addEventListener('click', () => {
    const preference = record(pair).preference === button.dataset.choice ? null : button.dataset.choice;
    state.reviews[key(pair)] = {...record(pair),preference,packet_sha256:c.manifestSha256,updated_at:new Date().toISOString()};
    for (const item of document.querySelectorAll('[data-choice]')) item.setAttribute('aria-pressed', String(item.dataset.choice === preference));
    $('#choice-feedback').textContent = preference ? 'Choice recorded. Click it again to clear.' : 'Choice cleared.';
    save();
  });
  $('#add-note').addEventListener('click', () => {
    const open = $('#note-area').hidden;
    $('#note-area').hidden = !open;
    $('#add-note').setAttribute('aria-expanded',String(open));
    if (open) $('#review-note').focus();
  });
  $('#review-note').addEventListener('input', event => {
    state.reviews[key(pair)] = {...record(pair),note:event.target.value,packet_sha256:c.manifestSha256,updated_at:new Date().toISOString()};
    save();
  });
  for (const link of document.querySelectorAll('.reading-jumps a')) link.addEventListener('click', event => {
    event.preventDefault(); $(link.getAttribute('href')).scrollIntoView({block:'start'});
  });
  save();
}
function exportData() {
  return {
    kind:'human_anonymous_preferences',packet_id:data.id,exported_at:new Date().toISOString(),
    comparisons:pairs.map((pair,index) => ({
      comparison:index+1,case_id:pair.case.id,question:situations[pair.case.id].question,
      left_alias:pair.left,right_alias:pair.right,packet_sha256:pair.case.manifestSha256,
      preference:record(pair).preference || null,note:record(pair).note || '',updated_at:record(pair).updated_at || null
    }))
  };
}
function readableChoice(pair) {
  const preference = record(pair).preference;
  if (preference === 'left') return `Preferred: answer 1 (${pair.left})`;
  if (preference === 'right') return `Preferred: answer 2 (${pair.right})`;
  return CHOICES[preference] || 'No choice recorded';
}
function exportText() {
  return `My anonymous model answer review\nCiru · 22 October 2026\n${countChoices()} choices across ${pairs.length} available comparisons.\n\n`+
    pairs.map((pair,index) => `${index+1}. ${situations[pair.case.id].question}\n   Reference: ${pair.case.id} — answer 1 = ${pair.left}, answer 2 = ${pair.right}\n   ${readableChoice(pair)}${record(pair).note ? '\n   My note: '+record(pair).note : ''}`).join('\n\n')+
    '\n\nThese are my preferences, not an overall model ranking. The reference letters apply only within their own situation.\n';
}
function download(content,type,filename) {
  const url = URL.createObjectURL(new Blob([content],{type}));
  const link = document.createElement('a'); link.href = url; link.download = filename; link.click();
  setTimeout(() => URL.revokeObjectURL(url),1000);
}
function renderChoices() {
  document.body.dataset.view = 'choices';
  $('#workspace').innerHTML = `<section id="choices-summary" class="choices-summary"><div class="intro"><h1>Your choices</h1><p>${countChoices()} choices recorded. You can stop here or go back and review more.</p></div>
    <div class="share-review"><div><h2>Bring your review back to our chat</h2><p>Copy your choices, then paste them into the conversation. They haven’t been sent automatically.</p></div><div class="share-actions"><button type="button" id="copy-choices" class="primary">Copy my choices</button><button type="button" id="download-text">Download text</button></div><p id="copy-status" role="status" aria-live="polite"></p><div id="copy-fallback" hidden><label for="copy-text">Select and copy this text</label><textarea id="copy-text" readonly rows="8">${esc(exportText())}</textarea></div></div>
    <button type="button" id="back-to-comparison" class="back-button">← Back to the answers</button>
    <ol class="choice-list">${pairs.map((pair,index) => `<li><div><span class="list-topic">${esc(situations[pair.case.id].name)} · comparison ${index+1}</span><strong>${esc(readableChoice(pair).replace(/ \([A-F]\)/g,''))}</strong>${record(pair).note ? `<p>${esc(record(pair).note)}</p>` : ''}</div><a href="#compare/${index+1}">${record(pair).preference ? 'Change choice' : 'Read answers'} <span aria-hidden="true">→</span></a></li>`).join('')}</ol>
    <p class="review-limits">The 13 comparisons let you see each of the 26 saved answers once. Unavailable answers are left out. These preferences are one part of the evaluation; this page does not declare a winning model.</p>
    <details class="data-export"><summary>Data file for combining this review with the test results</summary><p>The text above is enough to share your review. This file also includes the original packet references.</p><button type="button" id="download-data">Download data</button></details></section>`;
  $('#back-to-comparison').addEventListener('click', () => go(current));
  $('#download-text').addEventListener('click', () => download(exportText(),'text/plain;charset=utf-8','my-model-review.txt'));
  $('#download-data').addEventListener('click', () => download(JSON.stringify(exportData(),null,2),'application/json','my-model-review.json'));
  $('#copy-choices').addEventListener('click', async () => {
    try { await navigator.clipboard.writeText(exportText()); $('#copy-status').textContent = 'Copied. Paste into our chat whenever you’re ready.'; }
    catch { $('#copy-fallback').hidden = false; $('#copy-text').focus(); $('#copy-text').select(); $('#copy-status').textContent = 'Copy the selected text below, or use Download text.'; }
  });
}
function navigate(hash) {
  if (location.hash !== '#'+hash) history.pushState(null,'','#'+hash);
  route();
}
function go(index) { navigate(`compare/${index+1}`); }
function showChoices() { navigate('my-choices'); }
function route() {
  const hash = location.hash.slice(1);
  if (hash === 'my-choices') { renderChoices(); save(); }
  else {
    let index = state.current || 0;
    if (/^compare\/\d+$/.test(hash)) index = Number(hash.split('/')[1])-1;
    else if (hash) {
      const [id,,alias] = hash.split('/');
      const found = pairs.findIndex(pair => pair.case.id === id && (!alias || pair.left === alias || pair.right === alias));
      if (found >= 0) index = found;
    }
    renderComparison(Math.max(0,Math.min(pairs.length-1,index)));
  }
  window.scrollTo(0,0);
}
try {
  const response = await fetch('data.json');
  if (!response.ok) throw new Error('The answer file could not be loaded.');
  data = await response.json(); pairs = makePairs(); load();
  current = state.current;
  $('#show-choices').disabled = false;
  $('#show-choices').addEventListener('click',showChoices);
  $('.skip-link').addEventListener('click', event => {
    event.preventDefault(); $('#workspace').focus(); $('#workspace').scrollIntoView({block:'start'});
  });
  window.addEventListener('hashchange',route);
  route();
} catch {
  $('#workspace').innerHTML = '<div class="load-error"><h1>The answers could not be loaded.</h1><p>Please reload this page. If it still fails, return to the chat and I can check the page.</p></div>';
} finally { $('#workspace').setAttribute('aria-busy','false'); }
