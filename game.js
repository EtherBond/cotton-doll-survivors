import * as T from 'three';
import { arena, obstacles, clamp, createGraphics } from './graphics.js';
import { totalWaves, actionKeys, upgrades, newRun, waveSetup, chooseOffers, offerCost, buyUpgrade, enemyStats } from './rules.js';
import { touchControls } from './touch.js';

const get = id => document.getElementById(id);
const canvas = get('view');
const keys = new Set();
const enemies = [], bullets = [], effects = [];
const ground = new T.Vector3();
const startAt = new T.Vector3(0,0,5.4);
const clock = {now:0,shot:0,pulse:0,invincible:0,flash:0,hit:0,banner:0};
const view = {yaw:0,pitch:0,jump:0,velocity:0,recoil:0,walking:0};
const pendingMouseTurn=new T.Vector2();
const mouseTurnSpeed=5*Math.PI;
const maxBufferedMouseTurn=Math.PI/9;
const enemyLimit=30;
let graphics, run, state='title', pattern, remaining=0, spawnDelay=0;
let frame = 0, aimDrag=false, firing=false, loaded=false, fallback=false, lockRequest=null;
let mouseLockedAt=-Infinity, dragPosition=null;
let sound;
let touchMode=matchMedia('(pointer: coarse)').matches && navigator.maxTouchPoints>0;
let settingsOrigin='title';
const tuning={mouse:100,touch:100};
const mobileAuto=get('touch-auto'), mobilePulse=get('touch-pulse');
const fullscreenButton=get('mobile-fullscreen'), fullscreenHelp=get('fullscreen-help');
const standalone=matchMedia('(display-mode: standalone)').matches || navigator.standalone===true;
const touch = touchControls({
  canvas, look:(x,y) => turnCamera(x,y,.0048*tuning.touch/100), jump, pulse, toggleAuto, pause,
  isActive:() => touchMode && state==='fight'
});

for (const device of ['mouse','touch']) {
  const slider=get(device+'-sensitivity');
  const value=get(device+'-value');
  const update = () => {
    tuning[device]=slider.valueAsNumber;
    value.textContent=tuning[device]+'%';
  };
  const key='cotton-look-'+device;
  try {
    const stored=localStorage.getItem(key);
    if (stored!==null && Number.isFinite(Number(stored))) slider.value=stored;
  } catch { /* Keep defaults when browser storage is unavailable. */ }
  update();
  slider.addEventListener('input',() => {
    update();
    try { localStorage.setItem(key,slider.value); } catch { /* Apply for this session. */ }
  });
}

function updateControlMode() {
  document.body.toggleAttribute('data-touch',touchMode);
  get('touch-guide').hidden=!touchMode;
  get('keyboard-guide').hidden=touchMode;
  get('touch-controls').hidden=!touchMode || state!=='fight';
  get('touch-pause').hidden=!touchMode;
  fullscreenButton.hidden=!touchMode || standalone || !['title','fight','pause'].includes(state);
  get('lock-note').textContent=touchMode?'点继续战斗返回场地。':'点击继续，重新捕获鼠标。';
}

function fullscreenElement() {
  return document.fullscreenElement || document.webkitFullscreenElement;
}

function refreshFullscreen() {
  const active=Boolean(fullscreenElement());
  fullscreenButton.textContent=active?'退出全屏':'全屏';
  fullscreenButton.setAttribute('aria-pressed',String(active));
}

async function toggleFullscreen() {
  try {
    if (fullscreenElement()) {
      await (document.exitFullscreen ?? document.webkitExitFullscreen).call(document);
      return;
    }
    const root=document.documentElement;
    if (document.fullscreenEnabled && root.requestFullscreen) {
      await root.requestFullscreen({navigationUI:'hide'});
      return;
    }
    if (document.webkitFullscreenEnabled && root.webkitRequestFullscreen) {
      root.webkitRequestFullscreen();
      return;
    }
  } catch {
    // Some mobile browsers disable fullscreen for pages or embedded browsers.
  }
  pause();
  if (!fullscreenHelp.open) fullscreenHelp.showModal();
}

function titleBackdrop() {
  return state==='title' || (state==='settings' && settingsOrigin==='title');
}

function openSettings(origin) {
  settingsOrigin=origin;
  show('settings');
}

