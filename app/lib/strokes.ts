import { reviewIssue, trackingQuality, validDate, effortOptions } from './motion.ts';
import type { EventMark, Project } from './motion';

export const reviewed = (e: EventMark) => e.review === 'confirmed' || (!e.review && e.source !== 'automatic');
export function crossesBreak(p: Pick<Project, 'frames' | 'transitions'>, a: number, b: number) {
  return (p.transitions || []).some(([s, e]) => s <= b && e >= a) ||
    p.frames.some(f => f.t > a && f.t <= b && (f.breakBefore || f.transition));
}

// Signed wrist height approximates the tilt of a double-bladed paddle.
// Only propose a complete dip bracketed by a return towards horizontal.
export function suggestStrokes(p: Pick<Project, 'frames' | 'segment' | 'transitions' | 'video'>): EventMark[] {
  const out: EventMark[] = [];
  const aspect = p.video.width / p.video.height;
  let run: { t: number; tilt: number; width: number; contact?: EventMark['side'] }[] = [];
  const flush = () => {
    const sm = run.map(({tilt}, i) =>
      [run[i-1]?.tilt ?? tilt, tilt, run[i+1]?.tilt ?? tilt].sort((a,b) => a-b)[1]);
    for (let a = 0; a < sm.length;) {
      const sign = sm[a] > 0 ? 1 : -1;
      let b = a, peak = a;
      while (b + 1 < sm.length && sm[b+1] * sign > 0) {
        b++;
        if (sm[b] * sign > sm[peak] * sign) peak = b;
      }
      const amplitude = sm[peak] * sign;
      const level = amplitude * .45;
      if (amplitude >= Math.max(.06, run[peak].width * .5) && sm[a] * sign < level && sm[b] * sign < level) {
        let entry = a, exit = b;
        while (sm[entry] * sign < level) entry++;
        while (sm[exit] * sign < level) exit--;
        const side = sign > 0 ? 'Left' : 'Right';
        let first = -1, last = -1;
        for (let i=a; i<=b; i++) {
          if (run[i].contact!==side) continue;
          let j=i;
          while (j<b && run[j+1].contact===side) j++;
          if (j>i && j-i>last-first && j>=entry && i<=exit) { first=i; last=j; }
          i=j;
        }
        const supported = first>=0;
        if (supported) {
          entry = Math.min(entry,first);
          exit = Math.max(exit,last);
        }
        const duration = run[exit].t - run[entry].t;
        if (duration >= .15 && duration <= (supported ? 5 : 1.5)) {
          for (const [kind, t] of [['Catch', run[entry].t], ['Exit', run[exit].t]] as const) {
            out.push({ id: `auto-v2-${side}-${kind}-${t.toFixed(6)}`, t, kind, side,
              source: 'automatic', review: 'suggested', originalT: t, ...(supported && { evidence:'paddle' as const }) });
          }
        }
      }
      a = b + 1;
    }
    run = [];
  };
  for (const f of p.frames) {
    if (f.t < p.segment[0] || f.t > p.segment[1]) continue;
    const prev = run.at(-1);
    if (f.breakBefore || (prev && (f.t - prev.t > .18 ||
        p.transitions?.some(([a,b]) => a <= f.t && b >= prev.t)))) flush();
    const points = f.points;
    if (!points || f.transition || p.transitions?.some(([a,b]) => a <= f.t && f.t <= b) ||
        [11,12,15,16].some(j => points[j].v < .4)) {
      flush();
      continue;
    }
    const width = Math.hypot((points[11].x-points[12].x)*aspect, points[11].y-points[12].y);
    run.push({ t: f.t, tilt: points[15].y-points[16].y, width, contact:f.contact });
  }
  flush();
  return out;
}

/** Preserve reviewed, adjusted, skipped and legacy manual annotations on rerun. */
export function mergeSuggestions(events: EventMark[], suggestions: EventMark[], segment: [number, number]) {
  const keep = events.filter(e => e.t < segment[0] || e.t > segment[1] || e.source !== 'automatic' || e.review !== 'suggested');
  const ordered=keep.filter(reviewed).sort((a,b)=>a.t-b.t);
  const added:EventMark[]=[];
  for (let i=0;i<suggestions.length;i+=2) {
    const [entry,exit]=suggestions.slice(i,i+2);
    if (ordered.some((a,j)=>a.kind==='Catch' && ordered[j+1]?.kind==='Exit' &&
        a.side===ordered[j+1].side && a.t<=exit.t && ordered[j+1].t>=entry.t)) continue;
    for (const s of [entry,exit]) {
      if (!keep.some(e=>e.id===s.id || (e.side===s.side && e.kind===s.kind &&
          (Math.abs(e.t-s.t)<.25 || (e.originalT!==undefined && Math.abs(e.originalT-s.t)<.25))))) added.push(s);
    }
  }
  return [...keep,...added].sort((a,b)=>a.t-b.t);
}

