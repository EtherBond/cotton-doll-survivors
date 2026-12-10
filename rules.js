export const totalWaves = 10;
export const actionKeys = new Set(['KeyW','KeyA','KeyS','KeyD','Space','KeyF','KeyE','Escape','Enter','Digit1','Digit2','Digit3','Digit4']);
const add = (key, amount) => p => { p[key] += amount; };
const multiply = (key, amount) => p => { p[key] *= amount; };

export const upgrades = [
  {name:'重装弹药', text:'子弹伤害提高 25%。', apply:multiply('damage',1.25)},
  {name:'快速供弹', text:'射速提高 18%。', apply:multiply('rate',1.18)},
  {name:'缝补背心', text:'生命上限 +1，立刻回满。', apply:p => { p.maxHp++; p.hp=p.maxHp; }},
  {name:'棉絮护盾', text:'抵挡下一次伤害。', apply:add('shield',1)},
  {name:'额外弹道', text:'每次射击多发射 1 颗子弹。', apply:add('shots',1), cap:p => p.shots >= 7},
  {name:'穿针引线', text:'子弹可额外穿透 1 只敌人。', apply:add('pierce',1), cap:p => p.pierce >= 4},
  {name:'弹跳弹头', text:'子弹撞墙后可额外反弹 1 次。', apply:add('bounce',1), cap:p => p.bounce >= 4},
  {name:'分线纱弹', text:'子弹命中后向两侧分裂。', apply:add('split',1), cap:p => p.split >= 2},
  {name:'瞄准训练', text:'暴击概率提高 10 个百分点。', apply:p => { p.crit=Math.min(.7,p.crit+.1); }, cap:p => p.crit >= .6999},
  {name:'传奇 · 七线火力', text:'弹数 +2，伤害提高 20%。', legendary:true,
    apply:p => { p.shots=Math.min(7,p.shots+2); p.damage*=1.2; }}
];

export function newRun() {
  return {
    wave:0, coins:0, kills:0, score:0, purchases:0, offers:[],
    player:{hp:5,maxHp:5,shield:0,damage:12,rate:5,shots:1,pierce:0,bounce:0,split:0,crit:.06,auto:true}
  };
}

export function waveSetup(wave) {
  return {
    count:13 + wave*4,
    boss:wave===5 || wave===totalWaves,
    interval:Math.max(.30,.78-.04*wave)
  };
}

export function chooseOffers(run, random = Math.random) {
  const options = upgrades.slice(0,9).map((_,index) => index);
  run.offers = [];
  for (let index=0;index<3;index++) {
    run.offers.push({id:options.splice(Math.floor(random()*options.length),1)[0],sold:false});
  }
  run.offers.push({id:9,sold:false});
}

export function offerCost(run, offer) {
  return (10+run.wave*3+run.purchases*2) * (upgrades[offer.id].legendary ? 2 : 1);
}

export function buyUpgrade(run, index) {
  const offer=run.offers[index];
  if (!offer || offer.sold) return '这件商品已售出。';
  const upgrade=upgrades[offer.id];
  const cost=offerCost(run,offer);
  if (upgrade.cap?.(run.player)) return '这项升级已达上限。';
  if (run.coins < cost) return '金币不足。';
  upgrade.apply(run.player);
  run.coins-=cost;
  run.purchases++;
  offer.sold=true;
  return '已购买 ' + upgrade.name;
}

export function enemyStats(kind, wave, elite) {
  const speed = [1.92,2.85,1.42,1.57,.96][kind];
  const normal = (kind===3 ? 45 : 34) * (1+(wave-1)*.156);
  const baseHp = kind===4 ? (wave===5 ? 900 : 2400) : normal;
  return { speed:speed*(elite?1.12:1), hp:Math.round(baseHp*(elite?1.5:1)) };
}
