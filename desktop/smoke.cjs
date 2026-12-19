// Integration checks run only with --smoke-test and explicit local fixtures.
const fs = require('node:fs/promises');
const path = require('node:path');
const assert = require('node:assert/strict');
module.exports = async function smokeTest({ win, dialog, api, token, data }) {
  const capture = async name => {
    if (!process.env.STROKE_SCREENSHOT_DIR) return;
    await fs.mkdir(process.env.STROKE_SCREENSHOT_DIR, { recursive: true });
    const image = await win.webContents.capturePage();
    await fs.writeFile(path.join(process.env.STROKE_SCREENSHOT_DIR, name), image.toPNG());
  };
  const run = async code => {
    const result = await win.webContents.executeJavaScript(`(async () => { try { return { value: await (${code}) }; } catch (e) { return { error: String(e) }; } })()`);
    if (result.error) throw Error(`${result.error}; script: ${code.slice(0, 160)}`);
    return result.value;
  };
  const waitFor = async (code, timeout = 20000) => {
    const deadline = Date.now() + timeout;
    while (Date.now() < deadline) { if (await run(code)) return; await new Promise(r => setTimeout(r, 150)); }
    throw Error(`Timed out: ${code} ${await run('document.body.innerText.slice(-1200)')}`);
  };
  const click = label => run(`(() => { const b = [...document.querySelectorAll('button')].find(b => { const copy = b.cloneNode(true); copy.querySelectorAll('.sr-only').forEach(n => n.remove()); return copy.textContent.trim() === ${JSON.stringify(label)}; }); if (!b || b.disabled) throw Error('Button unavailable: ' + ${JSON.stringify(label)}); b.click(); })()`);
  const settle = () => run(`new Promise(resolve => setTimeout(resolve, 2000))`);
  assert.equal((await fetch(`${api}/health`)).status, 401);
  assert.equal((await fetch(`${api}/health`, { headers: { 'X-Stroke-Token': token, Origin: 'https://unrelated.example' } })).status, 403);
  assert.equal((await fetch(`${api}/health`, { headers: { 'X-Stroke-Token': token } })).status, 200);
  const checks = ['renderer', 'authenticated analyzer', 'foreign origin rejected'];
  // Main-process fetch bypasses the document CSP. Exercise the actual renderer
  // on every CI run, even without a personal project/video fixture.
  const rendererHealth = await run(`(async () => {
    const {token}=await window.strokeDesktop.config();
    const response=await fetch('/api/health',{headers:{'X-Stroke-Token':token}});
    if (!response.ok) throw Error('Renderer analyzer health: '+response.status);
    return response.json();
  })()`);
  assert.equal(rendererHealth.ok,true);
  assert.equal(rendererHealth.modelReady,true);
  await waitFor(`!document.body.innerText.includes('Detetor desligado')`);
  checks.push('renderer-to-analyzer connection under document CSP');
  assert.equal(await run(`fetch('/api/health').then(r => r.status)`), 401);
  assert.equal(await run(`fetch('/index.html', { headers: { Range: 'bytes=0-9' } }).then(async r => r.status + ' ' + (await r.text()).length)`), '206 10');
  checks.push('proxy keeps analyzer auth', 'byte ranges');
  if (process.env.STROKE_SMOKE_ANALYSIS_VIDEO) {
    const clip = await fs.readFile(process.env.STROKE_SMOKE_ANALYSIS_VIDEO);
    for (const quality of ['standard', 'detailed']) {
      const form = new FormData();
      form.set('file', new Blob([clip], { type: 'video/mp4' }), 'smoke.mp4');
      form.set('start', '0'); form.set('end', '1'); form.set('quality', quality);
      const headers = { 'X-Stroke-Token': token };
      const response = await fetch(`${api}/analyze`, { method: 'POST', headers, body: form });
      assert.equal(response.status, 200, await response.clone().text());
      const { id } = await response.json();
      let job;
      const deadline = Date.now() + 90000;
      do {
        await new Promise(resolve => setTimeout(resolve, 200));
        job = await (await fetch(`${api}/jobs/${id}`, { headers })).json();
      } while (['queued', 'running'].includes(job.status) && Date.now() < deadline);
      assert.equal(job.status, 'done', JSON.stringify(job));
      assert(job.result.frames.length > 0);
      checks.push(`packaged video decoding and ${quality} inference`);
    }
  }
  if (!process.env.STROKE_SMOKE_PROJECT || !process.env.STROKE_SMOKE_VIDEO) return checks;
  let nextOpen = process.env.STROKE_SMOKE_PROJECT;
  const saved = path.join(data, 'smoke-saved.stroke.json');
  // Never overwrite the input fixture; the app opens a test-owned copy.
  const fixture = path.join(data, `fixture-${Date.now()}.stroke.json`);
  await fs.copyFile(nextOpen, fixture); nextOpen = fixture;
  dialog.showOpenDialog = async () => ({ canceled: false, filePaths: [nextOpen] });
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: saved });
  dialog.showMessageBox = async () => ({ response: 0 });
  await waitFor("document.querySelector('.library nav')");
  nextOpen = process.env.STROKE_SMOKE_VIDEO;
  await capture('library.png');
  await click('Adicionar');
    const athlete = process.env.STROKE_SMOKE_ATHLETE || ('Atleta ' + Date.now());
  await run(`document.querySelector('input[name=name]').value = '${athlete}'`);
  await click('Criar atleta');
  await waitFor(`document.querySelector('h1')?.innerText === '${athlete}'`);
  if (process.env.STROKE_SMOKE_COACH) {
    await click('Perfil');
    await run(`document.querySelector('input[name=boat]').value='K1'`);
    await click('Guardar perfil');
    await waitFor("document.body.innerText.includes('K1')");
    const teammate = athlete + ' B';
    await click('Adicionar');
    await run(`document.querySelector('input[name=name]').value = '${teammate}'`);
    await click('Criar atleta');
    await waitFor(`document.querySelector('h1')?.innerText === '${teammate}'`);
    const teammateVideo = path.join(data,`teammate-${Date.now()}.mp4`);
    await fs.copyFile(process.env.STROKE_SMOKE_ANALYSIS_VIDEO,teammateVideo);
    dialog.showOpenDialog = async () => ({canceled:false,filePaths:[nextOpen,teammateVideo]});
    await click('Novo treino');
    await waitFor("document.body.innerText.includes('Iniciar deteção')");
    await run(`(() => {
      const inputs = document.querySelectorAll('.library select[aria-label^="Atleta ·"]');
      if (inputs.length!==2 || [...inputs].some(e=>e.value)) throw Error('Batch assignments must start empty');
      inputs.forEach((select,i)=>{
        select.value=[...select.options].find(o=>o.text===(i?'${teammate}':'${athlete}')).value;
        select.dispatchEvent(new Event('change',{bubbles:true}));
      });
    })()`);
    await settle();
    await capture('practice.png');
    await click('Iniciar deteção');
    await waitFor(`(await window.strokeDesktop.sessions()).some(s=>s.athlete==='${athlete}')`,90000);
    const first = (await run('window.strokeDesktop.sessions()')).find(s=>s.athlete===athlete);
    await waitFor(`!!document.querySelector('[data-session="${first.id}"]:enabled')`);
    await run(`document.querySelector('[data-session="${first.id}"]').click()`);
    await waitFor("document.querySelector('video')?.readyState >= 2 && !!document.querySelector('.inspector textarea')");
    await run(`(() => {
      const area = document.querySelector('.inspector select');
      area.value='Entrada'; area.dispatchEvent(new Event('change',{bubbles:true}));
      const field = document.querySelector('[aria-label="Indicação da página 1"]');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,'Mantém a mão superior estável durante a entrada.');
      field.dispatchEvent(new Event('input',{bubbles:true}));
    })()`);
    await run(`(() => {
      const grade = document.querySelector('.inspector select[aria-label^="Avaliação ·"]');
      grade.value='Bom'; grade.dispatchEvent(new Event('change',{bubbles:true}));
      const area = document.querySelector('.inspector select');
      for (const value of ['Tração','Entrada']) {
        area.value=value; area.dispatchEvent(new Event('change',{bubbles:true}));
      }
    })()`);
    await click('2 · Treino');
    await run("Array.from(document.querySelectorAll('.inspector summary')).find(s=>s.textContent.includes('Plano para o atleta')).click()");
    await run(`(() => {
      const drill = document.querySelector('.inspector textarea[placeholder="Exercício ou tarefa"]');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(drill,'3 séries de 10 remadas a ritmo controlado.');
      drill.dispatchEvent(new Event('input',{bubbles:true}));
      const field = document.querySelector('.inspector textarea[aria-label="Objetivo no plano"]');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,'10 entradas controladas');
      field.dispatchEvent(new Event('input',{bubbles:true}));
    })()`);
    assert(await run("Array.from(document.querySelectorAll('.inspector button')).some(b=>b.textContent.includes('Pré-visualizar relatório PDF') && b.disabled)"));
    await click('1 · Correção');
    await click('Confirmar plano · Entrada');
    await click('Marcar momento');
    await run(`(() => {
      const player = document.querySelector('.inspector dialog video');
      player.play = () => {
        delete player.play;
        player.closest('dialog').querySelector('button').click();
        return Promise.resolve();
      };
    })()`);
    await click('Gravar comentário');
    await waitFor("!document.querySelector('.inspector dialog[open]') && !document.querySelector('.inspector fieldset').disabled");
    assert(!await run("!!document.querySelector('.inspector audio')"));
    await run(`(() => {
      const stop=MediaRecorder.prototype.stop;
      MediaRecorder.prototype.stop=function(){
        MediaRecorder.prototype.stop=stop;
        const deliver=this.ondataavailable;
        this.ondataavailable=event=>setTimeout(()=>deliver.call(this,event),400);
        stop.call(this);
      };
    })()`);
    await click('Gravar comentário');
    await waitFor("!!document.querySelector('.inspector audio')",60000);
    await settle();
    await capture('review.png');
    await run("document.querySelector('.stage video').currentTime=.5");
    await waitFor("Array.from(document.querySelectorAll('.inspector button')).some(b=>b.textContent.includes('Adicionar página') && !b.disabled)");
    await run("Array.from(document.querySelectorAll('.inspector button')).find(b=>b.textContent.includes('Adicionar página')).click()");
    await run(`(() => {
      const area = document.querySelector('[aria-label="Área da página 2"]');
      area.value='Saída'; area.dispatchEvent(new Event('change',{bubbles:true}));
      const field = document.querySelector('[aria-label="Indicação da página 2"]');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(field,'Observa a saída.');
      field.dispatchEvent(new Event('input',{bubbles:true}));
    })()`);
    await run(`document.querySelector('[aria-label="Editar página 1"]').click()`);
    assert.equal(await run(`document.querySelector('[aria-label="Área da página 1"]').value`),'Entrada');
    await run(`document.querySelector('[aria-label="Editar página 2"]').click()`);
    assert.equal(await run(`document.querySelector('[aria-label="Área da página 2"]').value`),'Saída');
    assert.equal(await run(`document.querySelectorAll('textarea[aria-label^="Indicação da página"]').length`),1);
    const report = path.join(process.env.STROKE_SCREENSHOT_DIR,'report.pdf');
    dialog.showSaveDialog = async () => ({canceled:false,filePath:report});
    await click('Pré-visualizar relatório PDF');
    await waitFor("document.querySelector('dialog[open] .stroke-sheet img')?.naturalWidth > 0",30000);
    if (await run("!!document.querySelector('dialog[open] input[type=checkbox]')")) {
      await run("document.querySelector('dialog[open] input[type=checkbox]').click()");
      await waitFor("['dialog[open]', '#stroke-print'].map(selector=>document.querySelector(selector+' .stroke-sheet img')).every(img => Math.abs(img.naturalWidth/img.naturalHeight - 400/340) < .005)");
    }
    const sheet=await run("document.querySelector('dialog[open] .stroke-sheet').innerText");
    assert(sheet.includes('Entrada') && sheet.includes(athlete) && sheet.includes('10 entradas controladas') && !sheet.includes('Bom'));
    await settle();
    const secondPage=await run("document.querySelectorAll('dialog[open] .stroke-sheet')[1].innerText");
    assert(secondPage.includes('Saída') && secondPage.includes('Observa a saída.') && !secondPage.includes('10 entradas controladas'));
    await capture('preview.png');
    await click('Guardar PDF');
    await waitFor("document.body.innerText.includes('Relatório exportado e projeto guardado.')",30000);
    assert.equal((await fs.readFile(report)).subarray(0,5).toString(),'%PDF-');
    const audio=path.join(process.env.STROKE_SCREENSHOT_DIR,'voice.m4a');
    dialog.showSaveDialog = async () => ({canceled:false,filePath:audio});
    await click('Guardar áudio M4A');
    await waitFor("!document.querySelector('.inspector fieldset').disabled");
    dialog.showOpenDialog = async () => ({canceled:false,filePaths:[audio]});
    assert(await run(`(async()=>{
      const file=await window.strokeDesktop.openVideo();
      const bytes=await (await fetch(file.url)).arrayBuffer();
      const decoded=await new OfflineAudioContext(1,1,48000).decodeAudioData(bytes);
      return decoded.getChannelData(0).some(x=>Math.abs(x)>.01);
    })()`));
    await waitFor(`(await window.strokeDesktop.sessions()).some(s=>s.athlete==='${teammate}')`,90000);
    const second = (await run('window.strokeDesktop.sessions()')).find(s=>s.athlete===teammate);
    assert(first.practiceId && first.practiceId===second.practiceId);
    const reviewed = JSON.parse((await run(`window.strokeDesktop.compareProject('${first.id}')`)).text);
    assert(reviewed.exported && reviewed.athleteId && reviewed.athleteId!==second.athleteId);
    assert(Math.abs(reviewed.feedback.voiceStart-reviewed.segment[0])<.15);
    assert.equal(reviewed.feedback.moment,0);
    assert.deepEqual(reviewed.feedback.pages,[{moment:.5,cue:'Observa a saída.',priority:'Saída'}]);
    assert.match(reviewed.video.sha256,/^[a-f0-9]{64}$/);
    assert.equal(reviewed.feedback.priority,'Entrada');
    assert.equal(reviewed.feedback.goal,'10 entradas controladas');
    assert.equal((await run('window.strokeDesktop.sessions()')).find(s=>s.id===first.id).goal,reviewed.feedback.goal);
    assert.equal(reviewed.feedback.ratings.Entrada,'Bom');
    dialog.showSaveDialog = async () => ({canceled:false,filePath:teammateVideo});
    await assert.rejects(run("window.strokeDesktop.saveExport(new Uint8Array([0,0,0,8,102,116,121,112]),'report','mp4')"),/vídeo original/);
    const bytes = await fs.readFile(teammateVideo);
    assert.deepEqual(bytes,await fs.readFile(process.env.STROKE_SMOKE_ANALYSIS_VIDEO));
    dialog.showOpenDialog = async () => ({canceled:false,filePaths:[teammateVideo]});
    const clip = await run('window.strokeDesktop.openVideo()');
    bytes[bytes.length-1] ^= 1;
    await fs.writeFile(teammateVideo,bytes);
    await assert.rejects(run(`window.strokeDesktop.verifyVideo('${clip.id}','${clip.sha256}')`),/vídeo mudou/);
    checks.push('protect other original, reject same-size replacement and preserve private grades');
    assert(reviewed.feedback.voice.startsWith('data:audio/webm'));
    assert(reviewed.feedback.cue && reviewed.feedback.drill && reviewed.frames.length);
    await run("document.querySelector('.stage video').currentTime=1");
    await waitFor("Array.from(document.querySelectorAll('.inspector button')).some(b=>b.textContent.includes('Adicionar página') && !b.disabled)");
    await run("Array.from(document.querySelectorAll('.inspector button')).find(b=>b.textContent.includes('Adicionar página')).click()");
    await run(`(() => {
      const cue = document.querySelector('[aria-label="Indicação da página 3"]');
      Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype,'value').set.call(cue,'Follow the first area.');
      cue.dispatchEvent(new Event('input',{bubbles:true}));
    })()`);
    await run(`document.querySelector('[aria-label="Editar página 1"]').click()`);
    await run(`(() => {
      const area = document.querySelector('[aria-label="Área da página 1"]');
      area.value='Postura'; area.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await click('Confirmar plano · Postura');
    await click('2 · Treino');
    await run(`(() => {
      const language = document.querySelector('.inspector option[value=en]').parentElement;
      language.value='en'; language.dispatchEvent(new Event('change',{bubbles:true}));
    })()`);
    await click('Pré-visualizar relatório PDF');
    await waitFor("document.querySelectorAll('dialog[open] .stroke-sheet').length===3");
    assert.deepEqual(await run(`Array.from(document.querySelectorAll('dialog[open] .stroke-sheet h1 + div'),d=>d.firstChild.textContent)`),['Posture','Exit','Posture']);
    checks.push('profiles, batch practice, review, voice and report', 'independent and inherited PDF areas in Portuguese and English');
    return checks;
  }
  await click('Importar vídeo');
  await waitFor("document.querySelector('video')?.readyState >= 2");
  await click('Sessão');
  assert.equal(await run("document.querySelector('.inspector select').selectedOptions[0].text"), athlete);
  await click('Atletas');
  await waitFor(`document.querySelector('.library nav')?.innerText.includes('${athlete}')`);
  checks.push('persistent roster and video assignment');
  const assigned = JSON.parse(await fs.readFile(fixture, 'utf8'));
  await fs.writeFile(fixture, JSON.stringify({...assigned, athlete}));
  nextOpen = fixture;
  await click('Abrir projeto');
  await waitFor(`document.querySelector('dialog[open]')?.innerText.includes('Associar a ${athlete}')`);
  await click('Associar a '+athlete);
  await waitFor(`document.body.innerText.includes('Escolher o original')`);
  nextOpen = process.env.STROKE_SMOKE_VIDEO;
  await click('Escolher o original');
  if (!assigned.video.sha256) {
    await waitFor("document.body.innerText.includes('Selecionar gravação original')");
    await click('Selecionar gravação original');
  }
  await waitFor(`document.querySelector('video')?.readyState >= 2`);
  await capture('studio-overview.png');
  checks.push('native project open', 'native video open and decode');
  await click('Deteção');
  await click('Detetar a minha remada');
  const original = JSON.parse(await fs.readFile(fixture, 'utf8'));
  if (original.corrections.length || original.target.length) {
    await waitFor(`[...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Detetar')`);
    await click('Detetar');
  }
  await waitFor(`document.body.innerText.includes('Deteção pronta.')`, 90000);
  await waitFor(`![...document.querySelectorAll('button')].some(b => b.textContent.trim() === 'Cancelar') && !document.body.innerText.includes('A detetar')`);
  checks.push('real inference through renderer');
  if (process.env.STROKE_SMOKE_3D) {
    assert(!await run("document.querySelector('.view-tabs').innerText.includes('Vista 3D')"));
    await click('Sessão');
    await run("document.querySelector('.inspector details summary').click()");
    await click('Vista 3D');
    await waitFor(`document.querySelectorAll('.pose3d circle').length > 0`);
    assert.equal(await run(`document.querySelector('.pose3d-legend').innerText.includes('Esquerda do atleta')`),true);
    await click('Rodar 90°');
    assert.equal(await run(`document.querySelector('input[aria-label="Rotação 3D"]').value`),'90');
    await click('Repor');
    await settle();
    await capture('pose3d-stabilized.png');
    await run(`document.querySelector('.pose3d-options input').click()`);
    await waitFor(`document.querySelector('.pose3d > p').innerText.includes('Original')`);
    await run(`document.querySelector('.pose3d-options input').click()`);
    checks.push('3D anatomical labels, rotation, reset and original comparison');
    await run(`document.querySelector('button[aria-label="Fechar painel"]').click()`);
  }
  if (process.env.STROKE_SMOKE_EXPORT) {
    await click('Camadas');
    await run(`[...document.querySelectorAll('.layers label')].find(l=>l.innerText.includes('Corpo')).querySelector('[role=checkbox][aria-checked=false]')?.click()`);
    await click('Camadas');
    await click('Exportar');
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: process.env.STROKE_SMOKE_EXPORT });
    await click('Exportar trecho MP4');
    await waitFor(`document.body.innerText.includes('Vídeo exportado.')`, 60000);
    await click('Desenhar');
    await run(`document.querySelector('button[aria-label="Esqueleto"]').click()`);
    const hidden = path.join(data, 'hidden.mp4');
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: hidden });
    await click('Exportar trecho MP4');
    await waitFor(`document.body.innerText.includes('Vídeo exportado.')`, 60000);
    const pixels = [];
    for (nextOpen of [process.env.STROKE_SMOKE_EXPORT, hidden]) {
      pixels.push(await run(`(async () => {
        const video = document.createElement('video');
        const canvas = document.createElement('canvas');
        canvas.width = 640; canvas.height = 360;
        const ctx = canvas.getContext('2d');
        video.src = (await window.strokeDesktop.openVideo()).url;
        video.muted = true;
        await new Promise((ok,fail) => {
          video.requestVideoFrameCallback(ok);
          video.play().catch(fail);
        });
        video.pause();
        ctx.drawImage(video,0,0,640,360);
        const rgba = ctx.getImageData(0,0,640,360).data;
        let green = 0;
        for (let i=0;i<rgba.length;i+=4)
          if (rgba[i+1]-rgba[i]>65 && rgba[i+1]-rgba[i+2]>35) green++;
        if (!rgba[3]) throw Error('Empty frame from video decoder');
        return green;
      })()`));
    }
    assert(pixels[0] > pixels[1], 'Hiding the skeleton should remove green arm pixels');
    await click('Desenhar');
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: saved });
    await click('Exportar');
    checks.push('annotated MP4 export');
  }
  if (process.env.STROKE_SMOKE_SUGGESTIONS) {
    await click('Tempos');
    await click('Sugerir entradas e saídas');
    await waitFor(`document.querySelectorAll('.dock .marker[data-reviewed="false"]').length >= 2`);
    assert.equal(await run(`!!document.querySelector('.comparison-table')`), false);
    await click('Rever no vídeo');
    await waitFor("!!document.querySelector('.pair-panel button[aria-pressed]')");
    await settle();
    await capture('suggestions.png');
    await run("document.querySelector('.layer-switch').focus()");
    await click('Camadas');
    await waitFor("document.querySelector('.layers:popover-open')?.offsetHeight>0");
    win.webContents.sendInputEvent({type:'keyDown',keyCode:'Escape'});
    win.webContents.sendInputEvent({type:'keyUp',keyCode:'Escape'});
    await waitFor("!document.querySelector('.layers:popover-open')");
    assert(await run("!!document.querySelector('.pair-panel button[aria-pressed]')"));
    await click('Tempos');
    await waitFor("document.querySelector('.stage video').paused && document.querySelector('.stage video').playbackRate !== .25");
    await click('Tempos');
    await click('Rever no vídeo');
    await waitFor("!!document.querySelector('.pair-panel button[aria-pressed]')");
    await run("document.querySelectorAll('.pair-panel button[aria-pressed]')[1].click()");
    await waitFor("document.querySelector('.stage video').paused && document.querySelector('.stage video').playbackRate===.25");
    await click('−1');
    assert(await run("document.querySelector('.stage video').playbackRate===.25"));
    const pending = await run("document.querySelectorAll('.marker[data-reviewed=false]').length");
    await run(`(() => {
      const button = document.querySelector('.pair-panel button[aria-pressed=true]');
      button.focus();
      button.dispatchEvent(new KeyboardEvent('keydown',{key:'x',bubbles:true}));
    })()`);
    await waitFor(`document.querySelectorAll('.marker[data-reviewed=false]').length===${pending-2}`);
    await run(`document.querySelector('button[aria-label="Anular"]').click()`);
    await run(`document.querySelector('.review-row').click()`);
    await click('Confirmar par');
    await waitFor(`document.querySelectorAll('.marker[data-reviewed="true"]').length===2`);
    assert.match(await run("document.querySelector('.water').title"),/^No vídeo/);
    await run(`document.querySelector('button[aria-label="Anular"]').click()`);
    await run(`document.querySelector('button[aria-label="Anular"]').click()`);
    await run(`document.querySelector('button[aria-label="Anular"]').click()`);
    await waitFor(`!document.querySelector('.dock .marker')`);
    await click('Tempos');
    checks.push('unconfirmed timing suggestions and undo');
  }
  if (process.env.STROKE_SMOKE_COMPARISONS) {
    await click('Tempos');
    await waitFor(`document.querySelectorAll('.stroke-bars button').length === 4`);
    assert.equal(await run(`!!document.querySelector('.comparison-curve')`),false);
    await run(`(()=>{const s=document.querySelector('[aria-label="Tempo da gravação"]');s.value='real';s.dispatchEvent(new Event('change',{bubbles:true}))})()`);
    assert.equal(await run(`document.querySelector('.comparison-table tbody tr td').textContent`),'0.30 s');
    assert.equal(await run(`document.querySelector('.comparison-verdict').textContent`),'Confirma pelo menos 3 remadas por lado.');
    await run(`document.querySelector('.stroke-bars button').click()`);
    await waitFor(`!document.querySelector('video').paused`);
    await run(`document.querySelector('video').pause()`);
    await run(`document.querySelector('.stroke-comparison').scrollIntoView()`);
    await settle();
    await capture('comparison.png');
    win.setSize(1024,768);
    await settle();
    await run(`document.querySelector('.stroke-comparison').scrollIntoView()`);
    await settle();
    assert.equal(await run(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`),true);
    await capture('comparison-compact.png');
    checks.push('left/right means and verdict', 'per-stroke bars and replay', 'comparison compact layout');
    return checks;
  }
  assert.equal(await run(`!!document.querySelector('#stroke-comparison')`), false);
  assert.equal(await run(`document.querySelector('.view-tabs').getBoundingClientRect().height > 0`), true);
  assert.equal(await run(`document.querySelectorAll('.dock .marker').length`), original.events.filter(e => e.review !== 'skipped' && e.t >= original.segment[0] && e.t <= original.segment[1]).length);
  assert.equal(await run(`document.body.innerText.includes('Sugerir marcações') || document.body.innerText.includes('Rever sugestões')`), false);
  assert.equal(await run(`['Deteção','Tempos','Sessão'].every(label => [...document.querySelectorAll('.view-tabs button')].some(b => b.textContent.trim() === label)) && ['Editar ideal','Desenhar'].every(label => [...document.querySelectorAll('.dock-head .modes button')].some(b => b.textContent.trim() === label))`), true);
  await click('Deteção');
  assert.equal(await run(`document.querySelector('.inspector .setup').innerText.includes('Deteção detalhada') && document.querySelector('.inspector .setup').innerText.includes('Área do atleta')`), true);
  await click('Área do atleta');
  await waitFor(`document.body.innerText.includes('Arrasta à volta do atleta')`);
  await click('Cancelar seleção');
  await waitFor(`!document.body.innerText.includes('Arrasta à volta do atleta')`);
  await settle();
  await capture('analysis-controls.png');
  await run(`document.querySelector('button[aria-label="Fechar painel"]').click()`);
  checks.push('analysis preserves markers without suggestions', 'inline analysis controls and region selection');
  const filmReady = `document.querySelector('.filmstrip canvas:last-child')?.getContext('2d').getImageData(1,1,1,1).data[3]===255`;
  await waitFor(filmReady);
  await run("document.querySelector('.fold').click()");
  await waitFor("!document.querySelector('.filmstrip')");
  await run(`document.querySelector('[aria-label="Aproximar a linha do tempo"]').click()`);
  await run("document.querySelector('.fold').click()");
  await waitFor("!!document.querySelector('.map-window')");
  await waitFor(filmReady);
  assert(await run(`(() => {
    const [ruler, map, axis] = ['.lane-ruler .lane-track','.map-track','.lanes-axis'].map(s=>document.querySelector(s).getBoundingClientRect());
    return [map,axis].every(r=>r.x===ruler.x && r.width===ruler.width);
  })()`));
  await click('Ver tudo');
  await waitFor("!document.querySelector('.dock-map')");
  await click('Marcar');
  await waitFor("document.querySelector('.mark-side')?.offsetHeight>0");
  await waitFor("!!document.querySelector('.map-window')");
  checks.push('filmstrip, zoom, aligned playhead and marking controls');
  const pickMarker = sel => run(`(() => { document.querySelector(${JSON.stringify(sel)}).click(); document.querySelector('video').pause(); })()`);
  await run(`(() => { const v = document.querySelector('video'); v.currentTime = ${original.segment[0] + 0.5}; })()`);
  await settle();
  await run(`document.querySelector('button[title="Entrada · esquerda neste fotograma (1)"]').click()`);
  await waitFor(`document.querySelectorAll('.dock .marker-entry').length === 1`);
  await pickMarker('.dock .marker-entry');
  await waitFor(`document.querySelector('.dock-context')?.innerText.includes('Confirmada')`);
  const markerTime = await run(`document.querySelector('.dock-context time').textContent`);
  await click('Ajustar');
  await click('+1 fotograma');
  await waitFor(`document.querySelector('.dock-context time').textContent !== ${JSON.stringify(markerTime)}`);
  await click('Concluir');
  await run(`document.querySelector('button[aria-label="Anular"]').click()`);
  await waitFor(`document.querySelector('.dock-context')?.innerText.includes('Por rever')`);
  await click('Confirmar');
  await pickMarker('.dock .marker-entry');
  await waitFor(`document.querySelector('.dock-context')?.innerText.includes('Confirmada')`);
  await click('Remover');
  await waitFor(`!document.querySelector('.dock .marker-entry')`);
  await run(`document.querySelector('button[aria-label="Anular"]').click()`);
  await waitFor(`!!document.querySelector('.dock .marker-entry')`);
  await run(`(() => { const v = document.querySelector('video'); v.pause(); v.currentTime += .3; })()`);
  await settle();
  await run(`document.querySelector('button[title="Saída · esquerda neste fotograma (2)"]').click()`);
  await waitFor(`!!document.querySelector('.dock .marker-exit')`);
  const [entry,exit] = await run(`['entry','exit'].map(kind=>{
    const r=document.querySelector('.marker-'+kind).getBoundingClientRect();
    return {x:Math.round(r.x+r.width/2),y:Math.round(r.y+r.height/2)};
  })`);
  const beforeDrag = await run("document.querySelector('.marker-exit').title");
  for (const x of [entry.x-15, Math.round((entry.x+exit.x)/2)]) {
    for (const [type,position] of [['mouseMove',exit.x],['mouseDown',exit.x],['mouseMove',x],['mouseUp',x]]) {
      const modifiers = type==='mouseMove' && position===x ? ['leftButtonDown'] : [];
      win.webContents.sendInputEvent({type,x:position,y:exit.y,button:'left',clickCount:1,modifiers});
    }
    if (x < entry.x) {
      await waitFor("!!document.querySelector('.marker-exit[aria-pressed=true]')");
      assert.equal(await run("document.querySelector('.marker-exit').title"),beforeDrag);
    } else {
      await waitFor(`document.querySelector('.marker-exit').title!==${JSON.stringify(beforeDrag)}`);
      await run(`document.querySelector('button[aria-label="Anular"]').click()`);
      await waitFor(`document.querySelector('.marker-exit').title===${JSON.stringify(beforeDrag)}`);
    }
  }
  checks.push('drag constraints and single-step undo');
  await click('Tempos');
  await waitFor(`!!document.querySelector('.stroke-bars button')`);
  assert.equal(await run("!!document.querySelector('.comparison-table')"),false);
  assert.equal(await run(`!!document.querySelector('.view-tabs button[aria-pressed="true"]')`),true);
  await settle();
  await capture('tempos.png');
  assert(!await run("document.body.innerText.includes('Marcar pagaia')"));
  await run(`document.querySelector('button[aria-label="Fechar painel"]').click()`);
  await settle();
  await capture('stroke-timeline.png');
  assert.equal(await run(`document.documentElement.scrollWidth <= document.documentElement.clientWidth`), true);
  for (const [width,height] of [[1024,768],[900,650]]) {
    win.setSize(width,height);
    await settle();
    assert(await run('document.documentElement.scrollWidth <= document.documentElement.clientWidth'), 'Timeline overflow at '+width);
    assert(await run(`[...document.querySelectorAll('.marker')].every(m=>{
      const lane=m.parentElement.getBoundingClientRect(), arrow=m.querySelector('svg').getBoundingClientRect();
      return Math.abs(arrow.x+arrow.width/2-lane.x-lane.width*parseFloat(m.style.left)/100)<1 &&
        Math.abs(arrow.y+arrow.height/2-lane.y-lane.height/2)<1;
    })`), 'Marker alignment at '+width);
    await capture(width===1024?'stroke-timeline-compact.png':'stroke-timeline-minimum.png');
  }
  win.setSize(1440, 940);
  await settle();
  await pickMarker('.dock .marker');
  await click('Ajustar');
  await settle();
  await capture('stroke-adjustment.png');
  await run(`document.querySelector('button[aria-label="Fechar a marcação"]').click()`);
  checks.push('visible body tools', 'manual marker', 'frame adjustment', 'confirmation and removal undo');
  await click('Editar ideal');
  await waitFor(`document.querySelector('.inspector')?.getAttribute('aria-label') === 'Editar ideal' && document.body.innerText.includes('Criar movimento ideal')`);
  await settle();
  await capture('ideal-tool.png');
  await click('Criar movimento ideal');
  await click('Camadas');
  await waitFor("document.querySelector('.layers:popover-open')?.offsetHeight>0");
  await run(`[...document.querySelectorAll('.layers label')].find(l=>l.innerText.includes('Rasto')).querySelector('[role=checkbox]').click()`);
  await click('Camadas');
  await waitFor(`document.querySelector('.overlay polyline') && document.querySelector('.overlay [stroke="#ff9d4d"]')`);
  await click('Editar ideal');
  await waitFor(`!document.querySelector('.inspector')`);
  await settle();
  await capture('body-analysis.png');
  await click('Camadas');
  await run(`[...document.querySelectorAll('.layers label')].find(l=>l.innerText.includes('Ideal')).querySelector('[role=checkbox]').click()`);
  await click('Camadas');
  await click('Sessão');
  await run(`document.querySelector('button[aria-label="Data da sessão"]').click()`);
  await waitFor("document.querySelector('.rdp-day_button')");
  await settle();
  await capture('calendar.png');
  await click('Hoje');
  await waitFor("!document.querySelector('.rdp-day_button')");
  await run(`(() => { const t = document.querySelector('#notes'); Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, 'value').set.call(t, 'Desktop smoke: correção e recuperação'); t.dispatchEvent(new Event('input', { bubbles: true })); t.dispatchEvent(new Event('change', { bubbles: true })); })()`);
  await click('Guardar');
  await waitFor(`document.body.innerText.includes('Projeto guardado.')`);
  const project = JSON.parse(await fs.readFile(fixture, 'utf8'));
  assert(project.frames.some(f => f.points));
  assert(project.frames.every(f => !f.contact || (f.waterline && f.shaft)));
  assert.equal(project.sessionDate, new Date().toLocaleDateString('sv-SE'));
  checks.push('Portuguese calendar and paddle evidence');
  assert(project.showPose && project.showPaths && project.showTarget===false);
  assert.equal(project.notes, 'Desktop smoke: correção e recuperação');
  assert(project.events.some(e => e.source === 'manual' && e.review === 'confirmed'));
  checks.push('native save to opened project', 'saved inference and notes');
  await click('Atletas');
  const id = (await run('window.strokeDesktop.sessions()')).at(-1).id;
  const selectAthlete = `[...document.querySelectorAll('.library nav button')].find(b => b.innerText.includes('${athlete}'))`;
  await waitFor('!!' + selectAthlete);
  await run(selectAthlete + '.click()');
  await click('Arquivar');
  await waitFor(`!(${selectAthlete})`);
  assert((await run('window.strokeDesktop.athletes()')).find(a => a.name === athlete).archived);
  await click('Atletas arquivados');
  await run(selectAthlete + '.click()');
  await click('Restaurar');
  await waitFor(`document.querySelector('button[data-session="${id}"]') && document.querySelector('h1')?.innerText === '${athlete}' && document.body.innerText.includes('Arquivar')`);
  assert(!(await run('window.strokeDesktop.athletes()')).find(a => a.name === athlete).archived);
  checks.push('archive and restore with saved session');
  await settle();
  await capture('recent.png');
  await run(`document.querySelector('button[data-session="${id}"]').click()`);
  await waitFor(`document.querySelector('video')?.readyState >= 2`);
  await settle();
  await click('Sessão');
  assert.equal(await run(`document.querySelector('#notes').value`), project.notes);
  await run(`document.querySelector('.stage video').currentTime=${project.events[0].t}`);
  await waitFor(`!document.querySelector('.stage video').seeking && !!document.querySelector('.overlay polyline')`);
  assert(!await run(`!!document.querySelector('.overlay [stroke="#ff9d4d"]')`));
  checks.push('reopen with remembered video and layer settings');
  await run(`window.strokeDesktop.snapshot(${JSON.stringify(JSON.stringify(project))}, true)`);
  const recovery = await run(`window.strokeDesktop.recover()`);
  assert.equal(JSON.parse(recovery.text).notes, project.notes);
  checks.push('disk recovery roundtrip');
  await run(`window.strokeDesktop.snapshot(${JSON.stringify(JSON.stringify(project))}, false)`);
  await run(`window.strokeDesktop.resetProject()`);
  // Cancelling Save must not mark unsaved edits as saved or write a file.
  dialog.showSaveDialog = async () => ({ canceled: true });
  assert.equal(await run(`window.strokeDesktop.saveProject(${JSON.stringify(JSON.stringify(project))}, 'test')`), false);
  dialog.showSaveDialog = async () => ({ canceled: false, filePath: saved });
  assert.equal(await run(`window.strokeDesktop.saveProject(${JSON.stringify(JSON.stringify(project))}, 'test')`), true);
  assert.deepEqual(JSON.parse(await fs.readFile(saved, 'utf8')), project);
  checks.push('save cancellation', 'native Save As');
  if (process.env.STROKE_SMOKE_EXPORT && process.env.STROKE_SMOKE_ANALYSIS_VIDEO) {
    nextOpen = process.env.STROKE_SMOKE_ANALYSIS_VIDEO;
    const second = await run('window.strokeDesktop.openVideo()');
    await run(`window.strokeDesktop.rememberVideo('${second.id}')`);
    const metadata = await run(`(async()=>{
      const v=document.createElement('video');
      v.src=${JSON.stringify(second.url)};
      await new Promise((resolve,reject)=>{v.onloadedmetadata=resolve;v.onerror=reject;});
      return {width:v.videoWidth,height:v.videoHeight,duration:v.duration};
    })()`);
    const reference = { ...project, frames: [], transitions: [], name: 'Teste de comparação',
      video: { ...project.video, ...metadata, name: second.name, size: second.size, sha256:second.sha256 },
      events: [0,.8].flatMap(offset => project.events.map(e => ({...e, id:e.id+offset, t: offset+(e.kind === 'Catch' ? .4 : 1)}))), segment: [0,1.9] };
    await run(`window.strokeDesktop.saveProject(${JSON.stringify(JSON.stringify(reference))}, 'test', {
      name:'Teste de comparação', athlete:'${athlete}', athleteId:'${project.athleteId}', date:'2026-01-01', rate:null, left:.6, right:null, count:2})`);
    await click('Tempos');
    await click('Comparar sessões');
    await waitFor(`document.querySelector('dialog')?.innerText.includes('Teste de comparação')`);
    await run(`[...document.querySelectorAll('dialog button')].find(b => b.textContent==='Comparar' && b.parentElement.innerText.includes('Teste de comparação')).click()`);
    await waitFor(`[...document.querySelectorAll('dialog video')].filter(v => v.readyState >= 2).length === 2`);
    const [start,end] = project.events.map(e => e.t);
    for (const duration of [end-start,.6]) {
      if (duration === .6) await click('Tempo do vídeo');
      await run(`(() => {
        const slider = document.querySelector('dialog input[type=range]');
        Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,'value').set.call(slider,'0.5');
        slider.dispatchEvent(new Event('input',{bubbles:true}));
      })()`);
      await waitFor(`[...document.querySelectorAll('dialog video')].every((v,i) => !v.seeking && Math.abs(v.currentTime - (i ? ${.4+duration/2} : ${(start+end)/2})) < .01)`);
    }
    await click('Repetir juntas');
    await waitFor(`[...document.querySelectorAll('dialog video')].every(v => !v.paused) && document.querySelector('dialog input[type=range]').valueAsNumber > .15`);
    await run(`(() => {const s=document.querySelectorAll('dialog select')[1]; s.value='1'; s.dispatchEvent(new Event('change',{bubbles:true}));})()`);
    await waitFor(`[...document.querySelectorAll('dialog video')].every((v,i) => v.paused && Math.abs(v.currentTime - (i ? 1.2 : ${start})) < .01)`);
    await settle();
    await capture('sessions.png');
    const csv = path.join(data,'smoke.csv');
    dialog.showSaveDialog = async () => ({ canceled: false, filePath: csv });
    await click('Exportar remadas CSV');
    await settle();
    assert.match(await fs.readFile(csv, 'utf8'), /Left,/);
    await run(`document.querySelector('button[aria-label="Fechar histórico"]').click()`);
    checks.push('session history, two recordings, normalized replay and CSV');
  }
  await click('Atletas');
  const row = `document.querySelector('button[data-session="${id}"]')`;
  await waitFor('!!' + row);
  dialog.showMessageBox = async () => ({response:0});
  assert.equal(await run(`window.strokeDesktop.removeSession('${id}')`), false);
  assert((await run('window.strokeDesktop.sessions()')).some(s => s.id === id));
  dialog.showMessageBox = async () => ({response:1});
  await run(row + ".parentElement.querySelector('.remove-session').click()");
  await waitFor('!' + row);
  await fs.access(fixture);
  if (process.env.STROKE_SMOKE_EXPORT && process.env.STROKE_SMOKE_ANALYSIS_VIDEO) {
    const other = (await run('window.strokeDesktop.sessions()')).find(s => s.name === 'Teste de comparação' && s.athlete === athlete);
    dialog.showMessageBox = async (_, options) => {
      assert(options.detail.startsWith(saved));
      return {response:2};
    };
    const originalText = await fs.readFile(saved);
    await fs.writeFile(saved, '{}');
    await assert.rejects(run(`window.strokeDesktop.removeSession('${other.id}')`));
    assert((await run('window.strokeDesktop.sessions()')).some(s => s.id === other.id));
    await fs.writeFile(saved, originalText);
    assert(await run(`window.strokeDesktop.removeSession('${other.id}')`));
    await assert.rejects(fs.access(saved), {code:'ENOENT'});
    await fs.access(process.env.STROKE_SMOKE_ANALYSIS_VIDEO);
    checks.push('recycle test project while retaining video');
  }
  checks.push('cancel removal and forget project while retaining file');
  const missing = path.join(data, `missing-${Date.now()}.stroke.json`);
  await run('window.strokeDesktop.resetProject()');
  dialog.showSaveDialog = async () => ({canceled:false, filePath:missing});
  await run(`window.strokeDesktop.saveProject(${JSON.stringify(JSON.stringify(project))}, 'test', {
    name:'Moved', athlete:'', date:'', rate:null, left:null, right:null, count:0})`);
  await fs.rename(missing, missing + '.moved');
  const moved = (await run('window.strokeDesktop.sessions()')).at(-1);
  dialog.showMessageBox = async (_, options) => {
    assert.equal(options.buttons.length,2);
    return {response:1};
  };
  assert(await run(`window.strokeDesktop.removeSession('${moved.id}')`));
  assert(!(await run('window.strokeDesktop.sessions()')).some(s => s.id === moved.id));
  checks.push('missing file can only be removed from history');
  return checks;
};
