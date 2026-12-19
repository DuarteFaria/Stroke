import test from 'node:test';
import assert from 'node:assert/strict';
import { emptyProject, parseProject } from '../lib/motion.ts';
import { pendingGroups, suggestStrokes, mergeSuggestions, strokeSummary, sessionStats, comparisonStrokes, completedReview, effortMatch, effortSeries, pace } from '../lib/strokes.ts';

function fixture() {
  const p = emptyProject();
  p.video = { name: 'test.mp4', size: 1, duration: 5, width: 1000, height: 1000, fps: 30 };
  p.segment = [0, 4];
  p.frames = Array.from({length: 121}, (_,i) => {
    const t=i/30;
    const points=Array.from({length:33},()=>({x:.5,y:.4,v:1}));
    points[11].x=.4;points[12].x=.6;
    points[15].y=.4-.15*Math.cos(2*Math.PI*t);
    points[16].y=.4+.15*Math.cos(2*Math.PI*t);
    return { t, points };
  });
  return p;
}
const event = (id,t,kind,side,review='confirmed') => ({id,t,kind,side,review});
test('suggestions require full visible excursions, remain unconfirmed and never change source data', () => {
  const p=fixture(), before=JSON.stringify(p);
  const events=suggestStrokes(p);
  assert.ok(events.length>=8);
  assert.ok(events.every(e=>e.source==='automatic' && e.review==='suggested' && e.originalT===e.t));
  assert.equal(new Set(events.map(e=>e.id)).size,events.length);
  assert.equal(strokeSummary({...p,events}).rate,null);
  assert.equal(strokeSummary({...p,events}).pairs.length,0);
  assert.equal(JSON.stringify(p),before);
  for(const f of p.frames) f.points[15].v=f.points[16].v=.1;
  assert.deepEqual(suggestStrokes(p),[]);
});
test('still footage and transitions produce no invented complete strokes', () => {
  const p=fixture();
  p.frames.forEach(f=> { f.points[15].y=.5;f.points[16].y=.5; });
  assert.deepEqual(suggestStrokes(p),[]);
  const q=fixture();q.transitions=[[0,4]];
  assert.deepEqual(suggestStrokes(q),[]);
  const r=fixture();r.frames.forEach((f,i)=>f.breakBefore=i%5===0);
  assert.deepEqual(suggestStrokes(r),[]);
  const g=fixture();g.frames=g.frames.filter((_,i)=>i%9===0);
  assert.deepEqual(suggestStrokes(g),[]);
});
test('relative wrist height ignores camera motion and a cut between samples splits the dip', () => {
  const p=fixture();
  p.segment=[.23,.77];
  assert.deepEqual(suggestStrokes(p).map(e=>[e.side,e.kind]),[['Left','Catch'],['Left','Exit']]);
  const original=suggestStrokes(p);
  for(const {points,t} of p.frames) {
    points[15].y+=.1*Math.sin(t);
    points[16].y+=.1*Math.sin(t);
  }
  assert.deepEqual(suggestStrokes(p),original);
  p.transitions=[[.51,.52]];
  assert.deepEqual(suggestStrokes(p),[]);
  p.transitions=[];
  for(const {points} of p.frames) points[16].y=points[15].y;
  assert.deepEqual(suggestStrokes(p),[]);
});
test('legacy contact data survives loading but cannot change new wrist suggestions', () => {
  const p = fixture();
  const expected = suggestStrokes(p);
  for (const i of [12,18]) Object.assign(p.frames[i], {
    contact:'Left', shaft:[.4,.2,.6,.7], waterline:[.5,.7,0,.2]
  });
  assert.deepEqual(suggestStrokes(parseProject(structuredClone(p))),expected);
  delete p.frames[18].shaft;
  assert.throws(()=>parseProject(p));
});
test('rerun preserves reviewed, adjusted, ignored and manual markers without duplicates', () => {
  const p=fixture(), suggestions=suggestStrokes(p);
  const reviewed={...suggestions[0],review:'confirmed'};
  const skipped={...suggestions[1],review:'skipped'};
  const adjusted={...suggestions[2],t:suggestions[2].t+.3,source:'manual'};
  const slower=[event('a',.1,'Catch','Left'),event('b',.92,'Exit','Left')];
  const merged=mergeSuggestions(slower,suggestions,p.segment);
  assert.deepEqual(merged.slice(0,2),slower);
  assert.equal(strokeSummary({...p,events:merged}).pairs.length,1);
  const result=mergeSuggestions([reviewed,skipped,adjusted], suggestions,p.segment);
  assert.ok(result.includes(reviewed)&&result.includes(skipped)&&result.includes(adjusted));
  assert.equal(result.length,suggestions.length);
  assert.deepEqual(mergeSuggestions(result,suggestions,p.segment),result);
  assert.deepEqual(mergeSuggestions(result,[],p.segment),[reviewed,skipped,adjusted]);
});
test('timing uses alternating catches, same-side water duration and shows sample counts', () => {
  const p=fixture();p.events=[event('a',.5,'Catch','Left'),event('b',.8,'Exit','Left'),event('c',1,'Catch','Right'),event('d',1.4,'Exit','Right'),event('e',1.5,'Catch','Left')];
  const s=strokeSummary(p);
  assert.equal(s.rate,120);assert.equal(s.intervals,2);assert.equal(s.pairs.length,2);
  assert.ok(Math.abs(s.left-.3)<1e-9);assert.ok(Math.abs(s.right-.4)<1e-9);
  assert.equal(s.incomplete,1);
});
test('missing markers, unreviewed catches, duplicate times and cuts cannot bridge into measurements', () => {
  const p=fixture();
  p.events=[event('a',.2,'Catch','Left'),event('b',.4,'Catch','Left','suggested'),event('c',.6,'Exit','Left')];
  assert.equal(strokeSummary(p).pairs.length,0);
  p.events=[event('a',.2,'Catch','Left'),event('b',.4,'Catch','Right','suggested'),event('c',.6,'Exit','Left')];
  assert.equal(sessionStats(p).count,0);
  assert.deepEqual(comparisonStrokes(p),[]);
  p.events=[event('a',.2,'Catch','Left'),event('b',.2,'Exit','Left'),event('c',.2,'Catch','Right')];
  assert.equal(strokeSummary(p).pairs.length,0);assert.equal(strokeSummary(p).rate,null);
  p.events=[event('a',.2,'Catch','Left'),event('b',.6,'Exit','Left'),event('c',.7,'Catch','Right')];
  p.transitions=[[.3,.4]];
  assert.equal(strokeSummary(p).pairs.length,0);assert.equal(strokeSummary(p).rate,null);
  p.transitions=[];p.frames[10].breakBefore=true;
  assert.equal(strokeSummary(p).pairs.length,0);assert.equal(strokeSummary(p).rate,null);
});
test('review state round-trips and invalid review metadata is rejected', () => {
  const p=fixture();p.events=suggestStrokes(p);p.events[0].review='skipped';
  assert.deepEqual(parseProject(JSON.parse(JSON.stringify(p))),p);
  const invalid=structuredClone(p);invalid.events[0].review='trusted';
  assert.throws(()=>parseProject(invalid));
  const duplicate=structuredClone(p);duplicate.events.push(duplicate.events[0]);assert.throws(()=>parseProject(duplicate));
  const legacy=fixture();legacy.events=[{id:'a',t:.2,kind:'Catch',side:'Left'},{id:'b',t:.5,kind:'Exit',side:'Left'}];
  assert.equal(strokeSummary(parseProject(legacy)).pairs.length,1);
});

