import { ReportPages } from './ReportPages';
import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { Mic, FileText, Square } from 'lucide-react';
import { exportVoice } from './exportClip';
import { loadSessions } from './Sessions';
import { completedReview, type Session } from '@/lib/strokes';
import { areas, outcomes, ratings, reviewIssue, validDate, trackingQuality, type Feedback, type Project } from '@/lib/motion';
import { fmt } from './Timeline';

const drills:Record<typeof areas[number],string> = {
  Entrada:'3 × 10 remadas leves. Faz uma pausa antes da entrada e mergulha a pá antes de puxar.',
  Tração:'3 × 20 remadas controladas. Mantém a pá perto do casco durante a tração.',
  Saída:'Alterna 10 remadas lentas e 10 normais. Retira a pá junto à anca sem levantar água.',
  Recuperação:'2 × 1 min a ritmo fácil. Relaxa os dedos da mão que recupera e mantém os ombros soltos.',
  Rotação:'3 × 10 remadas lentas. Acompanha a entrada com o ombro e roda o tronco sem inclinar o barco.',
  Pernas:'3 × 20 remadas leves. Sincroniza a pressão no finca-pés com a entrada do mesmo lado.',
  Postura:'3 × 30 s a ritmo confortável. Mantém a cabeça estável e cresce pelo topo da cabeça.',
  Simetria:'4 × 10 ciclos. Alterna a atenção entre os lados e compara a posição de saída da pá.',
  Regularidade:'3 × 30 s à mesma cadência. Conta as remadas em cada série e compara no fim.',
};