function turnCamera(x,y,speed) {
  view.yaw-=x*speed;
  view.pitch=clamp(view.pitch-y*speed,-1.12,1.12);
}

function queueMouseTurn(x,y,limit=300) {
  if (!(Math.hypot(x,y)<=limit)) return;
  const sensitivity=.00265*tuning.mouse/100;
  pendingMouseTurn.set(pendingMouseTurn.x+x*sensitivity,pendingMouseTurn.y+y*sensitivity);
  pendingMouseTurn.clampLength(0,maxBufferedMouseTurn);
}

function applyMouseTurn(dt) {
  const pending=pendingMouseTurn.length();
  if (!pending) return;
  // A slow frame should still make only a single, bounded camera step.
  const turn=Math.min(pending,mouseTurnSpeed*Math.min(dt,1/60));
  const fraction=turn/pending;
  turnCamera(pendingMouseTurn.x,pendingMouseTurn.y,fraction);
  pendingMouseTurn.multiplyScalar(1-fraction);
}

function jump() {
  if (state==='fight' && view.jump<=0 && view.velocity<=0) view.velocity=5.3;
}

function toggleAuto() {
  if (state==='fight') run.player.auto=!run.player.auto;
}

function beep(kind) {
  if (!sound || sound.state !== 'running') return;
  const notes = {
    shot:[115,42,.085,.041,'triangle'], hit:[540,235,.085,.055,'triangle'],
    pulse:[180,42,.33,.11,'sine'], hurt:[87,43,.19,.10,'triangle'],
    buy:[350,775,.19,.08,'sine'], wave:[240,530,.29,.076,'sine']
  };
  const [from,to,length,volume,form]=notes[kind];
  const t=sound.currentTime, osc=sound.createOscillator(), gain=sound.createGain();
  osc.type=form;
  osc.frequency.setValueAtTime(from,t);
  osc.frequency.exponentialRampToValueAtTime(to,t+length);
  gain.gain.setValueAtTime(volume,t);
  gain.gain.exponentialRampToValueAtTime(.002,t+length);
  osc.connect(gain).connect(sound.destination);
  osc.start(t);
  osc.stop(t+length);
}

function wakeSound() {
  try {
    sound ??= new AudioContext();
    if (sound.state === 'suspended') sound.resume().catch(() => {});
  } catch {
    // Audio is optional.
  }
}

function show(next) {
  state=next;
  document.body.dataset.state=next;
  get('hud').hidden=next!=='fight';
  ['title','pause','shop','result','settings'].forEach(name => { get(name+'-screen').hidden=next!==name; });
  updateControlMode();
  const focused = {title:'start',pause:'resume',shop:'next',result:'restart',settings:'settings-back'}[next];
  if (focused) get(focused).focus({preventScroll:true});
  if (graphics) {
    graphics.gun.visible=!titleBackdrop();
    graphics.title(titleBackdrop() && loaded);
  }
  if (next!=='fight') {
    lockRequest=null;
    keys.clear();
    firing=aimDrag=false;
    dragPosition=null;
    pendingMouseTurn.set(0,0);
    touch.reset();
    if (document.pointerLockElement===canvas) document.exitPointerLock();
    get('damage').style.opacity='0';
  }
}

function lockingFailed() {
  if (!lockRequest || state!=='fight') return;
  lockRequest=null;
  fallback=true;
  get('wave-banner').textContent='按住左键拖动可转动视角';
  clock.banner=3;
}

async function capture() {
  if (touchMode || document.pointerLockElement===canvas) return;
  const request={legacy:false};
  lockRequest=request;
  fallback=false;
  if (!canvas.requestPointerLock) {
    lockingFailed();
    return;
  }
  try {
    try {
      const raw=canvas.requestPointerLock({unadjustedMovement:true});
      request.legacy=!raw;
      await raw;
    } catch(error) {
      if (lockRequest!==request) return;
      if (error?.name!=='NotSupportedError' && error?.name!=='TypeError') throw error;
      const standard=canvas.requestPointerLock();
      request.legacy=!standard;
      await standard;
    }
  } catch {
    if (lockRequest===request) lockingFailed();
  }
}

function disposeEntity(entity) {
  entity.mesh.removeFromParent();
  if (entity.disposeMaterial) entity.mesh.material.dispose();
}

