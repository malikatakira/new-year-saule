
/* =========== Gasteria only: path by points, advent in two variants, wish card =========== */
function gSwitch(labels){const w=document.createElement('div');w.className='g-sw';w.setAttribute('role','group');
  w.innerHTML=labels.map((l,i)=>`<button type="button" data-m="${i}" aria-pressed="${!i}">${l}</button>`).join('');return w;}

/* --- Path: winter map with 5 points, every order code opens the next one --- */
function mountPath(root){
  const P=BG.path,MP=[[320,872],[355,657],[355,512],[215,458],[315,222]],MW=572,MH=1024,N=5;let done=0,mini=0;const used=new Set();
  const sw=gSwitch(['Путь из 5 точек','С мини-игрой на точке']);root.append(sw);
  const box=document.createElement('div');box.innerHTML=`<div class="gp-map"><img src="${A}map_locked.webp" alt="Зимняя карта с пятью точками"><div class="gp-over" id="gp-over"></div></div>
    <div class="gp-steps" id="gp-steps"></div><div id="gp-mini"></div>`;root.append(box);
  const st=status(),bar=scanBar((c,again)=>{if(again||used.has(c)){st.className='status bad';st.textContent=`Код ${c} уже использован.`;return;}
    if(done>=N){st.className='status';st.textContent='Путь пройден. Нажмите «Начать заново».';return;}
    used.add(c);if(mini)playMini(c);else openPoint(c);},'Сканировать код с заказа');
  const rs=document.createElement('button');rs.className='btn alt';rs.type='button';rs.textContent='Начать заново';
  rs.onclick=()=>{done=0;used.clear();$('gp-mini').innerHTML='';draw();st.textContent='';};
  root.append(bar,st,playerLine(),rs);
  sw.onclick=e=>{const b=e.target.closest('button');if(!b)return;mini=+b.dataset.m;sw.querySelectorAll('button').forEach(z=>z.setAttribute('aria-pressed',z===b));
    $('gp-mini').innerHTML='';st.className='status';st.textContent=mini?'Теперь перед каждой точкой короткая мини-игра.':'';};
  function openPoint(c){done++;draw();const p=P.points[done-1];st.className='status ok';
    st.textContent=done>=N?'Все 5 точек пройдены!':`Код ${c} принят! ${p.e} ${p.t}: точка ${done} открыта.`;
    if(done>=N)setTimeout(()=>modal({em:'🎁',title:'Путь пройден!',text:P.prize,code:rcode('PATH')}),700);}
  function playMini(c){const m=$('gp-mini'),win=Math.floor(Math.random()*3);
    m.innerHTML=`<div class="gp-game"><b>Мини-игра на точке ${done+1}: под какой чашкой подарок?</b><div class="row">${[0,1,2].map(i=>`<button type="button" class="gp-cup" data-i="${i}" aria-label="Чашка ${i+1}">☕</button>`).join('')}</div></div>`;
    st.className='status';st.textContent='Выберите чашку.';
    m.querySelector('.row').onclick=e=>{const b=e.target.closest('button');if(!b||m.dataset.busy)return;m.dataset.busy=1;
      m.querySelectorAll('.gp-cup').forEach((z,i)=>{z.textContent=i===win?'🎁':'☕';z.disabled=true;});
      const hit=+b.dataset.i===win;setTimeout(()=>{m.innerHTML='';delete m.dataset.busy;openPoint(c);
        if(done<N)st.textContent=(hit?'Угадали! ':'Подарок был под другой чашкой, но точка всё равно открыта. ')+st.textContent;},900);};}
  function draw(){let o='';const w=MW*.15,hh=w/1.2;
    MP.forEach(([x,y],i)=>{const op=i<done,cur=i===done&&done<N;
      if(op||cur)o+=`<div class="mp ${cur?'cur':''}" style="left:${x/MW*100}%;top:${y/MH*100}%;background-size:${MW/w*100}% auto;background-position:${(x-w/2)/(MW-w)*100}% ${(y-hh/2)/(MH-hh)*100}%;${cur?'background:none':''}"></div>`;
      if(op)o+=`<span class="gp-tag" style="left:${(x+46)/MW*100}%;top:${(y-34)/MH*100}%">${P.points[i].e}</span>`;});
    const g=MP[4];o+=`<span class="mgoal" style="left:${(g[0]+95)/MW*100}%;top:${(g[1]-10)/MH*100}%">${done>=N?'🎉':'🎁'}</span>`;
    $('gp-over').innerHTML=o;
    $('gp-steps').innerHTML=P.points.map((p,i)=>`<span class="${i<done?'on':''}">${i<done?'✓':i+1} ${p.e} ${p.t}</span>`).join('')+`<span class="fin ${done>=N?'on':''}">🎁 Подарок</span>`;}
  draw();
}

