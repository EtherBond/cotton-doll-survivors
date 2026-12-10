import * as T from 'three';
import { GLTFLoader } from './vendor/loaders/GLTFLoader.js';

export const arena = { x: 10, z: 17.5 };
export const clamp = T.MathUtils.clamp;
export const obstacles = [
  {x: -6.6, z: -7.7, w: 1.5, d: 3.2, h: 1.12},
  {x: 6.8, z: -1.3, w: 1.6, d: 2.8, h: 1.22},
  {x: -6.8, z: 6.0, w: 1.8, d: 2.5, h: 1.02},
  {x: 6.0, z: 9.8, w: 2.1, d: 1.4, h: 1.0}
];

const palette = ['#789cac', '#648599', '#8aa6ac', '#586e89', '#a2b7ad'];
const material = (color, options = {}) => new T.MeshStandardMaterial({color, roughness: .91, ...options});
const cube = new T.BoxGeometry(1, 1, 1);
const cone = new T.ConeGeometry(1, 1, 5);
const cylinder = new T.CylinderGeometry(.72, 1, 1, 6);
const stone = [cube, new T.DodecahedronGeometry(.62, 0)];

function part(parent, geometry, mat, x, y, z, w = 1, h = 1, d = 1) {
  const mesh = new T.Mesh(geometry, mat);
  mesh.position.set(x, y, z);
  mesh.scale.set(w, h, d);
  parent.add(mesh);
  return mesh;
}

