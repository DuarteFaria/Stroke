import { memo, useMemo, useState } from 'react';
import { Play } from 'lucide-react';
import { shotAt, type Project } from '@/lib/motion';
import { comparisonStats, comparisonStrokes, pendingGroups, strokeSummary, type ComparedStroke } from '@/lib/strokes';

const SIDES = [['Left', 'Esq.'], ['Right', 'Dir.']] as const;
const clock = (t: number) => `${Math.floor(t / 60)}:${Math.floor(t % 60).toString().padStart(2, '0')}`;
const seconds = (value: number | null) => value === null ? '—' : `${value.toFixed(2)} s`;
const metrics = [{key: 'water', label: 'Na água'}, {key: 'recovery', label: 'Recuperação'}, {key: 'cycle', label: 'Ciclo'}] as const;

export default memo(function StrokeComparison({project: p, disabled, replay, review, setTiming}: {
  setTiming:(factor?:number)=>void; project: Project; disabled: boolean; replay: (a: number,b: number) => void;
  review: React.RefObject<((e: Project['events'][number]) => void) | null>;
}) {
  const strokes = useMemo(() => comparisonStrokes(p), [p]);
  const {rate, intervals, incomplete} = useMemo(() => strokeSummary(p), [p]);
  const pending = useMemo(()=>pendingGroups(p),[p]);
  const factor=p.slowMotion;
  const [slow,setSlow]=useState(!!factor && factor>1);
  const overview = <>
    {!!pending.length && <div className="mb-4 grid gap-3 border-b border-(--line) pb-4">
      <strong className="text-base">{pending.length} {pending.length===1?'sugestão por rever':'sugestões por rever'}</strong>
      <p>Vê a pá entrar e sair da água. Confirma só o que consegues ver.</p>
      <button className="primary w-full" disabled={disabled} onClick={ev=>{ev.currentTarget.blur();review.current?.(pending[0][0]);}}>
        <Play size={15}/>Rever no vídeo
      </button>
      <details>
        <summary className="cursor-pointer text-xs text-(--muted)">Escolher outra sugestão</summary>
        {pending.map(([e,exit])=><button key={e.id} className={`review-row side-${e.side}`} disabled={disabled}
          onClick={ev=>{ev.currentTarget.blur();review.current?.(e);}}>
          <i className="side-dot"/>{exit?'Remada':e.kind==='Catch'?'Entrada':'Saída'} {e.side==='Left'?'esq.':'dir.'}
          <time className="ml-auto">{e.t.toFixed(2)} s</time>
        </button>)}
      </details>
    </div>}
    {!pending.length && !strokes.length && <div className="mb-4 grid gap-2">
      <strong className="text-base">Marca a primeira remada</strong>
      <p>Pausa quando a pá toca na água. Escolhe Entrada em baixo e depois Saída do mesmo lado.</p>
    </div>}
    {!!strokes.length && <h3 className="mb-3 text-sm font-semibold">{strokes.length} remadas confirmadas</h3>}

    <label className="mb-2 grid gap-1 text-xs">Tempo da gravação
      <select aria-label="Tempo da gravação" disabled={disabled} className="rounded border border-(--line) bg-(--panel-2) p-2" value={slow?'slow':factor===1?'real':'unknown'}
        onChange={e=>{setSlow(e.target.value==='slow');setTiming(e.target.value==='real'?1:undefined);}}>
        <option value="unknown">Desconhecido ou variável · só imagem</option>
        <option value="real">Velocidade real</option>
        <option value="slow">Câmara lenta · fator conhecido</option>
      </select>
    </label>
    {slow && <label className="mb-2 flex items-center justify-between gap-2 text-xs">Segundos de vídeo por segundo real
      <input type="number" className="w-20" min="1.01" max="100" step="any" disabled={disabled} placeholder="Ex. 4" defaultValue={factor}
        onChange={e=>setTiming(e.target.value && e.target.validity.valid ? e.target.valueAsNumber : undefined)}/>
    </label>}
    {!factor && <p className="mb-3">Podes rever a imagem. Para medir tempos, indica a velocidade da gravação.</p>}
    {!!incomplete && <p>{incomplete} {incomplete===1?'marca sem par':'marcas sem par'}</p>}
    {!!factor && <div className="mb-3 text-sm">
      {rate!==null && intervals>=3 ? <strong>Cadência · {(rate*factor).toFixed(0)} / min</strong> : <p>Para a cadência, confirma 4 entradas alternadas.</p>}
    </div>}
  </>;
  if (!strokes.length)
    return <section id="stroke-comparison" className="stroke-comparison" aria-label="Comparar remadas">
      {overview}

    </section>;
  const bySide = SIDES.map(([side]) => strokes.filter(s => s.side === side));
  const rows = metrics.map(m => ({...m, stats: bySide.map(list => comparisonStats(list.map(s => s[m.key]===null || !factor ? null : s[m.key]!/factor)))}))
    .filter(r => r.stats.some(s => s.mean !== null));
  const water = rows.find(r => r.key === 'water')?.stats;
  const delta = water?.every(s => s.count >= 3) ? water[1].mean! - water[0].mean! : null;
  const scale = Math.max(...strokes.map(s => s.cycle ?? s.water));
  const anyRecovery = strokes.some(s => s.recovery !== null);
  const pct = (v: number) => `${v / scale * 100}%`;
  // Com cortes de câmara, as pagaiadas agrupam-se pelo plano onde começam.
  const shots = strokes.reduce<{ shot: [number, number]; list: ComparedStroke[] }[]>((out, s) => {
    const shot = shotAt(s.start, p.transitions, p.video.duration);
    const last = out[out.length - 1];
    if (last && last.shot[0] === shot[0]) last.list.push(s);
    else out.push({ shot, list: [s] });
    return out;
  }, []);
  const bar = (s: ComparedStroke) => <li key={s.id}>
    <button className={`side-${s.side}`} disabled={disabled} onClick={() => replay(s.start, s.end ?? s.exit)}
      title={`Rever no vídeo aos ${s.start.toFixed(2)} s`}>
      <span className="bar-name"><i className="side-dot" />{SIDES.find(x => x[0] === s.side)![1]} {bySide[s.side === 'Left' ? 0 : 1].indexOf(s) + 1}</span>
      <span className="bar-track">
        <span className="bar-water" style={{width: pct(s.water)}} />
        {s.recovery !== null && <span className="bar-recovery" style={{width: pct(s.recovery)}} />}
      </span>
      <span className="bar-value">{factor ? seconds(s.water/factor) : clock(s.start)}</span>
    </button>
  </li>;
  return <section id="stroke-comparison" className="stroke-comparison" aria-label="Comparar remadas">
    {overview}
    {factor && <>
    <h3 className="text-sm font-semibold">Médias por lado</h3>
    <table className="comparison-table">
      <caption className="sr-only">Médias por lado</caption>
      <thead><tr><th scope="col"><span className="sr-only">Medida</span></th>{SIDES.map(([side, name]) => <th scope="col" key={side}><i className={`side-dot side-${side}`} />{name}</th>)}</tr></thead>
      <tbody>
        {rows.map(r => <tr key={r.key}><th scope="row">{r.label}</th>{r.stats.map((s, i) => <td key={i}>{seconds(s.mean)}{s.count > 0 && s.count !== bySide[i].length && <small className="text-(--muted)"> ({s.count})</small>}</td>)}</tr>)}
        <tr className="comparison-count"><th scope="row">Remadas</th>{bySide.map((list, i) => <td key={i}>{list.length}</td>)}</tr>
      </tbody>
    </table>
    <p className="comparison-verdict">{delta === null ? 'Confirma pelo menos 3 remadas por lado.' :
      Math.abs(delta) <= 4/(p.video.fps*factor) ? 'Sem diferença clara à resolução deste vídeo.' :
      `Mais ${seconds(Math.abs(delta))} na água à ${delta>0?'direita':'esquerda'}.`}</p>
    <details className="mt-2 text-xs text-(--muted)">
      <summary className="cursor-pointer">Como são calculados os tempos?</summary>
      <p>Só contam marcas confirmadas. A cadência usa o intervalo médio entre entradas alternadas. Na água mede da entrada à saída. A recuperação termina na próxima entrada do mesmo lado. O ciclo soma as duas fases. Entre parênteses aparece o número de ciclos completos.</p>
    </details></>}
    <h3 className="comparison-sub">Rever remadas · {factor?'tempo na água':'posição no vídeo'}</h3>
    {shots.length < 2 ? <ol className="stroke-bars">{strokes.map(bar)}</ol> : shots.map(({shot: [a, b], list}, i) =>
      <section key={a} className="stroke-shot" aria-label={`Plano ${i + 1}`}>
        <h4>Plano {i + 1} <span>{clock(a)}–{clock(b)} · {list.length}</span></h4>
        <ol className="stroke-bars">{list.map(bar)}</ol>
      </section>)}
    <p className="comparison-note">
      {factor && anyRecovery && <><i className="key-water" /> na água <i className="key-recovery" /> recuperação · </>}
      Carrega numa remada para a rever. Só contam marcações confirmadas.
    </p>
  </section>;
});