export function strokeSummary(p: Pick<Project, 'events' | 'frames' | 'transitions' | 'segment'>) {
  const events = p.events.filter(e => e.review !== 'skipped' && e.t >= p.segment[0] && e.t <= p.segment[1]).sort((a,b) => a.t-b.t);
  const pairs: { catch: EventMark; exit: EventMark; duration: number }[] = [];
  for (let i=1; i<events.length; i++) {
    const start = events[i-1], end = events[i];
    if (start.kind === 'Catch' && end.kind === 'Exit' && start.side === end.side &&
        reviewed(start) && reviewed(end) && end.t > start.t &&
        events[i-2]?.t !== start.t && events[i+1]?.t !== end.t && !crossesBreak(p, start.t, end.t))
      pairs.push({ catch: start, exit: end, duration: end.t-start.t });
  }
  const incomplete = events.filter(reviewed).length - pairs.length*2;
  const intervals: number[] = [];
  const catches = events.filter(e => e.kind === 'Catch');
  for (let i = 1; i < catches.length; i++) {
    const a = catches[i-1], b = catches[i];
    if (reviewed(a) && reviewed(b) && a.side !== b.side && b.t > a.t && !crossesBreak(p, a.t, b.t)) intervals.push(b.t-a.t);
  }
  const mean = (xs: number[]) => xs.length ? xs.reduce((a,b) => a+b,0)/xs.length : null;
  const interval = mean(intervals);
  return { pairs, incomplete, pending: events.filter(e => e.review === 'suggested').length,
    rate: interval !== null ? 60/interval : null, intervals: intervals.length,
    left: mean(pairs.filter(s => s.catch.side === 'Left').map(s => s.duration)),
    right: mean(pairs.filter(s => s.catch.side === 'Right').map(s => s.duration)),
    variation: interval !== null && intervals.length >= 3
      ? Math.sqrt(intervals.reduce((sum,x) => sum+(x-interval)**2,0)/intervals.length)/interval*100 : null };
}

export function pendingGroups(p: Project) {
  const events = p.events.filter(e=>e.review!=='skipped' && e.t>=p.segment[0] && e.t<=p.segment[1]).sort((a,b)=>a.t-b.t);
  const groups: EventMark[][] = [];
  for (let i=0;i<events.length;i++) {
    const a=events[i], b=events[i+1];
    if (a.review!=='suggested') continue;
    if (a.kind==='Catch' && b?.kind==='Exit' && b.review==='suggested' && a.side===b.side &&
      a.t<b.t && events[i-1]?.t!==a.t && events[i+2]?.t!==b.t && !crossesBreak(p,a.t,b.t)) {
      groups.push([a,b]);
      i++;
    } else groups.push([a]);
  }
  return groups;
}

export function sessionStats(p: Project) {
  const {rate, left, right, pairs, intervals} = strokeSummary(p);
  const factor=p.slowMotion;
  const perSide = (side: EventMark['side'], value:number|null) =>
    factor && value!==null && pairs.filter(pair=>pair.catch.side===side).length>=3 ? value/factor : null;
  return { effort:p.effort, slowMotion:factor, shared:!!(p.shared && p.exported), priority:p.feedback?.priority, drill:p.feedback?.drill.trim(),
    previousGoals:p.feedback?.previousGoals, goal:p.feedback?.goal?.trim(), followUp:p.feedback?.followUp, outcome:p.feedback?.outcome,
    source:p.video.sha256, start:p.segment[0], end:p.segment[1], athleteId:p.athleteId, clipId:p.clipId, quality:trackingQuality(p),
    state:reviewIssue(p) ? 'Rascunho' : p.exported ? 'Exportado' : 'Pronto a exportar',
    practice: p.practice, practiceId: p.practiceId, cue: p.feedback?.cue.trim(), name: p.name, athlete: p.athlete || '', date: p.sessionDate || '',
    rate:factor && rate!==null && intervals>=3 ? rate*factor : null,
    left:perSide('Left',left),right:perSide('Right',right),count:pairs.length };
}
export type Session = ReturnType<typeof sessionStats> & { id: string };

export function completedReview(s:Session, today:string) {
  return !!s.athleteId && validDate(s.date) && s.date<=today &&
    (s.state==='Exportado' || s.state==='Pronto a exportar') && !!s.cue && !!s.drill;
}

const fields = [['boat','Embarcação'],['distance','Distância'],['intensity','Intensidade'],['view','Perspetiva'],['conditions','Condições']] as const;

export function effortMatch(a:ReturnType<typeof sessionStats>, b:ReturnType<typeof sessionStats>) {
  if (!a.athleteId || a.athleteId !== b.athleteId || a.athlete!==b.athlete) return 'Atletas diferentes ou por identificar';
  if (a.source && b.source ? a.source===b.source && a.start<b.end && b.start<a.end :
      a.clipId && a.clipId===b.clipId && a.practiceId===b.practiceId)
    return 'Mesmo trecho';
  if (!a.slowMotion || !b.slowMotion) return 'Tempo do vídeo por confirmar';
  const x = a.effort, y = b.effort;
  if (!x || !y || !x.speed || !y.speed || x.speed<0.01 || y.speed<0.01 || !x.fatigue || !y.fatigue) return 'Contexto incompleto';
  for (const [k,label] of fields) {
    const first = x[k]?.toString().trim().toLocaleLowerCase();
    const second = y[k]?.toString().trim().toLocaleLowerCase();
    if (!first || !second) return 'Contexto incompleto';
    if (first!==second) return label+' diferente';
  }
  if (x.fatigue===y.fatigue) return 'Evolução';
  return Math.max(x.speed,y.speed) <= Math.min(x.speed,y.speed)*1.05 ? 'Fadiga' : 'Velocidade difere mais de 5%';
}

