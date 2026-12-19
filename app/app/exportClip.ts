import { type Project } from '@/lib/motion';
import { flushSync } from 'react-dom';
import { clock } from '@/lib/clock';
import { desktop, type DesktopVideo } from '@/lib/desktop';
import { drawLayers } from './Drawing';

export async function saveExport(bytes: Uint8Array<ArrayBuffer>, name: string, ext: 'mp4' | 'csv' | 'm4a') {
  if (desktop()) return desktop()!.saveExport(bytes, name, ext);
  const link = document.createElement('a');
  link.href = URL.createObjectURL(new Blob([bytes], { type: {mp4:'video/mp4',m4a:'audio/mp4',csv:'text/csv'}[ext] }));
  link.download = name + '.' + ext;
  link.click();
  setTimeout(() => URL.revokeObjectURL(link.href), 10000);
  return true;
}

export async function playbackUrl(file: File | DesktopVideo) {
  const {Input,BlobSource,UrlSource,ALL_FORMATS,Conversion,Output,Mp4OutputFormat,BufferTarget} = await import('mediabunny');
  const input = new Input({source:file instanceof File ? new BlobSource(file) : new UrlSource(file.url,{getRetryDelay:()=>null}),formats:ALL_FORMATS});
  try {
    if (await input.getFirstTimestamp() <= 0) return file instanceof File ? URL.createObjectURL(file) : file.url;
    const target = new BufferTarget();
    const conversion = await Conversion.init({input,output:new Output({format:new Mp4OutputFormat(),target}),tracks:'primary'});
    await conversion.execute();
    return URL.createObjectURL(new Blob([target.buffer!],{type:'video/mp4'}));
  } finally { input.dispose(); }
}

export async function exportVoice(voice:string,name:string) {
  const {Output,Mp4OutputFormat,BufferTarget,AudioBufferSource,QUALITY_HIGH} = await import('mediabunny');
  const data = Uint8Array.from(atob(voice.split(',')[1]), c=>c.charCodeAt(0));
  const decoded = await new OfflineAudioContext(1,1,48000).decodeAudioData(data.buffer);
  const target = new BufferTarget();
  const audio = new AudioBufferSource({codec:'aac',quality:QUALITY_HIGH});
  const output = new Output({format:new Mp4OutputFormat(),target});
  output.addAudioTrack(audio);
  await output.start();
  await audio.add(decoded);
  await output.finalize();
  return saveExport(new Uint8Array(target.buffer!),name,'m4a');
}

export async function exportClip(video: HTMLVideoElement, [start,end]: [number,number],
  cue: string, progress: (value: number) => void, cancelled: { current: boolean }, hidePose: boolean, report?: Project) {
  const layer = video.parentElement!.querySelector<SVGSVGElement>('svg.drawing-layer')!;
  const overlay = hidePose ? null : video.parentElement!.querySelector<SVGSVGElement>('svg.overlay');
  const { Input, Output, Mp4OutputFormat, BufferTarget, BlobSource, UrlSource, ALL_FORMATS, Conversion, VideoSampleSink } = await import('mediabunny');
  const source = video.src.startsWith('blob:') ? new BlobSource(await (await fetch(video.src)).blob()) : new UrlSource(video.src);
  const input = new Input({source, formats: ALL_FORMATS});
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;
  const ctx = canvas.getContext('2d')!;
  async function annotate(sample: import('mediabunny').VideoSample, time:number) {
    flushSync(() => clock.set(time));
    sample.draw(ctx, 0, 0, canvas.width, canvas.height);
    await drawLayers(ctx, layer, overlay);
  }
  const target = new BufferTarget();
  try {
    if (report?.feedback) {
      const track = await input.getPrimaryVideoTrack();
      if (!track) throw Error('Vídeo indisponível.');
      const sink = new VideoSampleSink(track);
      const frames:HTMLCanvasElement[] = [];
      for (const {moment} of [report.feedback,...(report.feedback.pages ?? [])]) {
        const time = moment ?? start;
        const frame = await sink.getSample(time);
        if (!frame) throw Error(`Escolhe outro momento na página ${frames.length+1}.`);
        try {
          await annotate(frame,time);
          const still = document.createElement('canvas');
          const scale = Math.min(1,1920/Math.max(canvas.width,canvas.height));
          still.width = Math.round(canvas.width*scale);
          still.height = Math.round(canvas.height*scale);
          still.getContext('2d')!.drawImage(canvas,0,0,still.width,still.height);
          frames.push(still);
        } finally { frame.close(); }
        if (cancelled.current) break;
      }
      return {frames};
    }
    const conversion = await Conversion.init({
      input, output: new Output({format: new Mp4OutputFormat(), target}),
      tracks: 'primary', trim: {start, end},
      video: {
        codec: 'avc', bitrate: 8_000_000,
        processedWidth: canvas.width, processedHeight: canvas.height,
        async process(sample) {
          await annotate(sample,start + sample.timestamp);
          if (cue) {
            const size = canvas.height / 26;
            ctx.font = '600 ' + size + 'px sans-serif';
            ctx.fillStyle = 'rgba(0,0,0,.75)';
            ctx.fillRect(0, canvas.height-size*2, canvas.width, size*2);
            ctx.fillStyle = 'white';
            ctx.fillText(cue, size, canvas.height-size*.65, canvas.width-2*size);
          }
          return canvas;
        }
      }
    });
    if (!conversion.isValid || !conversion.utilizedTracks.some(t => t.isVideoTrack()))
      throw Error('Este dispositivo não consegue exportar o vídeo em H.264.');
    if (await input.getPrimaryAudioTrack() && !conversion.utilizedTracks.some(t => t.isAudioTrack()))
      throw Error('Não foi possível preservar o áudio. Usa um original com áudio AAC.');
    conversion.onProgress = value => {
      if (cancelled.current) void conversion.cancel();
      else progress(Math.round(value * 100));
    };
    await conversion.execute();
    return {bytes:new Uint8Array(target.buffer!)};
  } finally {
    input.dispose();
    clock.set(video.currentTime);
  }
}