export default function Review({project, annotate, src, busy, update, seek, time, report, inspect, layers, shared, filename, language}: {
  annotate:(t:number)=>void; project: Project; src: string; busy: boolean; update: (feedback: Feedback, privateOnly?:boolean) => void;
  seek: (t: number) => void; time: number; report: () => void; layers: (on:boolean)=>void; shared:(value:boolean)=>void; filename:string; language:'pt'|'en'; inspect: () => void;
}) {
  const feedback = project.feedback ?? {ratings:{}, cue:'', drill:''} as Feedback;
  const [start,end] = project.segment;
  const [plan,setPlan] = useState(false);
  const panel = useRef<HTMLFieldSetElement>(null);
  function showPlan(value:boolean) {
    setPlan(value);
    panel.current!.parentElement!.scrollTop = 0;
  }
  const needsArea = !feedback.priority;
  const needsCue = !feedback.cue.trim();
  const extra = feedback.pages?.findIndex(page=>!page.cue.trim()) ?? -1;
  const [selected,setSelected] = useState(0);
  const page = Math.min(selected,feedback.pages?.length ?? 0);
  function openPage(index:number, moment = index ? feedback.pages![index-1].moment : feedback.moment ?? start) {
    flushSync(()=>setSelected(index));
    panel.current!.parentElement!.scrollTop = 0;
    seek(moment);
  }
  const [error,setError] = useState('');
  const [oldDrill,setOldDrill] = useState('');
  const [goalText,setGoalText] = useState<string>();
  const [dateError,setDateError] = useState(false);
  function chooseDrill(drill:string) {
    if (feedback.drill===drill) return;
    setOldDrill(feedback.drill);
    update({...feedback,drill});
  }
  const [past,setPast] = useState<Session[]>([]);
  useEffect(()=>{
    let active = true;
    const today = new Date().toLocaleDateString('sv-SE');
    if (project.athleteId) void loadSessions().then(list=>{
      if (active) setPast(list.filter(s=>completedReview(s,today) && s.athleteId===project.athleteId && s.athlete===project.athlete &&
        (!project.clipId || s.clipId!==project.clipId) && (!project.video.sha256 || s.source!==project.video.sha256) &&
        s.date && project.sessionDate && s.date<=project.sessionDate));
    }).catch(()=>setError('Histórico indisponível.'));
    return ()=>{active=false;};
  },[project.athleteId,project.athlete,project.clipId,project.video.sha256,project.sessionDate]);
  const previous = past.find(s=>s.cue || s.goal);
  const [recording,setRecording] = useState(false);
  const stopRecording = useRef<(() => void) | null>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const preview = useRef<HTMLVideoElement>(null);
  const priority = feedback.priority;
  const issue = reviewIssue(project);
  const [savingVoice,setSavingVoice] = useState(false);
  const locked = busy || recording || savingVoice || !src;
  const [finishing,setFinishing] = useState(false);
  const quality = useMemo(() => trackingQuality(project), [project]);
  const missing = quality === 'Sem pose detetada';
  useEffect(() => () => {
    stopRecording.current?.();
  }, []);
  async function record() {
    setError('');
    setRecording(true);
    dialog.current!.showModal();
    const player = preview.current!;
    player.currentTime = start;
    let cancelled = false;
    stopRecording.current = ()=>{
      cancelled = true;
      player.pause();
      stream?.getTracks().forEach(t=>t.stop());
      dialog.current?.close();
      setRecording(false);
    };
    let stream: MediaStream | undefined;
    let timer: number | undefined;
    try {
      stream = await navigator.mediaDevices.getUserMedia({audio:true});
      if (cancelled) return;
      const mic = new MediaRecorder(stream, {mimeType:'audio/webm', audioBitsPerSecond:96000});
      await player.play();
      if (cancelled || player.ended || player.currentTime>=end) return;
      const voiceStart = Math.max(start,player.currentTime);
      const began = performance.now();
      const elapsed = () => (performance.now()-began)/1000;
      const drift = () => Math.abs(elapsed()-(player.currentTime-voiceStart));
      let voiceEnd = voiceStart, interrupted = false;
      const blob = await new Promise<Blob>((resolve,reject)=>{
        mic.ondataavailable = e=>resolve(e.data);
        mic.onerror = reject;
        mic.start();
        stopRecording.current = ()=>{
          window.clearInterval(timer);
          voiceEnd = Math.min(end,player.currentTime);
          interrupted = drift()>.25 || player.currentTime>end+.12;
          player.pause();
          stopRecording.current = null;
          setFinishing(true);
          mic.stop();
        };
        timer = window.setInterval(()=>{
          if (player.currentTime>=end || drift()>.25) stopRecording.current?.();
        },40);
      });
      stream.getTracks().forEach(t=>t.stop());
      if (!blob.size || interrupted) {
        setError('O vídeo perdeu a sincronização. Grava novamente o comentário.');
        return;
      }
      const voice = await new Promise<string>((resolve,reject)=>{
        const reader = new FileReader();
        reader.onload = ()=>resolve(reader.result as string);
        reader.onerror = reject;
        reader.readAsDataURL(new Blob([blob],{type:'audio/webm'}));
      });
      if (dialog.current?.open) update({...feedback,voice,voiceStart,voiceEnd},true);
    } catch {
      if (!cancelled) setError('Não foi possível gravar. Verifica o microfone e a permissão de áudio.');
    } finally {
      window.clearInterval(timer);
      stream?.getTracks().forEach(t=>t.stop());
      if (!cancelled) {
        stopRecording.current = null;
        player.pause();
        dialog.current?.close();
        setRecording(false);
        setFinishing(false);
      }
    }
  }
  return <>
    <div className="-mx-3 min-h-0 flex-1! overflow-y-auto px-3">
    <fieldset ref={panel} disabled={locked} className="grid min-w-0 gap-3 text-sm [@media(max-height:740px)]:gap-2">
    <div className="review-steps sticky top-0 z-10 flex gap-5 bg-(--panel)">
      <button aria-pressed={!plan} onClick={()=>showPlan(false)}>1 · Correção</button>
      <button aria-pressed={plan} onClick={()=>showPlan(true)}>2 · Treino</button>
    </div>
    {!plan && <>
    {quality && <div className="flex flex-wrap items-center justify-between gap-1 text-xs">
      <strong className="warn-text">{quality}</strong>
      <button className="quiet" onClick={inspect}>Verificar deteção</button>
      {missing && <label><input type="checkbox" checked={!!feedback.manual} onChange={e=>update({...feedback,manual:e.target.checked})}/> Continuar sem esqueleto</label>}
    </div>}
    <ReportPages {...{project, feedback, update, time, seek, annotate, page, openPage}}/>
    {previous && <details>
      <summary className="cursor-pointer">Última revisão · {previous.date}</summary>
      <p className="mt-2 break-words">{previous.cue}</p>
      {previous.goal && <p className="break-words">Objetivo · {previous.goal} · {previous.outcome || 'Em curso'}</p>}
    </details>}
    </>}
    {plan && <>
    <strong className="text-base">O que vai praticar?</strong>
    <label className="grid gap-1">Próximo treino
      <textarea rows={2} maxLength={140} placeholder="Exercício ou tarefa" value={feedback.drill}
        onChange={e => update({...feedback,drill:e.target.value})}/>
    </label>
    {oldDrill && <button onClick={()=>{update({...feedback,drill:oldDrill});setOldDrill('');}}>Restaurar exercício anterior</button>}
    <details>
      <summary className="cursor-pointer">Biblioteca de exercícios</summary>
      <p className="my-2 text-xs text-(--muted)">Escolhe para preencher Próximo treino. Podes editar antes de enviar.</p>
      {Array.from(new Set(past.filter(s=>s.drill && s.priority===priority).map(s=>s.drill!))).slice(0,4).map(drill=>
        <button key={drill} className="mb-2 h-auto! w-full flex-col items-start! whitespace-normal! text-left!" onClick={()=>chooseDrill(drill)}>
          <strong>Já utilizado com este atleta</strong>{drill}
        </button>)}
      {(priority ? [priority,...areas.filter(a=>a!==priority)] : areas).map(area=>
        <button key={area} className="mb-2 h-auto! w-full flex-col items-start! whitespace-normal! text-left!" onClick={()=>chooseDrill(drills[area])}>
          <strong className={area===priority?'text-(--green)':''}>{area}</strong>{drills[area]}
        </button>)}
    </details>
    <details>
      <summary className="cursor-pointer">Plano para o atleta · opcional</summary>
      <label className="mt-3 grid gap-1">Objetivo no plano
        <textarea rows={4} className="read-only:text-(--muted)" aria-label="Objetivo no plano" maxLength={140} placeholder="Ex. 10 entradas sem salpicos" value={goalText ?? feedback.goal ?? ''}
          readOnly={!!feedback.goal && goalText===undefined} onBlur={()=>setGoalText(undefined)}
          onChange={e=>{
            const goal = e.target.value.trim() ? e.target.value : undefined;
            setGoalText(e.target.value);
            if (goal || (!feedback.outcome && !feedback.followUp)) update({...feedback,goal});
          }}/>
      </label>
      {feedback.goal?.trim() && <div className="mt-2 flex flex-wrap gap-2">
        <button disabled={goalText!==undefined} onClick={()=>setGoalText(feedback.goal)}>Corrigir texto</button>
        <button onClick={()=>{
          const {goal,followUp,outcome} = feedback;
          update({...feedback,previousGoals:[...(feedback.previousGoals ?? []),{goal:goal!,followUp,outcome}],
            goal:undefined,followUp:undefined,outcome:undefined});
          setDateError(false);
          setGoalText(undefined);
        }}>Novo objetivo</button>
      </div>}
      {!!feedback.previousGoals?.length && <details className="mt-2 text-xs">
        <summary className="cursor-pointer">Objetivos anteriores · {feedback.previousGoals.length}</summary>
        {feedback.previousGoals.map((g,i)=><p className="mt-2 break-words" key={i}>{g.goal} · {g.outcome || 'Em curso'} {g.followUp}</p>)}
      </details>}
      <label className="mt-2 grid gap-1">Data de revisão
        <input type="date" disabled={!feedback.goal?.trim()} min={project.sessionDate} max="9999-12-31" value={feedback.followUp ?? ''} onChange={e=>{
          const date = e.target.value;
          const invalid = !!date && !validDate(date);
          setDateError(invalid);
          if (!invalid) update({...feedback,followUp:date || undefined});
        }}/>
        {dateError && <small className="warn-text" role="alert">Data inválida. Mantivemos a data anterior.</small>}
      </label>
      <label className="mt-2 grid gap-1">Estado privado do objetivo
        <select className="rounded border border-(--line) bg-(--panel-2) p-2" disabled={!feedback.goal?.trim()}
          value={feedback.outcome || 'Em curso'} onChange={e=>update({...feedback,outcome:e.target.value as Feedback['outcome']},true)}>
          {outcomes.map(o=><option key={o}>{o}</option>)}
        </select>
      </label>
    </details>
    <details>
      <summary className="cursor-pointer">Opções do PDF · {language.toUpperCase()}</summary>
    <label className="mt-2 grid gap-1">Idioma do PDF
      <select className="rounded border border-(--line) bg-(--panel-2) p-2" value={language}
        onChange={e=>update({...feedback,language:e.target.value as Feedback['language']})}>
        <option value="pt">Português</option><option value="en">English</option>
      </select>
      <small className="dim">Escreve a correção e o plano no idioma escolhido.</small>
    </label>
    <label className="text-xs"><input type="checkbox" checked={!!project.showPose} disabled={missing}
      onChange={e=>layers(e.target.checked)}/> Mostrar esqueleto no vídeo e no PDF</label>
    </details>
    </>}
    <details className="border-t border-(--line) pt-3">
    <summary className="cursor-pointer text-xs text-(--muted)">Privado · voz e avaliação</summary>
    <div className="mt-2 grid gap-2">
    <small className="dim">Podes guardar o áudio em separado.</small>
    {/* oxlint-disable-next-line jsx-a11y/media-has-caption -- local microphone preview before export */}
    {feedback.voice && <audio className="w-full" controls src={feedback.voice}/>}
    <div className="flex gap-2">
      <button disabled={end-start > 120} onClick={() => {seek(start); void record();}}>
        <Mic size={15}/>{feedback.voice ? 'Gravar de novo' : 'Gravar comentário'}
      </button>
      {feedback.voice && <button onClick={() => update({...feedback,voice:undefined,voiceStart:undefined,voiceEnd:undefined},true)}>Apagar voz</button>}
    </div>
    {error && <small role="alert" className="warn-text">{error}</small>}
    {feedback.voice && <button onClick={async()=>{
      setSavingVoice(true);
      try { await exportVoice(feedback.voice!,filename+'_audio'); }
      catch { setError('Não foi possível guardar o áudio.'); }
      finally { setSavingVoice(false); }
    }}>Guardar áudio M4A</button>}
    <details>
      <summary className="cursor-pointer">Avaliação privada · {Object.keys(feedback.ratings).length}/{areas.length}</summary>
      {areas.map(area => <label key={area} className="mt-2 grid grid-cols-[1fr_55%] items-center">
        {area}
        <select aria-label={'Avaliação · '+area} className="rounded border border-(--line) bg-(--panel-2) p-2" value={feedback.ratings[area] || ''} onChange={e => {
          const next = {...feedback.ratings};
          if (e.target.value) next[area] = e.target.value as typeof ratings[number];
          else delete next[area];
          update({...feedback,ratings:next},true);
        }}>
          <option value="">Por avaliar</option>
          {ratings.filter(r=>r!=='Prioridade').map(r => <option key={r}>{r}</option>)}
        </select>
      </label>)}
    </details>
    </div></details>
    </fieldset>
    </div>
    <div className="grid gap-2 border-t border-(--line) bg-(--panel) pt-3">
      {feedback.confirmPlan && priority && <div className="grid gap-2 text-xs">
        <span className="warn-text">A prioridade mudou. Revê a correção, o exercício, o objetivo e a voz antes de enviar.</span>
        <button disabled={locked} onClick={()=>update({...feedback,confirmPlan:false})}>Confirmar plano · {priority}</button>
      </div>}
      {plan && issue && !feedback.confirmPlan && <small className="dim">{issue}</small>}
      {!plan && (needsArea || needsCue || extra>=0) && <button disabled={locked}
        className="quiet" onClick={()=>{
          const index = needsArea || needsCue ? 0 : extra+1;
          if (page!==index) openPage(index);
          panel.current!.querySelector<HTMLElement>(needsArea?'select':'textarea')!.focus();
        }}>
        {needsArea?'Escolher área a corrigir':needsCue?'Escrever correção':`Escrever indicação · pág. ${extra+2}`}
      </button>}
      {!plan && issue && !feedback.confirmPlan && !needsArea && !needsCue && extra<0 && <button className="primary" disabled={locked} onClick={()=>showPlan(true)}>{feedback.drill.trim()?'Editar treino':'Próximo treino'} →</button>}
      {(plan || !issue) && <button className="primary" disabled={locked || !!issue} onClick={report}><FileText size={15}/>Pré-visualizar relatório PDF</button>}
      {project.exported && <label className="text-xs"><input type="checkbox" disabled={busy} checked={!!project.shared}
        onChange={e=>shared(e.target.checked)}/> Já partilhei com o atleta</label>}
    </div>
    <dialog ref={dialog} onCancel={e => {e.preventDefault(); stopRecording.current?.();}} className="m-auto w-[min(760px,85vw)] rounded-xl bg-(--panel) p-4 text-(--text) backdrop:bg-black/70">
      <video ref={preview} src={src} muted playsInline preload="metadata" className="max-h-[65vh] w-full"
        onEnded={()=>stopRecording.current?.()}/>
      <div className="mt-3 flex items-center justify-between">
        <span>Comentário · {fmt(end-start)}</span>
        <button disabled={finishing} onClick={()=>stopRecording.current?.()}><Square size={14}/>{finishing ? 'A guardar voz…' : 'Terminar gravação'}</button>
      </div>
    </dialog>
  </>;
}

