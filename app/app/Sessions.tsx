import { useEffect, useMemo, useRef, useState } from 'react';
import { Columns2, X } from 'lucide-react';
import { desktop, videoHash } from '@/lib/desktop';
import { parseProject, PROJECT_BYTES, shotAt, type Project } from '@/lib/motion';
import { comparisonStrokes, completedReview, effortMatch, pace, sessionStats, type Session } from '@/lib/strokes';
import { playbackUrl, saveExport } from './exportClip';

function stats(s: ReturnType<typeof sessionStats>) {
  if (!s.slowMotion) return <span className="text-xs text-(--muted)">{s.count} remadas · só imagem</span>;
  return <span className="text-xs tabular-nums text-[var(--muted)]">
    {s.rate?.toFixed(0) ?? '—'}/min · Esq. {s.left?.toFixed(2) ?? '—'} s · Dir. {s.right?.toFixed(2) ?? '—'} s · {s.count} {s.count === 1 ? 'remada' : 'remadas'}
  </span>;
}

export async function loadSessions(): Promise<Session[]> {
  const bridge = desktop();
  const list: Session[] = bridge ? await bridge.sessions() : Object.values(JSON.parse(localStorage.getItem('stroke:sessions') || '{}'));
  for (const s of list) if (!s.slowMotion) s.rate=s.left=s.right=null;
  return list.reverse().sort((a,b) => b.date.localeCompare(a.date));
}

export default function Sessions({project, src, busy, pause}: {
  project: Project; src: string; busy: boolean; pause: () => void;
}) {
  const [open, setOpen] = useState(false);
  return <>
    <button disabled={busy} onClick={() => { pause(); setOpen(true); }}>
      <Columns2 size={16}/> Comparar sessões
    </button>
    {open && <SessionDialog project={project} src={src} close={() => setOpen(false)} />}
  </>;
}

