import { parseDrawings, type Drawing } from './drawings.ts';
export type Point = { x: number; y: number; v: number };
/** Estimated hip-relative metres; v is visibility, not depth accuracy. */
export type WorldPoint = Point & { z: number };
export type MotionFlag = { t: number; joint: number; kind: 'jump' | 'swap'; score: number };
/** Review candidates only. Never changes positions or confidence. */
export function motionFlags(frames: Frame[], width: number, height: number): MotionFlag[] {
  const flags: MotionFlag[] = [];
  const distance = (a: Point, b: Point) => Math.hypot((a.x-b.x)*width,(a.y-b.y)*height);
  for (let i=1;i<frames.length-1;i++) {
    const a=frames[i-1], b=frames[i], c=frames[i+1];
    if (!a.points || !b.points || !c.points || b.breakBefore || c.breakBefore ||
      a.transition || b.transition || c.transition || b.t-a.t>.12 || c.t-b.t>.12 ||
      b.t<=a.t || c.t<=b.t) continue;
    const poses=[a.points,b.points,c.points];
    const lengths=poses.flatMap(p => [[11,13],[12,14]].filter(([x,y]) => Math.min(p[x].v,p[y].v)>=.5)
      .map(([x,y]) => distance(p[x],p[y]))).sort((x,y)=>x-y);
    if (lengths.length<3) continue;
    const scale=lengths[Math.floor(lengths.length/2)];
    if (scale<10) continue;
    const ratio=(b.t-a.t)/(c.t-a.t);
    for (const joint of [13,14,15,16,25,26,27,28]) {
      const p=a.points[joint], q=b.points[joint], r=c.points[joint];
      if (Math.min(p.v,r.v)<.7) continue;
      const expected={x:p.x+(r.x-p.x)*ratio,y:p.y+(r.y-p.y)*ratio,v:1};
      const error=distance(q,expected)/scale;
      // An isolated spike with agreement on either side; not merely high speed.
      if (error> .65 && distance(p,r)/scale < .45) flags.push({t:b.t,joint,kind:'jump',score:error});
    }
    for (const [left,right] of [[13,14],[15,16],[25,26],[27,28]]) {
      if (poses.some(p => Math.min(p[left].v,p[right].v)<.7)) continue;
      if (distance(a.points[left],a.points[right])<scale*.6 || distance(c.points[left],c.points[right])<scale*.6) continue;
      const expected=(j:number):Point => ({x:a.points![j].x+(c.points![j].x-a.points![j].x)*ratio,
        y:a.points![j].y+(c.points![j].y-a.points![j].y)*ratio,v:1});
      const l=expected(left),r=expected(right);
      const normal=distance(b.points[left],l)+distance(b.points[right],r);
      const swapped=distance(b.points[left],r)+distance(b.points[right],l);
      if (normal>scale && swapped<normal*.3 && swapped<scale*.5) {
        for (const joint of [left,right]) {
          const existing=flags.findIndex(f=>f.t===b.t && f.joint===joint);
          if (existing>=0) flags.splice(existing,1);
          flags.push({t:b.t,joint,kind:'swap',score:(normal-swapped)/scale});
        }
      }
    }
  }
  // An isolated-spike seed can sit beside another bad sample. Review nearby
  // sharp reversals without relaxing the threshold throughout the entire clip.
  const seeds=[...flags];
  for (let i=1;i<frames.length-1;i++) {
    const a=frames[i-1],b=frames[i],c=frames[i+1];
    if (!a.points || !b.points || !c.points || b.breakBefore || c.breakBefore ||
      a.transition || b.transition || c.transition || b.t-a.t<=0 || c.t-b.t<=0 ||
      b.t-a.t>.12 || c.t-b.t>.12) continue;
    for (const joint of new Set(seeds.filter(f=>Math.abs(f.t-b.t)<=.14).map(f=>f.joint))) {
      if (flags.some(f=>f.t===b.t && f.joint===joint)) continue;
      const p=a.points[joint],q=b.points[joint],r=c.points[joint];
      if (Math.min(p.v,q.v,r.v)<.5) continue;
      const lengths=[a.points,b.points,c.points].flatMap(ps=>[[11,13],[12,14]]
        .filter(([x,y])=>Math.min(ps[x].v,ps[y].v)>=.5).map(([x,y])=>distance(ps[x],ps[y]))).sort((x,y)=>x-y);
      if (lengths.length<3) continue;
      const scale=lengths[Math.floor(lengths.length/2)];
      if (scale<10) continue;
      const u=[(q.x-p.x)*width,(q.y-p.y)*height],v=[(r.x-q.x)*width,(r.y-q.y)*height];
      const nu=Math.hypot(...u),nv=Math.hypot(...v);
      const ratio=(b.t-a.t)/(c.t-a.t);
      const error=distance(q,{x:p.x+(r.x-p.x)*ratio,y:p.y+(r.y-p.y)*ratio,v:1})/scale;
      if (Math.min(nu,nv)>.35*scale && (u[0]*v[0]+u[1]*v[1])/(nu*nv)<-.5 && error>.4)
        flags.push({t:b.t,joint,kind:'jump',score:error});
    }
  }
  return flags.sort((a,b)=>a.t-b.t || a.joint-b.joint);
}
/** Display/measurement confidence only; leave source coordinates untouched. */
export function cautiousLegs(points: Point[] | null, flags: MotionFlag[], t: number): Point[] | null {
  if (!points) return null;
  const out=points.map(p=>({...p}));
  for (const chain of [[23,25,27],[24,26,28]]) {
    if (chain.some(j=>points[j].v<.8) || flags.some(f=>chain.includes(f.joint) && Math.abs(f.t-t)<.12)) {
      for (const j of chain) out[j].v=Math.min(out[j].v,.49);
    }
  }
  return out;
}
export type Region = { x: number; y: number; width: number; height: number };
export const MAX_FRAMES = 20000, PROJECT_BYTES = 192 * 1024 ** 2;
export type Frame = {
  shaft?: [number, number, number, number];
  waterline?: [number, number, number, number];
  contact?: 'Left' | 'Right';
  t: number; points: Point[] | null; worldPoints?: WorldPoint[] | null; region?: Region; regionStatus?: 'following' | 'uncertain'; quality?: 'standard' | 'detailed'; model?: string; transition?: boolean; breakBefore?: boolean };
