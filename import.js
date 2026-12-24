const t = window.TrelloPowerUp.iframe();
const logEl = document.getElementById('log');
const runBtn = document.getElementById('runImport');
const fileInput = document.getElementById('csvFile');

let parsedRows = [];

const log = (msg) => {
  logEl.textContent += `\n${msg}`;
  logEl.scrollTop = logEl.scrollHeight;
};

// Simple CSV parser with double-quote support
function parseCSV(text) {
  const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
  if (lines.length < 2) return [];
  const splitLine = (line) => {
    const out = [];
    let cur = '';
    let inQuotes = false;
    for (let i = 0; i < line.length; i++) {
      const ch = line[i];
      if (ch === '"' && line[i + 1] === '"') { cur += '"'; i++; }
      else if (ch === '"') { inQuotes = !inQuotes; }
      else if (ch === ',' && !inQuotes) { out.push(cur.trim()); cur = ''; }
      else { cur += ch; }
    }
    out.push(cur.trim());
    return out;
  };
  const headers = splitLine(lines[0]).map((h) => h.toLowerCase());
  return lines.slice(1).map((line) => {
    const vals = splitLine(line);
    const obj = {};
    headers.forEach((h, idx) => { obj[h] = vals[idx] ?? ''; });
    return obj;
  });
}

fileInput.addEventListener('change', async (e) => {
  const file = e.target.files?.[0];
  logEl.textContent = '';
  if (!file) return;

  const content = await file.text();
  parsedRows = file.name.endsWith('.json') ? JSON.parse(content) : parseCSV(content);
  log(`Loaded ${parsedRows.length} rows from ${file.name}`);
  runBtn.disabled = parsedRows.length === 0;
});

function toIsoOrNull(val) {
  if (!val) return null;
  const d = new Date(val);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

runBtn.addEventListener('click', async () => {
  const key = document.getElementById('apiKey').value.trim();
  const token = document.getElementById('apiToken').value.trim();
  if (!key || !token) {
    log('ERROR: Please enter both API Key and Token.');
    return;
  }

  runBtn.disabled = true;
  const board = await t.board('id');
  const lists = await t.lists('id', 'name');
  const backlog = lists.find((l) => l.name.toLowerCase() === 'backlog');
  if (!backlog) {
    log('ERROR: "Backlog" list not found on this board.');
    runBtn.disabled = false;
    return;
  }

  // Fetch board members and labels to resolve names/usernames -> IDs
  const boardRes = await fetch(
    `https://api.trello.com/1/boards/${board.id}?members=all&labels=all&key=${encodeURIComponent(key)}&token=${encodeURIComponent(token)}`
  );
  const boardData = await boardRes.json();

  const memberMap = new Map();
  (boardData.members || []).forEach((m) => {
    memberMap.set(m.id.toLowerCase(), m.id);
    memberMap.set(m.username.toLowerCase(), m.id);
    memberMap.set(m.fullName.toLowerCase(), m.id);
  });

  const labelMap = new Map();
  (boardData.labels || []).forEach((l) => {
    labelMap.set(l.id.toLowerCase(), l.id);
    if (l.name) labelMap.set(l.name.toLowerCase(), l.id);
  });

  const splitMulti = (v) =>
    String(v || '')
      .split(/[;|,]/)
      .map((s) => s.trim().toLowerCase())
      .filter(Boolean);

  for (const [idx, row] of parsedRows.entries()) {
    const idMembers = splitMulti(row.members).map((m) => memberMap.get(m)).filter(Boolean);
    const idLabels = splitMulti(row.labels).map((l) => labelMap.get(l)).filter(Boolean);

    const params = new URLSearchParams({
      key,
      token,
      idList: backlog.id,
      name: row.title || `Card ${idx + 1}`,
      desc: row.desc || ''
    });

    const startIso = toIsoOrNull(row.start);
    const dueIso = toIsoOrNull(row.due);
    if (startIso) params.set('start', startIso);
    if (dueIso) params.set('due', dueIso);
    if (idMembers.length) params.set('idMembers', idMembers.join(','));
    if (idLabels.length) params.set('idLabels', idLabels.join(','));

    const res = await fetch('https://api.trello.com/1/cards', {
      method: 'POST',
      body: params
    });

    if (res.ok) {
      const card = await res.json();
      log(`[OK] ${card.name} -> ${card.shortUrl}`);
    } else {
      const errText = await res.text();
      log(`[ERR] Row ${idx + 1}: ${res.status} ${errText}`);
    }
  }

  runBtn.disabled = false;
  log('Import completed.');
});