function resetEffects() {
  enemies.forEach(e => e.group.removeFromParent());
  bullets.forEach(disposeEntity);
  effects.forEach(disposeEntity);
  enemies.length=bullets.length=effects.length=0;
}

function newGame() {
  if (!loaded) return;
  resetEffects();
  run=newRun();
  ground.copy(startAt);
  Object.assign(view,{yaw:0,pitch:0,jump:0,velocity:0,recoil:0,walking:0});
  clock.pulse=0;
  nextWave();
}

function nextWave() {
  wakeSound();
  run.wave++;
  pattern=waveSetup(run.wave);
  remaining=pattern.count;
  spawnDelay=pattern.boss ? .65 : .46;
  run.player.hp=run.player.maxHp;
  clock.invincible=.80;
  clock.shot=0;
  clock.flash=clock.hit=0;
  clock.banner=2.25;
  get('wave-banner').textContent=pattern.boss ? '第 '+run.wave+' 波 · 首领来袭' : '第 '+run.wave+' 波';
  show('fight');
  refreshHud();
  updateCamera(0);
  capture();
  beep('wave');
}

function finishWave() {
  resetEffects();
  if (run.wave>=totalWaves) {
    end(true);
    return;
  }
  run.coins+=10+2*run.wave;
  run.player.hp=run.player.maxHp;
  chooseOffers(run);
  get('clear-wave').textContent='第 '+run.wave+' 波已清理';
  get('shop-note').textContent='生命已回满，准备好就进入下一波。';
  renderShop();
  show('shop');
}

function end(won) {
  get('result-title').textContent=won?'成功幸存':'被娃娃包围了';
  get('result-summary').textContent=(won?'成功撑过十波':'到达第 '+run.wave+' 波')+' · 击退 '+run.kills+' 只 · 得分 '+run.score;
  show('result');
}

function renderShop() {
  get('wallet').textContent=run.coins;
  const container=get('offers');
  container.replaceChildren(...run.offers.map((offer,index) => {
    const upgrade=upgrades[offer.id];
    const capped=upgrade.cap?.(run.player);
    const button=document.createElement('button');
    button.className=upgrade.legendary?'offer legendary':'offer';
    button.type='button';
    button.disabled=offer.sold || capped;
    const name=document.createElement('strong'), text=document.createElement('span'), price=document.createElement('em');
    name.textContent=upgrade.name;
    text.textContent=upgrade.text;
    price.textContent=offer.sold?'已售出':capped?'已达上限':offerCost(run,offer)+' 金币';
    button.append(name,text,price);
    button.addEventListener('click',() => purchase(index));
    return button;
  }));
}

function purchase(index) {
  if (state!=='shop') return;
  const message=buyUpgrade(run,index);
  get('shop-note').textContent=message;
  if (message.startsWith('已购买')) beep('buy');
  renderShop();
}

const hud={};
for (const id of ['health','shield','health-bar','wave-number','remaining','coins','pulse-status','pulse-bar','auto','boss-hud','boss-name','boss-bar']) hud[id]=get(id);
function text(el,value) { if(el.textContent!==value) el.textContent=value; }
function refreshHud() {
  const p=run.player;
  text(hud.health,p.hp+' / '+p.maxHp);
  text(hud.shield,p.shield ? '护盾 '+p.shield : '');
  hud['health-bar'].style.transform='scaleX('+p.hp/p.maxHp+')';
  text(hud['wave-number'],String(run.wave));
  text(hud.remaining,'剩余 '+(remaining+enemies.length)+' 只');
  text(hud.coins,String(run.coins));
  text(hud.auto,p.auto?'自动射击开启':'自动射击关闭');
  text(hud['pulse-status'],clock.pulse>0 ? clock.pulse.toFixed(1)+' 秒' : '就绪');
  if (touchMode) {
    text(mobileAuto,p.auto?'自动开':'自动关');
    mobileAuto.setAttribute('aria-pressed',String(p.auto));
    text(mobilePulse,clock.pulse>0 ? '脉冲 '+Math.ceil(clock.pulse)+'s' : '脉冲');
    mobilePulse.toggleAttribute('data-cooling',clock.pulse>0);
  }
  hud['pulse-bar'].style.transform='scaleX('+(1-clock.pulse/8)+')';
  const boss=enemies.find(enemy => enemy.kind===4);
  hud['boss-hud'].hidden=!boss;
  if (boss) {
    text(hud['boss-name'],run.wave===10?'最终首领 · 巨型棉花娃娃':'首领 · 巨型棉花娃娃');
    hud['boss-bar'].style.transform='scaleX('+Math.max(0,boss.hp/boss.maxHp)+')';
  }
}