export function validRegion(r: Region): boolean {
  return !!r && [r.x, r.y, r.width, r.height].every(Number.isFinite) &&
    r.x >= 0 && r.y >= 0 && r.width >= .05 && r.height >= .05 &&
    r.x + r.width <= 1.00000001 && r.y + r.height <= 1.00000001;
}
export function regionAt(frames: Frame[], t: number): Frame | undefined {
  let lo = 0, hi = frames.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (frames[m].t <= t + .001) lo = m + 1; else hi = m;
  }
  const frame = frames[lo - 1];
  return frame?.region && t - frame.t < .25 ? frame : undefined;
}
export type Key = { t: number; points: Record<string, Point> };
export type EventMark = {
  id: string;
  t: number;
  kind: 'Catch' | 'Exit';
  side: 'Left' | 'Right';
  source?: 'automatic' | 'manual';
  review?: 'suggested' | 'confirmed' | 'skipped';
  evidence?: 'paddle';
  originalT?: number;
};
export const areas = ['Entrada','Tração','Saída','Recuperação','Rotação','Pernas','Postura','Simetria','Regularidade'] as const;
export const ratings = ['Bom','A melhorar','Prioridade','Sem visibilidade'] as const;
export const effortOptions = {
  intensity: ['Técnica','Leve','Moderada','Forte','Máxima'],
  view: ['Lateral esquerda','Lateral direita','Frontal','Traseira','Diagonal'],
  fatigue: ['Baixa','Média','Alta'],
} as const;
export type Effort = {boat?:string; conditions?:string; distance?:number; speed?:number} &
  {[K in keyof typeof effortOptions]?: typeof effortOptions[K][number]};
