import type { Effort, Frame, Project } from './motion';
import type { Session } from './strokes';

export type Practice = { effort?:Effort; id:string; name:string; date?:string; started:boolean; clips:BatchClip[] };
export type BatchClip = { id:string; file:DesktopVideo; athlete:string; athleteId?:string; start:number; status:string; sessionId?:string };
export type Athlete = { id:string; name: string; archived: boolean; language?:'pt'|'en'; squad?: string; boat?: string; goal?: string };
export type DesktopVideo = { id: string; name: string; size: number; sha256: string; url: string };
export type DesktopProject = { id: string; text: string; sessionId?: string };
export type DesktopUpdate = {
  state: 'downloading' | 'ready' | 'error';
  version: string;
  notes: string[];
  percent: number;
  transferred: number;
  total: number;
};
declare global {
  interface Window {
    strokeDesktop?: {
      config(): Promise<{ token: string; version: string; update: DesktopUpdate | null }>;
      athletes(): Promise<Athlete[]>;
      saveAthletes(athletes: Athlete[]): Promise<void>;
      openProject(sessionId?: string): Promise<DesktopProject | null>;
      adoptProject(id: string, hash?: string): Promise<DesktopVideo | null>;
      openVideos(): Promise<{files:DesktopVideo[]; failed:string[]}>;
      practice(): Promise<Practice | null>;
      savePractice(value:Practice | null, running:boolean): Promise<void>;
      saveBatch(text: string, video: string, summary: Omit<Session,'id'>): Promise<Session>;
      openVideo(): Promise<DesktopVideo | null>;
      saveReport(name: string, height: number): Promise<boolean>;
      saveExport(data: Uint8Array, name: string, ext: 'mp4' | 'csv' | 'm4a'): Promise<boolean>;
      removeSession(id: string): Promise<boolean>;
      sessions(): Promise<Session[]>;
      compareProject(id: string): Promise<{text: string; video: DesktopVideo | null}>;
      saveProject(text: string, name: string, summary: Omit<Session, 'id'>): Promise<boolean>;
      /** PNG bytes; optional so an older shell falls back to a download. */
      saveImage?(data: Uint8Array, name: string): Promise<boolean>;
      resetProject(): Promise<void>;
      verifyVideo(id: string, hash: string): Promise<void>;
      rememberVideo(id: string): Promise<void>;
      recover(): Promise<DesktopProject | null>;
      snapshot(text: string, dirty: boolean): Promise<void>;
      dirty(value: boolean): void;
      theme(value: 'light' | 'dark'): void;
      installUpdate(): Promise<void>;
      retryUpdate(): Promise<void>;
      onUpdate(fn: (update: DesktopUpdate | null) => void): () => void;
      onFlush(fn: () => void): () => void;
    };
  }
}
export const desktop = () => typeof window !== 'undefined' ? window.strokeDesktop : undefined;
export async function analyzerFetch(route: string, options: RequestInit = {}) {
  const bridge = desktop();
  if (!bridge) return fetch(`http://127.0.0.1:8766${route}`, options);
  const config = await bridge.config();
  const headers = new Headers(options.headers);
  headers.set('X-Stroke-Token', config.token);
  return fetch(`/api${route}`, { ...options, headers });
}
/**
 * The analyzer answers with an error code; the words a coach reads live here,
 * so Python never writes UI copy. Unknown codes fall back to a plain failure.
 */
const ANALYZER_ERRORS: Record<string, string> = {
  video_unreadable: 'Este vídeo não abre aqui. Converte para MP4 H.264.',
  video_too_large: 'O vídeo passa de 1 GB. Corta uma cópia mais curta.',
  segment_invalid: 'Escolhe um trecho até 120 s.',
  segment_beyond_video: 'O trecho passa do fim do vídeo.',
  region_invalid: 'Escolhe outra vez a área do atleta, dentro do vídeo.',
  follow_needs_region: 'Escolhe a área do atleta para a seguir.',
  transitions_invalid: 'Há transições que não batem certo. Remove-as e marca-as outra vez.',
  transition_beyond_video: 'Há uma transição depois do fim do vídeo.',
  model_missing: 'Falta o modelo de deteção. Reinstala o Stroke.',
  busy: 'Já há uma deteção a correr. Espera ou cancela-a.',
  job_not_found: 'A deteção perdeu-se. Volta a detetar.',
};
export const analyzerError = (code?: string) =>
  Error(ANALYZER_ERRORS[code ?? ''] ?? 'A deteção falhou.');
export async function videoHash(file: File | DesktopVideo) {
  if (!(file instanceof File)) return file.sha256;
  const digest = await crypto.subtle.digest('SHA-256',await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2,'0')).join('');
}

export async function desktopVideoFile(video: DesktopVideo) {
  // A failed read (a drive unplugged mid-copy) must not read as the analyzer being down.
  await desktop()!.verifyVideo(video.id,video.sha256);
  try {
    const response = await fetch(video.url);
    if (response.ok) return new File([await response.blob()], video.name);
  } catch {}
  throw Error('Não foi possível abrir o vídeo.');
}

type AnalysisResult = {
  width: number; height: number; duration: number;
  fps: number;
  start: number;
  end: number;
  frames: Frame[];
  detected: number;
  total: number;
  sampleFps: number;
  /** Cortes de câmara detetados; ausente em analisadores antigos. */
  cuts?: [number, number][];
};
type JobResponse = {
  id: string;
  detail?: string;
  status: string;
  progress: number;
  error?: string;
  result: AnalysisResult;
};
export async function detect(file: File | DesktopVideo, p: Project, cancelled: {current:boolean},
  progress: (n:number) => void, started: (id:string) => void) {
  const form = new FormData();
  form.append('file', file instanceof File ? file : await desktopVideoFile(file));
  form.append('start', String(p.segment[0]));
  form.append('end', String(p.segment[1]));
  form.append('quality', p.analysisQuality || 'standard');
  form.append('transitions', JSON.stringify(p.transitions || []));
  if (p.athleteRegion) form.append('region', JSON.stringify(p.athleteRegion));
  if (p.athleteRegion && p.followAthlete) form.append('follow', 'true');
  const response = await analyzerFetch('/analyze', {
    method: 'POST',
    body: form,
  });
  const data = (await response.json()) as JobResponse;
  if (!response.ok) throw analyzerError(data.detail);
  const id = data.id;
  started(id);
  let stopping = false;
  while (true) {
    if (cancelled.current && !stopping) {
      await analyzerFetch(`/jobs/${id}`, { method: 'DELETE' });
      stopping = true;
    }
    const response = await analyzerFetch(`/jobs/${id}`);
    const data = (await response.json()) as JobResponse;
    if (!response.ok) throw analyzerError(data.detail);
    progress(data.progress);
    if (data.status === 'error') throw analyzerError(data.error);
    if (data.status === 'cancelled' || (cancelled.current && data.status === 'done')) return;
    if (data.status === 'done') return data.result;
    await new Promise(resolve => setTimeout(resolve, 650));
  }
}
