
/* =========== Master Coffee: partner advent 20..31 Dec, coffee path, partner rating =========== */
const MC_DAYS=Array.from({length:12},(_,i)=>20+i);
const MC_GIFT='Подарок от Master Coffee';
function mcCal(today,opened){
  return MC_DAYS.map(d=>{const cls=opened.has(d)?'open':d===today?'today':d>today?'future':'past';
    return `<button type="button" class="mc-win ${cls} ${d===31?'big':''}" data-d="${d}" aria-label="${d} декабря">${d===31?'<i aria-hidden="true">🎁</i>':''}<b>${d}</b><small>${opened.has(d)?'✓ дек':'дек'}</small></button>`;}).join('');
}
function mcNext(label){const r=document.createElement('div');r.className='row';r.innerHTML=`<button class="btn" type="button">${label||'Следующий день (для пробы)'}</button>`;return r;}

/* --- mini-game: tap coffee beans, 15 s in the demo --- */
function mcBeanGame(box,onEnd){
  const GOAL=8,SEC=15;
  box.innerHTML=`<div class="mc-hud"><span>Зёрна: <b class="mc-sc">0</b> / ${GOAL}</span><span class="mc-t">⏱ ${SEC}</span></div><div class="mc-field" aria-label="Мини-игра: нажимайте на кофейные зёрна"></div><p class="mic-hint">Нажимайте на зёрна, пока они не исчезли.</p>`;
  const f=box.querySelector('.mc-field'),sc=box.querySelector('.mc-sc'),tm=box.querySelector('.mc-t');
  let n=0,over=false;const t0=performance.now();
  function spawn(){if(over)return;const now=performance.now();f.querySelectorAll('.mc-bean').forEach(b=>{if(now-b._t>1500)b.remove();});
    const b=document.createElement('button');b.type='button';b.className='mc-bean';b.setAttribute('aria-label','Кофейное зерно');b._t=now;
    b.style.left=(12+Math.random()*76)+'%';b.style.top=(16+Math.random()*68)+'%';b.style.transform=`rotate(${Math.round(Math.random()*80-40)}deg)`;f.appendChild(b);}
  f.onclick=e=>{const b=e.target.closest('.mc-bean');if(!b||over)return;b.remove();n++;sc.textContent=n;if(n>=GOAL)end();};
  const iv=setInterval(spawn,600);spawn();spawn();
  const tick=setInterval(()=>{const left=Math.max(0,SEC-Math.floor((performance.now()-t0)/1000));tm.textContent='⏱ '+left;if(left<=0)end();},200);
  function stop(){over=true;clearInterval(iv);clearInterval(tick);}
  function end(){if(over)return;stop();onEnd(n);}
  return stop;
}

/* --- 1. Coffee advent: one window a day, mini-game, gift --- */
function mountMcAdvent(root){
  let today=20,stopGame=null;const opened=new Set();
  root.innerHTML=`<div class="stage-c" style="padding-top:16px"><div class="adv-head"><b id="mca-date"></b><span class="mic-hint" style="flex:none">Открыто: <b id="mca-cnt"></b> из 12</span></div>
    <div class="mc-cal" id="mca-grid"></div><div class="mc-play" id="mca-play" hidden></div></div>`;
  const nx=mcNext(),st=status();root.append(nx,st,playerLine());
  function draw(){$('mca-date').textContent=`Сегодня ${today} декабря`;$('mca-cnt').textContent=opened.size;$('mca-grid').innerHTML=mcCal(today,opened);}
  function show(play){$('mca-grid').hidden=play;$('mca-play').hidden=!play;}
  $('mca-grid').onclick=e=>{const b=e.target.closest('button');if(!b)return;const d=+b.dataset.d;
    if(opened.has(d)){st.className='status';st.textContent='Это окошко уже открыто.';return;}
    if(d>today){st.className='status';st.textContent=`Это окошко откроется ${d} декабря.`;return;}
    if(d<today){st.className='status';st.textContent='Этот день прошёл. Можно ли открывать пропущенные окошки, решаете вы.';return;}
    st.className='status';st.textContent='';const p=$('mca-play');p.innerHTML=`<h3>Окошко ${d} декабря: соберите зёрна</h3><div></div>`;show(true);
    stopGame=mcBeanGame(p.lastElementChild,n=>{stopGame=null;show(false);opened.add(d);draw();
      st.className='status ok';st.textContent=`Окошко ${d} декабря открыто. Зёрен собрано: ${n}.`;
      modal(d===31?{em:'🎄',title:'31 декабря: главный подарок',text:`Зёрен собрано: ${n}. Главный подарок сезона от Master Coffee.`}
                   :{em:'🎁',title:`${d} декабря: ${MC_GIFT}`,text:`Зёрен собрано: ${n}. Что именно в окошке, решаете вы.`});});};
  nx.querySelector('button').onclick=()=>{if(stopGame){stopGame();stopGame=null;show(false);}today=today>=31?20:today+1;if(today===20)opened.clear();draw();st.textContent='';};
  draw();
  return ()=>{if(stopGame)stopGame();};
}