export function effortSeries(sessions:Session[], selected:string, mode:'Fadiga'|'Evolução', metric:'speed'|'rate'|'left'|'right') {
  const dated = sessions.filter(s=>s.date);
  const measured = dated.filter(s=>s.slowMotion && s.effort?.speed && s.effort.speed>=0.01 && (metric==='speed' || s[metric]!=null));
  let base = dated.find(s=>s.id===selected);
  if (!base) {
    const groups = new Map<string,Session[]>();
    for (const s of measured) {
      const e = s.effort!;
      const context = fields.map(([k])=>e[k]?.toString().trim().toLocaleLowerCase());
      if (!s.athleteId || !e.fatigue || context.some(v=>!v)) continue;
      const key = JSON.stringify([s.athleteId,s.athlete,...context]);
      const band = mode==='Fadiga' ? Math.floor(Math.log(e.speed!)/Math.log(1.05)) : 0;
      const own = key+e.fatigue+band;
      const bucket = groups.get(own) ?? [];
      const levels = mode==='Fadiga' ? effortOptions.fatigue.filter(f=>f!==e.fatigue) : [e.fatigue];
      for (const level of levels) {
        for (const n of mode==='Fadiga' ? [band-1,band,band+1] : [band]) {
          const candidate = groups.get(key+level+n)?.find(other=>effortMatch(s,other)===mode);
          if (candidate && (!base || candidate.date>base.date)) base=candidate;
        }
      }
      if (base===measured[0]) break;
      bucket.push(s);
      groups.set(own,bucket);
    }
    base ??= measured[0] ?? dated[0];
  }
  const points:{s:Session;v:number}[] = [];
  if (base && measured.includes(base)) {
    for (const s of [base,...measured]) {
      if (s!==base && effortMatch(base,s)!==mode) continue;
      if (points.some(p=>p.s.id===s.id || effortMatch(p.s,s)==='Mesmo trecho')) continue;
      if (mode==='Fadiga' && points.some(p=>{
        const a=p.s.effort!.speed!, b=s.effort!.speed!;
        return Math.max(a,b)>Math.min(a,b)*1.05;
      })) continue;
      points.push({s,v:metric==='speed' ? s.effort!.speed! : s[metric]!});
      if (points.length===8) break;
    }
  }
  return {base,dated,points:points.reverse().sort((a,b)=>a.s.date.localeCompare(b.s.date))};
}

export function pace(speed:number) {
  const seconds = Math.round(1800/speed);
  return Math.floor(seconds/60)+':'+String(seconds%60).padStart(2,'0');
}

export type ComparedStroke = {
  id: string; exitId: string; side: EventMark['side']; start: number; exit: number;
  end: number | null; water: number; recovery: number | null; cycle: number | null;
};

/** A contact pair can stand alone. A full cycle additionally needs an unambiguous
 * same-side Catch/Exit/Catch sequence and one confirmed opposite catch. */
export function comparisonStrokes(p: Pick<Project, 'events' | 'frames' | 'transitions' | 'segment'>): ComparedStroke[] {
  const events = p.events.filter(e => e.review !== 'skipped' && e.t >= p.segment[0] && e.t <= p.segment[1]).sort((a,b) => a.t-b.t);
  return strokeSummary(p).pairs.map(pair => {
    const start = pair.catch;
    const same = events.filter(e => e.side === start.side && e.t > start.t);
    const next = same[1];
    let end: number | null = null;
    if (same[0]?.id === pair.exit.id && next?.kind === 'Catch' && reviewed(next) && next.t > pair.exit.t &&
      !crossesBreak(p, start.t, next.t)) {
      const window = events.filter(e => e.t >= start.t && e.t <= next.t);
      const opposite = window.filter(e => e.kind === 'Catch' && e.side !== start.side);
      if (window.every(reviewed) && new Set(window.map(e => e.t)).size === window.length &&
        opposite.length === 1 && opposite[0].t > start.t && opposite[0].t < next.t) end = next.t;
    }
    return { id: start.id, exitId:pair.exit.id, side: start.side, start: start.t, exit: pair.exit.t, end,
      water: pair.duration, recovery: end === null ? null : end-pair.exit.t, cycle: end === null ? null : end-start.t };
  }).sort((a,b) => a.start-b.start);
}

export function comparisonStats(values: (number | null)[]) {
  const valid = values.filter((v): v is number => v !== null && Number.isFinite(v));
  const mean = valid.length ? valid.reduce((a,b) => a+b, 0)/valid.length : null;
  return { count: valid.length, mean, min: valid.length ? Math.min(...valid) : null,
    max: valid.length ? Math.max(...valid) : null };
}
