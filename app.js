// Dashboard logic. Data comes from data.js (window.DATA), built by build_data.py.
// DATA.postings: one object per posting {id, title, company, group, level, years, source}
// DATA.skills:   one row per (posting, skill) {posting_id, skill, category, type, any_of, group, level}

const D = window.DATA;
const COLORS = { required: '#1f5fa8', preferred: '#7fb0e3', mentioned: '#c9d1da' };
const $ = (id) => document.getElementById(id);

// ---------- helpers ----------
// postings that match the Group + Level filters
function selectPostings(group, level) {
  return D.postings.filter(p =>
    (group === 'all' || p.group === group) &&
    (level === 'all' || group !== 'entry' || p.level === level));
}

// count, for each skill, how many of the given postings list it as required / preferred / mentioned
function countSkills(postings, category, typeFilter) {
  const ids = new Set(postings.map(p => p.id));
  const counts = {};
  for (const r of D.skills) {
    if (!ids.has(r.posting_id)) continue;
    if (category !== 'all' && r.category !== category) continue;
    if (typeFilter === 'required' && r.type !== 'required') continue;
    counts[r.skill] ??= { required: 0, preferred: 0, mentioned: 0, total: 0 };
    counts[r.skill][r.type] += 1;
    counts[r.skill].total += 1;
  }
  return Object.entries(counts).sort((a, b) => b[1].total - a[1].total || a[0].localeCompare(b[0]));
}

const pct = (n, d) => d ? Math.round(100 * n / d) : 0;
const postingsWithSkills = new Set(D.skills.map(r => r.posting_id));

// ---------- static parts ----------
const entry = D.postings.filter(p => p.group === 'entry');
const comp = D.postings.filter(p => p.group === 'comparison');
const emptyEntry = entry.filter(p => !postingsWithSkills.has(p.id));
$('n-entry').textContent = entry.length;
$('n-comp').textContent = comp.length;
$('n-all').textContent = D.postings.length;
$('n-empty').textContent = `${emptyEntry.length} of ${entry.length}`;

const entryTop = countSkills(entry, 'all', 'any');
const tiles = [
  [entry.length, 'entry-level postings (≤ 2 yrs)'],
  [comp.length, 'experienced postings (3+ yrs) for comparison'],
  [`${entryTop[0][0]} · ${pct(entryTop[0][1].total, entry.length)}%`, 'most named skill in entry postings'],
  [`${emptyEntry.length} / ${entry.length}`, 'entry postings that name no specific technology'],
];
$('tiles').innerHTML = tiles.map(([v, l]) => `<div class="tile"><div class="v">${v}</div><div class="l">${l}</div></div>`).join('');

// Findings: wording is mine; the numbers are read from the data so they stay correct if the data changes.
const n = (skill, group = entry) => countSkills(group, 'all', 'any').find(([s]) => s === skill)?.[1].total ?? 0;
const interns = entry.filter(p => p.level === 'intern/new grad');
const findings = [
  `<b>General-purpose languages lead.</b> Python appears in ${n('Python')} of ${entry.length} entry postings, C++ in ${n('C++')}, Java in ${n('Java')}. Big-company intern postings usually accept “any one of” several languages, so depth in one language matters more than a long list.`,
  `<b>Intern and new-grad postings test fundamentals, not frameworks.</b> Data structures and algorithms appear in ${n('Data structures', interns)} of ${interns.length} intern/new-grad postings; experienced postings instead ask for design patterns and system design.`,
  `<b>AI coding tools are now a listed skill.</b> ${n('AI coding tools')} entry postings name them, and two of them add that AI-generated code must be critically reviewed.`,
  `<b>Job titles are unreliable.</b> 34 of 35 Amazon postings titled “Software Development Engineer” required 3+ years — entry level had to be judged from the qualifications.`,
  `<b>Many small-employer postings name no technology at all</b> (${emptyEntry.length} of ${entry.length}), so a skills ranking says most about larger employers.`,
];
$('findings').innerHTML = findings.map(f => `<li>${f}</li>`).join('');

// category filter options
[...new Set(D.skills.map(r => r.category))].sort().forEach(c => $('f-cat').add(new Option(c, c)));