function spawnEnemy() {
  const first=run.wave===1 && remaining===pattern.count;
  const side=first ? 1 : (run.wave+remaining)%4, radius=.55;
  let x=side%2 ? (Math.random()*2-1)*(arena.x-1) : (side===0?-1:1)*(arena.x-.7);
  let z=side%2 ? (side===1?-1:1)*(arena.z-.9) : (Math.random()*2-1)*(arena.z-1.3);
  if (first) x=(Math.random()*2-1)*3.6;
  if (Math.hypot(x-ground.x,z-ground.z)<7) { x=-x; z=-z; }
  const roll = Math.random();
  const boss=pattern.boss && remaining===pattern.count;
  const kind=boss ? 4 : run.wave>=3 && roll>.83 ? 3 : run.wave>=2 && roll>.65 ? 2 : roll>.46 ? 1 : 0;
  const elite=!boss && run.wave>=3 && Math.random()<.10+(run.wave-3)*.02;
  const stats=enemyStats(kind,run.wave,elite);
  const size=boss ? 1.65 : elite ? 1.19 : kind===1 ? .77 : .94;
  const design=graphics.enemyDoll(boss,size);
  design.group.position.set(x,0,z);
  enemies.push({
    ...design, radius:radius*size, kind, hp:stats.hp,maxHp:stats.hp,speed:stats.speed,
    age:0, phase:Math.random()*6.283, shot:.35+Math.random()*1.3,
    heading:Math.random()*6.283, dash:0, tell:1.05+Math.random()*.65
  });
  remaining--;
  burst(design.group.position,2,5,.18);
}

function intersectsWall(x,z,radius,height=0) {
  return obstacles.some(w => height<w.h && Math.abs(x-w.x)<w.w*.56+radius && Math.abs(z-w.z)<w.d*.55+radius);
}

function move(point,dx,dz,radius,height=0) {
  const x = clamp(point.x+dx,-arena.x+radius,arena.x-radius);
  if (!intersectsWall(x,point.z,radius,height)) point.x=x;
  const z = clamp(point.z+dz,-arena.z+radius,arena.z-radius);
  if (!intersectsWall(point.x,z,radius,height)) point.z=z;
}

function updateCamera(dt) {
  const {camera,gun,flash}=graphics;
  const bob = Math.sin(view.walking)*.029;
  camera.position.set(ground.x,1.42+view.jump+bob,ground.z);
  camera.rotation.set(view.pitch,view.yaw,0,'YXZ');
  gun.position.set(.34+Math.cos(view.walking*.5)*.013,-.32+bob*.49,-.77+view.recoil*.13);
  gun.rotation.x=view.recoil*.16;
  flash.visible=view.recoil>.53 && state==='fight';
  camera.updateMatrixWorld(true);
  view.recoil=Math.max(0,view.recoil-dt*8.9);
}

function movePlayer(dt) {
  const forward=clamp(Number(keys.has('KeyW'))-Number(keys.has('KeyS'))-touch.y,-1,1);
  const side=clamp(Number(keys.has('KeyD'))-Number(keys.has('KeyA'))+touch.x,-1,1);
  const speed=5.95/Math.max(1,Math.hypot(forward,side));
  const x=side*Math.cos(view.yaw)-forward*Math.sin(view.yaw);
  const z=-forward*Math.cos(view.yaw)-side*Math.sin(view.yaw);
  move(ground,x*speed*dt,z*speed*dt,.33,view.jump);
  if (x || z) view.walking+=dt*11.7;
  if (view.jump>0 || view.velocity>0) {
    view.velocity-=dt*14.0;
    view.jump=Math.max(0,view.jump+view.velocity*dt);
  }
  updateCamera(dt);
}