test('session history distinguishes a partial cue, ready feedback and a saved report', () => {
  const p=fixture();
  p.athlete='Ana';
  p.feedback={cue:'Alonga',drill:'',priority:'Entrada',ratings:{}};
  assert.equal(sessionStats(p).state,'Rascunho');
  p.feedback.drill='10 remadas';
  assert.equal(sessionStats(p).state,'Pronto a exportar');
  p.exported=true;
  assert.equal(sessionStats(p).state,'Exportado');
});

test('progression compares like efforts and isolates fatigue at similar speeds', () => {
  const p = fixture();
  p.athleteId='a';
  p.effort={boat:'K1',distance:500,intensity:'Forte',conditions:'Calma',view:'Frontal',speed:15,fatigue:'Baixa'};
  const unknown=sessionStats(p);
  p.slowMotion=1;
  const a=sessionStats(p);
  assert.equal(effortMatch(a,unknown),'Tempo do vídeo por confirmar');
  assert.equal(pace(15),'2:00');
  const compare = changes=>effortMatch(a,{...a,effort:{...a.effort,...changes}});
  assert.equal(compare({boat:' k1 ',speed:16}),'Evolução');
  assert.equal(compare({fatigue:'Alta',speed:15.75}),'Fadiga');
  assert.equal(compare({fatigue:'Alta',speed:16}),'Velocidade difere mais de 5%');
  assert.equal(compare({conditions:''}),'Contexto incompleto');
  assert.equal(compare({view:'Traseira'}),'Perspetiva diferente');
  assert.equal(effortMatch(a,{...a,athleteId:'b'}),'Atletas diferentes ou por identificar');
  const early={...a,clipId:'clip',source:'same',start:0,end:1};
  for (const [start,result] of [[0.9,'Mesmo trecho'],[1,'Evolução'],[1.1,'Evolução']])
    assert.equal(effortMatch(early,{...early,start,end:2}),result);
  assert.equal(effortMatch(early,{...early,source:undefined}),'Mesmo trecho');
});