/* --- 2. Coffee path: 12 steps from farm to cup, a fact and a task each day --- */
const MC_STEPS=[
  {e:'🌍',t:'Родина кофе',f:'Родиной кофе считают Эфиопию. Оттуда кофе распространился по всему миру.',q:'Какую страну считают родиной кофе?',a:['Эфиопию','Бразилию']},
  {e:'🌳',t:'Кофейное дерево',f:'Кофе растёт на вечнозелёных деревьях и кустах в тропиках, в странах у экватора.',q:'Где растёт кофе?',a:['В тропиках','В тундре']},
  {e:'🍒',t:'Кофейная ягода',f:'Кофейное зерно это косточка ягоды. Ягоду называют кофейной вишней, обычно в ней два зерна.',q:'Чем на самом деле является кофейное зерно?',a:['Косточкой ягоды','Орехом']},
  {e:'🧺',t:'Сбор урожая',f:'Ягоды на одной ветке созревают в разное время, поэтому во многих хозяйствах спелые ягоды собирают вручную.',q:'Почему ягоды часто собирают вручную?',a:['Они созревают в разное время','Так их больше']},
  {e:'💧',t:'Обработка',f:'После сбора зерно отделяют от мякоти. Например, ягоду моют или сушат целиком на солнце.',q:'Что делают с ягодой после сбора?',a:['Отделяют зерно от мякоти','Сразу мелют']},
  {e:'☀️',t:'Зелёный кофе',f:'Зёрна сушат и очищают от оболочки. До обжарки они светлые, такой кофе называют зелёным.',q:'Как называют кофе до обжарки?',a:['Зелёный кофе','Чёрный кофе']},
  {e:'🌿',t:'Арабика и робуста',f:'Два самых известных вида кофе это арабика и робуста. В робусте обычно больше кофеина.',q:'В каком виде обычно больше кофеина?',a:['В робусте','В арабике']},
  {e:'🔥',t:'Обжарка',f:'При обжарке зерно темнеет, становится больше и раскрывает аромат.',q:'Что происходит с зерном при обжарке?',a:['Темнеет и раскрывает аромат','Становится зелёным']},
  {e:'⚙️',t:'Помол',f:'Помол подбирают под способ приготовления: для эспрессо мелкий, для френч-пресса крупный.',q:'Какой помол нужен для эспрессо?',a:['Мелкий','Крупный']},
  {e:'🚰',t:'Вода',f:'Чашка кофе почти целиком состоит из воды, поэтому от воды тоже зависит вкус.',q:'Из чего почти целиком состоит чашка кофе?',a:['Из воды','Из молока']},
  {e:'☕',t:'Эспрессо',f:'Эспрессо готовят, пропуская горячую воду под давлением через молотый кофе. Это основа капучино и латте.',q:'Как готовят эспрессо?',a:['Горячей водой под давлением','Холодной водой без давления']},
  {e:'🥛',t:'Чашка',f:'Капучино и латте это эспрессо с молоком. В латте молока больше, чем в капучино.',q:'В каком напитке больше молока?',a:['В латте','В капучино']},
];
function mountMcPath(root){
  let today=20;const done=new Set();
  const P=MC_STEPS.map((s,i)=>{const r=Math.floor(i/3),c=i%3,cx=r%2?2-c:c;return [58+cx*102,48+r*104];});
  const seg=i=>{const[a,b]=P[i],[c,d]=P[i+1];if(b===d)return `M${a} ${b}L${c} ${d}`;const k=a>160?a+56:a-56;return `M${a} ${b}C${k} ${b} ${k} ${d} ${c} ${d}`;};
  root.innerHTML=`<div class="stage-c" style="padding-top:44px"><div class="stage-top"><span>Зёрен: <b id="mcp-n"></b> из 12</span><b id="mcp-d"></b></div>
    <div class="mc-path"><svg viewBox="0 0 320 420" role="img" aria-label="Путь зерна: 12 шагов от фермы до чашки"><g id="mcp-seg"></g><g id="mcp-nodes"></g>
    <text x="58" y="18" text-anchor="middle" font-size="11" font-weight="800" fill="#6E5A4C">ФЕРМА</text><text x="58" y="414" text-anchor="middle" font-size="11" font-weight="800" fill="#6E5A4C">ЧАШКА</text></svg></div>
    <div id="mcp-card" class="mc-card"></div></div>`;
  const nx=mcNext(),st=status();root.append(nx,st,playerLine());
  const cur=()=>{for(let i=0;i<12;i++)if(!done.has(i))return 20+i<=today?i:-1;return -1;};
  function draw(){const c=cur();$('mcp-n').textContent=done.size;$('mcp-d').textContent=`Сегодня ${today} декабря`;
    $('mcp-seg').innerHTML=P.slice(0,-1).map((_,i)=>`<path d="${seg(i)}" fill="none" stroke="${done.has(i+1)?'#C8914A':'#D9C8B2'}" stroke-width="7" stroke-linecap="round" ${done.has(i+1)?'':'stroke-dasharray="2 12"'}/>`).join('');
    $('mcp-nodes').innerHTML=P.map(([x,y],i)=>{const s=MC_STEPS[i],ok=done.has(i),on=i===c,lock=!ok&&!on;
      return `<g class="mc-node" data-i="${i}" role="button" aria-label="Шаг ${i+1}, ${20+i} декабря">${on?`<circle class="mc-ring" cx="${x}" cy="${y}" r="26" fill="none" stroke="#C8914A" stroke-width="4"/>`:''}
        <circle cx="${x}" cy="${y}" r="25" fill="${ok?'#7A4A2C':on?'#FFF':'#F1E5D5'}" stroke="${ok||on?'#C8914A':'#D9C8B2'}" stroke-width="3"/>
        <text x="${x}" y="${y+8}" text-anchor="middle" font-size="22" ${lock?'opacity=".35"':''}>${s.e}</text>
        <text x="${x}" y="${y+42}" text-anchor="middle" font-size="10.5" font-weight="800" fill="${ok?'#7A4A2C':'#6E5A4C'}">${ok?'✓ ':''}${20+i} дек</text></g>`;}).join('');
    card(c);}
  function card(i){const el=$('mcp-card');
    if(done.size>=12){el.innerHTML=`<span class="tag">Путь пройден</span><h3>Все 12 зёрен собраны</h3><p>Финальный подарок от Master Coffee.</p>`;return;}
    if(i<0){el.innerHTML=`<span class="tag">Шаг дня выполнен</span><p>Следующий шаг откроется ${Math.min(31,today+1)} декабря. Нажмите «Следующий день».</p>`;return;}
    const s=MC_STEPS[i],ans=i%2?[s.a[1],s.a[0]]:s.a;
    el.innerHTML=`<span class="tag">Шаг ${i+1} · ${20+i} декабря</span><h3>${s.e} ${s.t}</h3><p>${s.f}</p><p class="q">Задание: ${s.q}</p>
      <div class="mc-ans">${ans.map(a=>`<button class="btn alt" type="button" data-a="${a===s.a[0]?1:0}">${a}</button>`).join('')}</div>`;}
  $('mcp-card').onclick=e=>{const b=e.target.closest('button[data-a]');if(!b)return;const i=cur();if(i<0)return;
    if(b.dataset.a!=='1'){st.className='status bad';st.textContent='Почти! Перечитайте факт выше и попробуйте ещё раз.';return;}
    done.add(i);draw();st.className='status ok';st.textContent=`Верно! Зерно ${done.size} из 12 в копилке.`;
    if(done.size>=12)setTimeout(()=>modal({em:'☕',title:'Путь зерна пройден!',text:'Все 12 зёрен собраны. Финальный подарок от Master Coffee.'}),500);};
  $('mcp-nodes').onclick=e=>{const g=e.target.closest('.mc-node');if(!g)return;const i=+g.dataset.i;
    if(done.has(i)){st.className='status';st.textContent=`Шаг ${i+1} «${MC_STEPS[i].t}» уже пройден.`;return;}
    if(20+i>today){st.className='status';st.textContent=`Шаг ${i+1} откроется ${20+i} декабря.`;return;}
    if(i!==cur()){st.className='status';st.textContent='Шаги проходятся по порядку.';return;}
    $('mcp-card').scrollIntoView({behavior:reduced?'auto':'smooth',block:'nearest'});};
  nx.querySelector('button').onclick=()=>{today=today>=31?20:today+1;if(today===20)done.clear();draw();st.textContent='';};
  draw();
}

