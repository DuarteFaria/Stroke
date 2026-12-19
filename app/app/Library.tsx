import { useEffect, useMemo, useState } from 'react';
import { Archive, ArchiveRestore, ChevronRight, Film, FolderOpen, Search, Upload, UserPlus, Users, Trash2 } from 'lucide-react';
import { desktop, type Athlete, type Practice } from '@/lib/desktop';
import { loadSessions } from './Sessions';
import type { Session } from '@/lib/strokes';
import Progression, { EffortFields } from './Progression';
import SessionDate from './SessionDate';
import ThemeToggle from './ThemeToggle';
import UpdateButton from './UpdateButton';

function Monogram({name}:{name:string}) {
  const tones = ['bg-[#ffe1aa]','bg-[#c9d4f7]','bg-[#ffbd9d]','bg-[#e6d4f7]'];
  return <span aria-hidden="true" className={`grid size-8 shrink-0 place-items-center rounded-full text-xs font-semibold text-[#16303b] ${tones[(name.charCodeAt(0)+name.length)%tones.length]}`}>
    {name.split(' ').map(s=>s[0]).slice(0,2).join('').toUpperCase()}
  </span>;
}

export default function Library({practice, processing, runBatch, stop, setPractice, athlete, select, roster, setRoster, open, importVideo, warning, clearWarning}: {
  practice?: Practice | null; processing:boolean; runBatch:(practice:Practice,only?:string)=>void;
  stop:()=>void; setPractice:(value:Practice|null)=>void;
  athlete: string; select: (name: string) => void; roster: Athlete[]; setRoster: (list: Athlete[]) => void;
  open: (id?: string) => void; importVideo: () => void; warning: string; clearWarning: () => void;
}) {
  const [sessions, setSessions] = useState<Session[]>([]);
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [archive, setArchive] = useState(false);
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(true);
  const clips = practice?.clips ?? [];
  const [bulk,setBulk] = useState('');
  const [filter,setFilter] = useState('');
  const [editing,setEditing] = useState(false);
  const completed = clips.filter(c => c.sessionId).length;
  const bridge = desktop();
  useEffect(() => {
    let active = true;
    async function read() {
      const [recent, list]: [Session[], Athlete[]] = await Promise.all([loadSessions(),
        bridge ? bridge.athletes() : JSON.parse(localStorage.getItem('stroke:athletes') || '[]')]);
      if (!active) return;
      for (const a of list) a.id ||= 'legacy:'+a.name;
      for (const session of recent) {
        const name = session.athlete.trim();
        if (!name || !session.athleteId) continue;
        if (!list.some(a=>a.id===session.athleteId)) list.push({id:session.athleteId,name,archived:false});
      }
      for (const a of list) {
        if (list.some(b=>a.id!==b.id && a.name.toLocaleLowerCase()===b.name.toLocaleLowerCase()))
          a.name = a.name.slice(0,89)+' · '+a.id.slice(-8);
      }
      setRoster(list);
      setSessions(recent);
      setSaving(false);
    }
    void read().catch(() => setError('Não foi possível carregar a lista de atletas.'));
    return () => { active = false; };
  }, [bridge, setRoster, completed]);

  async function save(next: Athlete[], name: string) {
    setSaving(true);
    try {
      if (bridge) await bridge.saveAthletes(next);
      else localStorage.setItem('stroke:athletes', JSON.stringify(next));
      setRoster(next);
      choose(name);
      setArchive(false);
      setAdding(false);
      setEditing(false);
      setQuery('');
      setError('');
    } catch { setError('Não foi possível guardar a lista de atletas.'); }
    finally { setSaving(false); }
  }
  async function remove(session: Session) {
    setSaving(true);
    try {
      if (bridge) {
        if (!await bridge.removeSession(session.id)) return;
      } else {
        if (!window.confirm(`Remover “${session.name}” do histórico? Os ficheiros serão mantidos.`)) return;
        const history = JSON.parse(localStorage.getItem('stroke:sessions') || '{}');
        delete history[session.id];
        localStorage.setItem('stroke:sessions', JSON.stringify(history));
      }
      setSessions(list => list.filter(s => s.id !== session.id));
      if (practice?.clips.some(c=>c.sessionId===session.id)) setPractice(practice.clips.length===1 ? null : {...practice,clips:clips.filter(c=>c.sessionId!==session.id)});
      setError('');
      clearWarning();
    } catch { setError('Não foi possível remover o projeto.'); }
    finally { setSaving(false); }
  }
  const visible = roster.filter(a => a.archived === archive && a.name.toLocaleLowerCase().includes(query.trim().toLocaleLowerCase()))
    .sort((a,b) => a.name.localeCompare(b.name, 'pt'));
  const current = roster.find(a => a.id === athlete);
  const personal = useMemo(()=>sessions.filter(s=>!athlete || s.athleteId===athlete),[sessions,athlete]);
  const showQueue = practice && (!practice.started || (!filter && !athlete));
  const recent = personal.filter(s => filter ? (filter === 'pending' ? s.state !== 'Exportado' : s.practiceId === filter)
    : !showQueue || !practice.started || !clips.some(c=>c.sessionId===s.id));
  const practices = new Map(personal.filter(s => s.practiceId).map(s => [s.practiceId, s.practice + ' · ' + s.date + ' · ' + s.practiceId!.slice(0,5)]));
  function choose(name: string) {
    setFilter('');
    setEditing(false);
    select(name);
  }
  return <div className="library grid h-dvh grid-rows-[auto_minmax(0,1fr)]">
    <header className="flex items-center gap-2 px-6 py-3">
      <span className="brand-mark size-8" aria-hidden="true"/>
      <strong className="mr-auto text-2xl tracking-tight italic">Stroke</strong>
      <UpdateButton/>
      <button className="quiet" onClick={() => open()}><FolderOpen size={16}/>Abrir projeto</button>
      <ThemeToggle/>
    </header>
    <div className="grid min-h-0 grid-cols-[clamp(240px,24vw,340px)_1fr] max-sm:grid-cols-1 max-sm:overflow-y-auto">
      <aside className="flex min-h-0 flex-col mx-3 mb-3 gap-4 rounded-2xl bg-(--panel) p-4 max-sm:min-h-64">
        <div className="flex items-center justify-between">
          <h2 className="mb-0! text-lg font-semibold">Atletas</h2>
          <button className="quiet" aria-expanded={adding} onClick={() => {setAdding(!adding); setError('');}} disabled={saving}>
            <UserPlus size={16}/>{adding ? 'Cancelar' : 'Adicionar'}
          </button>
        </div>
        {adding && <form className="grid gap-2" onSubmit={e => {
          e.preventDefault();
          const fields = new FormData(e.currentTarget);
          const base = (fields.get('name') as string).trim().replace(/\s+/g,' ');
          const tag = (fields.get('tag') as string).trim();
          const name = tag ? base+' · '+tag : base;
          if (!base || name.length>100) return setError('Usa um nome e identificador até 100 caracteres.');
          const existing = roster.find(a => a.name.toLocaleLowerCase() === name.toLocaleLowerCase());
          if (existing) return setError(existing.archived ? 'Este atleta está no arquivo.' : 'Nome repetido. Acrescenta um identificador público para distinguir os atletas.');
          const id=crypto.randomUUID();
          void save([...roster, { id,name, archived: false }], id);
        }}>
          <input required name="name" aria-label="Nome do atleta" placeholder="Nome do atleta" maxLength={100}/>
          <input name="tag" placeholder="Identificador público (opcional)" aria-label="Identificador público" maxLength={40}/>
          <button disabled={saving} className="primary">Criar atleta</button>
        </form>}
        {error && <p role="alert" className="warn-text text-sm">{error}</p>}
        <label className="relative">
          <Search size={16} className="absolute top-1/2 left-3 -translate-y-1/2 text-(--muted)"/>
          <input type="search" aria-label="Pesquisar atletas" placeholder="Pesquisar atletas" className="w-full pl-9!" value={query} onChange={e => setQuery(e.target.value)}/>
        </label>
        <nav className="flex min-h-0 flex-1 flex-col gap-1 overflow-y-auto" aria-label="Atletas">
          <button aria-pressed={!athlete && !archive} onClick={() => {setArchive(false); choose('');}}><Users size={18}/>Todos os atletas</button>
          {visible.map(a => <button key={a.id} aria-pressed={a.id === athlete} onClick={() => choose(a.id)}>
            <Monogram name={a.name}/>
            <span className="truncate">{a.name}</span>
          </button>)}
          {!visible.length && <p className="p-3 text-sm text-(--muted)">{query ? 'Sem resultados.' : archive ? 'Arquivo vazio.' : 'Adiciona um atleta para organizar as sessões.'}</p>}
        </nav>
        {roster.some(a => a.archived) && <button aria-pressed={archive} onClick={() => {setArchive(!archive); choose(''); setQuery('');}}>
          <Archive size={16}/>{archive ? 'Ver ativos' : 'Atletas arquivados'}
        </button>}
      </aside>
      <section className="min-w-0 overflow-y-auto px-[4%] py-[clamp(18px,3vh,36px)] max-sm:overflow-visible">
        <div className="mx-auto max-w-5xl">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <h1 className="min-w-0 truncate text-[clamp(26px,2.4vw,36px)] leading-tight font-semibold tracking-tight">{current?.name || 'Todas as sessões'}</h1>
            <div className="flex gap-2">
              {current && !current.archived && <button onClick={() => setEditing(!editing)}>Perfil</button>}
              {current && <button disabled={saving} onClick={() => void save(roster.map(a => a === current ? {...a, archived: !a.archived} : a), current.archived ? athlete : '')}>
                {current.archived ? <><ArchiveRestore size={16}/>Restaurar</> : <><Archive size={16}/>Arquivar</>}
              </button>}
              {bridge && !current?.archived && <button className="primary" disabled={processing || practice===undefined} onClick={async () => {
                if (practice?.started && completed<clips.length && !window.confirm('Substituir a fila? Os projetos guardados ficam no histórico.')) return;
                setError('');
                try {
                  const {files,failed} = await bridge.openVideos();
                  if (failed.length) setError('Indisponíveis ou acima de 1 GB: '+failed.join(', '));
                  if (!files.length) return;
                  const draft = practice && !practice.started ? practice : {id:crypto.randomUUID(),date:new Date().toLocaleDateString('sv-SE'),name:'Treino',started:false,clips:[]};
                  setBulk('');
                  setFilter('');
                  setPractice({...draft, clips:[...draft.clips,...files.map(file=>({id:crypto.randomUUID(),file,start:0,
                    athlete:files.length===1 ? current?.name || '' : '',athleteId:files.length===1 ? current?.id : undefined,status:'Em espera'}))]});
                } catch {setError('Não foi possível abrir os vídeos.');}
              }}>{practice && !practice.started ? 'Adicionar vídeos' : 'Novo treino'}</button>}
              {!current?.archived && <button onClick={importVideo}><Upload size={16}/>Importar vídeo</button>}
            </div>
          </div>
          {current && !editing && <div className="mt-3 space-y-1 text-sm text-(--muted)">
            <p>{[current.squad,current.boat,current.goal].filter(Boolean).join(' · ') || 'Define o escalão, a embarcação e o objetivo no perfil.'}</p>
            {personal.length>0 && !showQueue && <div className="text-(--text)"><Progression key={current.id} sessions={personal} open={open} canOpen={!!bridge && !saving}/></div>}
          </div>}
          {current && editing && <form className="mt-4 grid grid-cols-2 gap-3 text-sm" onSubmit={e => {
            e.preventDefault();
            const fields = Object.fromEntries(new FormData(e.currentTarget));
            void save(roster.map(a => a === current ? {...a,...fields} : a), athlete);
          }}>
            <label className="grid gap-1">Escalão / grupo<input name="squad" maxLength={60} defaultValue={current.squad}/></label>
            <label className="grid gap-1">Embarcação<input name="boat" maxLength={60} defaultValue={current.boat}/></label>
            <label className="col-span-2 grid gap-1">Objetivo técnico<input name="goal" maxLength={160} defaultValue={current.goal}/></label>
            <label className="grid gap-1">Idioma dos relatórios
              <select name="language" className="rounded border border-(--line) bg-(--panel-2) p-2" defaultValue={current.language ?? 'pt'}>
                <option value="pt">Português</option><option value="en">English</option>
              </select>
            </label>
            <button disabled={saving} className="primary justify-self-start">Guardar perfil</button>
          </form>}
          {practice?.started && !showQueue && <button className="mt-4" onClick={()=>choose('')}>Voltar à fila · {practice.name} ({completed}/{clips.length})</button>}
          {showQueue && <div className="mt-5 grid gap-3 rounded-xl border border-(--line) bg-(--panel) p-4 text-sm">
            {!practice.started ? <>
              <div className="flex flex-wrap gap-2">
                <input aria-label="Nome do treino" className="min-w-0 grow" maxLength={100} value={practice.name} onChange={e=>setPractice({...practice,name:e.target.value})}/>
                <SessionDate value={practice.date} change={date=>setPractice({...practice,date})} disabled={false}/>
              </div>
              <details>
                <summary className="cursor-pointer">Contexto comum aos vídeos</summary>
                <div className="mt-3 max-w-lg"><EffortFields value={practice.effort} change={effort=>setPractice({...practice,effort})}/></div>
                <p className="mt-2 text-xs text-(--muted)">Podes ajustar cada esforço em Sessão.</p>
              </details>
              <p className="text-(--muted)">Confirma o atleta em cada vídeo. A deteção usa até 20 s a partir do início escolhido. Filma de lado com os pulsos visíveis.</p>
              {clips.length>1 && <div className="flex flex-wrap gap-2">
                <select className="min-w-0 rounded border border-(--line) bg-(--panel-2) p-2" aria-label="Um atleta para todos" value={bulk} onChange={e=>setBulk(e.target.value)}>
                  <option value="">Mesmo atleta em todos?</option>
                  {roster.filter(a=>!a.archived).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
                <button disabled={!roster.some(a=>a.id===bulk&&!a.archived)} onClick={()=>setPractice({...practice,clips:clips.map(c=>({...c,athleteId:bulk,athlete:roster.find(a=>a.id===bulk)!.name}))})}>Aplicar a todos</button>
              </div>}
            </> : <div className="flex flex-wrap items-center justify-between gap-2">
              <strong>{practice.name} · {completed} de {clips.length} vídeos guardados</strong>
              {processing ? <button onClick={stop}>Parar fila</button> : <>
                {clips.some(c=>!c.sessionId && c.file.url) && <button className="primary" disabled={clips.some(c=>!c.sessionId && !roster.some(a=>a.id===c.athleteId&&!a.archived))} onClick={()=>runBatch(practice)}>Retomar fila</button>}
                <button onClick={()=>{if(completed===clips.length || window.confirm('Descartar vídeos pendentes?'))setPractice(null);}}>Fechar fila</button>
              </>}
            </div>}
            <div className="grid max-h-[48vh] gap-2 overflow-auto">
              {clips.map(c=>{
                const session=sessions.find(x=>x.id===c.sessionId);
                const change=(fields:Partial<typeof c>)=>setPractice({...practice,clips:clips.map(x=>x===c?{...c,...fields}:x)});
                if (c.sessionId) return <button key={c.id} data-session={c.sessionId} disabled={saving || !session} className="flex w-full min-w-0 flex-wrap justify-between! gap-2 text-left" onClick={()=>open(c.sessionId)}>
                  <span>{session?.athlete || c.athlete} · {c.file.name}</span>
                  <span className="text-xs">{session?.quality && <span className="warn-text">{session.quality} · </span>}{session?.shared?'Partilhado':session?.state || 'Processado'} →</span>
                </button>;
                if (practice.started && processing) return <div key={c.id} className="flex justify-between gap-2 py-1"><span>{c.athlete} · {c.file.name}</span><span>{c.status}</span></div>;
                return <div key={c.id} className="flex flex-wrap items-center gap-3 border-t border-(--line) py-2">
                  {c.file.url && <video className="h-24 w-40 rounded bg-black" src={c.file.url+'#t='+c.start} controls muted playsInline preload="metadata"/>}
                  <div className="grid min-w-0 flex-1 gap-2">
                    <span className="truncate">{c.file.name}</span>
                    <label className="grid min-w-0">
                      <select aria-label={'Atleta · '+c.file.name} className="min-w-0 rounded border border-(--line) bg-(--panel-2) p-2" value={c.athleteId || ''} onChange={e=>change({athleteId:e.target.value,athlete:roster.find(a=>a.id===e.target.value)?.name || ''})}>
                        <option value="">Escolher atleta</option>
                        {roster.filter(a=>!a.archived).map(a=><option key={a.id} value={a.id}>{a.name}</option>)}
                      </select>
                    </label>
                    {(practice.started || !c.file.url) && <span className="warn-text">{c.status}</span>}
                  </div>
                  <label className="grid gap-1">Início (s)<input type="number" className="w-20" min={0} step=".1" value={c.start} onChange={e=>change({start:Math.max(0,Number(e.target.value))})}/></label>
                  {practice.started && <button disabled={!c.file.url || !roster.some(a=>a.id===c.athleteId&&!a.archived)} onClick={()=>runBatch(practice,c.id)}>Repetir</button>}
                  <button aria-label={'Retirar '+c.file.name} onClick={()=>setPractice(clips.length===1 ? null : {...practice,clips:clips.filter(x=>x!==c)})}><Trash2 size={15}/></button>
                </div>;
              })}
            </div>
            {!practice.started && <div className="flex gap-2">
              <button className="primary" disabled={!practice.name.trim() || !practice.date || clips.some(c=>!c.file.url || !roster.some(a=>a.id===c.athleteId&&!a.archived))}
                onClick={()=>{runBatch(practice);choose('');}}>Iniciar deteção</button>
              <button onClick={()=>setPractice(null)}>Cancelar</button>
            </div>}
            <small className="dim">Projetos em Documentos / Stroke. Clica num vídeo processado para o rever.</small>
          </div>}
          {warning && <p role="alert" className="warn-text mt-4">{warning}</p>}
          <div className="mt-10 flex items-baseline justify-between border-b border-(--line) pb-3">
            <select className="max-w-2/3 bg-(--page) text-base font-semibold" aria-label="Filtrar treino" value={filter} onChange={e => setFilter(e.target.value)}>
              <option value="">{showQueue && practice.started ? 'Outras sessões' : 'Sessões recentes'}</option><option value="pending">Por exportar</option>
              {Array.from(practices, ([id,name]) => <option key={id} value={id}>{name}</option>)}
            </select>
            <span className="text-sm text-(--muted)">{recent.length} {recent.length === 1 ? 'sessão' : 'sessões'}</span>
          </div>
          {!recent.length && showQueue ? null : !recent.length ? <div className="flex flex-col items-center gap-3 py-[12vh] text-center">
            <strong>{filter ? 'Sem sessões neste filtro' : 'Ainda não há sessões'}</strong>
            <p className="max-w-sm text-sm leading-6 text-(--muted)">Importa um vídeo ou abre um projeto. As sessões ficam aqui quando guardas o projeto.</p>
          </div> : <>
            <div className="session-row text-xs text-(--muted)"><span>Projeto</span><span>Relatório</span><span>Data</span><span>Remadas</span><span>Cadência</span></div>
            {recent.map(s => <div key={s.id} className="session-item group">
              <button data-session={s.id} className="session-row" onClick={() => open(s.id)} disabled={!bridge || saving}>
              <span className="flex min-w-0 items-center gap-3">
                {!athlete && s.athlete ? <Monogram name={s.athlete}/> : <Film size={18} className="shrink-0 text-(--muted)"/>}
                <span className="truncate">
                  <strong className="text-[15px] font-semibold">{s.name}</strong>
                  <span className="mt-0.5 block truncate text-[13px] text-(--muted)" title={s.cue}>{[!athlete && (s.athlete || 'Sem atleta'),s.athlete && !s.athleteId && 'Confirmar identidade',s.quality,s.practice,s.cue].filter(Boolean).join(' · ')}</span>
                </span>
              </span>
              <span className={`flex items-center gap-2 text-[13px] ${s.shared || s.state==='Exportado'?'text-(--green)':'text-(--muted)'}`}>
                <i className={`size-1.5 rounded-full ${s.state==='Pronto a exportar'?'bg-(--orange)':'bg-current'}`}/>
                {s.shared ? 'Partilhado' : s.state || 'Rascunho'}
              </span>
              <time>{s.date ? s.date.split('-').reverse().join('/') : '—'}</time><span>{s.count}</span>
              <span>{!s.slowMotion ? 'Só imagem' : s.rate === null ? '—' : Math.round(s.rate) + ' /min'}</span>{bridge && <ChevronRight size={16}/>}
              </button>
              <button aria-label={`Remover projeto ${s.name}`} title="Remover projeto" disabled={saving || processing}
                className="remove-session opacity-0 group-hover:opacity-100 group-focus-within:opacity-100" onClick={() => void remove(s)}><Trash2 size={16}/></button>
            </div>)}
            {!bridge && <p className="mt-4 text-sm text-(--muted)">No navegador, usa Abrir projeto para escolher o ficheiro guardado.</p>}
          </>}
        </div>
      </section>
    </div>
  </div>;
}