function setShot(shot, position, direction, speed) {
  if (bullets.length>=195) return;
  const mesh=graphics.bullet(shot.hostile?'hostile':shot.crit?'crit':'player',shot.radius);
  mesh.position.copy(position);
  mesh.scale.z*=1.75;
  mesh.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),direction);
  bullets.push({...shot,mesh,velocity:direction.multiplyScalar(speed)});
}

function fire(isPulse=false) {
  const p=run.player, angle = isPulse ? 0 : view.pitch + .055;
  const quantity=isPulse ? 12 : p.shots;
  const origin=isPulse ? ground.clone().add(new T.Vector3(0,.7+view.jump,0)) : graphics.muzzle.getWorldPosition(new T.Vector3());
  for (let index=0;index<quantity;index++) {
    const spread=index>0 ? Math.ceil(index/2)*(index%2===0?1:-1)*.12 : 0;
    const yaw=isPulse ? view.yaw+index*Math.PI/6 : view.yaw+spread;
    const direction=new T.Vector3(-Math.sin(yaw)*Math.cos(angle),Math.sin(angle),-Math.cos(yaw)*Math.cos(angle));
    const crit=Math.random()<p.crit;
    setShot({
      hostile:false,damage:p.damage*(crit?1.85:1)*(isPulse?1.65:1),crit,
      radius:isPulse?.13:.085,life:2.25,pierce:p.pierce,bounce:p.bounce,split:p.split,hit:new Set()
    },origin,direction,isPulse?16:20);
  }
  if (!isPulse) {
    view.recoil=1;
    beep('shot');
    return;
  }
  const ring=graphics.ring();
  ring.position.x=ground.x;
  ring.position.z=ground.z;
  effects.push({mesh:ring,life:.40,duration:.40,ring:true,disposeMaterial:true});
  for (let index=bullets.length-1;index>=0;index--) {
    const b=bullets[index];
    if (b.hostile && planarDistance(b.mesh.position,ground)<4.0) {
      disposeEntity(b);
      bullets.splice(index,1);
    }
  }
  beep('pulse');
}

function pulse() {
  if (state==='fight' && clock.pulse<=0) {
    clock.pulse=8;
    fire(true);
  }
}

function planarDistance(a,b) { return Math.hypot(a.x-b.x,a.z-b.z); }

function enemyFire(enemy) {
  const point=enemy.group.position;
  const target=Math.atan2(ground.x-point.x,ground.z-point.z);
  const count=enemy.kind===4 ? (run.wave===10?14:10) : 3;
  for (let i=0;i<count;i++) {
    const angle=target+(enemy.kind===4?i*Math.PI*2/count:(i-1)*.15);
    const heading=new T.Vector3(Math.sin(angle),0,Math.cos(angle));
    const origin=new T.Vector3(point.x+heading.x*.64,.60,point.z+heading.z*.64);
    setShot({hostile:true,radius:enemy.kind===4?.14:.109,life:5},origin,heading,enemy.kind===4?4.65:5.55);
  }
}

