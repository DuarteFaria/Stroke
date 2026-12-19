'use client';
import { createPortal } from 'react-dom';
import { memo, useImperativeHandle, useEffect, useEffectEvent, useRef, useState, useMemo } from 'react';
import { ArrowDown, ArrowUp, ChevronsDown, ChevronsUp, Flag, MapPinPlus, Scan, X, ZoomIn, ZoomOut } from 'lucide-react';
import {
  JOINTS,
  clamp,
  removeTransition,
  shotAt,
  transitionAt,
  type EventMark,
  type Key,
  type MotionFlag,
  type Project,
} from '@/lib/motion';
import { crossesBreak, pendingGroups, reviewed, strokeSummary } from '@/lib/strokes';
import type { Drawing } from '@/lib/drawings';
import { clock, useClock } from '@/lib/clock';
import { editorKeysBlocked } from '@/lib/keys';

export const fmt = (t: number) =>
  `${Math.floor(t / 60)
    .toString()
    .padStart(2, '0')}:${(t % 60).toFixed(2).padStart(5, '0')}`;
const samples = 14;
const sideName = (s: EventMark['side']) => (s === 'Left' ? 'esquerda' : 'direita');
const eventName = (e: Pick<EventMark, 'kind' | 'side'>) =>
  `${e.kind === 'Catch' ? 'Entrada' : 'Saída'} · ${sideName(e.side)}`;
/**
 * As quatro marcações, pela ordem em que acontecem numa pagaiada: as teclas
 * 1–4 seguem esta ordem, e a seguinte à última marcada fica sugerida.
 */
export const MARKS: { key: string; side: EventMark['side']; kind: EventMark['kind'] }[] = [
  { key: '1', side: 'Left', kind: 'Catch' },
  { key: '2', side: 'Left', kind: 'Exit' },
  { key: '3', side: 'Right', kind: 'Catch' },
  { key: '4', side: 'Right', kind: 'Exit' },
];
/** Uma marca de tempo por cada passo que caiba sem se atropelar. */
function ticks(a: number, b: number) {
  const step =
    [0.1, 0.2, 0.5, 1, 2, 5, 10, 15, 30, 60, 120, 300].find(
      (s) => (b - a) / s <= 12,
    ) ?? 600;
  const out: number[] = [];
  for (let t = Math.ceil(a / step) * step; t <= b + 1e-6; t += step)
    out.push(Number(t.toFixed(3)));
  return { step, out };
}
const tickLabel = (t: number, step: number) =>
  step < 1
    ? t.toFixed(1)
    : `${Math.floor(t / 60)}:${Math.floor(t % 60)
        .toString()
        .padStart(2, '0')}`;

type Picked = { kind: 'event'; id: string } | { kind: 'transition'; index: number } | null;
export type EditMode = 'correct' | 'target';
type Props = {
  present: boolean;
  panel: string | null;
  pairPanel: HTMLDivElement|null;
  review: React.Ref<(e: EventMark) => void>;
  project: Project;
  busy: boolean;
  src: string;
  tracked: boolean;
  flags: MotionFlag[];
  bands: [number, number][];
  transitionStart: number | null;
  /** Desenhos do telestrador; os presos a um momento aparecem na sua pista. */
  drawings?: Drawing[];
  /** O desenho está aberto e fica com as teclas de letras. */
  keysOff?: boolean;
  commit: (p: Project) => void;
  seek: (t: number) => void;
  replay: (a: number, b: number, pausedAt?: number) => void;
  dragSegment: (edge: 'in' | 'out', t: number) => void;
  endSegmentEdit: () => void;
  markTransition: () => void;
  cancelTransition: () => void;
  onFlag: (f: MotionFlag) => void;
  onKey: (mode: EditMode, t: number) => void;
  /** Transporte e camadas: a linha de cima da doca, desenhada pelo Studio. */
  children: React.ReactNode;
};

/** O que anda a cada fotograma (as agulhas): a reproduzir, só isto se redesenha. */
function Live({ children }: { children: (t: number) => React.ReactNode }) {
  return children(useClock());
}

/**
 * A doca do editor: um único eixo de tempo partilhado por todas as pistas, e
 * uma linha de ações para o que estiver escolhido ou para o fotograma atual.
 * O estado temporal (trecho, marcações, edições, avisos, transições) vê-se
 * aqui em vez de viver só em listas.
 */