function SessionDialog({project,src,close}: {project: Project; src: string; close: () => void}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const [sessions,setSessions] = useState<Session[]>([]);
  const [filter,setFilter] = useState('');
  const [same,setSame] = useState(!!project.athlete);
  const [pair,setPair] = useState<{project:Project;url:string}>();
  const other = pair?.project;
  const source = pair?.url ?? '';
  const request = useRef(0);
  const [error,setError] = useState('');
  const [loading,setLoading] = useState(false);
  const [mode,setMode] = useState('');
  const current = useMemo(() => sessionStats(project), [project]);
  const visible = sessions.filter(s => !(s.clipId && s.clipId===current.clipId && s.practiceId===current.practiceId) && effortMatch(current,s)!=='Mesmo trecho' && (!mode || effortMatch(current,s)===mode) && (!same || (s.athleteId && s.athleteId===project.athleteId && s.athlete===project.athlete)) && (s.athlete+' '+s.name).toLocaleLowerCase().includes(filter.toLocaleLowerCase()));
  useEffect(() => {
    dialog.current!.showModal();
    void loadSessions().then(setSessions).catch(() => setError('Não foi possível ler o histórico.'));
    const counter = request;
    return ()=>{counter.current++;};
  }, []);
  useEffect(() => () => { if (source.startsWith('blob:')) URL.revokeObjectURL(source); }, [source]);

  async function compare(entry: string | File, relink?:Project) {
    const id = ++request.current;
    setPair(undefined);
    setLoading(true);
    setError('');
    try {
      let p:Project, url = '';
      if (relink && entry instanceof File) {
        p = relink;
        const expected = p.video;
        if (entry.size !== expected.size || (expected.sha256 ? await videoHash(entry) !== expected.sha256 : entry.name !== expected.name))
          throw Error('Este ficheiro não corresponde ao vídeo da sessão.');
        url = await playbackUrl(entry);
      } else {
        if (entry instanceof File && entry.size > PROJECT_BYTES) throw Error('Projeto com mais de 192 MiB.');
        const {text,video} = typeof entry === 'string' ? await desktop()!.compareProject(entry) :
          {text: await entry.text(), video: null};
        p = parseProject(JSON.parse(text));
        if (video && video.sha256 === p.video.sha256) url = await playbackUrl(video);
      }
      if (request.current===id) setPair({project:p,url});
      else if (url.startsWith('blob:')) URL.revokeObjectURL(url);
    } catch {
      if (request.current===id) {
        if (relink) setPair({project:relink,url:''});
        setError(relink ? 'Confirma o vídeo original da sessão.' : 'Não foi possível abrir a referência. Confirma o projeto e o vídeo.');
      }
    } finally { if (request.current===id) setLoading(false); }
  }
  async function csv() {
    const factor=project.slowMotion;
    const field = (value:string) => '"' + (/^[\s]*[=+@-]/.test(value)?"'":'') + value.replaceAll('"','""') + '"';
    const events = new Map(project.events.map(e => [e.id,e]));
    const rows = comparisonStrokes(project).map(s => {
      const entry = events.get(s.id)!, exit = events.get(s.exitId)!;
      const shot = shotAt(s.start,project.transitions,project.video.duration);
      return [field(project.athlete ?? ''),field(project.video.name),project.video.sha256,project.sessionDate,
        factor ?? 'unknown',shot[0].toFixed(3),s.side,s.start.toFixed(3),s.exit.toFixed(3),
        ...[s.water,s.recovery,s.cycle].map(v=>factor && v!==null?(v/factor).toFixed(2):''),
        entry.source ?? 'manual', entry.review ?? 'confirmed',exit.source ?? 'manual',exit.review ?? 'confirmed'].join(',');
    });
    try {
      await saveExport(new TextEncoder().encode(['athlete,video,sha256,date,video_seconds_per_real_second,shot_video_s,side,catch_video_s,exit_video_s,water_real_s,recovery_real_s,cycle_real_s,catch_source,catch_review,exit_source,exit_review',...rows].join('\r\n')), 'remadas', 'csv');
    } catch { setError('Não foi possível guardar o CSV.'); }
  }

  const reference = useMemo(() => other && sessionStats(other), [other]);
  const match = reference && effortMatch(current,reference);
  const today = new Date().toLocaleDateString('sv-SE');
  const previous = visible.find(s=>completedReview(s,today) && s.athleteId===current.athleteId && current.date && s.date<current.date);
  return <dialog ref={dialog} aria-label="Histórico e comparação" onClose={close}
    className="fixed inset-0 m-auto max-h-[90vh] w-[min(94vw,1024px)] overflow-auto rounded-xl border border-[var(--line)] bg-[var(--panel)] p-5 text-[var(--text)] shadow-2xl backdrop:bg-black/65">
    <div className="mb-4 flex items-center justify-between gap-3">
      <h2 className="mr-auto text-lg font-semibold">Histórico e comparação</h2>
      <button onClick={csv} disabled={!comparisonStrokes(project).length}>Exportar remadas CSV</button>
      <button aria-label="Fechar histórico" onClick={() => dialog.current!.close()}><X size={15}/></button>
    </div>
    <div className="grid grid-cols-2 gap-4 border-y border-[var(--line)] py-3">
      {[project,other].map((p,i) => <div key={i} className="flex min-w-0 flex-col gap-1">
        <small className="dim">{i ? 'Referência' : 'Sessão atual'} · {p?.sessionDate || 'Sem data'}</small>
        <strong className="truncate">{p ? [p.athlete,p.name].filter(Boolean).join(' · ') : 'Escolhe outra sessão'}</strong>
        {p && stats(i ? reference! : current)}
        {p?.effort && <span className="text-xs text-(--muted)">{[p.effort.boat,p.effort.distance && p.effort.distance+' m',p.effort.intensity,p.effort.view,p.effort.conditions,p.effort.fatigue && 'Fadiga '+p.effort.fatigue.toLowerCase(),p.effort.speed && p.effort.speed+' km/h · '+pace(p.effort.speed)+'/500 m'].filter(Boolean).join(' · ')}</span>}
        {p?.feedback?.cue && <p className="break-words text-sm">{p.feedback.cue}</p>}
        {p?.feedback?.goal && <p className="break-words text-sm text-(--muted)">Objetivo · {p.feedback.goal}</p>}
      </div>)}
    </div>
    {reference && match!=='Evolução' && match!=='Fadiga' && <p className="warn-text my-3 text-sm">{match} · Apenas comparação visual. Confirma o contexto em Sessão.</p>}
    {reference && (match==='Evolução' || match==='Fadiga') && <div className="flex flex-wrap gap-4 border-b border-(--line) py-3 text-sm tabular-nums">
      <strong>{match} · Atual − referência</strong>
      <span>Velocidade {(current.effort!.speed!-reference.effort!.speed!).toFixed(2)} km/h</span>
      {match==='Fadiga' && <small>Fadiga diferente com velocidade semelhante (até 5%). Não demonstra causalidade.</small>}
      {([['rate','Cadência'],['left','Esq.'],['right','Dir.']] as const).map(([key,label]) => {
        const a = current[key], b = reference[key];
        if (a === null || b === null) return <span key={key}>{label} —</span>;
        const diff = (a-b).toFixed(key === 'rate' ? 0 : 2);
        return <span key={key}>{label} {Number(diff) > 0 ? '+' : ''}{diff}{key === 'rate' ? ' /min' : ' s'}</span>;
      })}
    </div>}
    {other && !source && <label className="my-3 flex flex-wrap items-center gap-3">
      {other.video.sha256 ? 'Ligar' : 'Projeto antigo · confirma a gravação original'} {other.video.name}
      <input type="file" accept="video/*" onChange={e => { if (e.target.files?.[0]) void compare(e.target.files[0],other); e.target.value=''; }}/>
    </label>}
    {other && source && src && <Replay key={source} projects={[project, other]} sources={[src, source]} />}
    {loading && <output className="my-3 text-sm">A abrir a referência…</output>}
    {error && <p role="alert" className="warn-text">{error}</p>}
    <div className="my-3 flex flex-wrap items-center gap-3">
      {previous && desktop() && <button className="primary" disabled={loading || !src} onClick={()=>void compare(previous.id)}>Último feedback · {previous.date} · {previous.name}</button>}
      <select aria-label="Tipo de comparação" className="rounded border border-(--line) bg-(--panel-2) p-2 text-sm" value={mode} onChange={e=>setMode(e.target.value)}>
        <option value="">Todas as sessões</option><option>Evolução</option><option>Fadiga</option>
      </select>
      {project.athlete && <button aria-pressed={same} onClick={() => setSame(!same)}>{same ? 'Só este atleta' : 'Todos os atletas'}</button>}
      <input className="grow"  placeholder="Filtrar por atleta ou projeto" aria-label="Filtrar sessões"
        value={filter} onChange={e => setFilter(e.target.value)}/>
      <label className="button">Escolher outro projeto
        <input type="file" disabled={loading} className="sr-only" accept=".json"
          onChange={e => { if (e.target.files?.[0]) void compare(e.target.files[0]); e.target.value=''; }}/>
      </label>
    </div>
    {!visible.length && <p className="dim">Sem sessões neste filtro. Guarda o projeto para o incluir no histórico local.</p>}
    {visible.map(s => <div key={s.id} className="flex items-center gap-4 border-t border-[var(--line)] py-2">
      <time className="text-sm tabular-nums">{s.date || 'Sem data'}</time>
      <span className="min-w-0 flex-1 truncate">{[s.athlete,s.name].filter(Boolean).join(' · ')}</span>
      <span className="text-xs text-(--muted)">{effortMatch(current,s)}{s.effort?.fatigue && ' · '+s.effort.fatigue}</span>
      {stats(s)}
      {desktop() && <button disabled={loading || !src} onClick={() => void compare(s.id)}>Comparar</button>}
    </div>)}
  </dialog>;
}

