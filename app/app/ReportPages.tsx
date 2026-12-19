import { Bookmark, PencilLine, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { areas, type Project, type Feedback, transitionAt } from '@/lib/motion';
import { fmt } from './Timeline';

export function ReportPages({project, feedback, update, time, seek, annotate, page, openPage}: {
  project: Project; feedback: Feedback; update: (feedback:Feedback)=>void; time:number; seek:(time:number)=>void; annotate:(time:number)=>void;
  page:number; openPage:(index:number,moment?:number)=>void;
}) {
  const pages = feedback.pages ?? [];
  const [start,end] = project.segment;
  const moments = [feedback.moment ?? start, ...pages.map(p=>p.moment)];
  const current = page ? pages[page-1] : feedback;
  const outside = time < start || time >= end || !!transitionAt(time,project.transitions);
  const duplicate = moments.some(t=>Math.abs(t-time)<.5/project.video.fps);
  function change(patch:Partial<Pick<Feedback,'moment'|'cue'|'priority'>>) {
    if (page) {
      update({...feedback,pages:pages.map((p,i)=>i===page-1?{...p,...patch}:p)});
    } else {
      const confirmPlan = 'priority' in patch && feedback.priority && (feedback.cue || feedback.drill || feedback.goal || feedback.voice);
      update({...feedback,...patch,confirmPlan:confirmPlan ? true : feedback.confirmPlan});
    }
  }
  return <>
    {pages.length>0 ? <nav className="flex flex-wrap items-center gap-1" aria-label="Páginas do relatório">
      <span className="mr-1 text-xs text-(--muted)">Página</span>
      {moments.map((t,i)=><button key={i} className="page-number" aria-current={page===i?'page':undefined}
        aria-label={`Editar página ${i+1}`} title={fmt(t)} onClick={()=>openPage(i)}>{i+1}</button>)}
      {page>0 && <button className="quiet ml-auto" aria-label={`Remover página ${page+1}`} title="Remover página" onClick={()=>{
        update({...feedback,pages:pages.filter((_,i)=>i!==page-1)});
        openPage(page-1);
      }}><Trash2 size={15}/></button>}
    </nav> : <strong className="text-lg leading-tight tracking-tight">{current.moment===undefined?'Onde queres intervir?':'O que deve mudar?'}</strong>}
    <div className="flex flex-wrap items-center gap-1">
      {current.moment===undefined ? <>
        <button className="primary" disabled={outside || pages.some(p=>Math.abs(p.moment-time)<.5/project.video.fps)} onClick={()=>{seek(time);change({moment:time});}}>
          <Bookmark size={15}/>Marcar momento
        </button>
        <span className="ml-1 text-xs text-(--muted)">Ou usa o início</span>
      </> : <>
        <button className="quiet text-(--primary)! tabular-nums" title="Ver momento" onClick={()=>seek(moments[page])}><Bookmark size={14}/>{fmt(moments[page])}</button>
        <button className="quiet" disabled={outside || duplicate} onClick={()=>{seek(time);change({moment:time});}}>Mudar</button>
        <button className="quiet" onClick={()=>annotate(moments[page])}><PencilLine size={14}/>Desenhar</button>
        {!page && <button className="quiet" aria-label="Voltar à imagem inicial" title="Voltar à imagem inicial"
          disabled={pages.some(p=>Math.abs(p.moment-start)<.5/project.video.fps)}
          onClick={()=>{seek(start);change({moment:undefined});}}><RotateCcw size={14}/></button>}
      </>}
    </div>
    <label className="grid gap-1.5 text-[13px] font-medium">Área a corrigir
      <select aria-label={`Área da página ${page+1}`} className="min-w-0 rounded-(--round-control) border border-(--line) bg-(--panel-2) p-2 text-sm font-normal"
        value={current.priority ?? ''} onChange={e=>change({priority:(e.target.value || undefined) as Feedback['priority']})}>
        <option value="">{page ? 'Mesma da pág. 1 · '+(feedback.priority || 'por definir') : 'Escolher área'}</option>
        {areas.map(area=><option key={area}>{area}</option>)}
      </select>
    </label>
    <label className="grid gap-1.5 text-[13px] font-medium">Correção para o atleta
      <textarea key={page} aria-label={`Indicação da página ${page+1}`} rows={3} maxLength={140} className="font-normal!"
        placeholder="O que deve mudar neste momento?" value={current.cue} onChange={e=>change({cue:e.target.value})}/>
    </label>
    {pages.length<9 && <div>
      <button className="quiet text-(--primary)!" disabled={outside || duplicate} onClick={()=>{
        update({...feedback,pages:[...pages,{moment:time,cue:''}]});
        openPage(pages.length+1,time);
      }}><Plus size={15}/>Adicionar página{!outside && !duplicate && ' · '+fmt(time)}</button>
      {(outside || duplicate) && <p className="text-xs text-(--muted)">Pausa noutro momento para adicionar.</p>}
    </div>}
  </>;
}
