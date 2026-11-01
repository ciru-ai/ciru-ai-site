(() => {
  'use strict';
  const report = window.OPENROUTER_REPORT;
  const $ = id => document.getElementById(id);
  if (!report || !Array.isArray(report.models) || !Array.isArray(report.hours) || !Array.isArray(report.days)) {
    $('error').hidden = false;
    return;
  }
  const money = (value, digits = 2) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD', minimumFractionDigits: digits, maximumFractionDigits: digits }).format(value || 0);
  const number = value => new Intl.NumberFormat('en-US').format(value || 0);
  const active = new Set(report.models.map(model => model.id));
  const sum = bucket => report.models.reduce((total, model) => total + (active.has(model.id) ? Number(bucket.values?.[model.id]?.usd || 0) : 0), 0);
  const requests = bucket => report.models.reduce((total, model) => total + (active.has(model.id) ? Number(bucket.values?.[model.id]?.requests || 0) : 0), 0);
  const dateLabel = date => new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' }).format(new Date(`${date}T12:00:00Z`));
  const hourLabel = hour => new Intl.DateTimeFormat('en-US', { hour: '2-digit', minute: '2-digit', hourCycle: 'h23', timeZone: report.metadata.timezone || 'America/New_York', timeZoneName: 'short' }).format(new Date(hour.start));
  const partialText = bucket => bucket.partial ? ' · partial' : '';
  const text = (tag, value, className) => { const node = document.createElement(tag); node.textContent = value; if (className) node.className = className; return node; };
  const svgNode = (tag, attributes = {}, content) => {
    const node = document.createElementNS('http://www.w3.org/2000/svg', tag);
    for (const [key, value] of Object.entries(attributes)) node.setAttribute(key, value);
    if (content !== undefined) node.textContent = content;
    return node;
  };
  $('total').textContent = money(report.totalUsd);
  $('request-count').textContent = number(report.totalRequests);
  $('model-count').textContent = report.models.length;
  $('table-requests').textContent = number(report.totalRequests);
  $('table-total').textContent = money(report.totalUsd, 6);
  if (report.metadata.sourceNote) $('source-note').textContent = report.metadata.sourceNote;
  if (report.metadata.attributionNote) $('attribution-note').textContent = report.metadata.attributionNote;
  if (report.metadata.generatedAt) $('generated-at').textContent = `Snapshot generated ${new Intl.DateTimeFormat('en-US', { dateStyle: 'medium', timeStyle: 'long', timeZone: report.metadata.timezone || 'America/New_York' }).format(new Date(report.metadata.generatedAt))}`;

  for (const model of report.models) {
    const label = text('label', '', 'model-choice');
    label.style.setProperty('--model-color', model.color);
    const input = document.createElement('input');
    input.type = 'checkbox'; input.checked = true; input.value = model.id;
    input.addEventListener('change', () => { input.checked ? active.add(model.id) : active.delete(model.id); render(); });
    label.append(input, text('span', model.name)); $('model-controls').append(label);
    const row = document.createElement('tr');
    row.style.setProperty('--model-color', model.color);
    const name = document.createElement('th'); name.scope = 'row';
    const nameWrap = text('span', '', 'model-name'); const dot = text('span', '', 'model-dot'); dot.setAttribute('aria-hidden', 'true');
    nameWrap.append(dot, text('span', model.name)); name.append(nameWrap);
    const share = report.totalUsd ? model.totalUsd / report.totalUsd * 100 : 0;
    const shareCell = document.createElement('td'); const shareWrap = text('span', '', 'share-cell');
    const track = text('span', '', 'share-track'); track.setAttribute('aria-hidden', 'true'); const fill = text('span', '', 'share-fill'); fill.style.width = `${share}%`; track.append(fill);
    shareWrap.append(track, text('span', `${share.toFixed(1)}%`)); shareCell.append(shareWrap);
    row.append(name, text('td', number(model.requests)), shareCell, text('td', money(model.totalUsd, 6))); $('model-totals').append(row);
  }
  const allOption = text('option', 'All days · 168 hours'); allOption.value = 'all'; $('day-select').append(allOption);
  for (const day of report.days) {
    const option = text('option', `${dateLabel(day.date)}${partialText(day)} · ${money(day.totalUsd)}`); option.value = day.date; $('day-select').append(option);
  }
  $('day-select').value = report.days.reduce((highest, day) => day.totalUsd > highest.totalUsd ? day : highest, report.days[0]).date;
  $('day-select').addEventListener('change', render);

  function chart(target, buckets, hourly, allDays) {
    target.replaceChildren();
    const responsive = !allDays && (!hourly || buckets.length <= 9);
    const width = responsive ? Math.max(360, target.clientWidth) : allDays ? 1500 : 1080;
    const narrow = responsive && width < 600, height = hourly ? 330 : 306;
    const left = narrow ? 52 : 68, right = narrow ? 12 : 24, top = 28, bottom = hourly ? 68 : 58;
    const plotWidth = width - left - right, plotHeight = height - top - bottom;
    const max = Math.max(...buckets.map(sum), 0);
    const magnitude = max > 0 ? Math.pow(10, Math.floor(Math.log10(max))) : 1;
    const ceiling = max > 0 ? Math.ceil(max / magnitude * 2) / 2 * magnitude : 1;
    const svg = svgNode('svg', { viewBox: `0 0 ${width} ${height}`, class: `spend-chart${hourly ? ' hourly' : ''}${allDays ? ' all-days' : ''}${responsive ? ' fit-chart' : ''}${narrow ? ' narrow-chart' : ''}`, role: 'img', 'aria-label': `${hourly ? 'Hourly' : 'Daily'} spending by selected models. Exact values are available in the ${hourly ? 'hourly table below' : 'downloadable hourly CSV'}.` });
    for (let i = 0; i <= 4; i++) {
      const y = top + plotHeight * (1 - i / 4), value = ceiling * i / 4;
      svg.append(svgNode('line', { x1: left, y1: y, x2: width - right, y2: y, class: i ? 'grid-line' : 'base-line' }));
      svg.append(svgNode('text', { x: left - 12, y: y + 4, 'text-anchor': 'end' }, money(value, value > 0 && value < .01 ? 4 : 2)));
    }
    const slot = plotWidth / Math.max(1, buckets.length), barWidth = Math.max(2, slot * (hourly ? .72 : .48));
    buckets.forEach((bucket, index) => {
      const x = left + index * slot + (slot - barWidth) / 2;
      const group = svgNode('g');
      const label = hourly ? `${dateLabel(bucket.date)} ${hourLabel(bucket)}` : dateLabel(bucket.date);
      const title = [`${label}${partialText(bucket)}`, `${money(sum(bucket), 6)} · ${number(requests(bucket))} requests`, ...report.models.filter(model => active.has(model.id)).map(model => `${model.name}: ${money(bucket.values?.[model.id]?.usd, 6)} · ${number(bucket.values?.[model.id]?.requests)} requests`)];
      group.append(svgNode('title', {}, title.join('\n')));
      let running = 0;
      for (const model of report.models) {
        if (!active.has(model.id)) continue;
        const value = Number(bucket.values?.[model.id]?.usd || 0);
        if (value <= 0) continue;
        const barHeight = value / ceiling * plotHeight;
        group.append(svgNode('rect', { x, y: top + plotHeight - running - barHeight, width: barWidth, height: barHeight, fill: model.color, opacity: '.93' })); running += barHeight;
      }
      if (!running) group.append(svgNode('rect', { x: x + Math.max(0, (barWidth - 3) / 2), y: top + plotHeight - 2, width: Math.min(3, barWidth), height: 2, class: 'empty-mark' }));
      svg.append(group);
      const shouldLabel = !hourly || (!allDays && (buckets.length <= 9 || index % 2 === 0 || index === buckets.length - 1)) || (allDays && (index === 0 || bucket.date !== buckets[index - 1].date));
      if (shouldLabel) {
        const center = left + index * slot + slot / 2;
        const display = hourly && !allDays ? hourLabel(bucket).replace(':00', '') : dateLabel(bucket.date);
        svg.append(svgNode('text', { x: center, y: top + plotHeight + 24, 'text-anchor': 'middle', class: 'axis-label' }, display));
        if (bucket.partial && !allDays) svg.append(svgNode('text', { x: center, y: top + plotHeight + 42, 'text-anchor': 'middle', class: 'partial-label' }, 'partial'));
      }
    });
    target.append(svg);
  }

  function render() {
    const selected = $('day-select').value, allDays = selected === 'all';
    const hours = allDays ? report.hours : report.hours.filter(hour => hour.date === selected);
    const selectedModels = report.models.filter(model => active.has(model.id));
    chart($('daily-chart'), report.days, false, false); chart($('hourly-chart'), hours, true, allDays);
    $('daily-selected').textContent = `${money(report.days.reduce((total, day) => total + sum(day), 0))} shown`;
    $('hourly-selected').textContent = `${money(hours.reduce((total, hour) => total + sum(hour), 0))} · ${number(hours.reduce((total, hour) => total + requests(hour), 0))} requests`;
    $('hourly-caption').textContent = allDays ? `Every hourly bucket in chronological order. Scroll to explore ${report.hours.length} buckets across the 168-hour window; edge buckets are partial. Nov 1 includes separate 01:00 EDT and 01:00 EST hours.` : `${dateLabel(selected)} in New York time. ${selected === '2026-11-01' ? 'The clocks turn back: 01:00 EDT and 01:00 EST are separate hours. ' : ''}${hours.some(hour => hour.partial) ? 'The edge hour is partial; only usage inside the stated window is included. ' : ''}Hover a bar for exact model costs. Scroll horizontally on smaller screens.`;
    $('filter-note').textContent = !selectedModels.length ? 'No models selected. Select a model above to show its spending.' : selectedModels.length < report.models.length ? `Showing ${selectedModels.length} of ${report.models.length} models. Headline and model ledger retain the complete snapshot totals.` : 'Showing all models. Zero hours remain visible.';
    const head = $('hourly-table').querySelector('thead'), body = $('hourly-table').querySelector('tbody'); head.replaceChildren(); body.replaceChildren();
    const header = document.createElement('tr');
    for (const title of ['Date / hour · New York', ...selectedModels.map(model => `${model.name} · USD`), 'Total · USD', 'Requests']) { const th = text('th', title); th.scope = 'col'; header.append(th); } head.append(header);
    for (const hour of hours) {
      const row = document.createElement('tr'), th = text('th', `${dateLabel(hour.date)} · ${hourLabel(hour)}${partialText(hour)}`); th.scope = 'row'; row.append(th);
      for (const model of selectedModels) row.append(text('td', money(hour.values?.[model.id]?.usd, 6)));
      row.append(text('td', money(sum(hour), 6)), text('td', number(requests(hour)))); body.append(row);
    }
  }
  $('report-content').hidden = false;
  render();
  let resizeFrame;
  window.addEventListener('resize', () => {
    cancelAnimationFrame(resizeFrame);
    resizeFrame = requestAnimationFrame(render);
  });
})();
