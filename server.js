const http = require('http');
const fs = require('fs');
const path = require('path');

const DATA_DIR = process.env.DATA_DIR || __dirname;
const DATA_FILE = path.join(DATA_DIR, 'ukoly.json');
const PORT = process.env.PORT || 3000;

function loadTasks() {
  if (!fs.existsSync(DATA_FILE)) return [];
  try {
    return JSON.parse(fs.readFileSync(DATA_FILE, 'utf8'));
  } catch {
    return [];
  }
}

function saveTasks(tasks) {
  fs.writeFileSync(DATA_FILE, JSON.stringify(tasks, null, 2), 'utf8');
}

function parseBody(req) {
  return new Promise((resolve, reject) => {
    let body = '';
    req.on('data', chunk => body += chunk);
    req.on('end', () => {
      try { resolve(JSON.parse(body)); }
      catch { reject(new Error('Invalid JSON')); }
    });
  });
}

function sendJSON(res, status, data) {
  res.writeHead(status, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify(data));
}

const server = http.createServer(async (req, res) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, POST, DELETE, PATCH, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type');

  if (req.method === 'OPTIONS') {
    res.writeHead(204);
    return res.end();
  }

  // Serve index.html
  if (req.method === 'GET' && req.url === '/') {
    const html = fs.readFileSync(path.join(__dirname, 'index.html'), 'utf8');
    res.writeHead(200, { 'Content-Type': 'text/html; charset=utf-8' });
    return res.end(html);
  }

  // GET /tasks — načíst všechny úkoly
  if (req.method === 'GET' && req.url === '/tasks') {
    return sendJSON(res, 200, loadTasks());
  }

  // POST /tasks — přidat úkol
  if (req.method === 'POST' && req.url === '/tasks') {
    const body = await parseBody(req);
    if (!body.text || !body.text.trim()) {
      return sendJSON(res, 400, { error: 'Text úkolu nesmí být prázdný.' });
    }
    const tasks = loadTasks();
    const newTask = {
      id: Date.now(),
      text: body.text.trim(),
      done: false,
      created: new Date().toISOString()
    };
    tasks.push(newTask);
    saveTasks(tasks);
    return sendJSON(res, 201, newTask);
  }

  // PATCH /tasks/:id — přepnout stav hotovo
  const patchMatch = req.url.match(/^\/tasks\/(\d+)$/);
  if (req.method === 'PATCH' && patchMatch) {
    const id = parseInt(patchMatch[1]);
    const tasks = loadTasks();
    const task = tasks.find(t => t.id === id);
    if (!task) return sendJSON(res, 404, { error: 'Úkol nenalezen.' });
    task.done = !task.done;
    saveTasks(tasks);
    return sendJSON(res, 200, task);
  }

  // DELETE /tasks/:id — smazat úkol
  const deleteMatch = req.url.match(/^\/tasks\/(\d+)$/);
  if (req.method === 'DELETE' && deleteMatch) {
    const id = parseInt(deleteMatch[1]);
    let tasks = loadTasks();
    const before = tasks.length;
    tasks = tasks.filter(t => t.id !== id);
    if (tasks.length === before) return sendJSON(res, 404, { error: 'Úkol nenalezen.' });
    saveTasks(tasks);
    return sendJSON(res, 200, { ok: true });
  }

  sendJSON(res, 404, { error: 'Nenalezeno.' });
});

server.listen(PORT, () => {
  console.log(`Server běží na http://localhost:${PORT}`);
});
