const { app, BrowserWindow, ipcMain, dialog, shell, Menu, nativeTheme } = require('electron');
const fs = require('node:fs');
const fsp = fs.promises;
const path = require('node:path');
const http = require('node:http');
const { pipeline } = require('node:stream');
const { createHash, randomBytes, randomUUID } = require('node:crypto');
const { spawn } = require('node:child_process');
const root = path.resolve(__dirname, '..');
const smoke = process.argv.includes('--smoke-test');
if (smoke) app.commandLine.appendSwitch('use-fake-device-for-media-stream');
if (smoke) app.setPath('userData', path.join(app.getPath('temp'), 'stroke-desktop-smoke'));
if (!smoke && process.env.STROKE_USER_DATA) app.setPath('userData', path.resolve(process.env.STROKE_USER_DATA));
let win, server, analyzer, origin, api, dirty = false, quitting = false;
let analyzerReady;
const launchedAt = performance.now();
const milestone = name => log(`Startup ${name}: ${Math.round(performance.now() - launchedAt)} ms`);
let projectPath = null, videoPath = null, updater = null, update = null, relaunch = false;
let processing = false;
let writeQueue = Promise.resolve(), snapshotText = null, snapshotted = null, closing = false;
const token = randomBytes(32).toString('hex');
const videos = new Map(), pending = new Map();
const data = () => app.getPath('userData');
const recoveryPath = () => path.join(data(), 'recovery.json');
const logPath = () => path.join(data(), 'desktop.log');
const themePath = () => path.join(data(), 'theme.json');
// The window background and the splash are painted before the renderer exists,
// so the shell needs its own copy of the theme. Same values as --page in
// app/globals.css. With no stored choice we follow the system, exactly as the
// bootstrap script in the page does.
const PAGE = { dark: '#151416', light: '#f3f0e9' };
function savedTheme() {
  try { const value = JSON.parse(fs.readFileSync(themePath(), 'utf8')); if (value === 'light' || value === 'dark') return value; } catch {}
  return null;
}
function storedTheme() { return savedTheme() ?? (nativeTheme.shouldUseDarkColors ? 'dark' : 'light'); }
function log(message) { fs.appendFileSync(logPath(), `${new Date().toISOString()} ${message}\n`); }
async function atomic(file, text) {
  const temp = `${file}.${randomUUID()}.tmp`;
  try { await fsp.writeFile(temp, text, 'utf8'); await fsp.rename(temp, file); }
  finally { await fsp.rm(temp, { force: true }); }
}
async function seedEliteDemo() {
  if (smoke || fs.existsSync(path.join(data(), '.elite-demo-seeded'))) return;
  if (['athletes.json', 'locations.json', 'practice.json'].some(name => fs.existsSync(path.join(data(), name)))) return;
  const source = path.join(app.isPackaged ? process.resourcesPath : root, app.isPackaged ? 'elite-demo' : 'desktop/demo/elite');
  const manifestFile = path.join(source, 'manifest.json');
  if (!fs.existsSync(manifestFile)) return;
  const manifest = JSON.parse(await fsp.readFile(manifestFile, 'utf8'));
  const destination = path.join(data(), 'Elite demo');
  const clips = path.join(destination, 'Clips');
  const projects = path.join(destination, 'Projects');
  await fsp.mkdir(destination, { recursive: true });
  await fsp.cp(path.join(source, 'Clips'), clips, { recursive: true });
  await fsp.cp(path.join(source, 'Projects'), projects, { recursive: true });
  const locations = Object.fromEntries(manifest.sessions.map(item => [
    path.join(projects, item.project),
    { video: path.join(clips, item.video), session: item.session },
  ]));
  await atomic(path.join(data(), 'athletes.json'), JSON.stringify(manifest.athletes));
  await atomic(path.join(data(), 'locations.json'), JSON.stringify(locations));
  await atomic(path.join(data(), '.elite-demo-seeded'), 'Stroke elite demo');
}
const PROJECT_BYTES = 192 * 1024 ** 2;
function projectText(text) {
  if (typeof text !== 'string' || Buffer.byteLength(text) > PROJECT_BYTES) throw Error('Projeto demasiado grande.');
  const p = JSON.parse(text);
  if (!p || typeof p !== 'object' || !p.video || !Array.isArray(p.frames)) throw Error('Projeto inválido.');
  return text;
}
async function readProject(file) {
  if ((await fsp.stat(file)).size > PROJECT_BYTES) throw Error('Projeto com mais de 192 MiB.');
  return projectText(await fsp.readFile(file, 'utf8'));
}
async function readState(name) {
  const file = path.join(data(), name);
  try {
    const value = JSON.parse(await fsp.readFile(file, 'utf8'));
    if (name === 'practice.json' && value === null) return null;
    if (!value || typeof value !== 'object' || Array.isArray(value) ||
        (name === 'practice.json' && (!Array.isArray(value.clips) || value.clips.some(c => !c || typeof c.file !== 'string'))))
      throw new SyntaxError();
    return value;
  } catch (e) {
    if (e.code === 'ENOENT') return null;
    if (!(e instanceof SyntaxError)) throw e;
    const backup = file + '.' + randomUUID() + '.bak';
    try { await fsp.rename(file, backup); }
    catch (error) { if (error.code === 'ENOENT') return null; throw error; }
    dialog.showErrorBox(name === 'practice.json' ? 'Fila danificada' : 'Histórico danificado',
      'Os projetos estão intactos. Usa Abrir projeto e Guarda para recuperar cada sessão. Cópia preservada em ' + backup);
    return null;
  }
}
async function locations() {
  return await readState('locations.json') ?? {};
}
function editLocations(edit) {
  const operation = writeQueue.catch(() => {}).then(async () => {
    const map = await locations();
    const result = await edit(map);
    await atomic(path.join(data(), 'locations.json'), JSON.stringify(map));
    return result;
  });
  writeQueue = operation;
  return operation;
}
function remember(summary, file = projectPath, video = videoPath) {
  if (!file) return;
  return editLocations(map => {
    if (summary?.clipId && summary.practiceId && !map[file]?.session) {
      const moved = Object.keys(map).find(key => map[key]?.session?.clipId === summary.clipId &&
        map[key].session.practiceId === summary.practiceId && !fs.existsSync(key));
      if (moved) {
        map[file] = map[moved];
        delete map[moved];
      }
    }
    const prior = map[file]?.session;
    const session = summary ? { ...summary, id: prior?.id || randomUUID() } : prior;
    map[file] = {video, session};
    return session;
  });
}
async function fingerprint(file) {
  const hash = createHash('sha256');
  for await (const chunk of fs.createReadStream(file)) hash.update(chunk);
  return hash.digest('hex');
}
async function videoDescriptor(file) {
  const stat = await fsp.stat(file);
  if (!stat.isFile() || stat.size > 1024 ** 3) throw Error('O limite do vídeo é 1 GB.');
  // The unguessable path is the capability: <video> cannot send the token header.
  const id = randomBytes(32).toString('hex'); videos.set(id, file);
  return { id, name: path.basename(file), size: stat.size, sha256: await fingerprint(file), url: `${origin}/video/${id}` };
}
let checkForUpdates = async () => {};
function sendUpdate(next) { update = next; win.webContents.send('stroke:update', update); }
function senderOK(event) { return win && event.sender === win.webContents && event.senderFrame?.url.startsWith(`${origin}/`); }
function handle(name, fn) {
  ipcMain.handle(`stroke:${name}`, (event, ...args) => {
    if (!senderOK(event)) throw Error('Invalid sender');
    return fn(...args);
  });
}
function installIPC() {
  handle('config', () => ({ token, version: app.getVersion(), update }));
  handle('installUpdate', () => { relaunch = true; win.close(); });
  handle('retryUpdate', () => { sendUpdate({ ...update, state: 'downloading' }); return checkForUpdates(); });
  handle('sessions', async () => Object.values(await locations()).flatMap(x => x?.session || []));
  const roster = path.join(data(), 'athletes.json');
  handle('athletes', async () => {
    try { return JSON.parse(await fsp.readFile(roster, 'utf8')); }
    catch (e) { if (e.code === 'ENOENT') return []; throw e; }
  });
  handle('saveAthletes', athletes => {
    if (!Array.isArray(athletes) || !athletes.every(a => typeof a?.id === 'string' && a.id.length <= 120 && typeof a.name === 'string' &&
        a.name.trim() && a.name.length <= 100 && typeof a.archived === 'boolean' && (a.language===undefined || ['pt','en'].includes(a.language)) &&
        [a.boat,a.squad,a.goal].every(v => v === undefined || (typeof v === 'string' && v.length <= 160)))) throw Error('Atleta inválido.');
    return atomic(roster, JSON.stringify(athletes.map(({id, name, archived, boat, squad, goal, language}) => ({id, name, archived, boat, squad, goal, language}))));
  });
  async function sessionFile(id) {
    const entry = Object.entries(await locations()).find(([,x]) => x?.session && x.session.id === id);
    if (!entry) throw Error('Sessão desconhecida.');
    return entry;
  }
  handle('removeSession', async id => {
    const [file, {session}] = await sessionFile(id);
    const exists = fs.existsSync(file);
    const canTrash = exists && file.toLowerCase().endsWith('.json');
    const buttons = ['Cancelar', 'Remover do histórico'];
    if (canTrash) buttons.push('Mover para a reciclagem');
    const { response } = await dialog.showMessageBox(win, {
      type: 'question', buttons, defaultId: 0, cancelId: 0, noLink: true,
      title: 'Remover projeto', message: session.name,
      detail: [file, exists ? 'Remover do histórico mantém o ficheiro do projeto.' : 'O ficheiro já não está nesta localização.',
        'O vídeo original será mantido.'].join('\n\n'),
    });
    if (!response) return false;
    return editLocations(async map => {
      if (map[file]?.session?.id !== id) return false;
      if (response === 2 && canTrash) {
        await readProject(file);
        await shell.trashItem(file);
        delete map[file];
      } else delete map[file].session;
      return true;
    });
  });
  handle('compareProject', async id => {
    const [file, {video}] = await sessionFile(id);
    let descriptor = null;
    if (video) {
      try { descriptor = await videoDescriptor(video); } catch { /* Relink in the comparison window. */ }
    }
    return { text: await readProject(file), video: descriptor };
  });
  handle('openProject', async sessionId => {
    let file, location;
    if (sessionId !== undefined) {
      [file, location] = await sessionFile(sessionId);
    } else {
      const result = await dialog.showOpenDialog(win, { title: 'Abrir projeto', filters: [{ name: 'Projeto Stroke', extensions: ['json'] }], properties: ['openFile'] });
      if (result.canceled) return null;
      file = result.filePaths[0];
      location = (await locations())[file];
    }
    const text = await readProject(file);
    const id = randomUUID(); pending.set(id, { file, video: typeof location === 'string' ? location : location?.video });
    return { id, text, sessionId:location?.session?.id };
  });
  handle('adoptProject', async (id, hash) => {
    const entry = pending.get(id); if (!entry) throw Error('Projeto desconhecido.');
    pending.delete(id); projectPath = entry.file; videoPath = entry.video;
    const selected = videoPath && hash ? await videoDescriptor(videoPath).catch(()=>null) : null;
    if (projectPath && (!hash || selected?.sha256 !== hash)) {
      const file = projectPath;
      await editLocations(map => {
        if (map[file]?.session) map[file].session.state = 'Verificar original';
      });
    }
    return selected;
  });
  handle('saveBatch', async (text, id, summary) => {
    projectText(text);
    if (!videos.has(id)) throw Error('Vídeo desconhecido.');
    const folder = path.join(smoke ? data() : app.getPath('documents'), 'Stroke');
    await fsp.mkdir(folder, {recursive:true});
    const base = String(summary.name).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0,60);
    const file = path.join(folder, base + '-' + randomUUID() + '.stroke.json');
    await atomic(file, text);
    return remember(summary, file, videos.get(id));
  });
  async function pickVideos(multiple) {
    const result = await dialog.showOpenDialog(win, { title: 'Escolher vídeo', filters: [{ name: 'Vídeo', extensions: ['mp4', 'mov', 'm4v', 'webm', 'avi', 'mkv'] }], properties: multiple ? ['openFile','multiSelections'] : ['openFile'] });
    if (result.canceled) return {files:[], failed:[]};
    const results = await Promise.allSettled(result.filePaths.map(videoDescriptor));
    return {files:results.flatMap(r => r.status === 'fulfilled' ? [r.value] : []),
      failed:results.flatMap((r,i) => r.status === 'rejected' ? [path.basename(result.filePaths[i])] : [])};
  }
  handle('openVideos', () => pickVideos(true));
  handle('openVideo', async () => {
    const {files,failed} = await pickVideos(false);
    if (failed.length) throw Error('Vídeo indisponível ou superior a 1 GB.');
    return files[0] ?? null;
  });
  const practiceFile = path.join(data(), 'practice.json');
  handle('savePractice', (value, running) => {
    processing = !!running;
    const saved = value && {...value, clips:value.clips.map(c => {
      const file = videos.get(c.file.id);
      if (!file) throw Error('Vídeo desconhecido.');
      return {...c, file, size:c.file.size, sha256:c.file.sha256};
    })};
    writeQueue = writeQueue.catch(() => {}).then(() => atomic(practiceFile, JSON.stringify(saved)));
    return writeQueue;
  });
  handle('practice', async () => {
    const value = await readState('practice.json');
    if (!value) return null;
    const sessions = Object.values(await locations()).flatMap(x => x?.session || []);
    value.clips = await Promise.all(value.clips.map(async c => {
      const session = sessions.find(s => s.id === c.sessionId) ??
        sessions.find(s => s.clipId === c.id && s.practiceId === value.id);
      try {
        const file = await videoDescriptor(c.file);
        if (file.size !== c.size || file.sha256 !== c.sha256) throw Error('Vídeo alterado');
        return {...c,file,sessionId:session?.id,status:session ? 'Processado' : value.started ? 'Por retomar' : 'Em espera'};
      } catch {
        const id = randomUUID();
        videos.set(id,c.file);
        return {...c,sessionId:session?.id,file:{id,name:path.basename(c.file),size:c.size,sha256:c.sha256,url:''},status:'Original indisponível'};
      }
    }));
    return value;
  });
  handle('rememberVideo', async (id) => {
    if (!videos.has(id)) throw Error('Vídeo desconhecido.');
    videoPath = videos.get(id); await remember();
  });
  handle('verifyVideo', async (id, hash) => {
    if (await fingerprint(videos.get(id)) !== hash) throw Error('O vídeo mudou. Abre o original ou cria uma sessão nova.');
  });
  handle('resetProject', () => { projectPath = null; videoPath = null; });
  handle('saveProject', async (text, name, summary) => {
    projectText(text);
    let destination = projectPath;
    if (!destination) {
      const result = await dialog.showSaveDialog(win, { title: 'Guardar projeto', defaultPath: `${String(name).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'stroke'}.stroke.json`, filters: [{ name: 'Projeto Stroke', extensions: ['stroke.json'] }] });
      if (result.canceled || !result.filePath) return false;
      destination = result.filePath;
    }
    if (path.extname(destination).toLowerCase() !== '.json') throw Error('Guarda o projeto como ficheiro JSON.');
    await atomic(destination, text); projectPath = destination; await remember(summary);
    return true;
  });
  handle('saveImage', async (data, name) => {
    const bytes = data instanceof Uint8Array ? Buffer.from(data) : null;
    const png = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];
    if (!bytes || bytes.length > 64 * 1024 ** 2 || !png.every((b, i) => bytes[i] === b)) throw Error('Imagem inválida.');
    const base = String(name).replace(/\.png$/i, '').replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'stroke';
    const result = await dialog.showSaveDialog(win, { title: 'Exportar imagem', defaultPath: `${base}.png`, filters: [{ name: 'Imagem PNG', extensions: ['png'] }] });
    if (result.canceled || !result.filePath) return false;
    if (path.extname(result.filePath).toLowerCase() !== '.png') throw Error('Guarda a imagem como PNG.');
    await atomic(result.filePath, bytes);
    return true;
  });
  handle('saveReport', async (name, height) => {
    if (!Number.isInteger(height) || height<200 || height>5000 ||
        !await win.webContents.executeJavaScript("!!document.querySelector('dialog[open] .stroke-sheet')"))
      throw Error('Pré-visualiza o relatório antes de guardar.');
    const pdf = await win.webContents.printToPDF({
      printBackground:true, preferCSSPageSize:true, pageSize:{width:400/96,height:(height+4)/96},
      margins:{top:0,bottom:0,left:0,right:0}
    });
    return saveExport(pdf,name,'pdf');
  });
  handle('saveExport', async (data, name, ext) => {
    if (!(data instanceof Uint8Array) || data.length > 512 * 1024 ** 2 ||
        (ext !== 'mp4' && ext !== 'csv' && ext !== 'm4a') ||
        (ext !== 'csv' && Buffer.from(data.buffer, data.byteOffset, data.length).toString('ascii', 4, 8) !== 'ftyp'))
      throw Error('Exportação inválida ou superior a 512 MiB.');
    return saveExport(data,name,ext);
  });
  async function saveExport(data,name,ext) {
    const base = String(name).replace(/[^a-zA-Z0-9_-]/g, '_').slice(0, 80) || 'stroke';
    const result = await dialog.showSaveDialog(win, { title: 'Guardar '+ext.toUpperCase(), defaultPath: base + '.' + ext,
      filters: [{ name: ext.toUpperCase(), extensions: [ext] }] });
    if (result.canceled || !result.filePath) return false;
    if (path.extname(result.filePath).toLowerCase() !== '.' + ext) throw Error('Escolhe outro nome para o ficheiro.');
    if (ext === 'mp4' && fs.existsSync(result.filePath)) {
      const sources = new Set([videoPath,...videos.values(),...Object.values(await locations()).map(x => typeof x === 'string' ? x : x.video)]);
      const destination = (await fsp.realpath(result.filePath)).toLowerCase();
      for (const source of sources) {
        if (source && fs.existsSync(source) && (await fsp.realpath(source)).toLowerCase() === destination)
          throw Error('Este ficheiro é um vídeo original. Escolhe outro nome para o relatório.');
      }
    }
    await atomic(result.filePath, data);
    return true;
  }
  handle('snapshot', (text, isDirty) => {
    projectText(text);
    // Only the newest snapshot matters: a queued write takes the latest text.
    const queued = snapshotText !== null;
    snapshotText = JSON.stringify({ text, dirty: !!isDirty, file: projectPath, video: videoPath });
    if (!queued) writeQueue = writeQueue.catch(() => {}).then(() => { const next = snapshotText; snapshotText = null; return atomic(recoveryPath(), next); });
    snapshotted?.();
    return writeQueue;
  });
  handle('recover', async () => {
    let previous;
    try { previous = JSON.parse(await fsp.readFile(recoveryPath(), 'utf8')); } catch { return null; }
    if (!previous.dirty) return null;
    const result = await dialog.showMessageBox(win, { type: 'question', title: 'Recuperar trabalho', message: 'Há alterações por guardar da última sessão.', buttons: ['Recuperar', 'Descartar'], defaultId: 0, cancelId: 0 });
    if (result.response !== 0) { await fsp.rm(recoveryPath(), { force: true }); return null; }
    const id = randomUUID(); pending.set(id, { file: previous.file, video: previous.video });
    return { id, text: projectText(previous.text) };
  });
  ipcMain.on('stroke:dirty', (event, value) => { if (senderOK(event)) dirty = !!value; });
  ipcMain.on('stroke:theme', (event, value) => {
    if (!senderOK(event) || (value !== 'light' && value !== 'dark')) return;
    win.setBackgroundColor(PAGE[value]);
    writeQueue = writeQueue.catch(() => {}).then(() => atomic(themePath(), JSON.stringify(value)));
  });
}
async function startServer() {
  const ui = app.isPackaged ? path.join(process.resourcesPath, 'ui') : path.join(root, 'app', 'desktop-dist');
  server = http.createServer(async (req, res) => {
    try {
      if (req.headers.host !== new URL(origin).host) { res.writeHead(403).end(); return; }
      if (req.url.startsWith('/api/') && ['GET', 'POST', 'DELETE'].includes(req.method)) { await proxy(req, res); return; }
      if (!['GET', 'HEAD'].includes(req.method)) { res.writeHead(403).end(); return; }
      const pathname = decodeURIComponent(new URL(req.url, origin).pathname);
      const send = (mime, length) => {
        res.setHeader('Content-Type', mime); res.setHeader('Content-Length', length);
        res.setHeader('X-Content-Type-Options', 'nosniff');
        res.setHeader('Content-Security-Policy', `default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; media-src 'self' blob: data:; connect-src 'self' blob:; object-src 'none'; frame-src 'none'; base-uri 'none'`);
      };
      if (pathname === '/theme.js') {
        // The listening port is new on every launch, so the page origin — and
        // with it localStorage — is too, and the page cannot remember the theme
        // by itself. Seed the choice from the shell's durable copy, then hand
        // over the same bootstrap the browser build uses.
        const saved = savedTheme();
        const seed = saved ? `try{localStorage.setItem('stroke:theme',${JSON.stringify(saved)})}catch(e){}\n` : '';
        const body = seed + await fsp.readFile(path.join(ui, 'theme.js'), 'utf8');
        send('text/javascript', Buffer.byteLength(body));
        if (req.method === 'HEAD') res.end(); else res.end(body);
        return;
      }
      const isVideo = pathname.startsWith('/video/');
      const file = isVideo ? videos.get(pathname.slice(7)) : path.resolve(ui, `.${pathname === '/' ? '/index.html' : pathname}`);
      if (!file || (!isVideo && !file.startsWith(ui + path.sep))) { res.writeHead(404).end(); return; }
      const stat = await fsp.stat(file);
      if (!stat.isFile()) { res.writeHead(404).end(); return; }
      const mime = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.png': 'image/png' }[path.extname(file)] || 'application/octet-stream';
      let start = 0, end = stat.size - 1;
      const range = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
      if (range && (range[1] || range[2])) {
        if (range[1]) { start = Number(range[1]); if (range[2]) end = Math.min(Number(range[2]), end); }
        else start = Math.max(0, stat.size - Number(range[2]));
        if (start > end) { res.writeHead(416, { 'Content-Range': `bytes */${stat.size}` }).end(); return; }
        res.statusCode = 206; res.setHeader('Content-Range', `bytes ${start}-${end}/${stat.size}`);
      }
      res.setHeader('Accept-Ranges', 'bytes');
      send(mime, end - start + 1);
      if (req.method === 'HEAD') res.end(); else pipeline(fs.createReadStream(file, { start, end }), res, () => {});
    } catch { res.writeHead(404).end(); }
  });
  // Uploads of up to 1 GB pass through the analyzer proxy.
  server.requestTimeout = 0;
  await new Promise((resolve, reject) => { server.once('error', reject); server.listen(0, '127.0.0.1', resolve); });
  origin = `http://127.0.0.1:${server.address().port}`;
}
// The renderer reaches the analyzer through its own origin, so the document CSP
// never needs the analyzer's port and the editor can load before it is ready.
async function proxy(req, res) {
  try { await analyzerReady; } catch { res.writeHead(503).end(); return; }
  const headers = {};
  for (const name of ['content-type', 'content-length', 'x-stroke-token', 'origin']) if (req.headers[name]) headers[name] = req.headers[name];
  const upstream = http.request(`${api}${req.url.slice(4)}`, { method: req.method, headers }, answer => {
    res.writeHead(answer.statusCode, { 'Content-Type': answer.headers['content-type'] || 'application/json' });
    pipeline(answer, res, () => {});
  });
  upstream.on('error', () => { if (!res.headersSent) res.writeHead(502); res.end(); });
  pipeline(req, upstream, () => {});
}
async function startAnalyzer() {
  const command = app.isPackaged
    ? path.join(process.resourcesPath, 'analyzer', process.platform === 'win32' ? 'stroke-analyzer.exe' : 'stroke-analyzer')
    : path.join(root, '.venv', ...(process.platform === 'win32' ? ['Scripts', 'python.exe'] : ['bin', 'python']));
  const args = app.isPackaged ? [] : ['-m', 'backend.desktop_entry'];
  const temp = path.join(data(), 'analysis-temp'); await fsp.mkdir(temp, { recursive: true });
  // This directory is exclusively owned by this single-instance app.
  for (const file of await fsp.readdir(temp)) if (/^tmp.*\.mp4$/.test(file)) await fsp.rm(path.join(temp, file), { force: true });
  const cache = path.join(data(), 'cache', 'matplotlib');
  await fsp.mkdir(cache, { recursive: true });
  milestone('analyzer-spawn');
  analyzer = spawn(command, args, { cwd: app.isPackaged ? process.resourcesPath : root, windowsHide: true, env: { ...process.env, STROKE_TOKEN: token, STROKE_ORIGIN: origin, STROKE_MPL_CACHE: cache, TEMP: temp, TMP: temp, TMPDIR: temp }, stdio: ['pipe', 'pipe', 'pipe'] });
  analyzer.stderr.on('data', chunk => log(chunk.toString()));
  analyzer.on('exit', (code) => {
    log(`Analyzer exited (${code})`);
    if (!quitting && api && !smoke) { dialog.showErrorBox('Stroke', 'O detetor parou. Guarda o projeto e reinicia o Stroke.'); }
  });
  await new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(Error('O detetor não arrancou em 90 segundos.')), 90000);
    let buffer = '';
    analyzer.once('error', err => { clearTimeout(timer); reject(err); });
    analyzer.once('exit', code => { clearTimeout(timer); reject(Error(`O detetor terminou (${code}).`)); });
    analyzer.stdout.on('data', chunk => {
      log(chunk.toString().trim());
      buffer += chunk.toString();
      const match = buffer.match(/STROKE_READY=(\{[^\n]+\})/);
      if (match) { api = `http://127.0.0.1:${JSON.parse(match[1]).port}`; clearTimeout(timer); resolve(); }
    });
  });
  const response = await fetch(`${api}/health`, { headers: { 'X-Stroke-Token': token } });
  if (!response.ok || !(await response.json()).modelReady) throw Error('O modelo de deteção não está disponível.');
  milestone('analyzer-ready');
}
// The renderer debounces snapshots; ask for the newest one before closing.
function flushSnapshot() {
  return new Promise(resolve => { snapshotted = resolve; win.webContents.send('stroke:flush'); setTimeout(resolve, 1500); });
}
async function stop() {
  quitting = true;
  await writeQueue.catch(() => {});
  if (analyzer && analyzer.exitCode === null) {
    analyzer.stdin.end();
    await Promise.race([new Promise(resolve => analyzer.once('exit', resolve)), new Promise(resolve => setTimeout(resolve, 7000))]);
    if (analyzer.exitCode === null) analyzer.kill();
  }
  server?.close();
  if (updater) updater.quitAndInstall(true, relaunch); else app.exit();
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.show(); win.focus(); } });
  app.on('before-quit', event => { if (!quitting) { event.preventDefault(); win ? win.close() : void stop(); } });
  app.on('window-all-closed', () => { if (!quitting) void stop(); });
  app.whenReady().then(async () => {
    await fsp.mkdir(data(), { recursive: true });
    await seedEliteDemo();
    if (smoke) await fsp.rm(recoveryPath(), { force: true });
    if (fs.existsSync(logPath()) && fs.statSync(logPath()).size > 2 * 1024 ** 2) await fsp.rename(logPath(), logPath() + '.previous').catch(() => {});
    log(`Stroke ${app.getVersion()} ${process.platform} ${process.arch}`);
    const theme = storedTheme();
    win = new BrowserWindow({ width: 1440, height: 940, minWidth: 900, minHeight: 650, backgroundColor: PAGE[theme], title: `Stroke ${app.getVersion()}`, icon: path.join(__dirname, 'icon.png'), show: !smoke, webPreferences: { preload: path.join(__dirname, 'preload.cjs'), contextIsolation: true, sandbox: true, nodeIntegration: false } });
    win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    win.webContents.on('will-navigate', (event, url) => { if (url !== origin + '/') event.preventDefault(); });
    win.webContents.session.setPermissionRequestHandler((wc, permission, callback, details) => {
      callback(wc === win.webContents && permission === 'media' && details.isMainFrame &&
        details.requestingUrl.startsWith(origin + '/') && details.mediaTypes?.length === 1 && details.mediaTypes[0] === 'audio');
    });
    win.on('close', async event => {
      if (quitting) return;
      event.preventDefault();
      if (closing) return;
      if (processing && dialog.showMessageBoxSync(win, {type:'question', message:'Interromper a deteção do treino?', detail:'Podes retomar os vídeos em falta na próxima abertura.', buttons:['Continuar deteção','Interromper e fechar'], defaultId:0, cancelId:0}) !== 1) { relaunch = false; return; }
      if (dirty && dialog.showMessageBoxSync(win, { type: 'question', title: 'Fechar o Stroke?', message: 'Tens alterações por guardar.', detail: 'Volta ao editor para guardar. A cópia de recuperação fica disponível na próxima abertura.', buttons: ['Voltar ao editor', 'Fechar'], defaultId: 0, cancelId: 0 }) !== 1) { relaunch = false; return; }
      closing = true;
      await flushSnapshot();
      void stop();
    });
    Menu.setApplicationMenu(Menu.buildFromTemplate([
      { label: 'Stroke', submenu: [{ label: `Versão ${app.getVersion()}`, enabled: false }, { type: 'separator' }, { label: 'Sair', click: () => win.close() }] },
      { label: 'Editar', submenu: [{ role: 'cut', label: 'Cortar' }, { role: 'copy', label: 'Copiar' }, { role: 'paste', label: 'Colar' }, { role: 'selectAll', label: 'Selecionar tudo' }] },
      { label: 'Ver', submenu: [{ role: 'resetZoom', label: 'Tamanho original' }, { role: 'zoomIn', label: 'Ampliar' }, { role: 'zoomOut', label: 'Reduzir' }, { role: 'togglefullscreen', label: 'Ecrã inteiro' }] },
      { label: 'Ajuda', submenu: [{ label: 'Exportar diagnóstico…', click: async () => { const result = await dialog.showSaveDialog(win, { defaultPath: `Stroke-${app.getVersion()}-diagnostico.txt` }); if (!result.canceled) await fsp.copyFile(logPath(), result.filePath).catch(err => dialog.showErrorBox('Stroke', err.message)); } }] },
    ]));
    await win.loadFile(path.join(__dirname, 'loading.html'), { query: { theme } });
    const fail = async err => {
      if (quitting) return;
      log(err.stack || err.message);
      if (smoke) {
        await fsp.writeFile(path.join(data(), 'smoke-failure.txt'), await win.webContents.executeJavaScript('document.body.innerText').catch(() => 'Renderer unavailable'));
      }
      if (smoke) await fsp.writeFile(path.join(data(), 'smoke-result.json'), JSON.stringify({ ok: false, error: err.message }));
      else dialog.showErrorBox('Não foi possível abrir o Stroke', `${err.message}\n\nDiagnóstico: ${logPath()}`);
      await stop();
    };
    try {
      await startServer();
      analyzerReady = startAnalyzer();
      analyzerReady.catch(fail);
      installIPC();
      await win.loadURL(origin);
      milestone('editor-loaded');
      if (app.isPackaged && process.platform === 'win32' && !smoke) {
        const { autoUpdater } = require('electron-updater');
        autoUpdater.logger = { info: log, warn: log, error: log };
        autoUpdater.autoInstallOnAppQuit = false;
        autoUpdater.on('update-available', ({ version, releaseNotes, files }) => {
          // publish_desktop.py writes CHANGELOG.md's section into latest.yml as one bullet per line.
          const notes = String(releaseNotes ?? '').split('\n').map(line => line.replace(/^\s*[-*]\s*/, '').trim()).filter(Boolean);
          sendUpdate({ state: 'downloading', version, notes, percent: 0, transferred: 0, total: files[0]?.size ?? 0 });
        });
        autoUpdater.on('update-not-available', () => { if (update) sendUpdate(null); });
        autoUpdater.on('download-progress', ({ percent, transferred, total }) => {
          if (Math.floor(percent) !== update.percent) sendUpdate({ ...update, percent: Math.floor(percent), transferred, total });
        });
        autoUpdater.on('update-downloaded', ({ version }) => {
          log(`Update ${version} downloaded; installing on quit`);
          updater = autoUpdater;
          sendUpdate({ ...update, state: 'ready', percent: 100 });
        });
        checkForUpdates = () => autoUpdater.checkForUpdates().then(result => result?.downloadPromise).catch(err => {
          log(`Update failed: ${err.message}`);
          // Offline at launch stays silent; only a download that had started offers a retry.
          // The blockmap copy can still reject after update-downloaded; the installer is usable.
          if (update && update.state !== 'ready') sendUpdate({ ...update, state: 'error' });
        });
        void checkForUpdates();
      }
      if (smoke) {
        await analyzerReady;
        await new Promise(resolve => setTimeout(resolve, 1500));
        const result = await win.webContents.executeJavaScript(`({ title: document.title, text: document.body.innerText, bridge: !!window.strokeDesktop })`);
        if (!result.bridge || !result.text.includes('Abrir projeto')) throw Error('Desktop renderer smoke test failed.');
        const checks = await require('./smoke.cjs')({ win, dialog, api, token, data: data() });
        await fsp.writeFile(path.join(data(), 'smoke-result.json'), JSON.stringify({ ok: true, version: app.getVersion(), checks, ...result }));
        await win.webContents.capturePage().then(img => fsp.writeFile(path.join(data(), 'smoke.png'), img.toPNG()));
        await stop();
      }
    } catch (err) { await fail(err); }
  });
}
