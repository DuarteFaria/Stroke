import { useMemo, useRef, useState } from 'react';
import { ArrowUpRight, CalendarCheck, ChartNoAxesCombined } from 'lucide-react';
import { effortOptions, type Effort } from '@/lib/motion';
import { completedReview, effortSeries, pace, type Session } from '@/lib/strokes';

export function EffortFields({value={},change}: {value?:Effort;change:(e:Effort)=>void}) {
  const beforeEdit = useRef<Effort>({});
  const [invalid,setInvalid]=useState('');
  const update = (patch:Effort)=>change({...value,...patch});
  return <div className="grid min-w-0 grid-cols-2 gap-3 text-sm">
    <label className="grid gap-1">Embarcação
      <input className="min-w-0" maxLength={160} placeholder="K1" value={value.boat ?? ''} onChange={e=>update({boat:e.target.value})}/>
    </label>
    {([['intensity','Intensidade'],['view','Perspetiva'],['fatigue','Fadiga']] as const).map(([k,label])=>
      <label className="grid min-w-0 gap-1" key={k}>{label}
        <select className="min-w-0 rounded border border-(--line) bg-(--panel-2) p-2" value={value[k] ?? ''} onChange={e=>update({[k]:e.target.value || undefined})}>
          <option value="">Escolher</option>
          {effortOptions[k].map(o=><option key={o}>{o}</option>)}
        </select>
      </label>)}
    {([['distance','Distância (m)'],['speed','Velocidade (km/h)']] as const).map(([k,label])=>
      <label className="grid min-w-0 gap-1" key={k}>{label}
        <input type="number" step="any" min="0.01" defaultValue={value[k] ?? ''} placeholder={k==='speed'?'12,5':'500'}
          onChange={e=>{
            const field = e.target;
            if (!(k in beforeEdit.current)) beforeEdit.current[k]=value[k];
            setInvalid(field.validity.valid?'':k);
            update({[k]:field.validity.valid && field.value ? field.valueAsNumber : beforeEdit.current[k]});
          }}
          onBlur={e=>{
            if (!e.target.validity.valid) e.target.value=String(value[k] ?? '');
            else if (!e.target.value) update({[k]:undefined});
            delete beforeEdit.current[k];
          }}/>
        {invalid===k && <small role="alert" className="warn-text">Mínimo 0,01. Mantivemos o valor anterior.</small>}
      </label>)}
    {value.speed && <span className="col-span-2 text-xs tabular-nums text-(--muted)">Ritmo · {pace(value.speed)} / 500 m</span>}
    <label className="col-span-2 grid gap-1">Condições
      <input maxLength={160} placeholder="Água calma, sem vento" value={value.conditions ?? ''} onChange={e=>update({conditions:e.target.value})}/>
    </label>
  </div>;
}