test('charts find a usable pair, keep a selected reference and skip copies of the same recording',()=>{
  const effort={boat:'K1',distance:500,intensity:'Forte',conditions:'Calma',view:'Frontal',speed:15,fatigue:'Baixa'};
  const rows=Array.from({length:12},(_,i)=>({id:String(i),slowMotion:1,athleteId:'a',source:String(i),start:0,end:10,date:'2026-01-'+String(20-i).padStart(2,'0'),effort}));
  rows[0].effort={...effort,fatigue:'Alta'};
  rows[2].source=rows[3].source;
  const series = effortSeries(rows,'','Evolução','speed');
  assert.equal(series.base.id,'1');
  assert.equal(series.points.length,8);
  assert.equal(new Set(series.points.map(p=>p.s.source)).size,8);
  assert.equal(effortSeries(rows,'11','Evolução','speed').points[0].s.id,'11');
  assert.equal(effortSeries(rows,'','Fadiga','speed').base.id,'0');
  assert.deepEqual(effortSeries(rows,'','Evolução','rate').points,[]);
  assert.equal(effortSeries([{...rows[1],source:undefined}],'','Evolução','speed').points.length,1);
  rows[0].effort.speed=15.75;
  rows[2].effort={...effort,fatigue:'Média',speed:14.3};
  assert.equal(effortSeries(rows.slice(0,3),'1','Fadiga','speed').points.length,2);
});

test('only identified completed reviews through today count towards follow-up',()=>{
  const row={athleteId:'a',date:'2026-12-17',state:'Pronto a exportar',cue:'Alonga',drill:'10'};
  assert.ok(completedReview(row,row.date));
  for (const patch of [{date:'2026-12-18'},{state:'Rascunho'},{athleteId:undefined},{drill:''}])
    assert.equal(completedReview({...row,...patch},row.date),false);
});

test('project context and follow-up survive saving without indexing private notes or grades',()=>{
  const p=fixture();
  p.effort={speed:12,distance:250,boat:'K1',fatigue:'Alta'};
  p.notes='private';
  p.feedback={cue:'Alonga',priority:'Entrada',ratings:{Entrada:'Bom'},drill:'10',goal:'10 entradas',followUp:'2027-01-03',outcome:'Em curso'};
  p.feedback.previousGoals=[{goal:'Anterior',outcome:'Atingido',followUp:'2024-02-29'}];
  p.feedback.confirmPlan=true;
  const restored=parseProject(JSON.parse(JSON.stringify(p)));
  assert.equal(restored.feedback.confirmPlan,true);
  const row=sessionStats(restored);
  assert.deepEqual(row.previousGoals,p.feedback.previousGoals);
  assert.equal(parseProject({...p,feedback:{...p.feedback,followUp:'9999-12-31'}}).feedback.followUp,'9999-12-31');
  assert.deepEqual(row.effort,p.effort);
  assert.equal(row.goal,p.feedback.goal);
  assert.equal(row.followUp,p.feedback.followUp);
  assert.ok(!('notes' in row || 'ratings' in row));
  for (const effort of [{speed:0.001},{distance:0},{view:'bad'},{conditions:[]},{fatigue:1}])
    assert.throws(()=>parseProject({...p,effort}));
  for (const fields of [{outcome:'bad'},{confirmPlan:1},{previousGoals:[{goal:'a',outcome:'bad'}]},{followUp:'10000-01-03'},{followUp:'2027-02-29'},{goal:'x'.repeat(141)}])
    assert.throws(()=>parseProject({...p,feedback:{...p.feedback,...fields}}));
});

test('stable paddle evidence labels a candidate, and review never joins through cuts or a confirmed boundary',()=>{
  const p=fixture();
  for(const i of [14,15,16]) p.frames[i].contact='Left';
  p.events=suggestStrokes(p);
  const [pair]=pendingGroups(p);
  assert.equal(pair.length,2);
  assert.ok(pair.every(e=>e.evidence==='paddle'));
  p.transitions=[[.49,.51]];
  assert.deepEqual(pendingGroups(p)[0],[pair[0]]);
  p.transitions=[];
  pair[1].review='confirmed';
  assert.deepEqual(pendingGroups(p)[0],[pair[0]]);
});
test('unknown or sparse footage cannot supply performance history, known slow motion corrects media time',()=>{
  const p=fixture();
  p.events=suggestStrokes(p).map(e=>({...e,review:'confirmed'}));
  const unknown=sessionStats(p);
  assert.deepEqual([unknown.rate,unknown.left,unknown.right],[null,null,null]);
  p.slowMotion=2;
  const stats=sessionStats(p);
  assert.equal(stats.rate,strokeSummary(p).rate*2);
  assert.equal(stats.left,strokeSummary(p).left/2);
  assert.equal(sessionStats({...p,events:p.events.slice(0,4)}).rate,null);
  assert.equal(sessionStats({...p,events:p.events.slice(0,8)}).left,null);
  for(const slowMotion of [0,.5,Infinity,'2']) assert.throws(()=>parseProject({...p,slowMotion}));
});