function simulateEnemies(dt) {
  for (const e of enemies) {
    e.age+=dt;
    const p=e.group.position, dx=ground.x-p.x, dz=ground.z-p.z;
    const dist=Math.hypot(dx,dz);
    const toward=Math.atan2(dx,dz);
    let speed=e.speed;
    if (e.kind===1) {
      if (dist<4.7) e.heading+=Math.sin(e.age*7)*dt*4;
      e.heading+=Math.atan2(Math.sin(toward-e.heading),Math.cos(toward-e.heading))*dt*.55;
    } else if (e.kind===2) {
      e.tell-=dt;
      if (e.dash>0) {
        e.dash-=dt;
        speed=6.9;
      } else {
        e.heading=toward;
        if (e.tell<.46) speed=.21;
        if (e.tell<=0) { e.dash=.52; e.tell=2.3; }
      }
    } else {
      e.heading=toward;
      if (e.kind===3) speed*=dist>7.1 ? 1 : dist<3.6 ? -.85 : 0;
    }

    let mx=Math.sin(e.heading)*speed,mz=Math.cos(e.heading)*speed;
    for (const other of enemies) {
      if (other===e) continue;
      const ox=p.x-other.group.position.x, oz=p.z-other.group.position.z;
      const separation=e.radius+other.radius, distanceSq=ox*ox+oz*oz;
      if (distanceSq>.0001 && distanceSq<separation*separation) {
        const distance=Math.sqrt(distanceSq), strength=(separation-distance)*3.25/distance;
        mx+=ox*strength; mz+=oz*strength;
      }
    }

    move(p,mx*dt,mz*dt,e.radius*.77);
    if (Math.abs(mx)+Math.abs(mz)>.3 && intersectsWall(p.x+mx*.22,p.z+mz*.22,e.radius*.77)) {
      const side=Math.abs(p.x)<7 ? 1 : -1;
      move(p,-mz*dt*side,mx*dt*side,e.radius*.77);
    }
    const jiggle=.93 + .16*Math.sin(e.age*(e.kind===4?4.5:7.2)+e.phase)**2;
    const width=e.scale/Math.sqrt(jiggle);
    e.body.scale.set(width,e.scale*jiggle,width);
    e.body.rotation.y+=dt*(e.kind===4 ? .87 : 1.60);
    if (dist<e.radius+.31 && view.jump<(e.kind===4?.67:.39)) hitPlayer();
    if (state!=='fight') return;
    if (e.kind>=3) {
      e.shot-=dt;
      if (e.shot<=0) {
        e.shot=e.kind===4 ? (run.wave===10?1.21:1.53) : 2.08;
        enemyFire(e);
      }
    }
  }
}

const segment=new T.Vector3(), relative=new T.Vector3();
function distanceSquaredToShot(a,b,target) {
  segment.subVectors(b,a);
  relative.subVectors(target,a);
  const t=clamp(relative.dot(segment)/Math.max(.000001,segment.lengthSq()),0,1);
  return relative.addScaledVector(segment,-t).lengthSq();
}

const prior=new T.Vector3(), target=new T.Vector3();
function moveBullets(dt) {
  for (let index=bullets.length-1;index>=0;index--) {
    const b=bullets[index], position=b.mesh.position;
    prior.copy(position);
    position.addScaledVector(b.velocity,dt);
    b.life-=dt;
    let remove=b.life<=0 || position.y<.02 || position.y>9;
    const wallX=Math.abs(position.x)>arena.x, wallZ=Math.abs(position.z)>arena.z;
    const stoneWall=intersectsWall(position.x,position.z,0,position.y);
    if (!remove && (wallX || wallZ || stoneWall)) {
      if (b.bounce>0) {
        b.bounce--;
        if (wallX || (stoneWall && !intersectsWall(prior.x,position.z,0,position.y))) b.velocity.x*=-1;
        else b.velocity.z*=-1;
        if (wallX && wallZ) b.velocity.z*=-1;
        position.copy(prior);
        b.mesh.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),b.velocity.clone().normalize());
      } else {
        remove=true;
      }
    }
    if (!remove && b.hostile) {
      target.set(ground.x,.67+view.jump,ground.z);
      if (distanceSquaredToShot(prior,position,target)<(.31+b.radius)**2) {
        remove=true;
        hitPlayer();
      }
    } else if (!remove) {
      for (let i=enemies.length-1;i>=0;i--) {
        const e=enemies[i];
        if (b.hit.has(e)) continue;
        target.copy(e.group.position);
        target.y=e.scale*.86;
        if (distanceSquaredToShot(prior,position,target)>=(e.radius+b.radius)**2) continue;
        b.hit.add(e);
        e.hp-=b.damage;
        clock.hit=.15;
        burst(position,b.crit?3:0,3,.15);
        if (e.hp<=0) defeat(i);
        if (b.split>0) splitShot(b,position);
        if (b.pierce<=0) {
          remove=true;
          break;
        }
        b.pierce--;
      }
    }
    if (remove) {
      disposeEntity(b);
      bullets.splice(index,1);
    }
    if (state!=='fight') return;
  }
}

const up=new T.Vector3(0,1,0);
function splitShot(b,position) {
  for (const offset of [-.34,.34]) {
    const direction=b.velocity.clone().normalize().applyAxisAngle(up,offset);
    setShot({
      hostile:false,damage:b.damage*.54,radius:.067,life:.95,
      pierce:0,bounce:0,split:b.split-1,hit:new Set(b.hit)
    },position,direction,17.0);
  }
}