/* --- Advent: two variants, wishes or partner gifts --- */
function mountAdventG(root){
  const V=BG.advent2,days=31;let mode=0,today=1;const opened=new Set();
  const sw=gSwitch(['С пожеланиями','С партнёрами']);root.append(sw);
  const box=document.createElement('div');box.innerHTML=`<p class="mic-hint" id="ag-note"></p><div class="stage-c" style="margin-top:8px"><div class="adv-head"><b id="ag-date"></b><span class="mic-hint" style="flex:none">Открыто: <b id="ag-cnt"></b></span></div><div class="adv-grid" id="ag-grid"></div></div>`;
  root.append(box);
  const nx=document.createElement('div');nx.className='row';nx.innerHTML=`<button class="btn" type="button" id="ag-next">Следующий день (для пробы)</button>`;
  const st=status();root.append(nx,st,playerLine());
  const list=()=>mode?V.partners:V.wish,prize=d=>d===31?V.last:list()[(d-1)%list().length];
  function draw(){$('ag-note').textContent=V.notes[mode];$('ag-date').textContent=`Сегодня ${today} декабря`;$('ag-cnt').textContent=opened.size;
    $('ag-grid').innerHTML=Array.from({length:days},(_,i)=>{const d=i+1,p=prize(d);const cls=opened.has(d)?'open':d===today?'today':d>today?'future':'';
      return `<button type="button" class="${cls} ${d===31?'big':''} ${p[3]==='p'?'ag-p':''}" data-d="${d}" aria-label="${d} декабря">${opened.has(d)?'✓':d}</button>`;}).join('');}
  sw.onclick=e=>{const b=e.target.closest('button');if(!b)return;mode=+b.dataset.m;sw.querySelectorAll('button').forEach(z=>z.setAttribute('aria-pressed',z===b));opened.clear();today=1;st.textContent='';draw();};
  $('ag-grid').onclick=e=>{const b=e.target.closest('button');if(!b)return;const d=+b.dataset.d;
    if(d>today){st.className='status';st.textContent=`${d} декабря это окошко откроется в свой день.`;return;}
    if(opened.has(d)){st.className='status';st.textContent='Это окошко уже открыто.';return;}
    if(d<today){st.className='status';st.textContent='Этот день прошёл. Код с покупки может открыть пропущенное окошко.';return;}
    opened.add(d);draw();const p=prize(d);
    modal({em:p[0],title:`${d} декабря: ${p[1]}`,text:p[2]+(p[3]==='p'?' Подарок предоставляет партнёр: покажите экран у него.':''),code:p[3]==='w'?'':rcode(p[3]==='p'?'PART':'ADV')});};
  $('ag-next').onclick=()=>{today=today>=31?1:today+1;if(today===1)opened.clear();draw();st.textContent='';};
  draw();
}

/* --- Wish card: QR on a chosen dessert flips a card with a random wish --- */
function mountWish(root){
  const W=BG.wishes;let bag=[],wish='',isOpen=false,ready=true;const used=new Set();
  const next=()=>{if(!bag.length)bag=W.map((_,i)=>i).sort(()=>Math.random()-.5);return W[bag.pop()];};
  wish=next();
  root.innerHTML=`<div class="stage-c" style="padding-top:18px"><button type="button" class="wc" id="wc" aria-label="Открыть пожелание"><span class="wc-in">
      <span class="wc-f"><i>🎁</i><b>Нажмите, чтобы открыть пожелание</b><small>Gasteria</small></span>
      <span class="wc-b"><small>Gasteria желает</small><b id="wc-t"></b><i>✦ ❄ ✦</i></span></span></button></div>
    <div class="row" id="wc-act" hidden><a class="btn hot" id="wc-save" download="pozhelanie-gasteria.png" href="#">💾 Сохранить открытку</a><button class="btn alt" type="button" id="wc-share">📤 Поделиться</button></div>`;
  const st=status(),bar=scanBar((c,again)=>{if(again||used.has(c)){st.className='status bad';st.textContent=`Код ${c} уже использован. Новое пожелание откроет код с другого десерта.`;return;}
    used.add(c);wish=next();ready=true;isOpen=false;$('wc').classList.remove('open');$('wc-act').hidden=true;st.className='status ok';st.textContent=`Код ${c} принят! Новое пожелание ждёт: нажмите на открытку.`;},'Сканировать QR с другого десерта');
  root.append(bar,st,playerLine());
  st.className='status ok';st.textContent='QR с новогоднего десерта отсканирован. Нажмите на открытку.';
  $('wc').onclick=()=>{if(isOpen){st.className='status';st.textContent='Новое пожелание откроет код с другого десерта.';return;}
    if(!ready)return;isOpen=true;ready=false;$('wc-t').textContent=wish;$('wc').classList.add('open');$('wc-act').hidden=false;st.className='status ok';st.textContent='Открытку можно сохранить или отправить близким.';
    try{$('wc-save').href=story().toDataURL('image/png');}catch(e){}};
  function story(){const cv=document.createElement('canvas');cv.width=540;cv.height=960;const x=cv.getContext('2d'),f=getComputedStyle(document.body).fontFamily;
    const g=x.createLinearGradient(0,0,540,960);g.addColorStop(0,'#3A2A22');g.addColorStop(1,'#6b4a3a');x.fillStyle=g;x.fillRect(0,0,540,960);
    x.fillStyle='rgba(233,217,198,.55)';for(let i=0;i<60;i++){x.beginPath();x.arc((i*137)%540,(i*89)%960,(i%3)+1.5,0,7);x.fill();}
    x.fillStyle='#FBF7F2';x.beginPath();x.roundRect?x.roundRect(50,250,440,460,28):x.rect(50,250,440,460);x.fill();
    x.textAlign='center';x.fillStyle='#E9D9C6';x.font='600 26px '+f;x.fillText('GASTERIA',270,140);x.font='800 40px '+f;x.fillStyle='#fff';x.fillText('С Новым годом!',270,200);
    x.fillStyle='#B7410E';x.font='600 22px '+f;x.fillText('Gasteria желает',270,320);x.fillStyle='#33241D';x.font='800 32px '+f;
    const words=wish.split(' ');let line='',y=400;for(const w of words){const t=line?line+' '+w:w;if(x.measureText(t).width>380&&line){x.fillText(line,270,y);line=w;y+=44;}else line=t;}x.fillText(line,270,y);
    x.fillStyle='#C9A063';x.font='30px serif';x.fillText('✦ ❄ ✦',270,660);return cv;}
  $('wc-share').onclick=async()=>{try{const b=await new Promise(r=>story().toBlob(r));const file=new File([b],'pozhelanie-gasteria.png',{type:'image/png'});
      if(navigator.canShare&&navigator.canShare({files:[file]})){await navigator.share({files:[file],text:wish});return;}}catch(e){}
    st.className='status';st.textContent='Сохраните открытку и отправьте её близким или выложите в сторис.';};
}