// postings table
$('t-posts').querySelector('tbody').innerHTML = D.postings.map(p =>
  `<tr><td>${p.id}</td><td>${p.title}</td><td>${p.company}</td><td>${p.group === 'entry' ? 'Entry' : 'Experienced'}</td><td>${p.level}</td><td>${p.years}</td><td>${p.source}</td></tr>`).join('');

// ---------- top skills chart (updates with filters) ----------
let topRows = [], topN = 0;
const topChart = new Chart($('c-top'), {
  type: 'bar',
  data: { labels: [], datasets: ['required', 'preferred', 'mentioned'].map(t => ({ label: t, data: [], backgroundColor: COLORS[t] })) },
  options: {
    indexAxis: 'y', maintainAspectRatio: false,
    scales: { x: { stacked: true, ticks: { callback: v => v + '%' } }, y: { stacked: true } },
    plugins: { tooltip: { callbacks: {
      label: c => `${c.dataset.label}: ${c.raw}% of postings`,
      // exact count, so the spreadsheet check (verify_top10.xlsx) can compare numbers, not rounded %
      footer: items => `named in ${topRows[items[0].dataIndex][1].total} of ${topN} postings`,
    } } },
  },
});

function updateTop() {
  const group = $('f-group').value, level = $('f-level').value;
  $('f-level').disabled = group !== 'entry';
  const posts = selectPostings(group, level);
  const rows = countSkills(posts, $('f-cat').value, $('f-type').value).slice(0, 15);
  topRows = rows; topN = posts.length;   // kept for the tooltip footer
  topChart.data.labels = rows.map(([s]) => s);
  for (const ds of topChart.data.datasets) ds.data = rows.map(([, c]) => pct(c[ds.label], posts.length));
  topChart.update();
  $('sel-note').textContent = `${posts.length} postings selected` + (posts.length < 5 ? ' — very small group, read with care.' : '.');
}
['f-group', 'f-level', 'f-cat', 'f-type'].forEach(id => $(id).addEventListener('change', updateTop));
updateTop();

// ---------- category comparison chart ----------
const cats = [...new Set(D.skills.map(r => r.category))].sort();
const catShare = (group) => {
  const rows = D.skills.filter(r => r.group === group);
  return cats.map(c => pct(rows.filter(r => r.category === c).length, rows.length));
};
new Chart($('c-cat'), {
  type: 'bar',
  data: { labels: cats, datasets: [
    { label: 'Entry-level', data: catShare('entry'), backgroundColor: '#1f5fa8' },
    { label: 'Experienced', data: catShare('comparison'), backgroundColor: '#d9822b' } ] },
  options: { maintainAspectRatio: false, scales: { y: { ticks: { callback: v => v + '%' } } } },
});

// ---------- validation box ----------
const V = window.VALIDATION;
$('validation').innerHTML = V
  ? `<p>I extracted skills by hand from ${V.summary.postings} postings <i>before</i> looking at the AI output, then compared.
       Items I was unsure were skills (soft skills, duty phrases) I marked “?” and counted separately.</p>
     <ul><li>AI found <b>${V.summary.matched}</b> of my <b>${V.summary.manual}</b> confident skills (recall ${Math.round(V.summary.recall * 100)}%).</li>
     <li>AI missed <b>${V.summary.missed}</b> — mostly items in “one or more of the following” or “bonus” lines, a language named only in a summary paragraph, and company product names.</li>
     <li>AI listed <b>${V.summary.extra}</b> skills I had not listed as confident; I had marked <b>${V.summary.extra_in_unsure}</b> of them as “?”.
       <b>${V.summary.fabricated}</b> were not found word-for-word in the posting; after reading, all were paraphrases — <b>${V.summary.fabricated_confirmed}</b> invented.</li>
     <li>Required / preferred / mentioned agreed for <b>${V.summary.type_same}</b> of ${V.summary.matched} matched skills.</li></ul>`
    + (V.top10_note ? `<p>${V.top10_note}</p>` : '')
  : `<p class="pending">Manual check of 10 postings in progress — results will appear here.</p>`;