function Replay({projects,sources}: {projects: Project[]; sources: string[]}) {
  const [a,b] = projects;
  const strokes = useMemo(() => [comparisonStrokes(a),comparisonStrokes(b)], [a,b]);
  const whole = strokes.some(list=>!list.length);
  const lists = useMemo(()=>whole ? [a,b].map(({segment:[start,end]})=>[
    {id:'segment',side:null,start,water:end-start,cycle:null}
  ]) : strokes,[a,b,whole,strokes]);
  const [indices,setIndices] = useState(() => [0, Math.max(0, lists[1].findIndex(s => s.side === lists[0][0]?.side))]);
  const [normalized,setPhase] = useState(false);
  const [playing,setPlaying] = useState(false);
  const [error,setError] = useState(false);
  const players = useRef<HTMLVideoElement[]>([]);
  const slider = useRef<HTMLInputElement>(null);
  const left = lists[0][indices[0]], right = lists[1][indices[1]];
  const cycles = !!(left?.cycle && right?.cycle);
  const first = cycles ? left.cycle! : left?.water;
  const second = cycles ? right.cycle! : right?.water;
  const supported = Math.max(first,second)<=16*Math.min(first,second);
  const phase = normalized && supported;
  const durations = phase ? [first,second] : [Math.min(first,second),Math.min(first,second)];
  function scrub(fraction: number) {
    slider.current!.value = String(fraction);
    players.current.forEach((v,i) => v.currentTime = lists[i][indices[i]].start + durations[i]*fraction);
  }
  useEffect(() => {
    if (!left || !right) return;
    const [main,ref] = players.current;
    const [d1,d2] = phase ? [first,second] : [Math.min(first,second),Math.min(first,second)];
    main.playbackRate = Math.min(1,d1/d2);
    ref.playbackRate = Math.min(1,d2/d1);
    let id = 0;
    function tick() {
      let f = (main.currentTime-left.start)/d1;
      if (f >= 1 || main.ended) {
        main.currentTime = left.start; f=0;
        if (main.paused) void main.play();
      }
      const target = right.start + f*d2;
      if (Math.abs(ref.currentTime-target) > .05) ref.currentTime = target;
      if (ref.paused && !ref.seeking) void ref.play();
      slider.current!.value = String(f);
      id = requestAnimationFrame(tick);
    }
    let active = true;
    if (playing) {
      Promise.all([main.play(),ref.play()]).catch(() => {if (active) {setPlaying(false); setError(true);}});
      id = requestAnimationFrame(tick);
    }
    return () => { active = false; cancelAnimationFrame(id); main.pause(); ref.pause(); };
  },[playing,phase,left,right,first,second]);
  return <div className="my-3">
    <div className="grid grid-cols-2 gap-4">
      {sources.map((url,i) => <div key={url+i}>
        <video ref={el => { if (el) players.current[i] = el; }} muted playsInline src={url} onError={() => setError(true)}
          className="aspect-video max-h-[35vh] w-full rounded-md bg-black object-contain"
          onLoadedMetadata={e => e.currentTarget.currentTime = lists[i][indices[i]].start}/>
        <p className="mt-1 text-xs text-(--muted)">Reprodução {Math.min(1,durations[i]/durations[1-i]).toFixed(2)}× · {projects[i].slowMotion ? 'fator de gravação '+projects[i].slowMotion+'×' : 'tempo por confirmar'}</p>
        {!whole && <select className="mt-2 w-full rounded border border-[var(--line)] bg-[var(--panel-2)] p-2"
          aria-label={i ? 'Remada de referência' : 'Remada atual'} value={indices[i]} onChange={e => {
            const next = [...indices]; next[i] = Number(e.target.value);
            setPlaying(false); setIndices(next); slider.current!.value='0';
            players.current.forEach((v,j) => v.currentTime=lists[j][next[j]].start);
          }}>
          {lists[i].map((s,j) => <option key={s.id} value={j}>
            {s.side === 'Left' ? 'Esq.' : 'Dir.'} · {s.start.toFixed(2)} s {projects[i].slowMotion ? '· '+(s.water/projects[i].slowMotion!).toFixed(2)+' s na água' : '· vídeo'}
          </option>)}
        </select>}
      </div>)}
    </div>
    {left.side !== right.side && <p className="warn-text">Estás a comparar lados diferentes.</p>}
    <div className="mt-3 flex items-center gap-3">
      <button disabled={error} onClick={() => setPlaying(!playing)}>{playing ? 'Pausa' : 'Repetir juntas'}</button>
      <input aria-label="Posição nas remadas" className="grow" type="range" min="0" max="1" step=".001" defaultValue="0"
        ref={slider} onChange={e => {setPlaying(false); scrub(Number(e.target.value));}} />
      <button disabled={!supported} aria-pressed={phase} onClick={() => {setPlaying(false); setPhase(!phase); scrub(0);}}>
        {phase ? 'Duração normalizada' : 'Tempo do vídeo'}
      </button>
    </div>
    <small className="dim">{error ? 'Não foi possível reproduzir os vídeos.' :
      !supported ? 'Só tempo do vídeo · encurta o trecho mais longo para normalizar durações até 16:1.' :
      whole ? 'Trechos completos · confirma entradas e saídas em Tempos para alinhar remadas.' :
      (cycles ? 'Ciclos completos' : 'Fase na água') + (phase ? ' · Início e fim alinhados' : ' · Desde a entrada até ao fim da remada mais curta')}</small>
  </div>;
}