export const outcomes = ['Em curso','Atingido','Reformular'] as const;
export function validDate(value:unknown):value is string {
  return typeof value==='string' && /^\d{4}-\d{2}-\d{2}$/.test(value) && !value.startsWith('0000') &&
    Number.isFinite(Date.parse(value)) && new Date(value).toISOString().slice(0,10)===value;
}
export type Goal = {goal:string;followUp?:string;outcome?:typeof outcomes[number]};
export type Feedback = Partial<Goal> & {
  language?: 'pt' | 'en';
  crop?: number;
  pages?: {moment:number; cue:string; priority?: typeof areas[number]; crop?:number}[];
  previousGoals?: Goal[];
  confirmPlan?: boolean;
  priority?: typeof areas[number];
  ratings: Partial<Record<typeof areas[number], typeof ratings[number]>>;
  manual?: boolean; cue: string; drill: string; moment?: number; voice?: string; voiceStart?: number; voiceEnd?: number;
};
export type Project = {
  effort?: Effort;
  athleteId?: string;
  clipId?: string;
  exported?: boolean;
  shared?: boolean;
  slowMotion?: number;
  showPose?: boolean;
  showRaw?: boolean;
  showTarget?: boolean;
  showPaths?: boolean;
  showAngles?: boolean;
  practice?: string;
  practiceId?: string;
  feedback?: Feedback;
  athlete?: string;
  sessionDate?: string;
  version: 1 | 2;
  name: string;
  video: {
    sha256?: string;
    name: string;
    size: number;
    duration: number;
    width: number;
    height: number;
    fps: number;
  };
  segment: [number, number];
  athleteRegion?: Region;
  followAthlete?: boolean;
  analysisQuality?: 'standard' | 'detailed';
  transitions?: [number, number][];
  /** Ranges the coach removed as transitions: analysing again does not cut there. */
  rejectedCuts?: [number, number][];
  frames: Frame[];
  corrections: Key[];
  target: Key[];
  paddle: Key[];
  targetPaddle: Key[];
  events: EventMark[];
  notes: string;
  targetEnabled: boolean;
  /** Optional: older projects have none, and older releases ignore it. */
  drawings?: Drawing[];
};
export const JOINTS: Record<number, string> = {
  0: 'Nariz',
  11: 'Ombro esquerdo',
  12: 'Ombro direito',
  13: 'Cotovelo esquerdo',
  14: 'Cotovelo direito',
  15: 'Pulso esquerdo',
  16: 'Pulso direito',
  23: 'Anca esquerda',
  24: 'Anca direita',
  25: 'Joelho esquerdo',
  26: 'Joelho direito',
  27: 'Tornozelo esquerdo',
  28: 'Tornozelo direito',
};
export const BONES = [
  [11, 12],
  [11, 13],
  [13, 15],
  [12, 14],
  [14, 16],
  [11, 23],
  [12, 24],
  [23, 24],
  [23, 25],
  [25, 27],
  [24, 26],
  [26, 28],
];
export const clamp = (v: number, a = 0, b = 1) => Math.max(a, Math.min(b, v));
const lerp = (a: Point, b: Point, f: number): Point => ({
  x: a.x + (b.x - a.x) * f,
  y: a.y + (b.y - a.y) * f,
  v: Math.min(a.v, b.v),
});
/** O primeiro fotograma em `t` ou depois. */
export function frameIndex(frames: Frame[], t: number) {
  let lo = 0,
    hi = frames.length;
  while (lo < hi) {
    const m = (lo + hi) >> 1;
    if (frames[m].t < t) lo = m + 1;
    else hi = m;
  }
  return lo;
}
export function poseAt(frames: Frame[], t: number): Point[] | null {
  if (!frames.length) return null;
  const lo = frameIndex(frames, t);
  const b = frames[lo],
    a = frames[lo - 1];
  if (b && Math.abs(b.t - t) < 0.001) return b.points;
  if (!a) return b && Math.abs(b.t - t) < 0.08 ? b.points : null;
  if (!b) return Math.abs(a.t - t) < 0.08 ? a.points : null;
  if (!a.points || !b.points || b.breakBefore || b.t - a.t > 0.25) return null;
  return a.points.map((p, i) => lerp(p, b.points![i], (t - a.t) / (b.t - a.t)));
}
/** As chaves de cada ponto; uma lista de chaves nunca muda no sítio, só é trocada. */
const keysById = new WeakMap<Key[], Map<string, Key[]>>();
export function keyAt(
  keys: Key[],
  t: number,
  hold = true,
): Record<string, Point> {
  const out: Record<string, Point> = {};
  let byId = keysById.get(keys);
  if (!byId) {
    byId = new Map();
    for (const k of keys)
      for (const id of Object.keys(k.points)) {
        const list = byId.get(id);
        if (list) list.push(k);
        else byId.set(id, [k]);
      }
    keysById.set(keys, byId);
  }
  for (const [id, ks] of byId) {
    const b = ks.find((k) => k.t >= t);
    const a = ks.findLast((k) => k.t <= t);
    if (a && b)
      out[id] = lerp(
        a.points[id],
        b.points[id],
        a.t === b.t ? 0 : (t - a.t) / (b.t - a.t),
      );
    else if (hold) {
      const k = a || b;
      if (k) out[id] = k.points[id];
    } else {
      const k = a || b;
      if (k && Math.abs(k.t - t) < 0.04) out[id] = k.points[id];
    }
  }
  return out;
}
export function paddleAt(p: Pick<Project, 'paddle' | 'transitions'>, t: number) {
  if (!p.transitions?.length) return keyAt(p.paddle, t, false);
  if (transitionAt(t, p.transitions)) return {};
  const [start,end] = shotAt(t, p.transitions);
  return keyAt(p.paddle.filter(k => k.t >= start && k.t <= end && !transitionAt(k.t, p.transitions)), t, false);
}
export function applyOffsets(
  pose: Point[] | null,
  keys: Key[],
  t: number,
): Point[] | null {
  if (!pose) return null;
  const offsets = keyAt(keys, t);
  return pose.map((p, i) =>
    offsets[i]
      ? {
          x: p.x + offsets[i].x,
          y: p.y + offsets[i].y,
          v: Math.max(p.v, offsets[i].v),
        }
      : p,
  );
}
export function upsert(keys: Key[], t: number, id: string, p: Point): Key[] {
  const found = keys.find((k) => Math.abs(k.t - t) < 0.001);
  return (
    found
      ? keys.map((k) =>
          k === found ? { ...k, points: { ...k.points, [id]: p } } : k,
        )
      : [...keys, { t, points: { [id]: p } }]
  ).sort((a, b) => a.t - b.t);
}
export function editCorrection(
  keys: Key[],
  t: number,
  id: string,
  p: Point,
  segment: [number, number],
): Key[] {
  let next = keys;
  // Local support: keep the original motion outside 0.2 seconds around an isolated correction.
  for (const anchor of [
    Math.max(segment[0], t - 0.2),
    Math.min(segment[1], t + 0.2),
  ]) {
    if (
      Math.abs(anchor - t) > 0.001 &&
      !keys.some((k) => k.points[id] && Math.abs(k.t - anchor) < 0.21)
    )
      next = upsert(next, anchor, id, { x: 0, y: 0, v: 0 });
  }
  return upsert(next, t, id, p);
}
export function angle(
  a: Point | undefined,
  b: Point | undefined,
  c: Point | undefined,
  w: number,
  h: number,
): number | null {
  if (!a || !b || !c || Math.min(a.v, b.v, c.v) < 0.5) return null;
  const u = [(a.x - b.x) * w, (a.y - b.y) * h],
    v = [(c.x - b.x) * w, (c.y - b.y) * h];
  const norm = Math.hypot(...u) * Math.hypot(...v);
  return norm < 1e-8
    ? null
    : (Math.acos(clamp((u[0] * v[0] + u[1] * v[1]) / norm, -1, 1)) * 180) /
        Math.PI;
}
export function projectedAngle(points: Point[] | null, i: number, w: number, h: number) {
  if (!points) return null;
  const [a,b,c] = [points[i],points[i+2],points[i+4]];
  const length = (p: Point) => Math.hypot((p.x-b.x)*w,(p.y-b.y)*h);
  const x = length(a), y = length(c);
  if (Math.min(a.v,b.v,c.v)<.8 || Math.min(x,y)<Math.max(8,.35*Math.max(x,y))) return null;
  const degrees = angle(a,b,c,w,h);
  return degrees !== null && degrees>=15 && degrees<=175 ? Math.round(degrees) : null;
}
export function paddleAngle(
  p: Record<string, Point>,
  w: number,
  h: number,
): number | null {
  if (!['a', 'b', 'r1', 'r2'].every((k) => p[k])) return null;
  const a = p.a,
    b = p.b,
    r = p.r1,
    s = p.r2;
  return angle(
    { x: b.x - a.x, y: b.y - a.y, v: 1 },
    { x: 0, y: 0, v: 1 },
    { x: s.x - r.x, y: s.y - r.y, v: 1 },
    w,
    h,
  );
}
/** Sorted union of time ranges; overlapping or touching ranges become one. */
export function mergeRanges(...lists: [number, number][][]): [number, number][] {
  const merged: [number, number][] = [];
  for (const r of lists.flat().sort((a, b) => a[0] - b[0])) {
    const last = merged[merged.length - 1];
    if (last && r[0] <= last[1]) last[1] = Math.max(last[1], r[1]);
    else merged.push([r[0], r[1]]);
  }
  return merged;
}
/**
 * The shot around `t`: from the end of the transition before it to the start
 * of the next one. A time inside a transition belongs to that transition.
 */