function defeat(index) {
  const e=enemies[index], boss=e.kind===4;
  run.kills++;
  run.coins+=boss ? 15 : 2;
  run.score+=boss ? 200 : 10;
  burst(e.group.position,boss?3:1,boss?18:7,e.scale);
  e.group.removeFromParent();
  enemies.splice(index,1);
  beep('hit');
}

function hitPlayer() {
  if (clock.invincible>0 || state!=='fight') return;
  const p=run.player;
  if (p.shield>0) p.shield--;
  else p.hp=Math.max(0,p.hp-1);
  clock.invincible=.79;
  clock.flash=.32;
  beep('hurt');
  if (p.hp===0) end(false);
}

function burst(position,kind,count,lift) {
  for (let i=0;i<count && effects.length<115;i++) {
    const mesh=graphics.mote(kind,.032+Math.random()*.055);
    mesh.position.copy(position);
    mesh.position.y+=lift*.59;
    const duration=.20+Math.random()*.32;
    effects.push({mesh,life:duration,duration,velocity:new T.Vector3((Math.random()-.5)*3.8,1.3+Math.random()*2.4,(Math.random()-.5)*3.8)});
  }
}

function updateEffects(dt) {
  for (let index=effects.length-1;index>=0;index--) {
    const effect=effects[index];
    effect.life-=dt;
    if (effect.life<=0) {
      disposeEntity(effect);
      effects.splice(index,1);
      continue;
    }
    const fraction=effect.life/effect.duration;
    if (effect.ring) {
      const size=.15+(1-fraction)*4.4;
      effect.mesh.scale.set(size,size,1);
      effect.mesh.material.opacity=fraction*.82;
    } else {
      effect.velocity.y-=dt*9;
      effect.mesh.position.addScaledVector(effect.velocity,dt);
      effect.mesh.scale.multiplyScalar(.99);
    }
  }
}

function tick(dt) {
  clock.invincible=Math.max(0,clock.invincible-dt);
  clock.pulse=Math.max(0,clock.pulse-dt);
  clock.flash=Math.max(0,clock.flash-dt);
  clock.hit=Math.max(0,clock.hit-dt);
  clock.banner=Math.max(0,clock.banner-dt);
  movePlayer(dt);
  clock.shot-=dt;
  if (clock.shot<=0 && (run.player.auto || firing || touch.firing)) {
    clock.shot=1/run.player.rate;
    fire();
  }
  if (remaining>0 && enemies.length<enemyLimit) {
    spawnDelay-=dt;
    if (spawnDelay<=0) {
      spawnEnemy();
      spawnDelay=pattern.interval;
    }
  }
  simulateEnemies(dt);
  if (state!=='fight') return;
  moveBullets(dt);
  if (state!=='fight') return;
  updateEffects(dt);
  if (remaining===0 && enemies.length===0) finishWave();
}

function loop(timestamp) {
  const dt = frame ? Math.min(.075,(timestamp-frame)/1000) : 0;
  frame=timestamp;
  clock.now+=dt;
  if (titleBackdrop()) graphics.setTitleView(clock.now);
  if (state==='fight') {
    applyMouseTurn(dt);
    const steps=Math.max(1,Math.ceil(dt/.018));
    for (let i=0;i<steps && state==='fight';i++) tick(dt/steps);
    if (state==='fight') {
      refreshHud();
      get('damage').style.opacity=String(clock.flash*2.05);
      get('reticle').classList.toggle('hit',clock.hit>0);
      get('wave-banner').style.opacity=String(Math.min(1,clock.banner*1.4));
    }
  }
  graphics.draw();
  requestAnimationFrame(loop);
}

function titleScreen() {
  resetEffects();
  show('title');
}

function resume() {
  if (state==='pause') {
    wakeSound();
    show('fight');
    capture();
  }
}

function pause() {
  if (state==='fight') show('pause');
}