/* --- Advent city with partners: every day or order code lights a partner house, a lit house opens its gift --- */
function mountAdvCity(root){
  const H=BG.acity.houses,N=H.length;let lit=1,day=1,fresh=-1;const used=new Set();
  root.innerHTML=`<div class="ac-sky"><div class="stage-top"><span>Горит домов: <b id="ac-n"></b></span><b id="ac-d"></b></div>
    <div class="ac-grid" id="ac-grid"></div></div><p class="mic-hint" style="flex:none">${BG.acity.note}</p>`;
  const st=status(),bar=scanBar((c,again)=>{if(again||used.has(c)){st.className='status bad';st.textContent=`Код ${c} уже использован.`;return;}
    used.add(c);light(`Код ${c} принят!`);},'Сканировать код с заказа');
  const row=document.createElement('div');row.className='row';
  row.innerHTML=`<button class="btn alt" type="button" id="ac-next">Следующий день (для пробы)</button><button class="btn alt" type="button" id="ac-rs">Начать заново</button>`;
  root.append(bar,row,st,playerLine());
  function light(pre){if(lit>=N){st.className='status';st.textContent='Весь город уже сияет. Нажмите «Начать заново».';return;}
    fresh=lit;lit++;draw();const h=H[fresh];st.className='status ok';
    st.textContent=`${pre} Загорелся дом: ${h[1]}. Нажмите на него, чтобы открыть подарок.`;}
  function draw(){$('ac-n').textContent=`${lit} из ${N}`;$('ac-d').textContent=`${day} декабря`;
    $('ac-grid').innerHTML=H.map((h,i)=>{const on=i<lit;
      return `<button type="button" class="ac-h ${on?'lit':''} ${h[3]==='g'?'ac-g':''} ${i===fresh?'new':''}" data-i="${i}" aria-label="${on?h[1]:'Дом '+(i+1)+', пока без огней'}">
        <span class="ac-roof" aria-hidden="true"></span><span class="ac-e">${on?h[0]:'🏠'}</span><b>${on?h[1]:'Дом '+(i+1)}</b>${on?`<small>${h[3]==='g'?'Подарок Gasteria':'Подарок партнёра'}</small>`:''}</button>`;}).join('');}
  $('ac-grid').onclick=e=>{const b=e.target.closest('button');if(!b)return;const i=+b.dataset.i,h=H[i];
    if(i>=lit){st.className='status';st.textContent='Этот дом загорится позже: в свой день или по коду с заказа в Gasteria.';return;}
    modal({em:h[0],title:`${h[1]}: ${h[2]}`,text:h[3]==='g'?'Подарок от Gasteria: покажите экран на кассе.':'Подарок предоставляет партнёр: покажите экран у партнёра.',code:rcode(h[3]==='g'?'GAS':'PART')});};
  $('ac-next').onclick=()=>{day=day>=31?1:day+1;light(`Наступило ${day} декабря.`);};
  $('ac-rs').onclick=()=>{lit=1;day=1;fresh=-1;used.clear();draw();st.textContent='';};
  draw();
}