export function shotAt(
  t: number,
  transitions: [number, number][] = [],
  duration = Infinity,
): [number, number] {
  const inside = transitions.find(([a, b]) => t >= a && t <= b);
  if (inside) return [inside[0], inside[1]];
  let start = 0,
    end = duration;
  for (const [a, b] of transitions) {
    if (b < t) start = Math.max(start, b);
    else if (a > t) end = Math.min(end, a);
  }
  return [start, end];
}
/** Analysis frames inside `ranges` no longer restart the stroke count there. */
export const unbreak = (frames: Frame[], ranges: [number, number][]) =>
  frames.map((f) =>
    f.breakBefore && !f.transition && ranges.some(([a, b]) => f.t >= a - 1e-6 && f.t <= b + 1e-6)
      ? (({ breakBefore: _, ...rest }) => rest)(f)
      : f,
  );
/**
 * Remove a transition. A camera cut stops splitting strokes at once, and is
 * remembered so that analysing again does not bring it back.
 */
export function removeTransition(p: Project, index: number): Project {
  const r = p.transitions?.[index];
  if (!r) return p;
  return {
    ...p,
    transitions: p.transitions!.filter((_, j) => j !== index),
    rejectedCuts: mergeRanges(p.rejectedCuts || [], [r]).slice(-200),
    frames: unbreak(p.frames, [r]),
  };
}
/** The transition `t` falls in, if any. */
export const transitionAt = (t: number, transitions: [number, number][] = []) =>
  transitions.find(([a, b]) => t >= a && t <= b);