function Timeline({
  present,
  panel,
  pairPanel,
  review,
  project: p,
  busy,
  src,
  tracked,
  flags,
  bands,
  transitionStart,
  drawings,
  keysOff,
  commit,
  seek,
  replay,
  dragSegment,
  endSegmentEdit,
  markTransition,
  cancelTransition,
  onFlag,
  onKey,
  children,
}: Props) {
  const [picked, setPicked] = useState<Picked>(null);
  const [adjusting, setAdjusting] = useState(false);
  const [folded, setFolded] = useState(false);
  const [marking, setMarking] = useState(false);
  // A última marcação posta: fica escrita na linha em vez de abrir a marcação,
  // para se poderem pôr várias seguidas.
  const [placed, setPlaced] = useState<EventMark | null>(null);
  const [lastPanel, setLastPanel] = useState(panel);
  if (panel !== lastPanel) {
    setLastPanel(panel);
    setPicked(null);
    setPlaced(null);
    setAdjusting(false);
    setMarking(false);
  }
  // Enquanto se arrasta uma pega ou uma marcação o eixo fica parado, senão
  // fugia ao rato.
  const [held, setHeld] = useState<{ edge: 'in' | 'out' | 'mark'; view: [number, number] } | null>(
    null,
  );
  // Uma marcação a ser arrastada: só se grava ao largar, num só passo.
  const [drag, setDrag] = useState<{
    id: string;
    x: number;
    from: number;
    t: number;
    moved: boolean;
  } | null>(null);
  const dragRef = useRef<typeof drag>(null);
  // Largar depois de arrastar não conta como carregar na marcação.
  const dragged = useRef(false);
  const scrubbing = useRef(false);
  // Onde, dentro da pega, se pegou: arrastar não a faz saltar para o rato.
  const grab = useRef(0);
  const lanesRef = useRef<HTMLDivElement>(null);
  // Largura das pistas em px, para juntar avisos a menos de 24 px uns dos outros.
  const [trackPx, setTrackPx] = useState(0);
  const film = useRef<HTMLDivElement>(null);
  const thumbVideo = useRef<HTMLVideoElement | null>(null);
  const hoverTime = useRef<HTMLOutputElement>(null);
  useEffect(() => {
    const observer = new ResizeObserver(([entry]) => setTrackPx(entry.contentRect.width));
    observer.observe(lanesRef.current!.querySelector('.lane-track')!);
    return () => observer.disconnect();
  }, []);
  const duration = Math.max(0.01, p.video.duration);
  const fps = p.video.fps;
  const [s0, s1] = p.segment;
  const segLength = s1 - s0;
  const inSegment = useClock((t) => t >= s0 - 0.001 && t <= s1 + 0.001);
  const transitions = p.transitions || [];
  // Numa transição não se rema: não há pagaiadas para marcar.
  const inTransition = useClock((t) => !!transitionAt(t, transitions));
  const transitionBlocked = useClock((t) => transitionStart !== null && t <= transitionStart);
  /**
   * Onde fica uma marcação levada para `t`: no fotograma do trecho fora das
   * transições mais perto dali (num empate, do lado de onde vinha). Sem
   * nenhum livre, fica onde estava. Com `step`, anda fotograma a fotograma
   * nesse sentido e salta as transições que encontrar.
   */
  const markAt = (t: number, from: number, step?: 1 | -1) => {
    const lo = Math.ceil(s0 * fps - 1e-6);
    const hi = Math.floor(Math.min(s1, p.video.duration - 1 / fps) * fps + 1e-6);
    if (!(hi >= lo)) return from;
    const free = (f: number) => f >= lo && f <= hi && !transitionAt(f / fps, transitions);
    if (step) {
      for (let f = Math.round(from * fps) + step; f >= lo && f <= hi; f += step)
        if (free(f)) return f / fps;
      return from;
    }
    const f0 = clamp(Math.round(t * fps), lo, hi);
    const back = from < t ? -1 : 1;
    for (let k = 0; k <= hi - lo; k++)
      for (const f of [f0 + back * k, f0 - back * k]) if (free(f)) return f / fps;
    return from;
  };

  // ------------------------------------------------------------------ axis
  // Sem janela escolhida, as pistas mostram o trecho analisado (ou o vídeo).
  const pad = segLength * 0.04;
  const fit: [number, number] =
    tracked && segLength < duration * 0.85
      ? [Math.max(0, s0 - pad), Math.min(duration, s1 + pad)]
      : [0, duration];
  // Num vídeo longo já analisado as marcações não cabem: abre numa janela de
  // 20 s, que o mapa por cima mostra e deixa arrastar.
  const opening = () =>
    tracked && fit[1] - fit[0] > 30 ? { start: fit[0], span: 20 } : null;
  const [zoom, setZoom] = useState<{ start: number; span: number } | null>(opening);
  const clip = `${p.video.name}|${duration}|${tracked}`;
  const [zoomClip, setZoomClip] = useState(clip);
  if (zoomClip !== clip) {
    setZoomClip(clip);
    setZoom(opening());
  }
  // A arrastar a janela no mapa: onde começou o gesto.
  const [pan, setPan] = useState<{ x: number; start: number } | null>(null);
  const panMoved = useRef(false);
  const view: [number, number] =
    held?.view ?? (zoom ? [zoom.start, zoom.start + zoom.span] : fit);
  const span = Math.max(0.01, view[1] - view[0]);
  const first = view[0];
  const compact = folded || present;
  useEffect(() => {
    if (compact) return;
    const frames = film.current!.querySelectorAll('canvas');
    for (const canvas of frames) canvas.getContext('2d')!.clearRect(0,0,canvas.width,canvas.height);
    const video = thumbVideo.current ?? document.createElement('video');
    thumbVideo.current = video;
    let index = 0;
    const release = () => {
      video.onseeked = video.onloadedmetadata = video.onerror = null;
    };
    const sample = () => {
      video.onseeked = draw;
      video.currentTime = Math.min(video.duration,first + (index + .5)*span/samples);
    };
    const draw = () => {
      const tile = frames[index];
      tile.width = Math.round(tile.height * video.videoWidth / video.videoHeight);
      tile.getContext('2d')!.drawImage(video,0,0,tile.width,tile.height);
      if (++index < samples) sample();
      else release();
    };
    const timer = window.setTimeout(()=>{
      video.muted = true;
      video.onerror = release;
      if (video.src !== src) {
        video.onloadedmetadata = sample;
        video.src = src;
      } else if (!video.readyState) video.onloadedmetadata = sample;
      else if (video.seeking) video.onseeked = sample;
      else sample();
    },180);
    return () => { window.clearTimeout(timer); release(); };
  },[src,first,span,compact]);
  useEffect(() => () => {
    thumbVideo.current?.removeAttribute('src');
    thumbVideo.current?.load();
  }, []);
  const panTo = (start: number) =>
    setZoom({ start: clamp(start, 0, Math.max(0, duration - span)), span });
  /** Muda a largura da janela com `around` parado no mesmo sítio do ecrã. */
  const zoomTo = (next: number, around: number, anchor: number) => {
    const w = clamp(next, Math.min(1, duration), duration);
    setZoom({ start: clamp(around - anchor * w, 0, duration - w), span: w });
  };
  const zoomBy = (factor: number) => {
    const time = clock.get();
    const here = time >= view[0] && time <= view[1];
    zoomTo(span * factor, here ? time : view[0] + span / 2, here ? (time - view[0]) / span : 0.5);
  };
  // Quando o tempo anda, o cursor não sai da janela: a reproduzir vira a
  // página, um salto longe centra-o. Arrastar a janela para outro lado fica.
  const follow = useEffectEvent((time: number) => {
    if (!zoom || held || pan || (time >= view[0] - 1e-6 && time <= view[1] + 1e-6))
      return;
    const ahead = time > view[1];
    const near = (ahead ? time - view[1] : view[0] - time) < span * 0.25;
    const start = near ? time - span * (ahead ? 0.1 : 0.9) : time - span / 2;
    setZoom({ start: clamp(start, 0, Math.max(0, duration - span)), span });
  });
  useEffect(() => clock.subscribe(() => follow(clock.get())), []);
  const frac = (t: number) => (clamp(t, view[0], view[1]) - view[0]) / span;
  const at = (t: number) => `${frac(t) * 100}%`;
  const width = (a: number, b: number) => `${Math.max(0, frac(b) - frac(a)) * 100}%`;
  // Marcas fora do eixo aproximado escondem-se em vez de se colarem às pontas.
  const seen = (t: number) => t >= view[0] - 1e-6 && t <= view[1] + 1e-6;
  const spans = (a: number, b: number) => b >= view[0] && a <= view[1];
  const timeAt = (x: number, el: Element) => {
    const r = el.getBoundingClientRect();
    return view[0] + clamp((x - r.left) / r.width) * span;
  };
  const scale = ticks(view[0], view[1]);

  // ------------------------------------------------------------ scrubbing
  const track = {
    onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
      if (busy || e.button !== 0) return;
      if ((e.target as HTMLElement).closest('button,[role="slider"]')) return;
      // Carregar no vazio larga a marcação escolhida; a ajustar, fica.
      if (!adjusting) setPicked(null);
      e.currentTarget.setPointerCapture(e.pointerId);
      scrubbing.current = true;
      seek(timeAt(e.clientX, e.currentTarget));
    },
    onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
      const t = timeAt(e.clientX,e.currentTarget);
      if (scrubbing.current) seek(t);
      const label = hoverTime.current!;
      label.value = fmt(t);
      label.style.left = `clamp(0px, ${at(t)} - 34px, 100% - 72px)`;
    },
    onPointerLeave() {
      hoverTime.current!.value = '';
    },
    onPointerUp() {
      scrubbing.current = false;
    },
    onPointerCancel() {
      scrubbing.current = false;
    },
  };
  /** Pega do trecho: arrastar, ou setas (Shift salta um segundo). */
  function grip(edge: 'in' | 'out') {
    const value = edge === 'in' ? s0 : s1;
    const set = (t: number) => {
      dragSegment(edge, t);
      seek(edge === 'in' ? Math.min(t, s1 - 0.1) : Math.max(t, s0 + 0.1));
    };
    return {
      role: 'slider',
      tabIndex: busy ? -1 : 0,
      'aria-label': edge === 'in' ? 'Início do trecho' : 'Fim do trecho',
      'aria-valuemin': 0,
      'aria-valuemax': Number(duration.toFixed(2)),
      'aria-valuenow': Number(value.toFixed(2)),
      'aria-valuetext': fmt(value),
      'aria-disabled': busy || undefined,
      // Encostada à ponta da pista, a área de toque vira para dentro em vez de ficar cortada.
      'data-flush': (edge === 'in' ? frac(value) : 1 - frac(value)) * trackPx < 18 || undefined,
      title: `${edge === 'in' ? 'Início' : 'Fim'} do trecho · ${fmt(value)} — arrasta`,
      className: `seg-grip seg-${edge}`,
      style: { left: at(value) },
      onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
        if (busy || e.button !== 0) return;
        e.stopPropagation();
        e.currentTarget.setPointerCapture(e.pointerId);
        const r = e.currentTarget.getBoundingClientRect();
        grab.current = e.clientX - (edge === 'in' ? r.left : r.right);
        setHeld({ edge, view });
      },
      onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
        if (held?.edge !== edge) return;
        set(timeAt(e.clientX - grab.current, e.currentTarget.parentElement!));
      },
      onPointerUp() {
        if (held?.edge !== edge) return;
        setHeld(null);
        endSegmentEdit();
      },
      onPointerCancel() {
        if (held?.edge !== edge) return;
        setHeld(null);
        endSegmentEdit();
      },
      onKeyDown(e: React.KeyboardEvent<HTMLDivElement>) {
        if (busy) return;
        const step = e.shiftKey ? 1 : 1 / fps;
        if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
          e.preventDefault();
          set(value + (e.key === 'ArrowLeft' ? -step : step));
        }
      },
      onKeyUp: endSegmentEdit,
      onBlur: endSegmentEdit,
    } as const;
  }

  // ------------------------------------------------------------ markers
  const events = p.events
    .map((e) => (drag?.moved && drag.id === e.id ? { ...e, t: drag.t } : e))
    .filter((e) => e.review !== 'skipped' && e.t >= s0 && e.t <= s1)
    .sort((a, b) => a.t - b.t);
  const order = new Map(p.events.map((e, i) => [e.id, i]));
  const active =
    picked?.kind === 'event' ? events.find((e) => e.id === picked.id) : undefined;
  const pickedRange =
    picked?.kind === 'transition' ? p.transitions?.[picked.index] : undefined;
  const groups = useMemo(()=>pendingGroups(p),[p]);
  const pair = active && groups.find(g=>g.length===2 && g.some(e=>e.id===active.id));
  const loopPair = (start:number,end:number,pausedAt?:number) =>
    replay(Math.max(s0,start-.18),Math.min(s1,end+.18),pausedAt);
  const choose = (e: EventMark) => {
    setPicked({ kind: 'event', id: e.id });
    setPlaced(null);
    setAdjusting(false);
    const group=groups.find(g=>g.some(x=>x.id===e.id));
    if (group?.length===2) {
      pairPanel?.parentElement?.scrollTo(0,0);
      loopPair(group[0].t,group[1].t);
    }
    else replay(Math.max(s0, e.t - 0.6), Math.min(s1, e.t + 0.6));
  };
  useImperativeHandle(review, () => e => {
    setFolded(false);
    choose(e);
  });
  const patch = (e: EventMark, change: Partial<EventMark>) =>
    commit({
      ...p,
      events: p.events
        .map((x) => (x.id === e.id ? { ...x, ...change } : x))
        .sort((a, b) => a.t - b.t),
    });
  /** Uma sugestão da análise lembra-se de onde vinha, mesmo depois de mudada. */
  const origin = (e: EventMark) =>
    e.source === 'automatic' && e.originalT === undefined ? { originalT: e.t } : {};
  const canMove = (e: EventMark, next: number) => {
    const index = events.findIndex((item) => item.id === e.id);
    const before = events[index - 1]?.t;
    const after = events[index + 1]?.t;
    return (before === undefined || next > before) &&
      (after === undefined || next < after) &&
      !crossesBreak(p, Math.min(e.t, next), Math.max(e.t, next));
  };
  const moveMark = (mark: EventMark, next: number, review: EventMark['review']) => {
    patch(mark, { t: next, source: 'manual', review, ...origin(mark) });
    const group = groups.find(g => g.length === 2 && g.includes(mark));
    if (group) loopPair(mark === group[0] ? next : group[0].t, mark === group[1] ? next : group[1].t, next);
    else seek(next);
  };
  const move = (t: number, step?: 1 | -1) => {
    if (!active) return;
    const next = markAt(t, active.t, step);
    if (next !== active.t && canMove(active, next)) moveMark(active, next, 'suggested');
  };
  /**
   * Tirar uma marcação. Uma que veio da análise (mesmo já ajustada) fica
   * guardada como ignorada, para voltar a analisar não a trazer de volta.
   */
  const removeMark = (e: EventMark) =>
    commit({
      ...p,
      events:
        e.source === 'automatic' || e.originalT !== undefined
          ? p.events.map((x) => (x.id === e.id ? { ...x, review: 'skipped' as const } : x))
          : p.events.filter((x) => x.id !== e.id),
    });
  /** Arrastar uma marcação na pista muda o seu tempo; o vídeo vai mostrando onde. */
  const draggable = (e: EventMark) => {
    const follow = (next: NonNullable<typeof drag> | null) => {
      dragRef.current = next;
      setDrag(next);
    };
    // Acaba uma só vez, mesmo que o largar e a perda da captura cheguem os dois.
    const finish = (keep: boolean) => {
      const d = dragRef.current;
      if (d?.id !== e.id) return;
      follow(null);
      setHeld(null);
      if (!d.moved) return;
      dragged.current = true;
      const original = p.events.find((x) => x.id === e.id);
      if (keep && original && Math.abs(d.t - d.from) > 1e-6)
        moveMark(original, d.t, original.review);
      setPicked({ kind: 'event', id: e.id });
      setPlaced(null);
      setAdjusting(false);
    };
    return {
      onPointerDown(ev: React.PointerEvent<HTMLButtonElement>) {
        if (busy || ev.button !== 0) return;
        ev.stopPropagation();
        ev.currentTarget.setPointerCapture(ev.pointerId);
        dragged.current = false;
        follow({ id: e.id, x: ev.clientX, from: e.t, t: e.t, moved: false });
      },
      onPointerMove(ev: React.PointerEvent<HTMLButtonElement>) {
        const d = dragRef.current;
        if (d?.id !== e.id || (!d.moved && Math.abs(ev.clientX - d.x) < 4)) return;
        const t = markAt(timeAt(ev.clientX, ev.currentTarget.parentElement!), d.from);
        if (!canMove(e, t)) return;
        if (!d.moved) setHeld({ edge: 'mark', view });
        if (t !== d.t || !d.moved) seek(t);
        follow({ ...d, t, moved: true });
      },
      onPointerUp: () => finish(true),
      onLostPointerCapture: () => finish(true),
      onPointerCancel: () => finish(false),
    };
  };
  /** A seguinte à última marcação antes do cursor, pela ordem de MARKS. */
  const prev = events[useClock((t) => events.filter((e) => e.t <= t + 0.5 / fps).length) - 1];
  const next = prev
    ? MARKS[(MARKS.findIndex((m) => m.side === prev.side && m.kind === prev.kind) + 1) % 4]
    : undefined;
  /**
   * Põe uma marcação e deixa a linha pronta para a seguinte: não abre a que
   * acabou de pôr. Carregar duas vezes no mesmo fotograma não a duplica.
   */
  const add = (side: EventMark['side'], kind: EventMark['kind']) => {
    if (inTransition) return;
    const time = clock.get();
    const same = p.events.find(
      (x) =>
        x.review !== 'skipped' &&
        x.side === side &&
        x.kind === kind &&
        Math.abs(x.t - time) < 0.5 / fps,
    );
    if (same) {
      setPlaced(same);
      return;
    }
    const e: EventMark = {
      id: crypto.randomUUID(),
      t: time,
      side,
      kind,
      source: 'manual',
      review: 'confirmed',
    };
    commit({ ...p, events: [...p.events, e].sort((a, b) => a.t - b.t) });
    setPicked(null);
    setAdjusting(false);
    setPlaced(e);
  };
  const decide = (review:'confirmed'|'skipped') => {
    if (!pair) return;
    commit({...p,events:p.events.map(e=>pair.includes(e)?{...e,review}:e)});
    const next=groups[groups.indexOf(pair)+1] ?? groups.find(group=>group!==pair);
    if (next) choose(next[0]);
    else close();
  };
  const close = () => {
    seek(active?.t ?? clock.get());
    setPicked(null);
    setAdjusting(false);
  };
  /**
   * 1–4 marcam (pela ordem de MARKS); Esc fecha a marcação escolhida e
   * Delete (ou Backspace) apaga-a, ou a que acabou de ser posta.
   */
  const keyboard = useEffectEvent((e: KeyboardEvent) => {
    if (e.ctrlKey || e.metaKey || e.altKey || editorKeysBlocked(e)) return;
    if (present) return;
    if ((e.key === '+' || e.key === '=' || e.key === '-') && !busy) {
      e.preventDefault();
      zoomBy(e.key === '-' ? 1 / 0.6 : 0.6);
      return;
    }
    if (folded || keysOff || (panel !== 'times' && !marking && !picked)) return;
    if (pair && !busy && !e.repeat && (e.key.toLowerCase()==='x' ||
      (e.key==='Enter' && !(e.target as HTMLElement).closest('button')))) {
      e.preventDefault();
      decide(e.key==='Enter'?'confirmed':'skipped');
      return;
    }
    if (e.key === 'Escape' && picked) {
      close();
      return;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && !busy) {
      const last = placed && p.events.find((x) => x.id === placed.id && x.review !== 'skipped');
      if (active) removeMark(active);
      else if (pickedRange && picked?.kind === 'transition')
        commit(removeTransition(p, picked.index));
      else if (last) {
        removeMark(last);
        setPlaced(null);
      } else return;
      e.preventDefault();
      close();
      return;
    }
    const mark = MARKS.find((m) => m.key === e.key);
    if (!mark || busy || !inSegment || inTransition || adjusting) return;
    e.preventDefault();
    add(mark.side, mark.kind);
  });
  useEffect(() => {
    const fn = (e: KeyboardEvent) => keyboard(e);
    window.addEventListener('keydown', fn);
    return () => window.removeEventListener('keydown', fn);
  }, []);
  /** Roda: aproxima onde está o rato; Shift+roda (ou a roda de lado) desliza. */
  const wheel = useEffectEvent((e: WheelEvent) => {
    const r = lanesRef.current?.querySelector('.lane-track')?.getBoundingClientRect();
    if (!r || busy) return;
    e.preventDefault();
    if (e.shiftKey || Math.abs(e.deltaX) > Math.abs(e.deltaY)) {
      panTo(view[0] + ((e.shiftKey ? e.deltaY : e.deltaX) / r.width) * span);
      return;
    }
    const f = clamp((e.clientX - r.left) / r.width);
    zoomTo(span * Math.pow(1.0015, clamp(e.deltaY, -300, 300)), view[0] + f * span, f);
  });
  useEffect(() => {
    const el = lanesRef.current;
    if (!el) return;
    const fn = (e: WheelEvent) => wheel(e);
    el.addEventListener('wheel', fn, { passive: false });
    return () => el.removeEventListener('wheel', fn);
  }, []);
  // ------------------------------------------------------------------ map
  const whole = (t: number) => `${(clamp(t, 0, duration) / duration) * 100}%`;
  const mapAt = (x: number, el: Element) => {
    const r = el.getBoundingClientRect();
    return clamp((x - r.left) / r.width) * duration;
  };
  /** O mapa: carregar salta para ali; arrastar a janela muda o que se vê. */
  const map = {
    onPointerDown(e: React.PointerEvent<HTMLDivElement>) {
      if (busy || e.button !== 0) return;
      e.currentTarget.setPointerCapture(e.pointerId);
      if ((e.target as HTMLElement).classList.contains('map-window')) {
        panMoved.current = false;
        setPan({ x: e.clientX, start: view[0] });
        return;
      }
      scrubbing.current = true;
      seek(mapAt(e.clientX, e.currentTarget));
    },
    onPointerMove(e: React.PointerEvent<HTMLDivElement>) {
      if (pan) {
        const r = e.currentTarget.getBoundingClientRect();
        if (!panMoved.current && Math.abs(e.clientX - pan.x) <= 3) return;
        panMoved.current = true;
        panTo(pan.start + ((e.clientX - pan.x) / r.width) * duration);
      } else if (scrubbing.current) seek(mapAt(e.clientX, e.currentTarget));
    },
    onPointerUp(e: React.PointerEvent<HTMLDivElement>) {
      if (pan && !panMoved.current) seek(mapAt(e.clientX, e.currentTarget));
      scrubbing.current = false;
      setPan(null);
      panMoved.current = false;
    },
    onPointerCancel() {
      scrubbing.current = false;
      setPan(null);
      panMoved.current = false;
    },
  };
  const zoomed = span < duration - 1e-3;
  const water = useMemo(()=>strokeSummary(p).pairs,[p]);

  // --------------------------------------------------------------- edits
  const editKeys = (
    [
      ['correct', p.corrections],
      ['target', p.target],
    ] as [EditMode, Key[]][]
  ).flatMap(([mode, keys]) => keys.map((k) => ({ mode, t: k.t })));
  const editName = { correct: 'Corpo', target: 'Ideal' };
  /**
   * Avisos a menos de 24 px uns dos outros são um só alvo, mas cada um continua
   * a ver-se; vários pontos no mesmo fotograma são uma só linha.
   */
  const flagGap = Math.max(1.5 / fps, trackPx ? (24 / trackPx) * span : 0);
  const flagGroups = flags
    .filter((f) => seen(f.t))
    .reduce<{ t: number; end: number; list: MotionFlag[]; lines: number[] }[]>((out, f) => {
      const last = out[out.length - 1];
      if (!last || f.t - last.end >= flagGap) out.push({ t: f.t, end: f.t, list: [f], lines: [f.t] });
      else {
        last.list.push(f);
        last.end = f.t;
        if (f.t - last.lines[last.lines.length - 1] >= 1.5 / fps) last.lines.push(f.t);
      }
      return out;
    }, []);
  /** Desenhos presos a um momento; vários quase juntos contam como um. */
  const drawingTimes = (drawings ?? [])
    .filter((x) => !x.whole)
    .map((x) => x.t)
    .sort((a, b) => a - b)
    .reduce<number[]>((out, t) => (out.length && t - out[out.length - 1] <= 0.05 ? out : [...out, t]), []);
  /** Desenhos de um plano inteiro: uma barra por plano que tenha algum. */
  const drawingShots = (drawings ?? [])
    .filter((x) => x.whole)
    .map((x) => ({ t: x.t, shot: shotAt(x.t, transitions, duration) }))
    .sort((a, b) => a.shot[0] - b.shot[0])
    .filter((x, i, all) => i === 0 || all[i - 1].shot[0] !== x.shot[0]);
  const drawingCount = drawingTimes.length + drawingShots.length;
  const outside = !inSegment || inTransition;

  const replayButton = active && <button className="quiet" disabled={busy} onClick={()=>choose(active)}>Rever</button>;
  const pairControls = pair && active && <>
              {pair.map(e=><button key={e.id} disabled={busy} aria-pressed={e.id===active.id}
                onClick={()=>{setPicked({kind:'event',id:e.id});loopPair(pair[0].t,pair[1].t,e.t);}}>{e.kind==='Catch'?'Entrada':'Saída'} <time>{e.t.toFixed(2)} s</time></button>)}
              {([-1,1] as const).map(step=><button key={step} disabled={busy}
                title={step<0?'Recuar um fotograma':'Avançar um fotograma'} onClick={()=>move(active.t,step)}>{step<0?'−1':'+1'}</button>)}
              <button className="quiet" disabled={busy} onClick={()=>commit({...p,events:p.events.map(e=>pair.includes(e)?
                {...e,side:e.side==='Left'?'Right':'Left',source:'manual',evidence:undefined}:e)})}>Trocar lado</button>
              <button className="quiet" title="Ignorar o par (X)" disabled={busy} onClick={()=>decide('skipped')}>Ignorar</button>
              <button className="primary col-span-2" title="Confirmar o par (Enter)" disabled={busy} onClick={()=>decide('confirmed')}>Confirmar par</button>
  </>;
  return (
    <section className="dock" aria-label="Linha do tempo" data-folded={folded || undefined}>
      <div className="dock-head">
        {children}
        <button className="mark-switch" aria-pressed={marking} onClick={()=>{
          if (!marking && !zoomed) setZoom(opening());
          setMarking(!marking);
          setFolded(false);
        }}><MapPinPlus size={15}/>Marcar</button>
        <button className="fold" aria-expanded={!folded}
          title={folded ? 'Mostrar pistas' : 'Recolher pistas'} onClick={()=>setFolded(!folded)}>
          {folded ? <ChevronsUp size={16}/> : <ChevronsDown size={16}/>}
          <span className="sr-only">{folded ? 'Mostrar pistas' : 'Recolher pistas'}</span>
        </button>
      </div>
      <div className="dock-context" data-open={transitionStart!==null ? 'transition' : marking || undefined} aria-live="polite">
        {pair && pairPanel && active ? createPortal(<div className="grid gap-2 [@media(max-height:740px)]:gap-1">
          <div className="flex items-center justify-between">
            <div><span className="text-xs text-(--muted)">{groups.length} por rever</span>
              <h3 className="text-lg! font-semibold tracking-tight">Remada {active.side==='Left'?'esquerda':'direita'}</h3></div>
            {replayButton}
            <button className="quiet" aria-label="Fechar a marcação" onClick={close}><X size={14}/></button>
          </div>
          <p className="text-xs text-(--muted) [@media(max-height:740px)]:hidden">Ajusta a entrada ou a saída por fotograma.</p>
          <div className="pair-actions grid grid-cols-2 gap-2 [@media(max-height:740px)]:gap-y-1">{pairControls}</div>
          <small className="dim">Tempo do vídeo · {pair[0].evidence ? 'Pá provável' : 'Sugestão pelos pulsos'} · Confirma o contacto na imagem.</small>
        </div>,pairPanel) : active ? (
          <>
            <span className="ctx-title">
              <i className={`side-dot side-${active.side}`} />
              <strong>{eventName(active)}</strong>
              <time>{active.t.toFixed(2)} s</time>
              <small>{reviewed(active) ? 'Confirmada' : active.source === 'automatic' ? (active.evidence ? 'Pá provável · rever' : 'Pulsos · rever') : 'Por rever'}</small>
            </span>
            {!adjusting && replayButton}
            {pair ? <>
              {pairControls}
            </> : !adjusting ? (
              <>
                <button
                  disabled={busy || reviewed(active)}
                  onClick={() => {
                    patch(active, { review: 'confirmed' });
                    close();
                  }}
                >
                  Confirmar
                </button>
                <button
                  disabled={busy}
                  onClick={() => {
                    seek(active.t);
                    setAdjusting(true);
                  }}
                >
                  Ajustar
                </button>
                <button
                  disabled={busy}
                  title="Remover a marcação (Delete)"
                  onClick={() => {
                    removeMark(active);
                    close();
                  }}
                >
                  Remover
                </button>
              </>
            ) : (
              <>
                <button
                  disabled={busy || active.t <= s0}
                  title="Recuar a marcação um fotograma"
                  onClick={() => move(active.t, -1)}
                >
                  −1 fotograma
                </button>
                <button
                  disabled={
                    busy ||
                    active.t >= Math.min(s1, p.video.duration - 1 / fps)
                  }
                  title="Avançar a marcação um fotograma"
                  onClick={() => move(active.t, 1)}
                >
                  +1 fotograma
                </button>
                <button disabled={busy || !inSegment || inTransition} onClick={() => move(clock.get())}>
                  Marcar aqui
                </button>
                <select
                  aria-label="Lado da marcação"
                  disabled={busy}
                  value={active.side}
                  onChange={(e) =>
                    patch(active, {
                      side: e.target.value as EventMark['side'],
                      source: 'manual',
                      review: 'suggested',
                    })
                  }
                >
                  <option value="Left">Esquerda</option>
                  <option value="Right">Direita</option>
                </select>
                <select
                  aria-label="Tipo de marcação"
                  disabled={busy}
                  value={active.kind}
                  onChange={(e) =>
                    patch(active, {
                      kind: e.target.value as EventMark['kind'],
                      source: 'manual',
                      review: 'suggested',
                    })
                  }
                >
                  <option value="Catch">Entrada</option>
                  <option value="Exit">Saída</option>
                </select>
                <button
                  disabled={busy}
                  onClick={() => {
                    patch(active, { review: 'confirmed' });
                    setAdjusting(false);
                  }}
                >
                  Concluir
                </button>
              </>
            )}
            <button
              className="ctx-close"
              aria-label="Fechar a marcação"
              title="Fechar (Esc, ou carrega fora)"
              onClick={close}
            >
              <X size={14} />
            </button>
          </>
        ) : pickedRange ? (
          <>
            <span className="ctx-title">
              <strong>Transição</strong>
              <time>
                {fmt(pickedRange[0])} – {fmt(pickedRange[1])}
              </time>
              <small>Não conta como remada</small>
            </span>
            <button disabled={busy} onClick={() => seek(pickedRange[0])}>
              Ir
            </button>
            <button
              disabled={busy}
              title="Remover a transição (Delete)"
              onClick={() => {
                commit(removeTransition(p, (picked as { index: number }).index));
                close();
              }}
            >
              Remover
            </button>
            <button
              className="ctx-close"
              aria-label="Fechar a transição"
              title="Fechar"
              onClick={close}
            >
              <X size={14} />
            </button>
          </>
        ) : (
          <>
            {keysOff && <strong className="warn-text">Desenho ativo · D para voltar às marcas</strong>}
            {(['Left', 'Right'] as const).map((s) => (
              <fieldset key={s} className={`mark-side side-${s}`}>
                <legend className="sr-only">Pagaia à {sideName(s)}</legend>
                <i className="side-dot" />
                <span className="mark-name">{s === 'Left' ? 'Esq.' : 'Dir.'}</span>
                <span className="mark-pair">
                  {MARKS.filter((m) => m.side === s).map((m) => (
                    <button
                      key={m.key}
                      data-next={(next === m && !outside && !busy) || undefined}
                      disabled={busy || outside || keysOff}
                      title={`${eventName(m)} neste fotograma (${m.key})`}
                      onClick={() => add(m.side, m.kind)}
                    >
                      {m.kind === 'Catch' ? 'Entrada' : 'Saída'}
                      <small>{m.key}</small>
                    </button>
                  ))}
                </span>
              </fieldset>
            ))}
            {placed && p.events.some((x) => x.id === placed.id && x.review !== 'skipped') && (
              <small className="ctx-why placed" key={placed.id}>
                <i className={`side-dot side-${placed.side}`} />
                {eventName(placed)} em {placed.t.toFixed(2)} s · Delete remove
              </small>
            )}
            <span className="ctx-sep" />
            <button
              disabled={busy || transitionBlocked}
              title="Trecho sem remar: viragem, pausa. Volta a detetar para aplicar."
              onClick={markTransition}
            >
              <Flag size={14} />
              {transitionStart === null
                ? 'Início de transição'
                : `Fim de transição (desde ${fmt(transitionStart)})`}
            </button>
            {transitionStart !== null && (
              <button disabled={busy} onClick={cancelTransition}>
                Cancelar
              </button>
            )}
            {!busy && !inSegment && (
              <small className="ctx-why">Fora do trecho</small>
            )}
            {!busy && inSegment && inTransition && (
              <small className="ctx-why">Numa transição: aqui não se marca</small>
            )}
          </>
        )}
      </div>
      {zoomed && <div className="dock-map">
        <button className="reset-zoom" disabled={busy} title="Ver o vídeo inteiro" onClick={()=>zoomTo(duration,0,0)}>Ver tudo</button>
        <div
          className="map-track"
          title="O vídeo inteiro: carrega para saltar, arrasta a janela para ver outra parte"
          {...map}
        >
          <span className="map-segment" style={{ left: whole(s0), width: whole(s1 - s0) }} />
          {transitions.map(([a, b]) => (
            <span
              key={`${a}-${b}`}
              className="map-transition"
              style={{ left: whole(a), width: whole(b - a) }}
            />
          ))}
          {p.events
            .filter((e) => e.review !== 'skipped')
            .map((e) => (
              <span key={e.id} className={`map-tick side-${e.side}`} style={{ left: whole(e.t) }} />
            ))}
          <Live>{(t) => <span className="map-playhead" style={{ left: whole(t) }} />}</Live>
          <span className="map-window" data-held={pan ? true : undefined}
            style={{ left: whole(view[0]), width: whole(span) }}/>
        </div>
      </div>}
      <div className="lanes" ref={lanesRef}>
        <Lane
          name="Trecho"
          className="lane-ruler"
          note={<>
            <small className={segLength > 120 ? 'warn-text' : undefined}>{segLength.toFixed(1)} s</small>
            <span className="flex items-center">
              <button
                className="lane-tool"
                title="Afastar (−)"
                aria-label="Afastar a linha do tempo"
                disabled={busy || span >= duration - 1e-3}
                onClick={() => zoomBy(1 / 0.6)}
              >
                <ZoomOut size={16} />
              </button>
              <button
                className="lane-tool"
                title="Aproximar (+, ou roda do rato)"
                aria-label="Aproximar a linha do tempo"
                disabled={busy || span <= Math.min(1, duration) + 1e-3}
                onClick={() => zoomBy(0.6)}
              >
                <ZoomIn size={16} />
              </button>
              {zoom && <button className="lane-tool" disabled={busy}
                title="Ajustar ao trecho" aria-label="Ajustar ao trecho" onClick={()=>setZoom(null)}>
                <Scan size={16}/>
              </button>}
            </span>
          </>}
          track={track}
        >
          {!compact && <div className="filmstrip absolute inset-x-0 top-[18px] bottom-0 flex overflow-hidden rounded-lg bg-(--sunk)" ref={film} aria-hidden="true">
            {Array.from({length:samples},(_,i)=><canvas key={i} className="h-full min-w-0 flex-1 object-cover" height={90}/>)}
          </div>}
          <output ref={hoverTime} aria-hidden="true" className="pointer-events-none top-1/2 z-10 rounded-md bg-black/85 px-2 py-1 text-xs text-white tabular-nums empty:hidden"/>
          {scale.out.map((t) => (
            <span key={t} className="tick" style={{ left: at(t) }}>
              <span>{tickLabel(t, scale.step)}</span>
            </span>
          ))}
          <span className="seg-window" style={{ left: at(s0), width: width(s0, s1) }} />
          {bands.filter(([a, b]) => spans(a, b)).map(([a, b]) => (
            <span
              key={a}
              className="band"
              style={{ left: at(a), width: `max(2px, ${width(a, b)})` }}
            />
          ))}
          {/* Uma ponta fora da janela não se mostra colada à borda. */}
          {(seen(s0) || held?.edge === 'in') && <div {...grip('in')} />}
          {(seen(s1) || held?.edge === 'out') && <div {...grip('out')} />}
        </Lane>
        {(['Left', 'Right'] as const).map((s) => {
          const list = events.filter((e) => e.side === s);
          return (
            <Lane
              key={s}
              name={s === 'Left' ? 'Esquerda' : 'Direita'}
              className={`lane-side side-${s}`}
              empty={!list.length}
              note={<small>{list.length || ''}</small>}
              track={track}
            >
              {groups.filter(g=>g.length===2 && g[0].side===s && spans(g[0].t,g[1].t)).map(([a,b])=>(
                <span key={a.id} className="suggested-stroke" data-active={pair?.[0]===a || undefined}
                  style={{left:at(a.t),width:width(a.t,b.t)}}/>
              ))}
              {water.filter(pair=>pair.catch.side===s && spans(pair.catch.t,pair.exit.t)).map(({catch:{t:a},exit:{t:b}}) => (
                <span
                  key={a}
                  className="water"
                  title={p.slowMotion ? `Na água ${((b-a)/p.slowMotion).toFixed(2)} s` : `No vídeo ${(b-a).toFixed(2)} s`}
                  style={{ left: at(a), width: width(a, b) }}
                />
              ))}
              {/* A que se arrasta fica sempre, mesmo encostada à ponta da janela. */}
              {/* Pela ordem gravada, não pela do arrasto: mudar o botão de sítio
                  no DOM a meio do gesto fazia-o perder o rato. */}
              {list
                .filter((e) => seen(e.t) || drag?.id === e.id)
                .sort((a, b) => order.get(a.id)! - order.get(b.id)!)
                .map((e) => (
                <button
                  key={e.id}
                  className={`marker marker-${e.kind === 'Catch' ? 'entry' : 'exit'}`}
                  data-reviewed={reviewed(e)}
                  data-dragging={(drag?.moved && drag.id === e.id) || undefined}
                  aria-pressed={active?.id === e.id}
                  style={{ left: at(e.t) }}
                  disabled={busy}
                  title={`${eventName(e)} · ${e.t.toFixed(2)} s · ${reviewed(e) ? 'confirmada' : 'por rever'} — arrasta para mover`}
                  aria-label={`${eventName(e)} em ${e.t.toFixed(2)} segundos, ${reviewed(e) ? 'confirmada' : 'por rever'}`}
                  {...draggable(e)}
                  onClick={() => {
                    if (dragged.current) dragged.current = false;
                    else choose(e);
                  }}
                >
                  {e.kind === 'Catch' ? <ArrowDown size={14}/> : <ArrowUp size={14}/>}
                </button>
              ))}
            </Lane>
          );
        })}
        <Lane name="Edições" className="lane-edits" empty={!editKeys.length} note={<small>{editKeys.length}</small>} track={track}>
          {editKeys.filter((k) => seen(k.t)).map((k) => (
            <button
              key={`${k.mode}-${k.t}`}
              className={`key key-${k.mode}`}
              style={{ left: at(k.t) }}
              disabled={busy}
              title={`${editName[k.mode]} editado · ${fmt(k.t)}`}
              aria-label={`${editName[k.mode]} editado em ${fmt(k.t)}`}
              onClick={() => onKey(k.mode, k.t)}
            />
          ))}
        </Lane>
        <Lane name="Avisos" className="lane-flags" empty={!flags.length} note={<small>{flags.length}</small>} track={track}>
          {flagGroups.map((g) => {
            const what = g.list
              .map(
                (f) =>
                  `${JOINTS[f.joint]}: ${f.kind === 'swap' ? 'troca de lados?' : 'salto?'}`,
              )
              .join('\n');
            return (
              <button
                key={g.t}
                className="flag"
                style={{ left: at(g.t), width: `calc(${width(g.t, g.end)} + 5px)` }}
                disabled={busy}
                title={`${fmt(g.t)}\n${what}`}
                aria-label={`Rever ${fmt(g.t)}: ${what}`}
                onClick={() => onFlag(g.list[0])}
              >
                {g.lines.map((t) => (
                  <i key={t} style={{ left: `calc(${(t - g.t) / (g.end - g.t || 1)} * (100% - 5px))` }} />
                ))}
              </button>
            );
          })}
        </Lane>
        <Lane name="Transições" className="lane-transitions" empty={!transitions.length && transitionStart === null} note={<small>{transitions.length || ''}</small>} track={track}>
          {transitions.map(([a, b], i) => !spans(a, b) ? null : (
            <button
              key={`${a}-${b}`}
              className={(b - a) / span < 0.008 ? 'transition cut' : 'transition'}
              aria-label={`Transição ${fmt(a)} – ${fmt(b)}`}
              aria-pressed={picked?.kind === 'transition' && picked.index === i}
              style={{ left: at(a), width: width(a, b) }}
              disabled={busy}
              title={`Transição ${fmt(a)} – ${fmt(b)}`}
              onClick={() => {
                setPicked({ kind: 'transition', index: i });
                setAdjusting(false);
                seek(a);
              }}
            />
          ))}
          {transitionStart !== null && (
            <Live>
              {(t) => (
                <span
                  className="transition pending"
                  style={{
                    left: at(Math.min(transitionStart, t)),
                    width: width(Math.min(transitionStart, t), Math.max(transitionStart, t)),
                  }}
                />
              )}
            </Live>
          )}
        </Lane>
        <Lane name="Desenhos" className="lane-sketches" empty={!drawingCount} note={<small>{drawingCount}</small>} track={track}>
          {drawingShots.filter(({ shot: [a, b] }) => spans(a, b)).map(({ t, shot: [a, b] }) => (
            <button
              key={`shot-${a}`}
              className="sketch-shot"
              style={{ left: at(a), width: width(a, b) }}
              disabled={busy}
              title={`Desenho no plano ${fmt(a)} – ${fmt(b)}`}
              aria-label={`Ir para o desenho do plano ${fmt(a)} – ${fmt(b)}`}
              onClick={() => seek(t)}
            />
          ))}
          {drawingTimes.filter(seen).map((t) => (
            <button
              key={t}
              className="sketch"
              style={{ left: at(t) }}
              disabled={busy}
              title={`Desenho em ${fmt(t)}`}
              aria-label={`Ir para o desenho em ${fmt(t)}`}
              onClick={() => seek(t)}
            />
          ))}
        </Lane>
        <div className="lanes-axis" aria-hidden="true">
          {(s0 > view[0] || s1 < view[1]) && (
            <>
              <span className="outside" style={{ left: 0, width: width(view[0], s0) }} />
              <span className="outside" style={{ left: at(s1), right: 0 }} />
            </>
          )}
          <Live>{(t) => <span className="playhead" style={{ left: at(t) }} />}</Live>
        </div>
      </div>
    </section>
  );
}

/**
 * A doca só se redesenha quando as props mudam. O memo fica num invólucro: o
 * React 19.2 não atualiza os useEffectEvent de um componente em memo direto,
 * e o teclado e o seguir do cursor ficavam com o estado do primeiro render.
 */
export default memo(function MemoTimeline(props: Props) {
  return <Timeline {...props} />;
});

/** Uma pista: nome à esquerda, e o tempo partilhado à direita. */
function Lane({
  name,
  note,
  empty,
  className = '',
  track,
  children,
}: {
  name: string;
  note?: React.ReactNode;
  /** Sem nada ainda: a pista fica, esbatida, para a doca não mudar de altura. */
  empty?: boolean;
  className?: string;
  track: React.HTMLAttributes<HTMLDivElement>;
  children: React.ReactNode;
}) {
  return (
    <div className={`lane ${className}`} data-empty={empty || undefined}>
      <div className="lane-label">
        <span>{name}</span>
        {note}
      </div>
      <div className="lane-track" {...track}>
        {children}
      </div>
    </div>
  );
}