document.addEventListener('pointerlockerror',() => {
  if (lockRequest?.legacy) lockingFailed();
});
document.addEventListener('pointerlockchange',() => {
  pendingMouseTurn.set(0,0);
  if (document.pointerLockElement===canvas) {
    if (state!=='fight' || touchMode) {
      document.exitPointerLock();
      return;
    }
    lockRequest=null;
    fallback=false;
    mouseLockedAt=performance.now();
    return;
  }
  mouseLockedAt=-Infinity;
  if (!touchMode && !fallback && !lockRequest) pause();
});
document.addEventListener('pointerdown',event => {
  if (state!=='title' || event.pointerType!=='touch' || touchMode) return;
  touchMode=true;
  updateControlMode();
  graphics?.setTouchMode(true);
},true);
window.addEventListener('blur',pause);
document.addEventListener('visibilitychange',() => { if(document.hidden) pause(); });
window.addEventListener('keydown',event => {
  const {code}=event;
  if (!actionKeys.has(code)) return;
  if (fullscreenHelp.open || event.target===fullscreenButton) return;
  if (state!=='fight' && ['Space','Enter'].includes(code) && event.target instanceof HTMLButtonElement) return;
  event.preventDefault();
  if (state==='fight') keys.add(code);
  if (event.repeat) return;
  if (state==='fight') {
    if (code==='Space') jump();
    if (code==='KeyF') toggleAuto();
    if (code==='KeyE') pulse();
    if (code==='Escape') pause();
    return;
  }
  if (code==='Escape' && state==='settings') show(settingsOrigin);
  if (code==='Enter') {
    if (state==='title' || state==='result') newGame();
    else if (state==='shop') nextWave();
    else resume();
  }
  if (state==='shop' && code.startsWith('Digit')) purchase(Number(code.slice(-1))-1);
});
window.addEventListener('keyup',event => { keys.delete(event.code); });
window.addEventListener('mousemove',event => {
  if (touchMode || state!=='fight') return;
  if (document.pointerLockElement===canvas) {
    if (!lockRequest) {
      const limit=performance.now()-mouseLockedAt<85 ? 70 : 300;
      queueMouseTurn(event.movementX,event.movementY,limit);
    }
    return;
  }
  if (!fallback || !aimDrag) return;
  if (!(event.buttons & 1)) {
    firing=aimDrag=false;
    dragPosition=null;
    return;
  }
  const previous=dragPosition;
  dragPosition={x:event.clientX,y:event.clientY};
  if (previous) queueMouseTurn(dragPosition.x-previous.x,dragPosition.y-previous.y);
});
window.addEventListener('mousedown',event => {
  if (touchMode || state!=='fight' || event.target!==canvas) return;
  if (event.button===0) {
    firing=true;
    aimDrag=fallback;
    if (fallback) dragPosition={x:event.clientX,y:event.clientY};
  }
  if (event.button===2) pulse();
});
window.addEventListener('mouseup',event => {
  if (event.button===0) {
    firing=aimDrag=false;
    dragPosition=null;
  }
});
window.addEventListener('mouseout',event => {
  if (fallback && !event.relatedTarget) dragPosition=null;
});
canvas.addEventListener('contextmenu',event => event.preventDefault());

get('start').addEventListener('click',newGame);
get('next').addEventListener('click',nextWave);
get('restart').addEventListener('click',newGame);
get('resume').addEventListener('click',resume);
get('quit').addEventListener('click',titleScreen);
get('menu').addEventListener('click',titleScreen);
get('title-settings').addEventListener('click',() => openSettings('title'));
get('pause-settings').addEventListener('click',() => openSettings('pause'));
get('settings-back').addEventListener('click',() => show(settingsOrigin));
fullscreenButton.addEventListener('pointerup',event => {
  if (event.button===0) toggleFullscreen();
});
fullscreenButton.addEventListener('click',event => {
  if (event.detail===0 && !event.pointerType) toggleFullscreen();
});
document.addEventListener('fullscreenchange',refreshFullscreen);
document.addEventListener('webkitfullscreenchange',refreshFullscreen);
updateControlMode();

try {
  graphics=createGraphics(canvas,touchMode);
  graphics.gun.visible=false;
  requestAnimationFrame(loop);
  await graphics.modelLoad;
  loaded=true;
  graphics.title(titleBackdrop());
  get('start').disabled=false;
  get('start').textContent='开始游戏';
} catch (error) {
  get('start').textContent='无法启动';
  get('error').hidden=false;
  get('error').textContent=graphics ? '模型加载失败，请刷新页面重试。' : '需要支持 WebGL 2 的浏览器，请更新手机浏览器或用电脑打开。';
  console.error(error);
}