export function undoVideo(snapshot: Project, current: Project): Project {
  const {athlete, athleteId, sessionDate, notes, feedback, effort} = current;
  return {...snapshot, slowMotion:current.slowMotion, athlete, athleteId, sessionDate, notes, feedback, effort, exported:false};
}

export function reviewIssue(p: Project) {
  const f = p.feedback;
  const [start,end] = p.segment;
  if (!p.athlete?.trim()) return 'Escolhe o atleta em Sessão.';
  if (f?.confirmPlan) return 'Confirma o plano para a nova prioridade.';
  if (f?.followUp && !validDate(f.followUp)) return 'Indica uma data de revisão válida.';
  if (f?.followUp && !f.goal?.trim()) return 'Escreve o objetivo a rever ou limpa a data de revisão.';
  if (f?.followUp && p.sessionDate && f.followUp < p.sessionDate) return 'Escolhe uma revisão a partir da data da sessão.';
  if (end-start > 120) return 'Reduz o trecho a 120 s.';
  if (!f?.manual && !p.frames.some(frame=>frame.points && frame.t>=start && frame.t<end))
    return 'Confirma a revisão sem esqueleto ou ajusta a deteção.';
  if (f?.moment !== undefined && (f.moment < start || f.moment >= end)) return 'O momento ficou fora do trecho. Ajusta o trecho ou limpa a marca.';
  if (transitionAt(f?.moment ?? start,p.transitions)) return 'Marca um momento fora do corte de câmara.';
  for (const [i,page] of (f?.pages ?? []).entries()) {
    if (page.moment < start || page.moment >= end || transitionAt(page.moment,p.transitions))
      return `Página ${i+2} · escolhe outro momento dentro do trecho, fora dos cortes.`;
    if (!page.cue.trim()) return `Página ${i+2} · escreve uma indicação ou remove a página.`;
  }
  if (!f || !f.priority || !f.cue.trim() || !f.drill.trim())
    return 'Escolhe a prioridade e preenche a correção e o exercício.';
}