export function ReportSheet({project, frame, index, language}: {language:'pt'|'en'; project:Project; frame:HTMLCanvasElement; index:number}) {
  const f=project.feedback!;
  const {crop, cue, moment, priority: pagePriority} = index ? f.pages![index-1] : f;
  const time = moment ?? project.segment[0];
  const image = useMemo(() => {
    if (crop === undefined) return frame.toDataURL('image/jpeg', .94);
    const cropped = document.createElement('canvas');
    cropped.height = frame.height;
    cropped.width = Math.min(frame.width, Math.round(frame.height * 400 / 340));
    cropped.getContext('2d')!.drawImage(frame, -Math.round((frame.width - cropped.width) * crop / 100), 0);
    return cropped.toDataURL('image/jpeg', .94);
  }, [frame, crop]);
  const en=language==='en';
  const date=(iso?:string)=>iso && new Date(iso+'T00:00:00').toLocaleDateString(en?'en-GB':'pt-PT',{day:'numeric', month:'short',year:'numeric'});
  const areaKey = pagePriority ?? f.priority;
  const area=en ? ['Catch','Drive','Exit','Recovery','Rotation','Leg drive','Posture','Symmetry','Consistency'][areas.indexOf(areaKey!)] : areaKey;
  return <article style={{page:`moment${index}`}} className="stroke-sheet w-[400px] bg-white text-left text-[#122f42] [overflow-wrap:anywhere]" lang={en?'en':'pt'}>
    <header className="flex items-center justify-between bg-[#10344a] px-5 py-3 text-white">
      <b className="text-xl font-black tracking-tight italic">Stroke</b>{!!f.pages?.length && <span>{index+1} / {f.pages.length+1}</span>}<time className="text-sm">{date(project.sessionDate)}</time>
    </header>
    <div className="px-5 pt-4 pb-3">
      <h1 className="text-[26px] leading-tight font-bold tracking-tight">{project.athlete}</h1>
      <div className="mt-1 flex justify-between text-[15px] font-semibold text-[#006859]">
        <span>{area}</span><span>{en?'Video':'Vídeo'} {fmt(time)}</span>
      </div>
    </div>
    {/* oxlint-disable-next-line next/no-img-element -- local video frame printed offline */}
    <img alt={en?'Selected frame':'Momento escolhido'} src={image} className="block max-h-[440px] w-full bg-[#10344a] object-contain"/>
    <div className="px-5 pt-4 pb-5">
      <p className="text-[20px] leading-[1.32] font-semibold">{cue}</p>
      {index===0 && <>
      <section className="mt-4 border-t border-[#c5d6dc] pt-3">
        <h2 className="mb-1 text-[15px] font-bold text-[#006859]">{en?'Next session':'Próximo treino'}</h2>
        <p className="text-[17px] leading-snug">{f.drill}</p>
      </section>
      {f.goal && <section className="mt-4 rounded-lg bg-[#e6f5f1] p-3">
        <h2 className="mb-1 text-[15px] font-bold text-[#006859]">{en?'What to check':'O que verificar'}</h2>
        <p className="text-[17px] leading-snug">{f.goal}</p>
        {f.followUp && <p className="mt-2 text-sm font-bold">{en?'Review on':'Rever em'} {date(f.followUp)}</p>}
      </section>}</>}
    </div>
  </article>;
}