const metrics = {speed:'Velocidade · km/h',rate:'Cadência · /min',left:'Água à esquerda · s',right:'Água à direita · s'};
export default function Progression({sessions,open,canOpen}: {sessions:Session[];open:(id:string)=>void;canOpen:boolean}) {
  const [metric,setMetric]=useState<keyof typeof metrics>('speed');
  const [selected,setSelected]=useState('');
  const [fatigue,setFatigue]=useState(false);
  const today = new Date().toLocaleDateString('sv-SE');
  const history = sessions.filter(s=>completedReview(s,today));
  const pending = history.filter(s=>s.goal && s.outcome!=='Atingido')
    .sort((a,b)=>(a.followUp || '9999-12-31').localeCompare(b.followUp || '9999-12-31'));
  const latest = pending[0] ?? history.find(s=>s.goal);
  const {base,dated,points} = useMemo(()=>effortSeries(sessions,selected,fatigue?'Fadiga':'Evolução',metric),[sessions,selected,fatigue,metric]);
  const returned = latest && history.find(s=>s.date>latest.date && (!latest.practiceId || latest.practiceId!==s.practiceId) && (!latest.source || latest.source!==s.source));
  const due = pending.filter(s=>s.followUp && s.followUp<=today);
  const max = Math.max(...points.map(p=>p.v),0);
  const days = new Set(history.map(s=>s.date).filter(Boolean)).size;
  return <div className="mt-6 grid gap-5">
    {history[0] && <div className="flex flex-wrap items-center gap-3 border-l-2 border-(--green) pl-4">
      <div className="min-w-0 flex-1">
        <p className="text-xs text-(--muted)">Última correção · {history[0].date}</p>
        <p className="break-words font-semibold">{history[0].cue}</p>
        {history[0].goal && <p className="break-words text-sm">{history[0].goal}</p>}
      </div>
      {canOpen && <button onClick={()=>open(history[0].id)}>Rever vídeo</button>}
    </div>}
    <div className="grid gap-5 rounded-xl border border-(--line) bg-(--panel) p-5 md:grid-cols-[minmax(0,2fr)_minmax(190px,1fr)]">
      <div className="min-w-0">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="flex items-center gap-2 font-semibold"><ChartNoAxesCombined size={18}/>{fatigue?'Fadiga':'Evolução'}</h2>
          <select aria-label="Métrica" className="bg-(--panel) text-xs" value={metric} onChange={e=>setMetric(e.target.value as keyof typeof metrics)}>
            {Object.entries(metrics).map(([k,label])=><option key={k} value={k}>{label}</option>)}
          </select>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2 text-xs">
          <select className="min-w-0 max-w-full flex-1 truncate rounded bg-(--panel-2) p-2" aria-label="Sessão de referência" value={base?.id ?? ''} onChange={e=>setSelected(e.target.value)}>
            {dated.map(s=><option key={s.id} value={s.id}>{s.date} · {s.name}</option>)}
          </select>
          <button aria-pressed={fatigue} onClick={()=>setFatigue(!fatigue)}>Fadiga</button>
        </div>
        {points.length>=2 ? <div className="mt-4 flex gap-2 overflow-x-auto" aria-label={metrics[metric]}>
          {points.map(({s,v})=><button key={s.id} disabled={!canOpen} onClick={()=>open(s.id)} title={s.name+' · '+s.date}
            className="flex! min-w-12 flex-1 flex-col items-center justify-end! gap-1! border-0! bg-transparent! p-0! text-xs tabular-nums shadow-none!">
            <strong>{v.toFixed(metric==='rate'?0:2)}</strong>
            <span className="w-full max-w-9 rounded-t" style={{height:Math.max(2,88*v/max),background:s===base?'var(--green)':'var(--muted)'}}/>
            <span>{s.date.slice(5).split('-').reverse().join('/')}</span>
            {fatigue && <span className="text-(--muted)">{s.effort?.fatigue}</span>}
          </button>)}
        </div> : <p className="my-4 text-sm leading-6">{metric==='speed' ? 'Sem par comparável. Confirma o tempo em Tempos e o esforço em Sessão.' : 'Faltam medições comparáveis. Confirma as marcações em Tempos ou escolhe outra métrica.'}</p>}
        <p className="mt-3 text-xs leading-5 text-(--muted)">{fatigue ? 'Fadiga diferente, com variação de velocidade até 5% face à mais baixa. A diferença não prova a causa.' : 'Mesma embarcação, distância, intensidade, perspetiva, condições e fadiga.'}</p>
      </div>
      <div className="min-w-0 border-(--line) md:border-l md:pl-5">
        <h2 className="flex items-center gap-2 font-semibold"><CalendarCheck size={17}/>Acompanhamento</h2>
        <p className="my-3 text-xs text-(--muted)">{days} {days===1?'dia com feedback':'dias com feedback'}</p>
        <p className="break-words text-base leading-6">{latest?.goal || history[0]?.cue || 'Define um objetivo em Revisão.'}</p>
        {latest?.followUp && <p className="mt-2 text-sm text-(--muted)">Rever em {latest.followUp.split('-').reverse().join('/')}</p>}
        {latest && <p className="mt-2 text-sm font-medium">{latest.outcome || 'Em curso'}</p>}
        {due.length>0 && <p className="warn-text mt-2 text-sm">Revisão pendente · {due.length}</p>}
        {latest && <p className="mt-2 text-xs text-(--muted)">{returned ? 'Nova revisão em '+returned.date.split('-').reverse().join('/') : 'Sem revisão posterior'}</p>}
        {pending.slice(1).map(s=><button key={s.id} disabled={!canOpen} className="mt-2 flex! w-full min-w-0 flex-col items-start! text-left!" onClick={()=>open(s.id)}>
          <span className="w-full truncate">{s.goal}</span>
          {s.followUp && <small className={s.followUp<=today?'warn-text':''}>{s.followUp.split('-').reverse().join('/')}</small>}
        </button>)}
        {canOpen && history[0] && <button className="mt-4" onClick={()=>open((latest ?? history[0]).id)}>{latest?'Rever objetivo':'Última revisão'} <ArrowUpRight size={14}/></button>}
      </div>
    </div>
    {history.length>0 && <details>
      <summary className="cursor-pointer font-medium">Correções e objetivos · {history.length}</summary>
      {history.map(s=><div key={s.id} className="mt-3 flex items-start gap-4 border-t border-(--line) pt-3">
        <time className="text-xs text-(--muted)">{s.date || 'Sem data'}</time>
        <div className="min-w-0 flex-1 break-words">
          <strong>{[s.priority,s.cue].filter(Boolean).join(' · ')}</strong>
          <p className="text-(--muted)">{s.drill}</p>
          {s.previousGoals?.map((g,i)=><p key={i} className="mt-1 text-(--muted)">Anterior · {g.goal} · {g.outcome || 'Em curso'} {g.followUp}</p>)}
          {s.goal && <p className="mt-1">{s.goal} · {s.outcome || 'Em curso'} {s.followUp}</p>}
        </div>
        {canOpen && <button onClick={()=>open(s.id)} aria-label={'Rever '+s.name}><ArrowUpRight size={15}/></button>}
      </div>)}
    </details>}
  </div>;
}