export function trackingQuality(p: Project) {
  const frames = p.frames.filter(f => f.t >= p.segment[0] && f.t < p.segment[1]);
  const poses = frames.filter(f => f.points);
  if (!poses.length) return 'Sem pose detetada';
  const wrists = poses.filter(f => Math.min(f.points![15].v,f.points![16].v) >= .5).length;
  const gap = Math.max(.25,2 / p.video.fps);
  const uncovered = frames[0].t-p.segment[0]>gap || p.segment[1]-frames.at(-1)!.t>gap ||
    frames.some((f,i)=>i>0 && f.t-frames[i-1].t>gap);
  const interrupted = poses.some((f,i)=>i>0 && f.t-poses[i-1].t>gap);
  return [uncovered && 'Parte do trecho sem análise', !uncovered && (interrupted || poses.length < frames.length * .8) && 'Deteção incompleta',
    wrists < frames.length * .8 && 'Pulsos visíveis em ' + Math.round(100*wrists/frames.length) + '%',
    p.transitions?.some(([a,b]) => a < p.segment[1] && b > p.segment[0]) && 'Corte de câmara'
  ].filter(Boolean).join(' · ');
}

export function emptyProject(): Project {
  return {
    version: 2,
    name: 'Sessão sem nome',
    video: { name: '', size: 0, duration: 0, width: 640, height: 360, fps: 30 },
    segment: [0, 20],
    frames: [],
    corrections: [],
    target: [],
    paddle: [],
    targetPaddle: [],
    events: [],
    notes: '',
    targetEnabled: false,
  };
}
export function parseProject(value: unknown): Project {
  const fail = () => {
    throw new Error('Isto não é um projeto Stroke v1/v2 válido.');
  };
  if (!value || typeof value !== 'object') return fail();
  const p = value as Project;
  if (p.analysisQuality !== undefined && !['standard','detailed'].includes(p.analysisQuality)) return fail();
  if (p.followAthlete !== undefined && typeof p.followAthlete !== 'boolean') return fail();
  if (p.athleteRegion !== undefined) {
    const r = p.athleteRegion;
    if (!validRegion(r)) return fail();
  }
  const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x);
  if (p.slowMotion !== undefined && (!num(p.slowMotion) || p.slowMotion < 1 || p.slowMotion > 100)) return fail();
  if ([p.showPose,p.showRaw,p.showTarget,p.showPaths,p.showAngles].some(x=>x!==undefined && typeof x!=='boolean')) return fail();
  if (p.shared !== undefined && typeof p.shared !== 'boolean') return fail();
  if (p.exported !== undefined && typeof p.exported !== 'boolean') return fail();
  if ([p.athleteId,p.clipId].some(v => v !== undefined && (typeof v !== 'string' || !v || v.length > 120))) return fail();
  if ([p.practice,p.practiceId].some(v => v !== undefined && (typeof v !== 'string' || v.length > 100))) return fail();
  const effort = p.effort;
  if (effort !== undefined && (!effort || typeof effort !== 'object' || Array.isArray(effort) ||
    [effort.boat,effort.conditions].some(v=>v!==undefined && (typeof v!=='string' || v.length>160)) ||
    [effort.speed,effort.distance].some(v=>v!==undefined && (!num(v) || v<0.01)) ||
    Object.entries(effortOptions).some(([k,options])=>{
      const v = effort[k as keyof typeof effortOptions];
      return v !== undefined && !options.some(o=>o===v);
    }))) return fail();
  const review = p.feedback;
  const validCrop = (crop?:number) => crop === undefined || (num(crop) && crop>=0 && crop<=100);
  if (review !== undefined && (!review || !review.ratings || typeof review.ratings !== 'object' ||
      (review.goal !== undefined && (typeof review.goal !== 'string' || review.goal.length>140)) ||
      (review.language !== undefined && !['pt','en'].includes(review.language)) ||
      !validCrop(review.crop) ||
      (review.pages !== undefined && (!Array.isArray(review.pages) || review.pages.length>9 || review.pages.some(page=>
        !page || !num(page.moment) || page.moment<0 || page.moment>p.video.duration || !validCrop(page.crop) ||
        (page.priority !== undefined && !areas.includes(page.priority)) ||
        typeof page.cue!=='string' || page.cue.length>140))) ||
      (review.outcome !== undefined && !outcomes.includes(review.outcome)) ||
      (review.followUp !== undefined && !validDate(review.followUp)) ||
      (review.confirmPlan !== undefined && typeof review.confirmPlan!=='boolean') ||
      (review.previousGoals !== undefined && (!Array.isArray(review.previousGoals) || review.previousGoals.some(g=>
        !g || typeof g.goal!=='string' || g.goal.length>140 || (g.followUp!==undefined && !validDate(g.followUp)) ||
        (g.outcome!==undefined && !outcomes.includes(g.outcome))))) ||
      (review.priority !== undefined && !areas.includes(review.priority)) ||
      (review.manual !== undefined && typeof review.manual !== 'boolean') ||
      Array.isArray(review.ratings) || Object.entries(review.ratings).some(([area, value]) =>
        !areas.some(a => a === area) || !ratings.includes(value)) ||
      Object.values(review.ratings).filter(v => v === 'Prioridade').length + Number(!!review.priority) > 1 ||
      [review.cue,review.drill].some(v => typeof v !== 'string' || v.length > 140) ||
      [review.moment,review.voiceStart,review.voiceEnd].some(t => t !== undefined && (!num(t) || t < 0 || t > p.video?.duration)) ||
      (review.voice !== undefined && (typeof review.voice !== 'string' || review.voice.length > 6000000 ||
        !/^data:audio\/webm;base64,[A-Za-z0-9+/]+=*$/.test(review.voice))))) return fail();
  if (review) {
    const legacy = areas.find(a => review.ratings[a] === 'Prioridade');
    if (legacy) {
      review.priority = legacy;
      delete review.ratings[legacy];
    }
  }
  const point = (x: Point) =>
    x &&
    num(x.x) &&
    num(x.y) &&
    num(x.v) &&
    Math.abs(x.x) <= 10 &&
    Math.abs(x.y) <= 10 &&
    x.v >= 0 &&
    x.v <= 1;
  if (
    ![1, 2].includes(p.version) ||
    typeof p.name !== 'string' ||
    (p.athlete !== undefined && (typeof p.athlete !== 'string' || p.athlete.length > 100)) ||
    (p.sessionDate !== undefined && (typeof p.sessionDate !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(p.sessionDate))) ||
    typeof p.notes !== 'string' ||
    typeof p.targetEnabled !== 'boolean' ||
    !p.video ||
    (p.video.sha256 !== undefined && (typeof p.video.sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(p.video.sha256))) ||
    typeof p.video.name !== 'string' ||
    !num(p.video.size) ||
    p.video.size < 0 ||
    ![p.video.duration, p.video.width, p.video.height, p.video.fps].every(
      (x) => num(x) && x > 0,
    )
  )
    return fail();
  if (
    !Array.isArray(p.segment) ||
    p.segment.length !== 2 ||
    !p.segment.every(num) ||
    p.segment[0] < 0 ||
    p.segment[1] <= p.segment[0] ||
    p.segment[1] > p.video.duration + 0.1
  )
    return fail();
  const validTime = (t: number) =>
    num(t) && t >= 0 && t <= p.video.duration + 0.1;
  if (p.transitions !== undefined && (!Array.isArray(p.transitions) || p.transitions.length > 100 ||
    p.transitions.some((r,i) => !Array.isArray(r) || r.length !== 2 || !r.every(validTime) ||
      r[1] <= r[0] || (i > 0 && r[0] < p.transitions![i-1][1])))) return fail();
  if (p.rejectedCuts !== undefined && (!Array.isArray(p.rejectedCuts) || p.rejectedCuts.length > 200 ||
    p.rejectedCuts.some(r => !Array.isArray(r) || r.length !== 2 || !r.every(validTime) || r[1] < r[0])))
    return fail();
  if (
    !Array.isArray(p.frames) ||
    p.frames.length > MAX_FRAMES ||
    p.frames.some(
      (f, i) =>
        !f ||
        !validTime(f.t) ||
        (f.transition !== undefined && typeof f.transition !== 'boolean') ||
        (f.breakBefore !== undefined && typeof f.breakBefore !== 'boolean') ||
        (f.shaft !== undefined && (!Array.isArray(f.shaft) || f.shaft.length !== 4 ||
          !f.shaft.every(v => num(v) && v >= 0 && v <= 1))) ||
        (f.waterline !== undefined && (!Array.isArray(f.waterline) || f.waterline.length !== 4 ||
          !f.waterline.every(v => num(v) && Math.abs(v) <= 10) || f.waterline[3] <= 0)) ||
        (f.contact !== undefined && (!f.shaft || !f.waterline || !['Left','Right'].includes(f.contact))) ||
        (f.model !== undefined && (typeof f.model !== 'string' || f.model.length > 100)) ||
        (f.quality !== undefined && !['standard','detailed'].includes(f.quality)) ||
        (f.region !== undefined && !validRegion(f.region)) ||
        (f.regionStatus !== undefined && !['following', 'uncertain'].includes(f.regionStatus)) ||
        (i > 0 && f.t <= p.frames[i - 1].t) ||
        (f.worldPoints !== undefined && f.worldPoints !== null &&
          (!Array.isArray(f.worldPoints) || f.worldPoints.length !== 33 ||
            !f.worldPoints.every(q => point(q) && num(q.z) && Math.abs(q.z) <= 10))) ||
        (f.points !== null &&
          (!Array.isArray(f.points) ||
            f.points.length !== 33 ||
            !f.points.every(point))),
    )
  )
    return fail();
  for (const name of [
    'corrections',
    'target',
    'paddle',
    'targetPaddle',
  ] as const) {
    if (!Array.isArray(p[name]) || p[name].length > 20000) return fail();
    for (const k of p[name]) {
      if (!k || !validTime(k.t) || !k.points || typeof k.points !== 'object')
        return fail();
      for (const [id, pt] of Object.entries(k.points)) {
        if (
          !point(pt) ||
          !(name.includes('addle')
            ? ['a', 'b', 'r1', 'r2'].includes(id)
            : Object.keys(JOINTS).includes(id))
        )
          return fail();
      }
    }
    p[name].sort((a, b) => a.t - b.t);
  }
  if (
    !Array.isArray(p.events) ||
    p.events.length > 10000 ||
    p.events.some(
      (e) =>
        !e ||
        typeof e.id !== 'string' ||
        !validTime(e.t) ||
        !['Catch', 'Exit'].includes(e.kind) ||
        !['Left', 'Right'].includes(e.side) ||
        (e.source !== undefined && !['automatic', 'manual'].includes(e.source)) ||
        (e.review !== undefined && !['suggested', 'confirmed', 'skipped'].includes(e.review)) ||
        (e.evidence !== undefined && e.evidence !== 'paddle') ||
        (e.originalT !== undefined && !validTime(e.originalT)),
    )
  )
    return fail();
  if (new Set(p.events.map(e => e.id)).size !== p.events.length) return fail();
  p.events.sort((a, b) => a.t - b.t);
  if (p.drawings !== undefined) {
    try {
      p.drawings = parseDrawings(p.drawings, p.video.duration);
    } catch {
      return fail();
    }
  }
  return p;
}
