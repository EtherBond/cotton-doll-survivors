export function touchControls({canvas, look, jump, pulse, toggleAuto, pause, isActive}) {
  const stick=document.getElementById('move-stick');
  const knob=document.getElementById('stick-knob');
  const fire=document.getElementById('touch-fire');
  const controls={x:0,y:0,firing:false,reset};
  let moveId=null, lookId=null, fireId=null, lookTarget=null, lastX=0, lastY=0;

  function moveStick(event) {
    const bounds=stick.getBoundingClientRect();
    const radius=bounds.width*.31;
    const x=(event.clientX-bounds.left-bounds.width/2)/radius;
    const y=(event.clientY-bounds.top-bounds.height/2)/radius;
    const distance=Math.hypot(x,y);
    const scale=Math.max(0,Math.min(1,(distance-.11)/.89))/Math.max(distance,.001);
    controls.x=x*scale;
    controls.y=y*scale;
    knob.style.transform='translate('+controls.x*radius+'px,'+controls.y*radius+'px)';
  }

  function centerStick() {
    controls.x=controls.y=0;
    knob.style.transform='';
  }

  function beginLook(event) {
    lookId=event.pointerId;
    lookTarget=event.currentTarget;
    lastX=event.clientX;
    lastY=event.clientY;
  }

  function reset() {
    const captures=[[stick,moveId],[lookTarget,lookId],[fire,fireId]];
    moveId=lookId=fireId=null;
    lookTarget=null;
    controls.firing=false;
    delete fire.dataset.held;
    centerStick();
    for (const [element,id] of captures) {
      if (element && id!==null && element.hasPointerCapture(id)) element.releasePointerCapture(id);
    }
  }

  stick.addEventListener('pointerdown',event => {
    if (!isActive() || moveId!==null) return;
    event.preventDefault();
    moveId=event.pointerId;
    stick.setPointerCapture(moveId);
    moveStick(event);
  });
  stick.addEventListener('pointermove',event => {
    if (event.pointerId===moveId && isActive()) moveStick(event);
  });

  canvas.addEventListener('pointerdown',event => {
    if (!isActive() || lookId!==null) return;
    event.preventDefault();
    beginLook(event);
    canvas.setPointerCapture(lookId);
  });
  fire.addEventListener('pointerdown',event => {
    if (!isActive() || fireId!==null) return;
    event.preventDefault();
    fireId=event.pointerId;
    fire.setPointerCapture(fireId);
    controls.firing=true;
    fire.dataset.held='';
    if (lookId===null) beginLook(event);
  });

  fire.addEventListener('keydown',event => {
    if (!isActive() || !['Space','Enter'].includes(event.code)) return;
    event.preventDefault();
    event.stopPropagation();
    controls.firing=true;
  });
  fire.addEventListener('keyup',event => {
    if (['Space','Enter'].includes(event.code) && fireId===null) controls.firing=false;
  });
  fire.addEventListener('blur',() => { if (fireId===null) controls.firing=false; });

  for (const target of [canvas,fire]) {
    target.addEventListener('pointermove',event => {
      if (event.pointerId!==lookId || !isActive()) return;
      look(event.clientX-lastX,event.clientY-lastY);
      lastX=event.clientX;
      lastY=event.clientY;
    });
  }
  for (const target of [stick,canvas,fire]) {
    for (const type of ['pointerup','pointercancel','lostpointercapture']) {
      target.addEventListener(type,event => {
        if (event.pointerId===moveId) { moveId=null; centerStick(); }
        if (event.pointerId===lookId) { lookId=null; lookTarget=null; }
        if (event.pointerId===fireId) {
          fireId=null;
          controls.firing=false;
          delete fire.dataset.held;
        }
      });
    }
  }

  for (const [id,action] of [['touch-jump',jump],['touch-pulse',pulse],['touch-auto',toggleAuto],['touch-pause',pause]]) {
    const button=document.getElementById(id);
    // A second touch may never produce a click while the first one holds the stick.
    button.addEventListener('pointerdown',event => {
      if (!isActive() || event.button!==0) return;
      event.preventDefault();
      action();
    });
    button.addEventListener('keydown',event => {
      if (!isActive() || !['Space','Enter'].includes(event.code)) return;
      event.preventDefault();
      event.stopPropagation();
      if (!event.repeat) action();
    });
    button.addEventListener('click',event => {
      if (event.detail===0 && !event.pointerType && isActive()) action();
    });
  }
  return controls;
}