function generator(seed) {
  return () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function stamp(scene, geometry, entries) {
  const instanced = new T.InstancedMesh(geometry, material('#ffffff', {flatShading:true}), entries.length);
  const object = new T.Object3D();
  const color = new T.Color();
  entries.forEach(([x,y,z,w,h,d,yaw,tint], index) => {
    object.position.set(x,y,z);
    object.scale.set(w,h,d);
    object.rotation.y = yaw;
    object.updateMatrix();
    instanced.setMatrixAt(index, object.matrix);
    instanced.setColorAt(index, color.set(tint));
  });
  instanced.computeBoundingSphere();
  scene.add(instanced);
}

function buildArena(scene) {
  const random = generator(297);
  const range = (a,b) => a+(b-a)*random();
  const choose = list => list[Math.floor(random()*list.length)];
  const terrain = material('#535878');
  const floor = material('#958a86');
  part(scene, cube, terrain, 0, -.25, 0, 220, .25, 220);
  part(scene, cube, floor, 0, -.111, 0, 21.8, .22, 36.7);

  const stones = [], tiles = [], rock = [], greens = [], trunks = [], accents = [];
  for (let z=-17; z<18; z+=2) {
    for (let x=-10; x<10; x+=2) {
      const tint = choose(['#a29790','#8c8382','#9a908d','#b3a395','#837f86']);
      tiles.push([x+.99,-.006,z,1.97,.019,1.96,0,tint]);
    }
  }
  const block = (x,y,z,w,h,d) => stones.push([x,y,z,w,h,d,range(-.04,.04),choose(palette)]);
  for (let row = 0; row < 4; row++) {
    for (const side of [-1, 1]) {
      for (let z=-17.7; z<=17.75; z+=1.25) {
        if (row > 1 && random() > .68) continue;
        block(side * 10.65,.25+row*.46,z+(row % 2)*.57,.9,.44,range(1.11,1.21));
      }
      for (let x=-10.2; x<=10.4; x+=1.21) {
        if (row > 1 && random() > .72) continue;
        block(x+(row % 2)*.54,.25+row*.46,side*18.25,1.17,.44,.96);
      }
    }
  }
  obstacles.forEach(({x,z,w,d,h}) => {
    block(x,.20,z,w,.40,d);
    block(x,.62,z,w*.94,.43,d*.91);
    block(x,h-.11,z,w*1.12,.25,d*1.09);
  });
  const lantern = new T.MeshBasicMaterial({color:'#b9fbea'});
  for (const [x,z] of [[-9.65,-14],[9.65,-14],[-9.65,14],[9.65,14],[-9.65,0],[9.65,0]]) {
    block(x,.39,z, .86,.78,.86);
    block(x,.96,z, .53,.38,.52);
    part(scene, cube, lantern, x, 1.25, z, .38, .27, .38);
    block(x,1.47,z, .58,.16,.57);
  }

  for (let i=0; i<135; i++) {
    const x=range(-49,49), z=range(-57,49);
    if (Math.abs(x)<12.5 && Math.abs(z)<20) continue;
    const size=range(.75,2.05);
    const tint=choose(['#3f7f72','#4c7d7a','#487e6a','#5d9c82','#3d636d']);
    trunks.push([x,.6*size,z,.22*size,1.25*size,.26*size,0,'#55475d']);
    for (let j=0;j<3;j++) {
      const width=(1.3-j*.27)*size;
      greens.push([x,(1.35+j*.7)*size,z,width,1.65*size,width,j*.8,tint]);
    }
    rock.push([x+range(-1,1),.19,z+range(-1,1),size,.5,size*.7,range(0,6.28),choose(palette)]);
  }
  for (let i=0;i<122;i++) {
    const x = range(-10.2,10.2), z = range(-17.8,17.8);
    if (Math.abs(x) < 8.2 && Math.abs(z) < 16.2 && random() > .18) continue;
    const size = range(.09,.35);
    accents.push([x,size*.55,z,size*.52,size,size*.48,range(0,6),choose(['#819d83','#54766b','#b48d80','#8fb093'])]);
    if (random() > .7) rock.push([x,.09,z,size*.85,size*.36,size*.92,range(0,6),choose(palette)]);
  }
  for (const x of [-9.7,9.7]) {
    for (let z=-12;z<=12;z+=12) {
      block(x,1.35,z,.7,2.7,.73);
      block(x,2.74,z,1.06,.2,1.05);
    }
  }
  stamp(scene,cube,tiles);
  stamp(scene,cube,stones);
  stamp(scene,stone[1],rock);
  stamp(scene,cylinder,trunks);
  stamp(scene,cone,greens);
  stamp(scene,cone,accents);
  const arenaRing = part(scene,new T.RingGeometry(3.0,3.045,36),new T.MeshBasicMaterial({color:'#b3b1ae',opacity:.68,transparent:true}),0,.012,0);
  arenaRing.rotation.x = -Math.PI/2;
}

function createGun(camera) {
  const gun = new T.Group();
  gun.scale.setScalar(.78);
  camera.add(gun);
  const dark = material('#273346');
  const metal = material('#586d84', {metalness:.12,roughness:.55});
  const suede = material('#a35e63');
  const brass = material('#dcb584', {metalness:.22,roughness:.5});
  const glow = new T.MeshBasicMaterial({color:'#a9fee2'});
  part(gun,cube,dark,0,0,0,.24,.22,.48);
  part(gun,cube,metal,0,.047,-.19,.27,.15,.52);
  part(gun,cube,suede,-.005,-.15,.11,.15,.27,.17).rotation.x = -.26;
  part(gun,cube,metal,0,-.02,.24,.22,.12,.29);
  part(gun,cube,brass,0,.05,-.45,.185,.16,.14);
  part(gun,cube,dark,0,.052,-.55,.125,.115,.15);
  part(gun,cube,glow,0,.077,-.63,.065,.027,.02);
  part(gun,cube,glow,-.138,.057,-.17,.012,.05,.27);
  part(gun,cube,glow,.138,.057,-.17,.012,.05,.27);
  for (let i=0;i<4;i++) part(gun,cube,dark,0,.142,-.31+i*.078,.225,.032,.036);
  const muzzle = new T.Object3D();
  muzzle.position.set(0,.05,-.65);
  gun.add(muzzle);
  const flash = part(gun,new T.OctahedronGeometry(.093),new T.MeshBasicMaterial({color:'#d6ffe4'}),0,.05,-.67,1,1,1.5);
  flash.visible=false;
  return {gun,muzzle,flash};
}

const orb = new T.SphereGeometry(1, 7, 5);
const shape = new T.IcosahedronGeometry(1,0);
const shotMaterials = {
  player:new T.MeshBasicMaterial({color:'#9dffe2'}),
  hostile:new T.MeshBasicMaterial({color:'#ff8aa8'}),
  crit:new T.MeshBasicMaterial({color:'#ffe290'})
};
const effectsMaterials = ['#fff6df','#d6b2ff','#93f1cf','#ffc285'].map(color => new T.MeshBasicMaterial({color}));
const rings = new T.RingGeometry(.94,1,48);
const ringMaterial = new T.MeshBasicMaterial({color:'#b7ffd9',transparent:true,opacity:.84,side:T.DoubleSide,depthWrite:false});

export function createGraphics(canvas, touchMode=false) {
  const renderer = new T.WebGLRenderer({canvas, antialias:!touchMode, powerPreference:touchMode?'low-power':'high-performance'});
  renderer.outputColorSpace = T.SRGBColorSpace;
  renderer.toneMapping = T.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.22;
  const scene = new T.Scene();
  scene.background = new T.Color('#9a8ebd');
  scene.fog = new T.FogExp2('#aca0c6',.027);
  const camera = new T.PerspectiveCamera(69,1,.04,105);
  camera.rotation.order = 'YXZ';
  scene.add(camera);
  scene.add(new T.HemisphereLight('#e3d7ff','#c6ada1',2.05));
  const sunlight = new T.DirectionalLight('#ffe5cb',2.25);
  sunlight.position.set(-10,17,2);
  scene.add(sunlight);
  const rim = new T.DirectionalLight('#9ae2ff',.7);
  rim.position.set(8,4,-12);
  scene.add(rim);

  const sky = new T.Mesh(new T.SphereGeometry(94,32,18),new T.ShaderMaterial({
    side:T.BackSide,depthWrite:false,
    vertexShader:'varying vec3 vDirection;void main(){vDirection=position;gl_Position=projectionMatrix*modelViewMatrix*vec4(position,1.);}',
    fragmentShader:[
      'varying vec3 vDirection;void main(){ vec3 d=normalize(vDirection);',
      'float f=smoothstep(-.06,.69,d.y);',
      'vec3 sky=mix(vec3(.79,.56,.63),vec3(.28,.32,.59),f);',
      'float sun=pow(max(dot(d,normalize(vec3(-.30,.25,-.94))),0.),70.);',
      'gl_FragColor=vec4(sky+sun*vec3(.25,.22,.13),1.); }'
    ].join('\n')
  }));
  sky.renderOrder=-20;
  scene.add(sky);
  buildArena(scene);
  const hands = createGun(camera);

  const shadowCanvas = document.createElement('canvas');
  shadowCanvas.width=shadowCanvas.height=64;
  const ctx=shadowCanvas.getContext('2d');
  const gradient=ctx.createRadialGradient(32,32,0,32,32,28);
  gradient.addColorStop(0,'rgba(32,20,45,.64)');
  gradient.addColorStop(1,'rgba(32,20,45,0)');
  ctx.fillStyle=gradient;
  ctx.fillRect(0,0,64,64);
  const shadowMap = new T.CanvasTexture(shadowCanvas);
  const shadowMat = new T.MeshBasicMaterial({map:shadowMap,transparent:true,depthWrite:false});
  const shadowGeo = new T.PlaneGeometry(2,2);
  const models = [];
  const loader = new GLTFLoader();
  const bossIndex=3;
  const loadDoll=id => loader.loadAsync('./assets/doll-'+String(id).padStart(2,'0')+'.glb');
  const modelLoad=Promise.all([0,1,3,6].map(loadDoll)).then(results => {
    for (const resource of results) models.push(resource.scene);
  });
  modelLoad.then(async () => {
    for (const id of [2,4,7,10]) {
      try {
        models.push((await loadDoll(id)).scene);
      } catch (error) {
        console.warn('Extra doll could not be loaded',id,error);
      }
    }
  }, () => {});
  const props = [];
  let titlePose = false;

  function doll(variant, scale) {
    const group = new T.Group();
    const body = models[variant % models.length].clone();
    group.add(body);
    const shadow = part(group,shadowGeo,shadowMat,0,.026,0);
    shadow.rotation.x=-Math.PI/2;
    shadow.scale.setScalar(scale);
    body.scale.setScalar(scale);
    scene.add(group);
    return {group,body,scale};
  }

  function enemyDoll(isBoss,scale) {
    if (isBoss) return doll(bossIndex,scale);
    const index=Math.floor(Math.random()*(models.length-1));
    return doll(index>=bossIndex ? index+1 : index,scale);
  }

  function title(active) {
    if (titlePose === active) return;
    titlePose = active;
    if (active) {
      const main = doll(0,1.50);
      main.group.position.set(2.75,0,.05);
      const left = doll(2,1.14);
      left.group.position.set(.84,0,-1.8);
      const right = doll(1,1.08);
      right.group.position.set(5.4,0,-2.0);
      props.push(main,left,right);
      main.body.rotation.y=Math.PI;
    } else {
      for (const prop of props) prop.group.removeFromParent();
      props.length=0;
    }
  }

  function setTitleView(time) {
    const aspect = camera.aspect;
    const portrait=touchMode && aspect<.9;
    const shift = portrait ? 2.1 : aspect < 1.1 ? 1.0 : 0;
    camera.position.set(.25+Math.sin(time*.28)*.24+shift,1.37,portrait?4.0:4.8);
    camera.lookAt(.65+shift,portrait?.28:1.13,-.8);
    props.forEach(({body,scale},index) => {
      body.rotation.y=Math.PI+.12+index*.28+Math.sin(time*.65+index)*.33;
      body.scale.set(scale,scale*(1+Math.sin(time*2.2+index)*.042),scale);
    });
  }

  function resize() {
    const {clientWidth:w,clientHeight:h}=canvas;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio||1,touchMode?1:1.45));
    renderer.setSize(w, h, false);
    camera.aspect = w / Math.max(1,h);
    camera.fov = touchMode && camera.aspect < .85 ? 78 : 69;
    camera.updateProjectionMatrix();
  }
  window.addEventListener('resize',resize);
  resize();

  return {
    canvas, scene, camera, ...hands, modelLoad, enemyDoll, title, setTitleView,
    setTouchMode: active => { touchMode=active; resize(); },
    draw: () => renderer.render(scene,camera),
    bullet: (kind, radius) => part(scene,orb,shotMaterials[kind],0,0,0,radius,radius,radius),
    mote: (kind, radius) => part(scene,shape,effectsMaterials[kind],0,0,0,radius,radius,radius),
    ring: () => {
      const mesh = part(scene,rings,ringMaterial.clone(),0,.029,0);
      mesh.rotation.x=-Math.PI/2;
      return mesh;
    }
  };
}
