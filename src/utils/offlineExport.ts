import { ProgressMap, StreakData, VocabItem } from '../types/vocab';

/**
 * Build a standalone single-file HTML version using Tailwind CDN + Google Fonts
 * containing the current vocabulary snapshot and interactive 6-mode trainer.
 */
export function buildOfflineHtml(
  vocab: VocabItem[],
  progress: ProgressMap,
  streak: StreakData,
  reflexBest: number
): string {
  const safeJson = (val: unknown) =>
    JSON.stringify(val)
      .replace(/</g, '\\u003c')
      .replace(/>/g, '\\u003e')
      .replace(/&/g, '\\u0026')
      .replace(/\u2028/g, '\\u2028')
      .replace(/\u2029/g, '\\u2029');

  const vocabJson = safeJson(vocab);
  const progressJson = safeJson(progress);
  const streakJson = safeJson(streak);
  const reflexJson = safeJson(reflexBest);

  return `<!doctype html>
<html lang="vi">
<head>
<meta charset="UTF-8" />
<meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
<meta name="referrer" content="no-referrer" />
<title>JLPT N1 Từ Vựng (Offline)</title>
<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link href="https://fonts.googleapis.com/css2?family=Inter:wght@400;500;600;700&family=Noto+Sans+JP:wght@400;500;600;700&display=swap" rel="stylesheet" />
<script src="https://cdn.tailwindcss.com"><\/script>
<style>
  body { font-family: "Inter", "Noto Sans JP", system-ui, sans-serif; background:#F6FAFB; color:#0F172A; }
  .font-jp { font-family: "Noto Sans JP", "Inter", system-ui, sans-serif; }
  .flip-wrap { perspective: 1200px; }
  .flip-inner { transition: transform .35s cubic-bezier(.16,1,.3,1); transform-style: preserve-3d; }
  .flip-inner.is-flipped { transform: rotateY(180deg); }
  .flip-face { backface-visibility: hidden; -webkit-backface-visibility: hidden; }
  .flip-back { transform: rotateY(180deg); }
</style>
</head>
<body class="min-h-screen pb-20">
<div id="app"></div>
<script>
(function(){
  const EMBED_VOCAB = ${vocabJson};
  const INIT_PROGRESS = ${progressJson};
  const INIT_STREAK = ${streakJson};
  const INIT_REFLEX = ${reflexJson};

  const K_PROG = 'jlpt-n1-progress';
  const K_STREAK = 'jlpt-n1-streak';
  const K_REFLEX = 'jlpt-n1-reflex-best';

  let progress = load(K_PROG, INIT_PROGRESS);
  let streak = load(K_STREAK, INIT_STREAK);
  let reflexBest = Number(load(K_REFLEX, INIT_REFLEX)) || 0;
  let vocab = EMBED_VOCAB;
  let tab = 'flashcard';
  let idx = 0;
  let flipped = false;
  let showHira = true, showHV = true, showNote = true;
  let query = '';
  let filterOpen = false;
  let statusFilter = 'all';
  let audioEl = null, playSeq = 0;

  function load(k, fb){ try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : fb; } catch { return fb; } }
  function save(k, v){ try { localStorage.setItem(k, JSON.stringify(v)); } catch {} }
  function today(){ const d=new Date(); return d.getFullYear()+'-'+String(d.getMonth()+1).padStart(2,'0')+'-'+String(d.getDate()).padStart(2,'0'); }
  function esc(s){ return String(s||'').replace(/[&<>"']/g, c => ({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c])); }
  function filtered(){
    const q = query.trim().toLowerCase();
    return vocab.filter(w => {
      const p = progress[w.id] || {starred:false, mastered:false};
      if (statusFilter === 'starred' && !p.starred) return false;
      if (statusFilter === 'mastered' && !p.mastered) return false;
      if (statusFilter === 'unmastered' && p.mastered) return false;
      if (statusFilter === 'due' && p.srs && p.srs.dueDate > today()) return false;
      if (!q) return true;
      return [w.kanji,w.hira,w.hanViet,w.meaning,w.exampleJp,w.exampleVi].join(' ').toLowerCase().includes(q);
    });
  }
  function masteredCount(){ return vocab.filter(w => progress[w.id] && progress[w.id].mastered).length; }
  function stopSpeak(){
    playSeq++;
    if (audioEl){ try{ audioEl.pause(); audioEl.src=''; }catch{} audioEl=null; }
    if ('speechSynthesis' in window) try{ window.speechSynthesis.cancel(); }catch{}
  }
  function speak(text, rate){
    stopSpeak();
    const seq = playSeq;
    const q = encodeURIComponent(String(text||'').slice(0,180));
    const tryUrl = (url, next) => {
      if (seq !== playSeq) return;
      const a = new Audio();
      a.referrerPolicy = 'no-referrer';
      a.src = url;
      a.playbackRate = rate || 1;
      audioEl = a;
      let done = false;
      const fail = () => { if(done) return; done=true; next(); };
      a.onerror = fail;
      a.onended = () => { done=true; audioEl=null; };
      const pr = a.play();
      if (pr && pr.catch) pr.catch(fail);
    };
    tryUrl('https://translate.google.com/translate_tts?ie=UTF-8&tl=ja&client=tw-ob&q='+q, () =>
      tryUrl('https://translate.googleapis.com/translate_tts?ie=UTF-8&tl=ja&client=gtx&q='+q, () => {
        if (seq !== playSeq || !('speechSynthesis' in window)) return;
        const u = new SpeechSynthesisUtterance(text);
        u.lang = 'ja-JP'; u.rate = rate || 1;
        window.speechSynthesis.speak(u);
      })
    );
  }
  function toggleStar(id){
    const cur = progress[id] || {starred:false, mastered:false};
    progress[id] = { ...cur, starred: !cur.starred };
    save(K_PROG, progress); render();
  }
  function toggleMaster(id){
    const cur = progress[id] || {starred:false, mastered:false};
    progress[id] = { ...cur, mastered: !cur.mastered };
    save(K_PROG, progress); render();
  }
  function rateSrs(id, rating){
    const cur = progress[id] || {starred:false, mastered:false};
    const prev = cur.srs || {interval:0, ease:2.5, reps:0, lapses:0, dueDate:today()};
    let interval = 1, ease = prev.ease, reps = prev.reps, lapses = prev.lapses;
    if (rating === 1){ interval=1; reps=0; lapses++; ease=Math.max(1.3, ease-0.2); }
    else if (rating === 2){ interval=prev.reps===0?1:Math.max(2,Math.round(prev.interval*1.2)); reps++; ease=Math.max(1.3,ease-0.15); }
    else if (rating === 3){ interval=prev.reps===0?1:prev.reps===1?4:Math.max(2,Math.round(prev.interval*ease)); reps++; }
    else { interval=prev.reps===0?4:prev.reps===1?7:Math.max(4,Math.round(prev.interval*ease*1.3)); reps++; ease=Math.min(3.2,ease+0.15); }
    const dt = new Date(); dt.setDate(dt.getDate()+interval);
    const due = dt.getFullYear()+'-'+String(dt.getMonth()+1).padStart(2,'0')+'-'+String(dt.getDate()).padStart(2,'0');
    progress[id] = { ...cur, mastered: rating>=3?true:cur.mastered, srs:{interval,ease,reps,lapses,dueDate:due,lastReviewed:today()} };
    save(K_PROG, progress);
    const ids = Array.isArray(streak.reviewedTodayIds)?streak.reviewedTodayIds:[];
    if (!ids.includes(id)) ids.push(id);
    streak = { ...streak, todayDate: today(), lastStudyDate: today(), streak: Math.max(1, streak.streak||1), reviewedTodayIds: ids };
    save(K_STREAK, streak);
    const list = filtered();
    idx = (idx + 1) % Math.max(1, list.length);
    flipped = false;
    render();
  }

  let quizIdx = 0, quizScore = 0, quizPicked = null, quizOptions = [];
  function buildQuizItem(list){
    if (!list.length) return null;
    const item = list[quizIdx % list.length];
    const pool = vocab.filter(x => x.id !== item.id).sort(() => Math.random()-0.5).slice(0,3);
    quizOptions = [item, ...pool].sort(() => Math.random()-0.5);
    return item;
  }

  let matchCards = [], matchSel = null, matchMatched = new Set(), matchMoves = 0;
  function initMatch(list){
    const sub = [...list].sort(() => Math.random()-0.5).slice(0, Math.min(6, list.length));
    const jp = sub.map(w => ({ key: w.id+'-j', id: w.id, side: 'jp', label: w.kanji }));
    const vi = sub.map(w => ({ key: w.id+'-v', id: w.id, side: 'vi', label: w.meaning }));
    matchCards = [...jp, ...vi].sort(() => Math.random()-0.5);
    matchSel = null; matchMatched = new Set(); matchMoves = 0;
  }

  let memCards = [], memOpen = [], memMatched = new Set(), memMoves = 0;
  function initMem(list){
    const sub = [...list].sort(() => Math.random()-0.5).slice(0, Math.min(6, list.length));
    memCards = sub.flatMap(w => [
      { key: w.id+'-j', id: w.id, side: 'jp', label: w.kanji },
      { key: w.id+'-v', id: w.id, side: 'vi', label: w.meaning }
    ]).sort(() => Math.random()-0.5);
    memOpen = []; memMatched = new Set(); memMoves = 0;
  }

  let senOrder = [], senBank = [], senChecked = null;
  function initSentence(list){
    if (!list.length) return;
    const w = list[idx % list.length];
    const toks = (w.tokens && w.tokens.length ? w.tokens.map(t=>t.text) : [w.exampleJp]);
    senOrder = [];
    senBank = toks.map((t,i)=>({id:i, text:t})).sort(()=>Math.random()-0.5);
    senChecked = null;
  }

  function render(){
    const list = filtered();
    if (idx >= list.length) idx = 0;
    const cur = list[idx];
    const revCount = (streak.reviewedTodayIds||[]).length;
    const goal = streak.dailyGoal || 20;
    const pct = Math.min(100, Math.round((revCount/goal)*100));

    let body = '';
    if (!list.length){
      body = '<div class="bg-white rounded-2xl border border-slate-200 p-8 text-center text-slate-500">Không có từ nào khớp bộ lọc.</div>';
    } else if (tab === 'flashcard' && cur){
      const p = progress[cur.id] || {starred:false, mastered:false};
      body = \`
      <div class="space-y-4">
        <div class="flex items-center justify-between text-xs text-slate-500">
          <span>Thẻ \${idx+1} / \${list.length} · \${esc(cur.chapter)} · \${esc(cur.lesson)}</span>
          <div class="flex gap-2">
            <button data-act="toggle-hira" class="px-2 py-1 rounded-md border \${showHira?'bg-indigo-50 border-indigo-200 text-indigo-700':'bg-white border-slate-200'}">Hira</button>
            <button data-act="toggle-hv" class="px-2 py-1 rounded-md border \${showHV?'bg-indigo-50 border-indigo-200 text-indigo-700':'bg-white border-slate-200'}">Hán Việt</button>
          </div>
        </div>
        <div class="flip-wrap cursor-pointer" data-act="flip">
          <div class="flip-inner relative min-h-[290px] \${flipped?'is-flipped':''}">
            <div class="flip-face absolute inset-0 bg-white rounded-2xl border border-slate-200 shadow-sm p-6 flex flex-col justify-between">
              <div class="flex items-center justify-between text-xs text-slate-500">
                <span>\${esc(cur.pos)}</span>
                <div class="flex gap-1">
                  <button data-act="speak-word" class="px-2.5 py-1.5 rounded-lg bg-indigo-50 text-indigo-700 font-medium">Nghe</button>
                  <button data-act="star" class="px-2.5 py-1.5 rounded-lg \${p.starred?'bg-amber-50 text-amber-600':'bg-slate-100 text-slate-500'}">\${p.starred?'★':'☆'}</button>
                  <button data-act="master" class="px-2.5 py-1.5 rounded-lg \${p.mastered?'bg-emerald-50 text-emerald-700':'bg-slate-100 text-slate-500'}">✓</button>
                </div>
              </div>
              <div class="text-center my-auto py-6">
                <div class="font-jp text-4xl font-bold text-slate-900">\${esc(cur.kanji)}</div>
                \${showHira?'<div class="font-jp text-lg text-indigo-600 mt-2">'+esc(cur.hira)+'</div>':''}
                \${showHV&&cur.hanViet?'<div class="text-xs tracking-wider text-slate-500 mt-1.5">'+esc(cur.hanViet)+'</div>':''}
              </div>
              <div class="text-center text-xs text-slate-400">Chạm để lật xem nghĩa</div>
            </div>
            <div class="flip-face flip-back absolute inset-0 bg-white rounded-2xl border border-indigo-200 shadow-sm p-6 flex flex-col justify-between overflow-y-auto">
              <div>
                <div class="text-xl font-bold text-slate-900">\${esc(cur.meaning)}</div>
                <div class="font-jp text-sm text-indigo-600 mt-1">\${esc(cur.kanji)} (\${esc(cur.hira)})</div>
                \${showNote&&cur.note?'<p class="text-xs text-slate-600 bg-slate-50 rounded-lg p-3 mt-3">'+esc(cur.note)+'</p>':''}
                <div class="mt-4 pt-3 border-t border-slate-100">
                  <div class="flex items-start justify-between gap-2">
                    <div class="font-jp text-sm text-slate-800">\${esc(cur.exampleJp)}</div>
                    <button data-act="speak-ex" class="shrink-0 text-xs px-2 py-1 rounded bg-indigo-50 text-indigo-700">Nghe</button>
                  </div>
                  <div class="text-xs text-slate-500 mt-1">\${esc(cur.exampleVi)}</div>
                </div>
              </div>
            </div>
          </div>
        </div>
        \${flipped? \`
        <div class="grid grid-cols-4 gap-2">
          <button data-act="srs" data-val="1" class="py-2.5 rounded-xl bg-rose-50 text-rose-700 text-xs font-semibold">Quên</button>
          <button data-act="srs" data-val="2" class="py-2.5 rounded-xl bg-amber-50 text-amber-700 text-xs font-semibold">Khó</button>
          <button data-act="srs" data-val="3" class="py-2.5 rounded-xl bg-indigo-600 text-white text-xs font-semibold">Nhớ</button>
          <button data-act="srs" data-val="4" class="py-2.5 rounded-xl bg-emerald-50 text-emerald-700 text-xs font-semibold">Dễ</button>
        </div>\` : ''}
        <div class="flex gap-2">
          <button data-act="prev" class="flex-1 py-2.5 rounded-xl bg-white border border-slate-200 text-sm font-medium">← Trước</button>
          <button data-act="next" class="flex-1 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-medium">Tiếp →</button>
        </div>
      </div>\`;
    } else if (tab === 'quiz'){
      if (!quizOptions.length) buildQuizItem(list);
      const qItem = list[quizIdx % list.length];
      body = \`
      <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div class="flex justify-between text-xs text-slate-500">
          <span>Câu \${quizIdx+1} · Điểm: \${quizScore}</span>
          <button data-act="speak-q" class="text-indigo-600 font-medium">Nghe từ</button>
        </div>
        <div class="text-center py-4">
          <div class="font-jp text-3xl font-bold">\${esc(qItem.kanji)}</div>
          <div class="font-jp text-sm text-indigo-600 mt-1">\${esc(qItem.hira)}</div>
        </div>
        <div class="grid gap-2">
          \${quizOptions.map(opt => {
            const isAns = opt.id === qItem.id;
            const cls = quizPicked === null ? 'bg-slate-50 hover:bg-indigo-50 border-slate-200' :
              isAns ? 'bg-emerald-50 border-emerald-400 text-emerald-800' :
              quizPicked === opt.id ? 'bg-rose-50 border-rose-400 text-rose-800' : 'bg-slate-50 opacity-60 border-slate-200';
            return '<button data-act="q-pick" data-id="'+opt.id+'" class="w-full text-left px-4 py-3 rounded-xl border text-sm font-medium '+cls+'">'+esc(opt.meaning)+'</button>';
          }).join('')}
        </div>
        \${quizPicked !== null ? '<button data-act="q-next" class="w-full py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-medium">Câu tiếp →</button>' : ''}
      </div>\`;
    } else if (tab === 'match'){
      if (!matchCards.length) initMatch(list);
      body = \`
      <div class="space-y-3">
        <div class="flex justify-between items-center text-xs text-slate-500">
          <span>Lượt: \${matchMoves} · Đã ghép: \${matchMatched.size}/\${matchCards.length/2}</span>
          <button data-act="match-reset" class="text-indigo-600 font-medium">Chơi lại</button>
        </div>
        <div class="grid grid-cols-2 gap-2.5">
          \${matchCards.map(c => {
            const done = matchMatched.has(c.id);
            const active = matchSel && matchSel.key === c.key;
            return '<button data-act="match-tap" data-key="'+c.key+'" '+(done?'disabled':'')+' class="min-h-[60px] p-3 rounded-xl border text-sm font-medium '+(done?'bg-emerald-50 border-emerald-200 text-emerald-700 opacity-60':active?'bg-indigo-600 text-white border-indigo-600':'bg-white border-slate-200')+' '+(c.side==='jp'?'font-jp text-base':'text-xs')+'">'+esc(c.label)+'</button>';
          }).join('')}
        </div>
      </div>\`;
    } else if (tab === 'sentence'){
      if (!senBank.length && !senOrder.length) initSentence(list);
      body = \`
      <div class="bg-white rounded-2xl border border-slate-200 p-5 space-y-4">
        <div class="text-xs text-slate-500">\${esc(cur.exampleVi)}</div>
        <div class="min-h-[56px] p-3 rounded-xl bg-slate-50 border border-dashed border-slate-300 flex flex-wrap gap-2">
          \${senOrder.map((t,i)=>'<button data-act="sen-rm" data-i="'+i+'" class="font-jp px-2.5 py-1.5 rounded-lg bg-indigo-600 text-white text-sm">'+esc(t.text)+'</button>').join('') || '<span class="text-xs text-slate-400">Chạm các mảnh bên dưới để ghép câu</span>'}
        </div>
        <div class="flex flex-wrap gap-2">
          \${senBank.map((t,i)=>'<button data-act="sen-add" data-i="'+i+'" class="font-jp px-2.5 py-1.5 rounded-lg bg-white border border-slate-200 text-sm">'+esc(t.text)+'</button>').join('')}
        </div>
        \${senChecked!==null?'<div class="text-sm font-medium '+(senChecked?'text-emerald-700':'text-rose-700')+'">'+(senChecked?'Chính xác!':'Chưa đúng: '+esc(cur.exampleJp))+'</div>':''}
        <div class="flex gap-2">
          <button data-act="sen-check" class="flex-1 py-2.5 rounded-xl bg-indigo-600 text-white text-sm font-medium">Kiểm tra</button>
          <button data-act="sen-next" class="flex-1 py-2.5 rounded-xl bg-slate-100 text-slate-700 text-sm font-medium">Câu tiếp</button>
        </div>
      </div>\`;
    } else if (tab === 'memory'){
      if (!memCards.length) initMem(list);
      body = \`
      <div class="space-y-3">
        <div class="flex justify-between text-xs text-slate-500">
          <span>Lượt: \${memMoves} · Cặp: \${memMatched.size}/\${memCards.length/2}</span>
          <button data-act="mem-reset" class="text-indigo-600 font-medium">Làm mới</button>
        </div>
        <div class="grid grid-cols-3 sm:grid-cols-4 gap-2">
          \${memCards.map((c,i) => {
            const open = memOpen.includes(i) || memMatched.has(c.id);
            return '<button data-act="mem-tap" data-i="'+i+'" class="h-20 p-2 rounded-xl border text-center flex items-center justify-center '+(open?'bg-white border-indigo-300 font-medium':'bg-indigo-600 text-white border-indigo-600 font-bold')+'">'+(open?'<span class="'+(c.side==='jp'?'font-jp text-sm':'text-[11px]')+'">'+esc(c.label)+'</span>':'?')+'</button>';
          }).join('')}
        </div>
      </div>\`;
    } else {
      body = '<div class="bg-white rounded-2xl border border-slate-200 divide-y divide-slate-100">' +
        list.slice(0,120).map(w => {
          const p = progress[w.id] || {starred:false, mastered:false};
          return '<div class="p-3.5 flex items-center justify-between gap-3">'+
            '<div class="min-w-0">'+
              '<div class="flex items-baseline gap-2"><span class="font-jp font-bold text-slate-900">'+esc(w.kanji)+'</span><span class="font-jp text-xs text-indigo-600">'+esc(w.hira)+'</span></div>'+
              '<div class="text-xs text-slate-600 truncate">'+esc(w.meaning)+'</div>'+
            '</div>'+
            '<div class="flex gap-1 shrink-0">'+
              '<button data-act="list-speak" data-txt="'+esc(w.kanji)+'" class="px-2 py-1 rounded bg-indigo-50 text-indigo-700 text-xs">Nghe</button>'+
              '<button data-act="list-star" data-id="'+w.id+'" class="px-2 py-1 rounded '+(p.starred?'bg-amber-50 text-amber-600':'bg-slate-100 text-slate-400')+' text-xs">'+(p.starred?'★':'☆')+'</button>'+
              '<button data-act="list-master" data-id="'+w.id+'" class="px-2 py-1 rounded '+(p.mastered?'bg-emerald-50 text-emerald-700':'bg-slate-100 text-slate-400')+' text-xs">✓</button>'+
            '</div></div>';
        }).join('') + '</div>';
    }

    document.getElementById('app').innerHTML = \`
      <header class="sticky top-0 z-30 bg-white/95 backdrop-blur border-b border-slate-200">
        <div class="max-w-3xl mx-auto px-4 h-12 flex items-center justify-between gap-2">
          <div class="font-bold text-sm text-indigo-700 whitespace-nowrap">JLPT N1 Từ Vựng</div>
          <div class="text-xs font-medium text-slate-600 tabular-nums whitespace-nowrap">\${masteredCount()} / \${vocab.length} đã thuộc</div>
          <button data-act="toggle-filter" class="px-3 py-1 rounded-lg text-xs font-medium \${filterOpen?'bg-indigo-600 text-white':'bg-slate-100 text-slate-700'}">Lọc</button>
        </div>
        \${filterOpen?\`
        <div class="max-w-3xl mx-auto px-4 py-3 border-t border-slate-100 space-y-2 bg-white">
          <input id="q-in" value="\${esc(query)}" placeholder="Tìm Kanji, Hira, Hán Việt, nghĩa..." class="w-full px-3 py-2 text-sm rounded-lg border border-slate-200" />
          <div class="flex flex-wrap gap-1.5">
            \${[['all','Tất cả'],['due','Cần ôn'],['unmastered','Chưa thuộc'],['starred','Từ khó ★'],['mastered','Đã thuộc ✓']].map(([k,l])=>'<button data-act="sf" data-val="'+k+'" class="px-2.5 py-1 rounded-lg text-xs font-medium '+(statusFilter===k?'bg-indigo-600 text-white':'bg-slate-100 text-slate-600')+'">'+l+'</button>').join('')}
          </div>
        </div>\` : ''}
      </header>
      <div class="max-w-3xl mx-auto px-4 py-2 flex items-center gap-3 text-xs bg-indigo-50/60 border-b border-indigo-100">
        <span class="font-semibold text-amber-700 whitespace-nowrap">🔥 \${streak.streak||0} ngày</span>
        <div class="flex-1 h-1.5 rounded-full bg-indigo-100 overflow-hidden"><div class="h-full bg-indigo-600" style="width:\${pct}%"></div></div>
        <span class="text-slate-600 tabular-nums whitespace-nowrap">\${revCount}/\${goal}</span>
      </div>
      <main class="max-w-3xl mx-auto px-4 py-4">\${body}</main>
      <nav class="fixed bottom-0 inset-x-0 z-40 bg-white border-t border-slate-200">
        <div class="max-w-3xl mx-auto grid grid-cols-6 h-14">
          \${[['flashcard','Flashcard'],['quiz','Quiz'],['match','Nối từ'],['sentence','Ghép câu'],['memory','Lật hình'],['list','Danh sách']].map(([k,l])=>'<button data-act="tab" data-val="'+k+'" class="text-[10px] sm:text-xs font-medium '+(tab===k?'text-indigo-600 bg-indigo-50/60':'text-slate-500')+'">'+l+'</button>').join('')}
        </div>
      </nav>
    \`;
    const qi = document.getElementById('q-in');
    if (qi){ qi.oninput = (e) => { query = e.target.value; idx = 0; render(); }; }
  }

  document.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-act]');
    if (!btn) return;
    const act = btn.dataset.act;
    const list = filtered();
    const cur = list[idx];
    if (act === 'tab'){ tab = btn.dataset.val; flipped = false; if(tab==='sentence') initSentence(list); render(); return; }
    if (act === 'toggle-filter'){ filterOpen = !filterOpen; render(); return; }
    if (act === 'sf'){ statusFilter = btn.dataset.val; idx = 0; flipped = false; render(); return; }
    if (act === 'flip'){ flipped = !flipped; render(); return; }
    if (act === 'toggle-hira'){ e.stopPropagation(); showHira = !showHira; render(); return; }
    if (act === 'toggle-hv'){ e.stopPropagation(); showHV = !showHV; render(); return; }
    if (act === 'speak-word' && cur){ e.stopPropagation(); speak(cur.kanji||cur.hira, 1); return; }
    if (act === 'speak-ex' && cur){ e.stopPropagation(); speak(cur.exampleJp, 1); return; }
    if (act === 'star' && cur){ e.stopPropagation(); toggleStar(cur.id); return; }
    if (act === 'master' && cur){ e.stopPropagation(); toggleMaster(cur.id); return; }
    if (act === 'srs' && cur){ rateSrs(cur.id, Number(btn.dataset.val)); return; }
    if (act === 'prev'){ idx = (idx - 1 + list.length) % Math.max(1, list.length); flipped = false; render(); return; }
    if (act === 'next'){ idx = (idx + 1) % Math.max(1, list.length); flipped = false; render(); return; }
    if (act === 'speak-q'){ const q = list[quizIdx % list.length]; if(q) speak(q.kanji||q.hira, 1); return; }
    if (act === 'q-pick' && quizPicked === null){
      quizPicked = btn.dataset.id;
      const q = list[quizIdx % list.length];
      if (q && quizPicked === q.id) quizScore++;
      render(); return;
    }
    if (act === 'q-next'){ quizIdx++; quizPicked = null; buildQuizItem(list); render(); return; }
    if (act === 'match-reset'){ initMatch(list); render(); return; }
    if (act === 'match-tap'){
      const c = matchCards.find(x => x.key === btn.dataset.key);
      if (!c || matchMatched.has(c.id)) return;
      if (c.side === 'jp') speak(c.label, 1);
      if (!matchSel){ matchSel = c; render(); return; }
      if (matchSel.key === c.key){ matchSel = null; render(); return; }
      matchMoves++;
      if (matchSel.id === c.id && matchSel.side !== c.side){ matchMatched.add(c.id); }
      matchSel = null; render(); return;
    }
    if (act === 'mem-reset'){ initMem(list); render(); return; }
    if (act === 'mem-tap'){
      const i = Number(btn.dataset.i);
      const c = memCards[i];
      if (!c || memMatched.has(c.id) || memOpen.includes(i) || memOpen.length >= 2) return;
      if (c.side === 'jp') speak(c.label, 1);
      memOpen.push(i);
      if (memOpen.length === 2){
        memMoves++;
        const a = memCards[memOpen[0]], b = memCards[memOpen[1]];
        if (a.id === b.id){ memMatched.add(a.id); memOpen = []; }
        else { render(); setTimeout(() => { memOpen = []; render(); }, 650); return; }
      }
      render(); return;
    }
    if (act === 'sen-add'){ const i=Number(btn.dataset.i); senOrder.push(senBank.splice(i,1)[0]); render(); return; }
    if (act === 'sen-rm'){ const i=Number(btn.dataset.i); senBank.push(senOrder.splice(i,1)[0]); render(); return; }
    if (act === 'sen-check' && cur){ senChecked = senOrder.map(x=>x.text).join('') === cur.exampleJp.replace(/\\s/g,''); render(); return; }
    if (act === 'sen-next'){ idx = (idx+1)%Math.max(1,list.length); initSentence(list); render(); return; }
    if (act === 'list-speak'){ speak(btn.dataset.txt, 1); return; }
    if (act === 'list-star'){ toggleStar(btn.dataset.id); return; }
    if (act === 'list-master'){ toggleMaster(btn.dataset.id); return; }
  });

  render();
})();
<\/script>
</body>
</html>`;
}

export function triggerFileDownload(filename: string, content: string, mime: string): void {
  const blob = new Blob([content], { type: mime });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  document.body.removeChild(a);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}