/* --- 3. Advent + partner rating: windows and tasks give points, top 3 get the main gifts --- */
const MC_TASKS=['Ответьте на вопрос о кофе','Отметьте любимый напиток Master Coffee','Поделитесь календарём с коллегой','Пройдите мини-игру на 30 секунд'];
function mountMcRating(root){
  let today=20,taskDone=false;const opened=new Set();
  const base=[['Кофейня А',10],['Партнёр 1',10],['Кофейня Б',5],['Партнёр 2',5],['Кофейня В',0]];
  let L=[];const reset=()=>{L=base.map(([n,p])=>({n,p}));L.push({n:'Вы',p:0,me:true});};reset();
  root.innerHTML=`<div class="stage-c" style="padding-top:16px"><div class="adv-head"><b id="mcr-date"></b><span class="mic-hint" style="flex:none">Ваши очки: <b id="mcr-me"></b></span></div>
    <div class="mc-cal" id="mcr-grid"></div><div id="mcr-task"></div>
    <div class="mc-lb"><h3>Рейтинг партнёров</h3><div id="mcr-lb"></div><p class="mic-hint">В демо названия партнёров и очки для примера. Топ-3 на 31 декабря получают главные подарки от Master Coffee.</p></div></div>`;
  const nx=mcNext(),st=status();root.append(nx,st,playerLine());
  const me=()=>L.find(x=>x.me);
  function lb(flash){const S=[...L].sort((a,b)=>b.p-a.p||(a.me?-1:0)),max=Math.max(10,...S.map(x=>x.p));
    $('mcr-lb').innerHTML=S.map((x,i)=>`<div class="mc-row ${x.me?'me':''} ${i<3?'top3':''} ${x.me&&flash?'flash':''}"><span class="mc-rk">${['🥇','🥈','🥉'][i]||i+1}</span><b>${x.n}</b><em>${x.p}</em><div class="bt-bar"><i style="width:${Math.round(x.p/max*100)}%"></i></div></div>`).join('');
    if(flash)setTimeout(()=>{const r=$('mcr-lb').querySelector('.flash');r&&r.classList.remove('flash');},700);}
  function task(){const el=$('mcr-task');if(!opened.has(today)||taskDone){el.innerHTML='';return;}
    el.innerHTML=`<div class="mc-task"><span><b>Задание дня:</b> ${MC_TASKS[(today-20)%MC_TASKS.length]}</span><button class="btn hot" type="button" id="mcr-do">Выполнить (+5)</button></div>`;
    $('mcr-do').onclick=()=>{taskDone=true;me().p+=5;draw(true);st.className='status ok';st.textContent='Задание выполнено: +5 очков.';};}
  function draw(flash){$('mcr-date').textContent=`Сегодня ${today} декабря`;$('mcr-me').textContent=me().p;$('mcr-grid').innerHTML=mcCal(today,opened);task();lb(flash);}
  function finale(){const S=[...L].sort((a,b)=>b.p-a.p),place=S.indexOf(me())+1;
    modal({em:'🏆',title:'Итоги 31 декабря',text:`Топ-3: ${S.slice(0,3).map(x=>x.me?'вы':x.n).join(', ')}. ${place<=3?'Вы в топ-3 и получаете главный подарок от Master Coffee!':'Топ-3 получают главные подарки от Master Coffee.'}`});}
  $('mcr-grid').onclick=e=>{const b=e.target.closest('button');if(!b)return;const d=+b.dataset.d;
    if(opened.has(d)){st.className='status';st.textContent='Это окошко уже открыто.';return;}
    if(d>today){st.className='status';st.textContent=`Это окошко откроется ${d} декабря.`;return;}
    if(d<today){st.className='status';st.textContent='Этот день прошёл, очки за него уже не начислить.';return;}
    opened.add(d);me().p+=10;draw(true);st.className='status ok';st.textContent=`Окошко ${d} декабря открыто: +10 очков. Рейтинг обновлён.`;
    if(d===31)setTimeout(finale,600);};
  nx.querySelector('button').onclick=()=>{if(today>=31){today=20;opened.clear();reset();}else{today++;L.forEach(x=>{if(!x.me)x.p+=4+Math.floor(Math.random()*11);});}
    taskDone=false;draw(false);st.textContent='';};
  draw(false);
}
