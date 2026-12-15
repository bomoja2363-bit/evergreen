const $ = s => document.querySelector(s);
const $$ = s => [...document.querySelectorAll(s)];
let me = null, inventory = [], questState = null, socket = null, currentChannel = 'general';
let currentMusicTrack = null, selectedPlaylist = null, playlists = [], shopItems = [], ownedItems = [], staffCustomRoles = [];
let aiHistory = [], activeGameCleanup = null, currentShopFilter = 'all', currentStaffTab = 'users';

async function api(url, options = {}) {
  const headers = { ...(options.headers || {}) };
  if (options.body && typeof options.body !== 'string') { headers['Content-Type'] = 'application/json'; options.body = JSON.stringify(options.body); }
  const response = await fetch(url, { credentials: 'same-origin', ...options, headers });
  const data = response.status === 204 ? {} : await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
  return data;
}
function esc(value) { return String(value ?? '').replace(/[&<>"']/g, c => ({ '&':'&amp;', '<':'&lt;', '>':'&gt;', '"':'&quot;', "'":'&#39;' }[c])); }
function toast(message) { const el = $('#toast'); el.textContent = message; el.classList.add('show'); clearTimeout(toast.timer); toast.timer = setTimeout(() => el.classList.remove('show'), 2900); }
function requireUser() { if (!me) { openAuth('login'); toast('Sign in to use this Evergreen feature.'); return false; } return true; }
function showAuthMessage(message, bad = true) { $('#authMessage').textContent = message || ''; $('#authMessage').style.color = bad ? '#f0a0a0' : '#a4e0b0'; }
function openAuth(tab = 'login') { $('#authModal').classList.remove('hidden'); setAuthTab(tab); showAuthMessage(''); }
function closeAuth() { $('#authModal').classList.add('hidden'); }
function setAuthTab(tab) { $$('.auth-tabs button').forEach(b => b.classList.toggle('active', b.dataset.authTab === tab)); $('#loginForm').classList.toggle('hidden', tab !== 'login'); $('#registerForm').classList.toggle('hidden', tab !== 'register'); }
function roleLevel(role) { return ({ OWNER:100, ADMIN:80, MODERATOR:50, VIP:10, MEMBER:0 })[role] || 0; }
function formatDate(value) { try { return new Date(value).toLocaleString(); } catch { return ''; } }
function setUser(user) {
  me = user || null;
  if (!me) {
    $('#topCoins').textContent = '—'; $('#homeCoins').textContent = '—'; $('#homeStreak').textContent = '— days'; $('#homeFreezes').textContent = '— ready';
    $('#authButton').textContent = 'Sign in'; $('#sidebarUser').innerHTML = '<div class="avatar">E</div><div><b>Guest</b><small>Sign in to join in</small></div>';
    $('#staffNav').classList.add('hidden'); document.body.removeAttribute('data-bg'); document.body.classList.remove('cursor-spark','cursor-leaf'); return;
  }
  $('#topCoins').textContent = Number(me.coins).toLocaleString(); $('#homeCoins').textContent = Number(me.coins).toLocaleString(); $('#homeStreak').textContent = `${me.streak} days`; $('#homeFreezes').textContent = `${me.streakFreezes} ready`;
  $('#authButton').textContent = 'Sign out';
  const display = me.displayName || me.username;
  $('#sidebarUser').innerHTML = `<div class="avatar">${esc(display.slice(0,1).toUpperCase())}</div><div><b>${esc(display)}</b><small>${esc(me.role)}</small></div>`;
  $('#staffNav').classList.toggle('hidden', Number(me.staffLevel ?? roleLevel(me.role)) < 50);
  const cos = me.cosmetics || {};
  document.body.dataset.bg = cos.background || 'default';
  document.body.classList.toggle('cursor-spark', cos.cursor === 'spark');
  document.body.classList.toggle('cursor-leaf', cos.cursor === 'leaf');
  $('#homeStreak').textContent = `${me.streak} days`; $('#homeFreezes').textContent = `${me.streakFreezes} ready`;
}
function updateUser(user) { if (user) setUser(user); }
async function refreshMe() {
  if (!me) return;
  const data = await api('/api/me'); setUser(data.user); questState = data.quests; inventory = data.inventory || []; renderQuestPreview();
}
function go(page) {
  if (['music','cinema','ai','chat','quests','shop','profile','staff'].includes(page) && !requireUser()) return;
  $$('.page').forEach(p => p.classList.toggle('active', p.id === `page-${page}`));
  $$('.nav-link').forEach(b => b.classList.toggle('active', b.dataset.page === page));
  if (page === 'chat') connectChat();
  if (page === 'music') { loadPlaylists(); }
  if (page === 'quests') loadQuests();
  if (page === 'shop') loadShop();
  if (page === 'profile') renderProfile();
  if (page === 'staff') renderStaff();
  if (page === 'cinema') { if (!$('#filmGrid').children.length) searchCinema('feature films'); }
  if (page === 'games') renderGames();
  window.scrollTo({ top: 0, behavior: 'smooth' });
}
function renderQuestPreview() {
  if (!me || !questState) { $('#homeQuests').innerHTML = '<div class="preview-quest"><b>Sign in for daily quests</b><small>Earn coins by chatting and playing.</small></div>'; return; }
  const q = questState;
  $('#homeQuests').innerHTML = `<div class="preview-quest"><strong>✦ +20</strong><b>Community regular</b><small>Send 5 chat messages · ${Math.min(5,q.chat_count)}/5</small></div><div class="preview-quest"><strong>✦ +15</strong><b>Game time</b><small>Play one game · ${Math.min(1,q.game_count)}/1</small></div>`;
}
function announceLoginReward(reward) {
  if (!reward || !reward.reward) return;
  let message = `Daily check-in: +${reward.reward} coins!`;
  if (reward.freezeUsed) message += ' Your streak freeze was automatically used to protect your streak.';
  if (reward.streak && reward.streak % 7 === 0) message += ' Weekly streak bonus included!';
  toast(message);
}
async function afterAuth(result) {
  setUser(result.user); closeAuth(); showAuthMessage(''); announceLoginReward(result.loginReward); await refreshMe();
  if (socket) { socket.disconnect(); socket = null; }
  toast(`Welcome to Evergreen, ${result.user.displayName || result.user.username}! 💚`);
}
$('#authButton').onclick = async () => {
  if (!me) return openAuth('login');
  try { await api('/api/auth/logout', { method: 'POST' }); if (socket) socket.disconnect(); socket = null; setUser(null); go('home'); toast('Signed out safely.'); }
  catch (e) { toast(e.message); }
};
$('#topProfile').onclick = () => me ? go('profile') : openAuth('login');
$('#closeAuth').onclick = closeAuth;
$('#authModal').onclick = e => { if (e.target === $('#authModal')) closeAuth(); };
$$('.auth-tabs button').forEach(b => b.onclick = () => setAuthTab(b.dataset.authTab));
$('#loginForm').onsubmit = async e => {
  e.preventDefault(); const fd = new FormData(e.currentTarget);
  try { showAuthMessage('Signing you in…', false); const result = await api('/api/auth/login', { method:'POST', body:{ identity:fd.get('identity'), password:fd.get('password') } }); await afterAuth(result); }
  catch (err) { showAuthMessage(err.message); }
};
$('#registerForm').onsubmit = async e => {
  e.preventDefault(); const fd = new FormData(e.currentTarget);
  try { showAuthMessage('Creating your account…', false); const result = await api('/api/auth/register', { method:'POST', body:{ username:fd.get('username'), email:fd.get('email'), password:fd.get('password') } }); await afterAuth(result); }
  catch (err) { showAuthMessage(err.message); }
};
$$('[data-page]').forEach(b => b.addEventListener('click', () => go(b.dataset.page)));
$$('[data-go]').forEach(b => b.addEventListener('click', () => go(b.dataset.go)));

// ---------------------------- ARCADE ---------------------------------------
const GAMES = [
  {id:'snake',name:'Snake',emoji:'🐍',category:'Arcade',desc:'Guide the snake, eat the fruit and don’t hit your tail.'},
  {id:'2048',name:'2048',emoji:'🔢',category:'Puzzle',desc:'Slide matching number tiles together to reach 2048.'},
  {id:'ttt',name:'Tic-Tac-Toe',emoji:'⭕',category:'Strategy',desc:'A timeless 3×3 battle against the computer.'},
  {id:'memory',name:'Memory Match',emoji:'🧠',category:'Puzzle',desc:'Flip cards and find all the matching pairs.'},
  {id:'mines',name:'Minesweeper',emoji:'💣',category:'Puzzle',desc:'Clear the board, follow the numbers and avoid hidden mines.'},
  {id:'pong',name:'Pong',emoji:'🏓',category:'Arcade',desc:'A retro paddle duel. First to five points wins.'},
  {id:'breakout',name:'Breakout',emoji:'🧱',category:'Arcade',desc:'Bounce the ball and break every brick on the board.'},
  {id:'blockstack',name:'Block Stack',emoji:'🟩',category:'Puzzle',desc:'Rotate and stack falling blocks to clear complete rows.'},
  {id:'wordguess',name:'Word Guess',emoji:'🔤',category:'Puzzle',desc:'Find the hidden five-letter word in six tries.'},
  {id:'whack',name:'Whack-a-Mole',emoji:'🐹',category:'Arcade',desc:'Tap the popping moles before they disappear.'}
];
function renderGames() {
  const q = ($('#gameSearch').value || '').toLowerCase(); const filter = $('#gameFilters .active')?.dataset.filter || 'All';
  $('#gamesGrid').innerHTML = GAMES.filter(g => (filter === 'All' || g.category === filter) && (g.name+' '+g.desc).toLowerCase().includes(q)).map(g => `<button class="game-card" data-play-game="${g.id}"><span class="game-emoji">${g.emoji}</span><b>${esc(g.name)}</b><small>${esc(g.desc)}</small><span class="game-tag">${g.category} · PLAY ↗</span></button>`).join('');
  $$('[data-play-game]').forEach(b => b.onclick = () => launchGame(b.dataset.playGame));
}
$('#gameSearch').oninput = renderGames;
$$('#gameFilters .pill').forEach(b => b.onclick = () => { $$('#gameFilters .pill').forEach(x => x.classList.remove('active')); b.classList.add('active'); renderGames(); });
$('#closeGame').onclick = closeGame;
$('#gameModal').onclick = e => { if (e.target === $('#gameModal')) closeGame(); };
function closeGame() { if (activeGameCleanup) activeGameCleanup(); activeGameCleanup = null; $('#gameModal').classList.add('hidden'); }
async function gameQuest() { try { const result = await api('/api/quests/game-complete', { method:'POST', body:{} }); questState = result.quests; updateUser(result.user); renderQuestPreview(); if (result.earned) toast(`Daily game quest complete: +${result.earned} coins!`); } catch (e) { toast(e.message); } }
function launchGame(id) {
  const game = GAMES.find(g => g.id === id); if (!game) return;
  $('#gameModalTitle').textContent = `${game.emoji} ${game.name}`; $('#gameMount').innerHTML = ''; $('#gameModal').classList.remove('hidden');
  if (activeGameCleanup) activeGameCleanup(); activeGameCleanup = null;
  const mount = $('#gameMount');
  // The daily quest is to play a game, not necessarily win it. Count one game when it starts.
  if (me) gameQuest();
  const finishOnce = () => {};
  if (id === '2048') activeGameCleanup = game2048(mount, finishOnce);
  if (id === 'snake') activeGameCleanup = gameSnake(mount, finishOnce);
  if (id === 'ttt') activeGameCleanup = gameTicTacToe(mount, finishOnce);
  if (id === 'memory') activeGameCleanup = gameMemory(mount, finishOnce);
  if (id === 'mines') activeGameCleanup = gameMines(mount, finishOnce);
  if (id === 'pong') activeGameCleanup = gamePong(mount, finishOnce);
  if (id === 'breakout') activeGameCleanup = gameBreakout(mount, finishOnce);
  if (id === 'blockstack') activeGameCleanup = gameBlockStack(mount, finishOnce);
  if (id === 'wordguess') activeGameCleanup = gameWordGuess(mount, finishOnce);
  if (id === 'whack') activeGameCleanup = gameWhack(mount, finishOnce);
}
function game2048(mount, finish) {
  let board = Array(16).fill(0), score = 0, done = false;
  mount.innerHTML = `<p class="game-help">Use arrow keys or the controls. Merge matching tiles to reach 2048.</p><div class="game-status" id="g2048status">Score: 0</div><div class="game-board" id="g2048board" style="grid-template-columns:repeat(4,68px)"></div><div class="game-controls">${['↑','←','↓','→'].map((x,i)=>`<button data-move="${i}">${x}</button>`).join('')}<button data-reset>New game</button></div>`;
  const boardEl = $('#g2048board', mount); const status = $('#g2048status', mount);
  const spawn = () => { const empty = board.map((v,i)=>v===0?i:-1).filter(i=>i>=0); if (empty.length) board[empty[Math.floor(Math.random()*empty.length)]] = Math.random()<.9?2:4; };
  function draw() { boardEl.innerHTML = board.map(v=>`<div class="tile2048" data-v="${v}">${v||''}</div>`).join(''); status.textContent = `Score: ${score}`; }
  function reset() { board.fill(0); score=0; done=false; spawn(); spawn(); draw(); }
  function move(dir) {
    const before = board.join(',');
    for(let line=0;line<4;line++) {
      let ids=Array.from({length:4},(_,i)=>dir===1?line*4+i:dir===3?line*4+3-i:dir===0?i*4+line:(3-i)*4+line);
      let vals=ids.map(i=>board[i]).filter(Boolean), out=[];
      for(let j=0;j<vals.length;j++){ if(vals[j]===vals[j+1]){out.push(vals[j]*2);score+=vals[j]*2;j++;}else out.push(vals[j]); }
      while(out.length<4)out.push(0); ids.forEach((v,i)=>board[v]=out[i]);
    }
    if(before!==board.join(',')){spawn();draw();if(board.includes(2048)&&!done){done=true;status.textContent=`You reached 2048! Score: ${score}`;finish();}}
  }
  const key = e => { const dir={ArrowUp:0,ArrowLeft:1,ArrowDown:2,ArrowRight:3}[e.key]; if(dir!==undefined && !$('#gameModal').classList.contains('hidden')){e.preventDefault();move(dir);} };
  window.addEventListener('keydown',key); $$('[data-move]',mount).forEach(b=>b.onclick=()=>move(+b.dataset.move)); $('[data-reset]',mount).onclick=reset; reset(); return ()=>window.removeEventListener('keydown',key);
}
function gameSnake(mount, finish) {
  mount.innerHTML='<p class="game-help">Use the arrow keys to steer. Eat the glowing fruit. Press Restart for a new run.</p><canvas class="canvas-game" id="snakeCanvas" width="480" height="320"></canvas><div class="game-status" id="snakeStatus">Score: 0</div><div class="game-controls"><button data-snake="up">↑</button><button data-snake="left">←</button><button data-snake="down">↓</button><button data-snake="right">→</button><button data-snake="restart">Restart</button></div>';
  const canvas=$('#snakeCanvas',mount),ctx=canvas.getContext('2d'),status=$('#snakeStatus',mount),size=16,cols=30,rows=20; let snake,dir,next,food,score,timer,over=false;
  const placeFood=()=>{let p;do{p={x:Math.floor(Math.random()*cols),y:Math.floor(Math.random()*rows)}}while(snake.some(s=>s.x===p.x&&s.y===p.y));return p;};
  function reset(){snake=[{x:9,y:10},{x:8,y:10},{x:7,y:10}];dir={x:1,y:0};next=dir;food=placeFood();score=0;over=false;status.textContent='Score: 0';draw();clearInterval(timer);timer=setInterval(tick,105);}
  function draw(){ctx.fillStyle='#07120b';ctx.fillRect(0,0,480,320);ctx.fillStyle='#ff9b8e';ctx.beginPath();ctx.arc(food.x*size+8,food.y*size+8,6,0,Math.PI*2);ctx.fill();snake.forEach((s,i)=>{ctx.fillStyle=i?'#39794b':'#a8e4b4';ctx.fillRect(s.x*size+1,s.y*size+1,size-2,size-2);});}
  function tick(){if(over)return;dir=next;const head={x:snake[0].x+dir.x,y:snake[0].y+dir.y};if(head.x<0||head.y<0||head.x>=cols||head.y>=rows||snake.some(s=>s.x===head.x&&s.y===head.y)){over=true;clearInterval(timer);status.textContent=`Game over · Score ${score}. Restart to play again.`;if(score>0)finish();return;}snake.unshift(head);if(head.x===food.x&&head.y===food.y){score++;food=placeFood();status.textContent=`Score: ${score}`;}else snake.pop();draw();}
  const setDir=d=>{const map={up:{x:0,y:-1},down:{x:0,y:1},left:{x:-1,y:0},right:{x:1,y:0}};const n=map[d];if(d==='restart')return reset();if(n&&!(n.x===-dir.x&&n.y===-dir.y))next=n;};
  const key=e=>{const d={ArrowUp:'up',ArrowDown:'down',ArrowLeft:'left',ArrowRight:'right'}[e.key];if(d&&!$('#gameModal').classList.contains('hidden')){e.preventDefault();setDir(d);}};
  window.addEventListener('keydown',key);$$('[data-snake]',mount).forEach(b=>b.onclick=()=>setDir(b.dataset.snake));reset();return()=>{clearInterval(timer);window.removeEventListener('keydown',key);};
}
function gameTicTacToe(mount, finish) {
  let cells=Array(9).fill(''),ended=false;mount.innerHTML='<p class="game-help">You are X. The computer is O.</p><div class="game-status" id="tttStatus">Your move.</div><div class="ttt-board" id="tttBoard"></div><div class="game-controls"><button class="game-action" id="tttReset">New match</button></div>';
  const wins=[[0,1,2],[3,4,5],[6,7,8],[0,3,6],[1,4,7],[2,5,8],[0,4,8],[2,4,6]],el=$('#tttBoard',mount),st=$('#tttStatus',mount);
  function winner(){for(const w of wins){if(cells[w[0]]&&cells[w[0]]===cells[w[1]]&&cells[w[1]]===cells[w[2]])return cells[w[0]];}return cells.every(Boolean)?'draw':null;}
  function draw(){el.innerHTML=cells.map((c,i)=>`<button class="ttt-tile" data-ttt="${i}">${c}</button>`).join('');$$('[data-ttt]',el).forEach(b=>b.onclick=()=>play(+b.dataset.ttt));}
  function check(){const w=winner();if(w){ended=true;st.textContent=w==='X'?'You win!':w==='O'?'Computer wins.':'It is a draw.';finish();return true;}return false;}
  function play(i){if(ended||cells[i])return;cells[i]='X';draw();if(check())return;let available=cells.map((v,j)=>v?null:j).filter(v=>v!==null);if(!available.length)return;let chosen=available.find(j=>wouldWin(j,'O'))??available.find(j=>wouldWin(j,'X'))??available[Math.floor(Math.random()*available.length)];cells[chosen]='O';draw();check();}
  function wouldWin(i,s){cells[i]=s;const ok=winner()===s;cells[i]='';return ok;}
  function reset(){cells=Array(9).fill('');ended=false;st.textContent='Your move.';draw();}$('#tttReset',mount).onclick=reset;reset();return()=>{};
}
function gameMemory(mount, finish) {
  const icons=['🍀','🌙','🎮','🎧','⭐','🍄','🪴','🦋'];let deck=[...icons,...icons].sort(()=>Math.random()-.5),open=[],matched=new Set(),moves=0,locked=false;
  mount.innerHTML='<p class="game-help">Find all eight matching pairs.</p><div class="game-status" id="memoryStatus">Moves: 0</div><div class="memory-board" id="memoryBoard"></div><div class="game-controls"><button id="memoryReset">Shuffle cards</button></div>';
  const el=$('#memoryBoard',mount),st=$('#memoryStatus',mount);function draw(){el.innerHTML=deck.map((x,i)=>`<button class="memory-tile" data-memory="${i}">${matched.has(i)||open.includes(i)?x:'?'}</button>`).join('');$$('[data-memory]',el).forEach(b=>b.onclick=()=>flip(+b.dataset.memory));}
  function flip(i){if(locked||matched.has(i)||open.includes(i))return;open.push(i);draw();if(open.length===2){moves++;st.textContent=`Moves: ${moves}`;if(deck[open[0]]===deck[open[1]]){open.forEach(v=>matched.add(v));open=[];draw();if(matched.size===deck.length) {st.textContent=`You matched them all in ${moves} moves!`;finish();}}else{locked=true;setTimeout(()=>{open=[];locked=false;draw();},650);}}}
  function reset(){deck=[...icons,...icons].sort(()=>Math.random()-.5);open=[];matched=new Set();moves=0;locked=false;st.textContent='Moves: 0';draw();}$('#memoryReset',mount).onclick=reset;reset();return()=>{};
}
function gameMines(mount, finish) {
  const n=8,total=10;let mines=new Set(),revealed=new Set(),flags=new Set(),ended=false;
  mount.innerHTML='<p class="game-help">Reveal every safe square. Right-click (or tap Flag) to mark a mine.</p><div class="game-status" id="mineStatus">10 mines · 0 flags</div><div class="mine-board" id="mineBoard"></div><div class="game-controls"><button id="mineMode">Switch to flag mode</button><button id="mineReset">New board</button></div>';
  const el=$('#mineBoard',mount),st=$('#mineStatus',mount),mode=$('#mineMode',mount);let flagMode=false;
  function adjacent(i){let x=i%n,y=Math.floor(i/n),c=0;for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){let xx=x+dx,yy=y+dy;if(xx>=0&&xx<n&&yy>=0&&yy<n&&mines.has(yy*n+xx))c++;}return c;}
  function draw(){el.innerHTML=Array.from({length:n*n},(_,i)=>{let show=revealed.has(i);return `<button class="mine-tile" data-mine="${i}" ${show?'disabled':''}>${show?(mines.has(i)?'💣':(adjacent(i)||'')):(flags.has(i)?'⚑':'')}</button>`}).join('');$$('[data-mine]',el).forEach(b=>{b.onclick=()=>click(+b.dataset.mine);b.oncontextmenu=e=>{e.preventDefault();toggleFlag(+b.dataset.mine);};});st.textContent=`${total} mines · ${flags.size} flags`;}
  function toggleFlag(i){if(ended||revealed.has(i))return;flags.has(i)?flags.delete(i):flags.add(i);draw();}
  function reveal(i){if(revealed.has(i)||flags.has(i))return;revealed.add(i);if(mines.has(i)){ended=true;st.textContent='Boom! You hit a mine. Start a new board.';finish();return;}if(adjacent(i)===0){let x=i%n,y=Math.floor(i/n);for(let dy=-1;dy<=1;dy++)for(let dx=-1;dx<=1;dx++){let xx=x+dx,yy=y+dy,j=yy*n+xx;if(xx>=0&&xx<n&&yy>=0&&yy<n&&!revealed.has(j))reveal(j);}}if(revealed.size===n*n-total){ended=true;st.textContent='Board cleared. Nice work!';finish();}}
  function click(i){if(ended)return;if(flagMode)toggleFlag(i);else{reveal(i);draw();}}
  function reset(){mines=new Set();while(mines.size<total)mines.add(Math.floor(Math.random()*n*n));revealed=new Set();flags=new Set();ended=false;draw();}mode.onclick=()=>{flagMode=!flagMode;mode.textContent=flagMode?'Switch to reveal mode':'Switch to flag mode';};$('#mineReset',mount).onclick=reset;reset();return()=>{};
}
function gamePong(mount, finish) {
  mount.innerHTML='<p class="game-help">Move your paddle with W/S or ↑/↓. First to five points wins.</p><canvas class="canvas-game" id="pongCanvas" width="520" height="330"></canvas><div class="game-status" id="pongStatus">You 0 — 0 CPU</div><div class="game-controls"><button data-pong="up">↑</button><button data-pong="down">↓</button><button data-pong="reset">Restart</button></div>';
  const c=$('#pongCanvas',mount),ctx=c.getContext('2d'),st=$('#pongStatus',mount);let py=130,cy=130,bx=260,by=165,vx=4,vy=2,ps=0,cs=0,over=false,frame,keys={};
  function resetBall(dir=1){bx=260;by=165;vx=4*dir;vy=(Math.random()*3-1.5)||2;}
  function draw(){ctx.fillStyle='#07120b';ctx.fillRect(0,0,520,330);ctx.strokeStyle='#294a32';ctx.setLineDash([6,8]);ctx.beginPath();ctx.moveTo(260,0);ctx.lineTo(260,330);ctx.stroke();ctx.setLineDash([]);ctx.fillStyle='#b9ebc2';ctx.fillRect(18,py,10,70);ctx.fillRect(492,cy,10,70);ctx.beginPath();ctx.arc(bx,by,7,0,7);ctx.fill();ctx.font='22px Manrope';ctx.textAlign='center';ctx.fillText(ps,220,30);ctx.fillText(cs,300,30);}
  function tick(){if(over)return;if(keys.up)py=Math.max(0,py-6);if(keys.down)py=Math.min(260,py+6);cy+=((by-35)-cy)*.075;bx+=vx;by+=vy;if(by<7||by>323)vy*=-1;if(vx<0&&bx<30&&by>py&&by<py+70){vx=Math.abs(vx)*1.05;vy+=(by-(py+35))*.06;}if(vx>0&&bx>490&&by>cy&&by<cy+70){vx=-Math.abs(vx)*1.05;vy+=(by-(cy+35))*.06;}if(bx<0){cs++;resetBall(1);}if(bx>520){ps++;resetBall(-1);}if(ps>=5||cs>=5){over=true;st.textContent=ps>cs?'You won the match!':'CPU won this match.';finish();}else st.textContent=`You ${ps} — ${cs} CPU`;draw();frame=requestAnimationFrame(tick);}
  const key=e=>{if(e.key==='ArrowUp'||e.key.toLowerCase()==='w'){keys.up=e.type==='keydown';e.preventDefault();}if(e.key==='ArrowDown'||e.key.toLowerCase()==='s'){keys.down=e.type==='keydown';e.preventDefault();}};window.addEventListener('keydown',key);window.addEventListener('keyup',key);$$('[data-pong]',mount).forEach(b=>{b.onpointerdown=()=>{if(b.dataset.pong==='up')keys.up=true;if(b.dataset.pong==='down')keys.down=true;};b.onpointerup=b.onpointerleave=()=>{keys.up=false;keys.down=false;};b.onclick=b.dataset.pong==='reset'?()=>{ps=cs=0;py=cy=130;over=false;cancelAnimationFrame(frame);resetBall();frame=requestAnimationFrame(tick);}:b.onclick;});draw();frame=requestAnimationFrame(tick);return()=>{cancelAnimationFrame(frame);window.removeEventListener('keydown',key);window.removeEventListener('keyup',key);};
}
function gameBreakout(mount, finish) {
  mount.innerHTML='<p class="game-help">Move your paddle with ← / → or the buttons. Break every brick.</p><canvas class="canvas-game" id="breakCanvas" width="520" height="360"></canvas><div class="game-status" id="breakStatus">Bricks remaining: 30</div><div class="game-controls"><button data-break="left">←</button><button data-break="right">→</button><button data-break="reset">Restart</button></div>';
  const c=$('#breakCanvas',mount),ctx=c.getContext('2d'),st=$('#breakStatus',mount);let x=260,y=310,dx=3,dy=-3,paddle=225,bricks=[],alive=true,keys={},frame;
  function reset(){x=260;y=300;dx=3;dy=-3;paddle=225;alive=true;bricks=Array.from({length:30},(_,i)=>({x:12+(i%10)*50,y:35+Math.floor(i/10)*24,alive:true}));st.textContent='Bricks remaining: 30';}
  function draw(){ctx.fillStyle='#07120b';ctx.fillRect(0,0,520,360);bricks.forEach(b=>{if(!b.alive)return;ctx.fillStyle=['#80c98e','#559d69','#3b754e'][Math.floor((b.y-35)/24)];ctx.fillRect(b.x,b.y,44,16);});ctx.fillStyle='#c5edcb';ctx.fillRect(paddle,330,72,9);ctx.beginPath();ctx.arc(x,y,7,0,7);ctx.fill();}
  function tick(){if(!alive)return;if(keys.left)paddle=Math.max(0,paddle-7);if(keys.right)paddle=Math.min(448,paddle+7);x+=dx;y+=dy;if(x<7||x>513)dx*=-1;if(y<7)dy*=-1;if(y>322&&y<340&&x>paddle-6&&x<paddle+78){dy=-Math.abs(dy);dx+=(x-(paddle+36))*.04;}if(y>360){alive=false;st.textContent='Ball lost. Restart to try again.';draw();return;}for(const b of bricks){if(b.alive&&x>b.x&&x<b.x+44&&y>b.y&&y<b.y+16){b.alive=false;dy*=-1;break;}}const left=bricks.filter(b=>b.alive).length;st.textContent=`Bricks remaining: ${left}`;if(!left){alive=false;st.textContent='All bricks cleared!';finish();}draw();frame=requestAnimationFrame(tick);}
  const key=e=>{let k=e.key.toLowerCase();if(k==='arrowleft'||k==='a'){keys.left=e.type==='keydown';e.preventDefault();}if(k==='arrowright'||k==='d'){keys.right=e.type==='keydown';e.preventDefault();}};window.addEventListener('keydown',key);window.addEventListener('keyup',key);$$('[data-break]',mount).forEach(b=>{b.onpointerdown=()=>{if(b.dataset.break==='left')keys.left=true;if(b.dataset.break==='right')keys.right=true;};b.onpointerup=b.onpointerleave=()=>{keys.left=keys.right=false;};if(b.dataset.break==='reset')b.onclick=()=>{cancelAnimationFrame(frame);reset();frame=requestAnimationFrame(tick);};});reset();frame=requestAnimationFrame(tick);return()=>{cancelAnimationFrame(frame);window.removeEventListener('keydown',key);window.removeEventListener('keyup',key);};
}


function gameBlockStack(mount, finish) {
  mount.innerHTML='<p class="game-help">Use ← / → to move, ↓ to drop, ↑ to rotate and Space to hard drop.</p><canvas class="canvas-game" id="blocksCanvas" width="260" height="420"></canvas><div class="game-status" id="blocksStatus">Lines: 0 · Score: 0</div><div class="game-controls"><button data-block="left">←</button><button data-block="rotate">↻</button><button data-block="right">→</button><button data-block="down">↓</button><button data-block="drop">Drop</button><button data-block="reset">Restart</button></div>';
  const canvas=$('#blocksCanvas',mount),ctx=canvas.getContext('2d'),st=$('#blocksStatus',mount),W=10,H=20,S=21;
  const shapes=[[[1,1,1,1]],[[1,0,0],[1,1,1]],[[0,0,1],[1,1,1]],[[1,1],[1,1]],[[0,1,1],[1,1,0]],[[0,1,0],[1,1,1]],[[1,1,0],[0,1,1]]];
  let grid,piece,px,py,score=0,lines=0,over=false,timer;
  function newPiece(){piece=shapes[Math.floor(Math.random()*shapes.length)].map(r=>r.slice());px=Math.floor((W-piece[0].length)/2);py=0;if(collide(0,0,piece)){over=true;clearInterval(timer);st.textContent=`Stack topped out · Score ${score}. Restart to play.`;}}
  function collide(dx,dy,shape){for(let y=0;y<shape.length;y++)for(let x=0;x<shape[y].length;x++)if(shape[y][x]){let gx=px+x+dx,gy=py+y+dy;if(gx<0||gx>=W||gy>=H||(gy>=0&&grid[gy][gx]))return true;}return false;}
  function rotate(){let r=piece[0].map((_,i)=>piece.map(row=>row[i]).reverse());if(!collide(0,0,r))piece=r;draw();}
  function lock(){piece.forEach((row,y)=>row.forEach((v,x)=>{if(v&&py+y>=0)grid[py+y][px+x]=1;}));let cleared=0;for(let y=H-1;y>=0;y--){if(grid[y].every(Boolean)){grid.splice(y,1);grid.unshift(Array(W).fill(0));cleared++;y++;}}if(cleared){lines+=cleared;score+=[0,100,300,500,800][cleared]||100;st.textContent=`Lines: ${lines} · Score: ${score}`;}newPiece();draw();}
  function step(){if(over)return;if(!collide(0,1,piece))py++;else lock();draw();}
  function draw(){ctx.fillStyle='#07120b';ctx.fillRect(0,0,canvas.width,canvas.height);for(let y=0;y<H;y++)for(let x=0;x<W;x++)if(grid[y][x]){ctx.fillStyle='#73c487';ctx.fillRect(x*S+1,y*S+1,S-2,S-2);}if(piece)piece.forEach((row,y)=>row.forEach((v,x)=>{if(v){ctx.fillStyle='#c1eec8';ctx.fillRect((px+x)*S+1,(py+y)*S+1,S-2,S-2);}}));}
  function reset(){grid=Array.from({length:H},()=>Array(W).fill(0));score=0;lines=0;over=false;st.textContent='Lines: 0 · Score: 0';newPiece();draw();clearInterval(timer);timer=setInterval(step,560);}
  function act(a){if(over){if(a==='reset')reset();return;}if(a==='left'&&!collide(-1,0,piece))px--;if(a==='right'&&!collide(1,0,piece))px++;if(a==='down')step();if(a==='rotate')rotate();if(a==='drop'){while(!collide(0,1,piece))py++;lock();}draw();}
  const key=e=>{if($('#gameModal').classList.contains('hidden'))return;const k={ArrowLeft:'left',ArrowRight:'right',ArrowDown:'down',ArrowUp:'rotate',' ':'drop'}[e.key];if(k){e.preventDefault();act(k);}};window.addEventListener('keydown',key);$$('[data-block]',mount).forEach(b=>b.onclick=()=>act(b.dataset.block));reset();return()=>{clearInterval(timer);window.removeEventListener('keydown',key);};
}
function gameWordGuess(mount, finish) {
  const words=['APPLE','BRAVE','CLOUD','DREAM','EARTH','FLAME','GHOST','GREEN','HEART','JUICE','KNIFE','LEMON','MAGIC','NIGHT','OCEAN','PLANT','QUEEN','ROBOT','SMILE','TRAIN','WATER','ZEBRA'];
  let answer=words[Math.floor(Math.random()*words.length)],guesses=[],done=false;
  mount.innerHTML='<p class="game-help">Guess the secret five-letter word in six tries. Green = right place, gold = in the word.</p><div class="game-status" id="wordStatus">6 guesses remaining</div><div id="wordGrid" class="game-board" style="grid-template-columns:repeat(5,48px)"></div><form id="wordForm" class="game-controls"><input id="wordInput" maxlength="5" minlength="5" required placeholder="5-letter word" style="width:160px;background:#0b1710;color:#fff;border:1px solid #416047;border-radius:8px;padding:10px;text-transform:uppercase"><button class="game-action">Guess</button></form><div class="game-controls"><button class="game-action" id="wordReset">New word</button></div>';
  const grid=$('#wordGrid',mount),status=$('#wordStatus',mount);
  function draw(){grid.innerHTML=Array.from({length:6},(_,r)=>Array.from({length:5},(_,c)=>{const g=guesses[r];if(!g)return `<div class="tile2048" style="width:48px;height:48px;font-size:16px"> </div>`;const letter=g[c],correct=letter===answer[c],present=!correct&&answer.includes(letter);return `<div class="tile2048" style="width:48px;height:48px;font-size:16px;background:${correct?'#367e4b':present?'#89703a':'#27342b'}">${letter}</div>`;}).join('')).join('');}
  function reset(){answer=words[Math.floor(Math.random()*words.length)];guesses=[];done=false;status.textContent='6 guesses remaining';$('#wordInput').disabled=false;draw();}
  $('#wordForm').onsubmit=e=>{e.preventDefault();if(done)return;const val=$('#wordInput').value.trim().toUpperCase();if(!/^[A-Z]{5}$/.test(val))return;guesses.push(val);$('#wordInput').value='';draw();if(val===answer){done=true;status.textContent=`You got it in ${guesses.length}!`;$('#wordInput').disabled=true;finish();}else if(guesses.length===6){done=true;status.textContent=`The word was ${answer}. Try another!`;$('#wordInput').disabled=true;}else status.textContent=`${6-guesses.length} guesses remaining`;};$('#wordReset').onclick=reset;reset();return()=>{};
}
function gameWhack(mount, finish) {
  let score=0,time=20,active=-1,ended=false,turnTimer,timeTimer;
  mount.innerHTML='<p class="game-help">Tap the mole whenever it appears. You have 20 seconds.</p><div class="game-status" id="whackStatus">Score: 0 · Time: 20s</div><div id="whackGrid" class="memory-board" style="grid-template-columns:repeat(3,82px)"></div><div class="game-controls"><button id="whackStart">Start / Restart</button></div>';
  const grid=$('#whackGrid',mount),status=$('#whackStatus',mount);
  function draw(){grid.innerHTML=Array.from({length:9},(_,i)=>`<button class="memory-tile" style="width:82px;height:82px;font-size:27px" data-hole="${i}">${i===active?'🐹':'🟫'}</button>`).join('');$$('[data-hole]',grid).forEach(b=>b.onclick=()=>{if(!ended&&Number(b.dataset.hole)===active){score++;status.textContent=`Score: ${score} · Time: ${time}s`;active=-1;draw();}});}
  function start(){clearInterval(turnTimer);clearInterval(timeTimer);score=0;time=20;ended=false;active=-1;draw();status.textContent='Score: 0 · Time: 20s';turnTimer=setInterval(()=>{active=Math.floor(Math.random()*9);draw();},650);timeTimer=setInterval(()=>{time--;status.textContent=`Score: ${score} · Time: ${time}s`;if(time<=0){ended=true;active=-1;clearInterval(turnTimer);clearInterval(timeTimer);draw();status.textContent=`Time! Your score: ${score}`;finish();}},1000);}
  $('#whackStart').onclick=start;start();return()=>{clearInterval(turnTimer);clearInterval(timeTimer);};
}

// ---------------------------- MUSIC ----------------------------------------
async function searchMusic(q) {
  if (!requireUser()) return;
  $('#musicStatus').textContent = 'Searching music…'; $('#musicResults').innerHTML = '';
  try {
    const data = await api(`/api/music/search?q=${encodeURIComponent(q)}`);
    $('#musicStatus').textContent = data.items.length ? `${data.items.length} results · Some videos may restrict embedding.` : 'No tracks found.';
    $('#musicResults').innerHTML = data.items.map((t,i) => `<div class="music-result"><img src="${esc(t.thumbnail)}" alt=""><div><b>${esc(t.title)}</b><small>${esc(t.artist)}</small></div><button class="add-track" data-play-track="${i}">▶ Play</button><button class="add-track" data-add-track="${i}">＋</button></div>`).join('');
    $$('[data-play-track]').forEach(b => b.onclick = () => playMusic(data.items[+b.dataset.playTrack]));
    $$('[data-add-track]').forEach(b => b.onclick = () => addTrackToPlaylist(data.items[+b.dataset.addTrack]));
    window.lastMusicResults = data.items;
  } catch (e) { $('#musicStatus').textContent = e.message; }
}
$('#musicSearchForm').onsubmit = e => { e.preventDefault(); const q=$('#musicSearch').value.trim(); if(q)searchMusic(q); };
function playMusic(track) {
  if (!track?.videoId) return;
  currentMusicTrack = track;
  $('#musicPlayerWrap').classList.remove('hidden');
  $('#musicPlayer').innerHTML = `<iframe src="https://www.youtube-nocookie.com/embed/${encodeURIComponent(track.videoId)}?autoplay=1&rel=0" title="${esc(track.title)}" allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share" referrerpolicy="strict-origin-when-cross-origin" allowfullscreen></iframe>`;
  $('#nowPlaying').innerHTML = `<div class="now-art">♫</div><b>${esc(track.title)}</b><small>${esc(track.artist)}</small>`;
  $('#musicPlayerWrap').scrollIntoView({ behavior:'smooth', block:'nearest' });
}
async function loadPlaylists() {
  try {
    const data=await api('/api/playlists'); playlists=data.playlists;
    $('#playlistList').innerHTML=playlists.length?playlists.map(p=>`<button class="playlist-button ${selectedPlaylist===p.id?'active':''}" data-playlist="${p.id}"><span>♫ ${esc(p.name)}</span><small>${p.tracks.length}</small></button>`).join(''):'<p class="muted">No playlists yet. Make your first one.</p>';
    $$('[data-playlist]').forEach(b=>b.onclick=()=>{selectedPlaylist=Number(b.dataset.playlist);renderPlaylistPanel();});
  } catch(e){$('#playlistList').innerHTML=`<p class="muted">${esc(e.message)}</p>`;}
}
function renderPlaylistPanel() {
  const p=playlists.find(x=>Number(x.id)===Number(selectedPlaylist));
  $('#playlistList').innerHTML=playlists.map(x=>`<button class="playlist-button ${Number(x.id)===Number(selectedPlaylist)?'active':''}" data-playlist="${x.id}"><span>♫ ${esc(x.name)}</span><small>${x.tracks.length}</small></button>`).join('');
  $$('[data-playlist]').forEach(b=>b.onclick=()=>{selectedPlaylist=Number(b.dataset.playlist);renderPlaylistPanel();});
  if(p){$('#nowPlaying').innerHTML=`<div class="now-art">▤</div><b>${esc(p.name)}</b><small>${p.tracks.length} saved tracks</small>${p.tracks.slice(0,8).map((t,i)=>`<button class="playlist-button" data-playlist-track="${i}">${i+1}. ${esc(t.title)}</button>`).join('')}<button class="text-button" id="deletePlaylist">Delete playlist</button>`;$$('[data-playlist-track]').forEach(b=>b.onclick=()=>playMusic(p.tracks[+b.dataset.playlistTrack]));$('#deletePlaylist').onclick=async()=>{if(!confirm('Delete this playlist?'))return;try{await api(`/api/playlists/${p.id}`,{method:'DELETE'});selectedPlaylist=null;await loadPlaylists();$('#nowPlaying').innerHTML='<div class="now-art">♫</div><b>Nothing playing</b><small>Choose a track to start</small>';}catch(e){toast(e.message);}};}
}
$('#newPlaylist').onclick=async()=>{if(!requireUser())return;const name=prompt('Name your new playlist:');if(!name?.trim())return;try{const {playlist}=await api('/api/playlists',{method:'POST',body:{name}});selectedPlaylist=playlist.id;await loadPlaylists();renderPlaylistPanel();toast('Playlist created!');}catch(e){toast(e.message);}};
async function addTrackToPlaylist(track){if(!playlists.length){toast('Create a playlist first with the + button.');return;}let chosen=selectedPlaylist;if(!chosen){const options=playlists.map((p,i)=>`${i+1}. ${p.name}`).join('\n');const choice=Number(prompt(`Add to which playlist? Enter a number:\n${options}`));if(!choice||!playlists[choice-1])return;chosen=playlists[choice-1].id;selectedPlaylist=chosen;}try{await api(`/api/playlists/${chosen}/tracks`,{method:'POST',body:{track}});await loadPlaylists();renderPlaylistPanel();toast('Track added to your playlist!');}catch(e){toast(e.message);}}

// ---------------------------- CINEMA ---------------------------------------
async function searchCinema(q) {
  $('#cinemaStatus').textContent='Searching openly available collections…';$('#filmGrid').innerHTML='';
  try{const data=await api(`/api/cinema/search?q=${encodeURIComponent(q)}`);$('#cinemaStatus').textContent=data.items.length?`${data.items.length} collection results from Internet Archive.`:'No items found. Try a broader search.';$('#filmGrid').innerHTML=data.items.map((f,i)=>`<article class="film-card"><div class="film-art">▣</div><b>${esc(f.title)}</b><small>${esc([f.year,f.creator].filter(Boolean).join(' · ')||'Internet Archive collection')}</small><button data-film-play="${i}">Play if available</button></article>`).join('');window.lastFilmResults=data.items;$$('[data-film-play]').forEach(b=>b.onclick=()=>playFilm(data.items[+b.dataset.filmPlay]));}
  catch(e){$('#cinemaStatus').textContent=e.message;}
}
$('#cinemaSearchForm').onsubmit=e=>{e.preventDefault();const q=$('#cinemaSearch').value.trim();if(q)searchCinema(q);};
function playFilm(film){$('#cinemaPlayerWrap').classList.remove('hidden');$('#cinemaTitle').textContent=film.title;$('#cinemaPlayer').innerHTML=`<iframe src="https://archive.org/embed/${encodeURIComponent(film.identifier)}" title="${esc(film.title)}" allowfullscreen loading="lazy"></iframe>`;$('#cinemaPlayerWrap').scrollIntoView({behavior:'smooth',block:'nearest'});}

// ---------------------------- AI -------------------------------------------
function addAIBubble(role,content){const el=document.createElement('div');el.className=`ai-bubble ${role==='user'?'user':''}`;el.textContent=content;$('#aiMessages').append(el);$('#aiMessages').scrollTop=$('#aiMessages').scrollHeight;}
function clearAI(){aiHistory=[];$('#aiMessages').innerHTML='<div class="ai-welcome"><div class="ai-big-icon">✧</div><h2>What are we figuring out today?</h2><p>I\'m here to help you think, create and explore.</p><div class="prompt-chips"><button>Give me a game idea</button><button>Help me make a playlist</button><button>Explain something simply</button></div></div>';bindPromptChips();}
function bindPromptChips(){ $$('.prompt-chips button').forEach(b=>b.onclick=()=>{$('#aiInput').value=b.textContent;$('#aiForm').requestSubmit();}); }
$('#clearAI').onclick=clearAI;bindPromptChips();
$('#aiForm').onsubmit=async e=>{e.preventDefault();const text=$('#aiInput').value.trim();if(!text)return;$('#aiInput').value='';if(!aiHistory.length)$('#aiMessages').innerHTML='';aiHistory.push({role:'user',content:text});addAIBubble('user',text);const wait=document.createElement('div');wait.className='ai-bubble';wait.textContent='Evergreen AI is thinking…';$('#aiMessages').append(wait);try{const result=await api('/api/ai/chat',{method:'POST',body:{messages:aiHistory}});wait.textContent=result.reply;aiHistory.push({role:'assistant',content:result.reply});}catch(err){wait.textContent=err.message;}$('#aiMessages').scrollTop=$('#aiMessages').scrollHeight;};

// ---------------------------- LIVE CHAT ------------------------------------
function connectChat(){if(!requireUser())return;if(!socket){socket=io({withCredentials:true});socket.on('connect',()=>{socket.emit('chat:join',currentChannel);$('#topStatus').textContent='Connected to Evergreen';});socket.on('disconnect',()=>{$('#topStatus').textContent='Reconnecting to chat…';});socket.on('connect_error',err=>toast(err.message||'Chat connection failed.'));socket.on('chat:history',items=>{const area=$('#chatMessages');area.innerHTML='';items.forEach(addChatMessage);area.scrollTop=area.scrollHeight;});socket.on('chat:message',message=>{if(message.channel!==currentChannel)return;addChatMessage(message);$('#chatMessages').scrollTop=$('#chatMessages').scrollHeight;});socket.on('chat:error',message=>toast(message));socket.on('presence:update',data=>{if($('#chatOnlineCount'))$('#chatOnlineCount').textContent=`${data.online} online`;});socket.on('rewards:earned',data=>{toast(`${data.reason} +${data.coins} coins!`);refreshMe();});socket.on('giveaway:drawn',data=>toast(`Giveaway ended: ${data.winners.length} winner(s) selected for ${data.title}.`));}else if(!socket.connected)socket.connect();}
function addChatMessage(m){const area=$('#chatMessages');const row=document.createElement('div');row.className='chat-message';const display=m.display_name||m.username||'Member';const color=m.name_color||'#b6e8c2';let cls=m.name_effect==='rainbow'?'name-rainbow':m.name_effect==='shimmer'?'name-shimmer':m.name_effect==='glow'?'name-glow':'';const avatar=m.avatar_url?`<img class="chat-avatar-img" src="${esc(m.avatar_url)}" alt="">`:`${esc(String(display).slice(0,1).toUpperCase())}`;row.innerHTML=`<div class="avatar">${avatar}</div><div class="chat-message-body"><div class="chat-message-head"><b class="${cls}" style="color:${cls?'':esc(color)}">${esc(display)}</b>${m.profile_title?`<span class="role-tag" style="color:${esc(m.title_color||'#a9c9b0')}">${esc(m.profile_title)}</span>`:''}<small>${formatDate(m.created_at)}</small></div><p>${esc(m.message)}</p></div>`;area.append(row);}
$$('[data-channel]').forEach(b=>b.onclick=()=>{currentChannel=b.dataset.channel;$$('[data-channel]').forEach(x=>x.classList.toggle('active',x===b));$('#chatChannelTitle').textContent=`# ${currentChannel}`;$('#chatInput').placeholder=`Message #${currentChannel}…`;if(socket?.connected)socket.emit('chat:join',currentChannel);});
$('#chatForm').onsubmit=e=>{e.preventDefault();if(!requireUser())return;const message=$('#chatInput').value.trim();if(!message)return;connectChat();socket.emit('chat:message',{channel:currentChannel,message});$('#chatInput').value='';};

// ---------------------------- QUESTS ---------------------------------------
async function loadQuests(){try{const [quest,meData]=await Promise.all([api('/api/quests'),api('/api/me')]);questState=quest.quests;setUser(meData.user);renderQuests();loadGiveaways();}catch(e){toast(e.message);}}
async function loadGiveaways(){try{const {giveaways}=await api('/api/giveaways');const active=giveaways.filter(g=>!g.drawn);const past=giveaways.filter(g=>g.drawn).slice(0,4);$('#giveawayList').innerHTML=[...active.map(g=>`<article class="quest-card giveaway-card"><div class="quest-card-head"><h3>${esc(g.title)}</h3><span class="quest-reward">✦ ${g.prize_coins} coins</span></div><p>${g.entries} entries · Ends ${formatDate(g.ends_at)}</p><button class="staff-action" data-enter-giveaway="${g.id}">Enter giveaway</button></article>`),...past.map(g=>`<article class="quest-card giveaway-card"><div class="quest-card-head"><h3>${esc(g.title)}</h3><span class="muted tiny">Finished</span></div><p>✦ ${g.prize_coins} coins per winner · ${g.entries} entries</p><small class="muted">Winners: ${(g.winners||[]).length?g.winners.map(id=>`#${id}`).join(', '):'No entries'}</small></article>`)].join('')||'<p class="muted">No giveaways at the moment. Check back soon!</p>';$$('[data-enter-giveaway]').forEach(b=>b.onclick=async()=>{try{await api(`/api/giveaways/${b.dataset.enterGiveaway}/enter`,{method:'POST',body:{}});toast('You are entered!');loadGiveaways();}catch(e){toast(e.message);}});}catch(e){$('#giveawayList').innerHTML=`<p class="muted">${esc(e.message)}</p>`;}}
function renderQuests(){const q=questState||{chat_count:0,game_count:0,chat_claimed:false,game_claimed:false};$('#streakCount').innerHTML=`${me.streak} <small>days</small>`;$('#freezeCount').textContent=me.streakFreezes;$('#streakCopy').textContent=me.streak?"You're building a habit. Come back tomorrow to keep it going.":'Log in each day to start a streak.';const items=[{id:'chat',title:'Community regular',desc:'Send 5 messages in the live chat.',count:Math.min(5,q.chat_count),target:5,reward:20,claimed:q.chat_claimed},{id:'game',title:'Game time',desc:'Play one game in the Evergreen Arcade.',count:Math.min(1,q.game_count),target:1,reward:15,claimed:q.game_claimed}];$('#questList').innerHTML=items.map(x=>`<article class="quest-card"><div class="quest-card-head"><h3>${x.title}</h3><span class="quest-reward">✦ +${x.reward} coins</span></div><p>${x.desc}</p><div class="progress-track"><span style="width:${x.count/x.target*100}%"></span></div><div class="progress-caption"><span>${x.claimed?'Completed':'In progress'}</span><b>${x.count}/${x.target}</b></div></article>`).join('');renderQuestPreview();}

// ---------------------------- SHOP -----------------------------------------
async function loadShop(){try{const [shop,profile]=await Promise.all([api('/api/shop'),api('/api/me')]);shopItems=shop.items;ownedItems=shop.owned;setUser(profile.user);renderShop();}catch(e){toast(e.message);}}
function renderShop(){if(!me)return;$('#shopCoins').textContent=Number(me.coins).toLocaleString();$$('[data-shop-filter]').forEach(b=>b.classList.toggle('active',b.dataset.shopFilter===currentShopFilter));const items=shopItems.filter(i=>currentShopFilter==='all'||i.category===currentShopFilter);$('#shopGrid').innerHTML=items.map(item=>{const owned=ownedItems.includes(item.id);const icon=item.category==='pet'?item.value:item.category==='streakFreeze'?'❄':item.category==='cursor'?'✣':item.category==='title'?'✧':item.category==='nameColor'?'◉':item.category==='nameEffect'?'✨':'✳';return `<article class="shop-item"><div class="shop-art ${esc(item.preview||'')}">${icon}</div><div class="shop-item-content"><h3>${esc(item.name)}</h3><p>${esc(item.description)}</p><div class="shop-item-foot"><span class="shop-price">✦ ${item.price.toLocaleString()}</span><button class="${owned?'owned':''}" data-shop-item="${item.id}">${item.category==='streakFreeze'?'Buy freeze':owned?'Equip':'Unlock'}</button></div></div></article>`;}).join('');$$('[data-shop-item]').forEach(b=>b.onclick=()=>buyShopItem(b.dataset.shopItem));}
$$('[data-shop-filter]').forEach(b=>b.onclick=()=>{currentShopFilter=b.dataset.shopFilter;renderShop();});
async function buyShopItem(id){const item=shopItems.find(x=>x.id===id);if(!item)return;try{if(item.category==='streakFreeze'){const result=await api('/api/shop/buy',{method:'POST',body:{itemId:id}});setUser(result.user);toast(result.message);renderShop();return;}if(!ownedItems.includes(id)){const result=await api('/api/shop/buy',{method:'POST',body:{itemId:id}});setUser(result.user);ownedItems.push(id);toast('Purchased! Equipping…');}const equipped=await api('/api/shop/equip',{method:'POST',body:{itemId:id}});setUser(equipped.user);toast(equipped.message);renderShop();}catch(e){toast(e.message);}}

// ---------------------------- PROFILE --------------------------------------
function renderProfile(){if(!me)return;loadOwnerClaimPanel();const cos=me.cosmetics||{};$('#profileDisplay').value=me.displayName||me.username;$('#profileBio').value=me.bio||'';$('#profileAvatar').value=me.avatarUrl||'';$('#profileBanner').value=me.bannerUrl||'';const effect=cos.nameEffect==='rainbow'?'name-rainbow':cos.nameEffect==='shimmer'?'name-shimmer':cos.nameEffect==='glow'?'name-glow':'';const color=effect?'':esc(cos.nameColor||'#b6e8c2');const avatar=me.avatarUrl?`<img src="${esc(me.avatarUrl)}" alt="">`:esc((me.displayName||me.username).slice(0,1).toUpperCase());const banner=me.bannerUrl?`<img src="${esc(me.bannerUrl)}" alt="">`:'';$('#profilePreview').innerHTML=`<div class="profile-banner">${banner}</div><div class="profile-details"><span class="profile-pet">${esc(cos.pet||'')}</span><div class="profile-avatar">${avatar}</div><h2 class="${effect}" style="color:${color}">${esc(me.displayName||me.username)}</h2>${cos.title?`<div class="profile-title" style="color:${esc(cos.titleColor)}">${esc(cos.title)}</div>`:''}<div class="muted tiny">@${esc(me.username)} · ${esc(me.role)}</div><p>${esc(me.bio||'This member has not added a bio yet.')}</p><div class="muted tiny">✦ ${me.coins} coins · ♨ ${me.streak}-day streak · ❄ ${me.streakFreezes} freezes</div></div>`;}
async function 
async function loadOwnerClaimPanel() {
  const mount = $('#ownerClaimMount');
  if (!mount || !me) return;

  mount.innerHTML = '';

  try {
    const state = await api('/api/staff/claim-status');

    if (!state.enabled || state.claimed || me.role === 'OWNER') {
      return;
    }

    mount.innerHTML = `
      <div class="owner-claim" style="margin-top:14px">
        <h3>Claim your Evergreen Owner account 👑</h3>
        <p>Enter your one-time Owner setup code.</p>
        <label>
          Owner setup code
          <input id="ownerSetupCode" type="password"
            autocomplete="off" placeholder="Enter your private code">
        </label>
        <button id="claimOwnerButton" class="btn btn-primary"
          type="button">Claim Owner</button>
      </div>
    `;

    const input = $('#ownerSetupCode');
    const button = $('#claimOwnerButton');

    button.addEventListener('click', async () => {
      const code = input.value.trim();

      if (!code) {
        toast('Enter your Owner setup code first.');
        return;
      }

      button.disabled = true;
      button.textContent = 'Claiming Owner...';

      try {
        const result = await api('/api/owner/claim', {
          method: 'POST',
          body: { code }
        });

        setUser(result.user);
        await refreshMe();
        mount.innerHTML = '';
        toast('YOU ARE NOW THE EVERGREEN OWNER! 👑');
        go('staff');
      } catch (err) {
        toast(err.message);
      } finally {
        if (button.isConnected) {
          button.disabled = false;
          button.textContent = 'Claim Owner';
        }
      }
    });
  } catch (err) {
    console.error('Owner setup panel error:', err);
    mount.innerHTML =
      '<p class="muted">Could not load Owner setup. Please refresh.</p>';
  }
}

$('#profileForm').onsubmit=async e=>{e.preventDefault();try{const result=await api('/api/profile',{method:'PATCH',body:{displayName:$('#profileDisplay').value,bio:$('#profileBio').value}});setUser(result.user);renderProfile();toast('Profile updated!');}catch(err){toast(err.message);}};

// ---------------------------- STAFF DASHBOARD ------------------------------
function staffTab(tab){currentStaffTab=tab;$$('[data-staff-tab]').forEach(b=>b.classList.toggle('active',b.dataset.staffTab===tab));renderStaffContent();}
$$('[data-staff-tab]').forEach(b=>b.onclick=()=>staffTab(b.dataset.staffTab));
async function renderStaff(){if(!requireUser())return;const lvl=Number(me.staffLevel??roleLevel(me.role));$$('[data-staff-tab]').forEach(b=>b.classList.toggle('hidden',((b.dataset.staffTab==='roles'||b.dataset.staffTab==='giveaways')&&lvl<80)||(b.dataset.staffTab==='owner'&&me.role!=='OWNER')));if((currentStaffTab==='roles'||currentStaffTab==='giveaways')&&lvl<80)currentStaffTab='users';if(currentStaffTab==='owner'&&me.role!=='OWNER')currentStaffTab='users';$$('[data-staff-tab]').forEach(b=>b.classList.toggle('active',b.dataset.staffTab===currentStaffTab));await renderStaffContent();}
async function renderStaffContent(){const box=$('#staffContent');box.innerHTML='<div class="muted">Loading staff tools…</div>';try{
  if(currentStaffTab==='users'){
    const [{users},{customRoles}]=await Promise.all([api('/api/mod/users'),api('/api/mod/roles')]);
    staffCustomRoles = customRoles;
    box.innerHTML=`<div class="staff-toolbar"><input id="memberSearch" placeholder="Find a member by username…"><span class="muted tiny">${users.length} accounts shown</span></div><div style="overflow:auto"><table class="member-table"><thead><tr><th>Member</th><th>Role</th><th>Coins</th><th>Status</th><th>Manage</th></tr></thead><tbody id="memberRows">${users.map(u=>`<tr data-member-row="${u.id}"><td><b>${esc(u.display_name||u.username)}</b><br><small class="muted">@${esc(u.username)}</small></td><td><span class="role-tag">${esc(u.role)}</span></td><td>${u.coins}</td><td>${u.is_banned?'<span class="status-tag">Banned</span>':u.is_muted?'<span class="status-tag">Muted</span>':'<span class="muted">Active</span>'}</td><td><button class="staff-action" data-manage-user="${u.id}" data-role="${u.role}">Manage</button></td></tr>`).join('')}</tbody></table></div><div id="memberActionArea"></div>`;
    $('#memberSearch').oninput=e=>$$('[data-member-row]').forEach(row=>row.classList.toggle('hidden',!row.textContent.toLowerCase().includes(e.target.value.toLowerCase())));
    $$('[data-manage-user]').forEach(b=>b.onclick=()=>manageMember(users.find(u=>Number(u.id)===Number(b.dataset.manageUser))));
  } else if(currentStaffTab==='roles') {
    const {systemRoles,customRoles}=await api('/api/mod/roles');
    box.innerHTML=`<div class="staff-grid"><div class="staff-card"><h3>System roles</h3>${systemRoles.map(r=>`<div class="log-row"><b>${r}</b><small>${r==='OWNER'?'Protected account with all permissions.':r==='ADMIN'?'Community management and moderation.':r==='MODERATOR'?'Warnings, mutes and timeouts.':r==='VIP'?'Community member with a badge.':'Standard member.'}</small></div>`).join('')}</div><div class="staff-card"><h3>Custom roles</h3>${customRoles.length?customRoles.map(r=>`<div class="log-row"><b style="color:${esc(r.color)}">${esc(r.name)}</b><small>Created ${formatDate(r.created_at)}</small></div>`).join(''):'<p class="muted tiny">No custom roles yet.</p>'}<form class="staff-form" id="createRoleForm"><label>New role name<input name="name" maxlength="32" required placeholder="CREATOR"></label><label>Role colour<input name="color" type="color" value="#a6d9b5"></label><label>Permission level<select name="level"><option value="0">Member-level</option><option value="50">Moderator-level (warn, mute, timeout)</option>${me.role==='OWNER'?'<option value="80">Admin-level (community management)</option>':''}</select></label><button class="btn btn-primary">Create custom role</button></form></div></div>`;
    $('#createRoleForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);try{await api('/api/mod/roles',{method:'POST',body:{name:f.get('name'),color:f.get('color'),level:f.get('level')}});toast('Role created.');renderStaffContent();}catch(err){toast(err.message);}};
  } else if(currentStaffTab==='giveaways') {
    const {giveaways}=await api('/api/giveaways');
    box.innerHTML=`<div class="staff-grid"><div class="staff-card"><h3>Create a coin giveaway</h3><form id="giveawayForm" class="staff-form"><label>Giveaway title<input name="title" required maxlength="80" placeholder="Weekend coin drop"></label><label>Coins per winner<input name="coins" type="number" min="1" max="1000000" value="100" required></label><label>Number of winners<input name="winners" type="number" min="1" max="20" value="1" required></label><label>Duration in minutes<input name="minutes" type="number" min="1" max="10080" value="60" required></label><button class="btn btn-primary">Launch giveaway</button></form></div><div class="staff-card"><h3>Giveaways</h3>${giveaways.length?giveaways.map(g=>`<div class="log-row"><b>${esc(g.title)}</b><small>✦ ${g.prize_coins} each · ${g.entries} entries · ${g.drawn?'Drawn':`Ends ${formatDate(g.ends_at)}`}</small>${g.drawn?`<small>Winners: ${(g.winners||[]).join(', ')||'None'}</small>`:`<button class="staff-action" data-enter-giveaway="${g.id}">Enter giveaway</button>`}</div>`).join(''):'<p class="muted tiny">No giveaways yet.</p>'}</div></div>`;
    $('#giveawayForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);try{await api('/api/mod/giveaways',{method:'POST',body:{title:f.get('title'),coins:f.get('coins'),winners:f.get('winners'),minutes:f.get('minutes')}});toast('Giveaway created!');renderStaffContent();}catch(err){toast(err.message);}};
    $$('[data-enter-giveaway]').forEach(b=>b.onclick=async()=>{try{await api(`/api/giveaways/${b.dataset.enterGiveaway}/enter`,{method:'POST',body:{}});toast('You are entered!');renderStaffContent();}catch(e){toast(e.message);}});
  } else if(currentStaffTab==='logs') {
    const {logs}=await api('/api/mod/logs');box.innerHTML=`<h3>Moderation activity</h3>${logs.length?logs.map(l=>`<div class="log-row"><b>${esc(l.action.replaceAll('_',' '))}</b> · ${esc(l.actor_name||'System')} ${l.target_name?`→ ${esc(l.target_name)}`:''}<small>${esc(l.reason||'No reason entered')} · ${formatDate(l.created_at)}</small></div>`).join(''):'<p class="muted">No moderation actions recorded yet.</p>'}`;
  } else if(currentStaffTab==='owner') {
    const status=await api('/api/staff/claim-status');box.innerHTML=`<div class="owner-claim"><h3>${status.claimed?'Owner already claimed':'Claim the protected Owner account'}</h3><p>${status.claimed?'The Owner role has already been assigned. Owner permissions cannot be granted again through this setup screen.':status.enabled?'Enter the one-time setup code configured in the server environment. Only the first successful claim can become Owner.':'Owner claim is disabled. Set OWNER_SETUP_KEY in the hosting environment before using this screen.'}</p>${!status.claimed&&status.enabled?'<form id="claimOwnerForm" class="staff-form"><label>One-time Owner setup code<input name="code" type="password" required></label><button class="btn btn-primary">Claim Owner role</button></form>':''}</div>`;if($('#claimOwnerForm'))$('#claimOwnerForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);try{const result=await api('/api/owner/claim',{method:'POST',body:{code:f.get('code')}});setUser(result.user);toast(result.message);renderStaffContent();}catch(err){toast(err.message);}};
  }
 }catch(e){box.innerHTML=`<p class="muted">${esc(e.message)}</p>`;}}
function manageMember(u){if(!u)return;const area=$('#memberActionArea');const ownerTarget=u.role==='OWNER';area.innerHTML=`<div class="staff-card" style="margin-top:14px"><h3>Manage @${esc(u.username)}</h3>${ownerTarget?'<p class="muted">The Owner account is protected. No staff actions are available.</p>':`<div class="staff-grid"><form id="memberActionForm" class="staff-form"><label>Action<select name="action"><option value="warn">Warn</option><option value="mute">Mute</option><option value="unmute">Unmute</option><option value="timeout">Timeout</option><option value="ban">Ban</option><option value="unban">Unban</option><option value="give_coins">Give coins</option><option value="take_coins">Take coins</option><option value="remove_avatar">Remove profile picture</option><option value="remove_banner">Remove banner</option><option value="set_role">Change role</option></select></label><label>Reason (optional)<input name="reason" maxlength="500" placeholder="Reason for this action"></label><label>Duration in hours (mute/timeout/ban)<input name="hours" type="number" min="1" max="8760" value="24"></label><label>Coin amount (coin actions)<input name="amount" type="number" min="1" value="50"></label><label>New role (role action)<select name="role"><option>MEMBER</option><option>VIP</option><option>MODERATOR</option><option>ADMIN</option>${staffCustomRoles.map(r=>`<option>${esc(r.name)}</option>`).join('')}</select></label><label><input type="checkbox" name="permanent"> Permanent ban</label><button class="btn btn-primary">Apply staff action</button></form><div><p class="muted tiny">Current role: ${esc(u.role)} · Coins: ${u.coins}</p><p class="muted tiny">Only the Owner can assign Admin or Owner. Staff actions are validated by the server. The Owner cannot be moderated.</p></div></div>`}</div>`;
  if(!ownerTarget)$('#memberActionForm').onsubmit=async e=>{e.preventDefault();const f=new FormData(e.currentTarget);const payload={userId:u.id,action:f.get('action'),reason:f.get('reason'),hours:f.get('hours'),amount:f.get('amount'),role:f.get('role'),permanent:f.has('permanent')};try{await api('/api/mod/action',{method:'POST',body:payload});toast('Staff action applied.');renderStaffContent();}catch(err){toast(err.message);}};
}

// First visit: restore the session if one exists.
(async function boot(){
  renderGames();
  try { const data=await api('/api/me'); setUser(data.user); questState=data.quests; inventory=data.inventory||[];renderQuestPreview(); }
  catch { setUser(null); renderQuestPreview(); }
  if (me) { try { await loadPlaylists(); } catch {} }
})();
