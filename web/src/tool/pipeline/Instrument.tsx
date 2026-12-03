import { useEffect, useRef, useState } from "react";
import * as T from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";
import { AGENT_ORDER, type AgentUpdate } from "@/lib/api";
import { NODE_TITLE } from "./geometry";

const stops = [[-3.5,1],[-3.5,-2],[0,-2],[3.5,-2],[3.5,1]];

export default function Instrument({updates, reducedMotion, finished, onDelivered}: {updates: AgentUpdate[]; reducedMotion: boolean; finished: boolean; onDelivered: () => void}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const wake = useRef<() => void>(() => {});
  const [unsupported,setUnsupported] = useState(false);
  const last = updates.at(-1);
  const reportIndex = AGENT_ORDER.indexOf("report");
  const target = finished ? reportIndex : last ? AGENT_ORDER.indexOf(last.agent) : -1;
  const state = useRef({target,status:last?.status,reducedMotion});
  useEffect(()=>{
    if (unsupported && target === reportIndex) onDelivered();
  }, [unsupported,target,reportIndex,onDelivered]);
  useEffect(()=>{
    state.current={target,status:last?.status,reducedMotion};
    wake.current();
  },[target,last?.status,reducedMotion]);

  useEffect(()=>{
    const el=canvas.current;
    if(!el)return;
    let gl:T.WebGLRenderer;
    try {gl=new T.WebGLRenderer({canvas:el,antialias:true});}
    catch {setUnsupported(true);return;}
    gl.setPixelRatio(Math.min(devicePixelRatio,1.6));
    gl.shadowMap.enabled=true;
    gl.shadowMap.type=T.PCFSoftShadowMap;
    const scene=new T.Scene();
    scene.background=new T.Color(0xacc8cb);
    const camera=new T.OrthographicCamera(-6,6,4,-4,.1,70);
    camera.position.set(4,10,16);
    const orbit=new OrbitControls(camera,el);
    orbit.target.set(0,.85,-.4); orbit.enablePan=false; orbit.enableZoom=false;
    orbit.minPolarAngle=.55; orbit.maxPolarAngle=1.15;
    orbit.minAzimuthAngle=-.65; orbit.maxAzimuthAngle=.65; orbit.update();
    scene.add(new T.HemisphereLight(0xfff8e9,0x809fa5,2));
    const sun=new T.DirectionalLight(0xffdfad,3);sun.position.set(-5,10,6);sun.castShadow=true;
    Object.assign(sun.shadow.camera,{left:-8,right:8,top:8,bottom:-8});sun.shadow.camera.updateProjectionMatrix();
    sun.shadow.mapSize.set(1024,1024);sun.shadow.normalBias=.025;scene.add(sun);
    const cube=new T.BoxGeometry(), mats=new Map<number,T.MeshStandardMaterial>();
    function box(p:T.Object3D,c:number,x:number,y:number,z:number,w:number,h:number,d:number){
      if(!mats.has(c))mats.set(c,new T.MeshStandardMaterial({color:c,roughness:.72}));
      const m=new T.Mesh(cube,mats.get(c));m.scale.set(w,h,d);m.position.set(x,y,z);
      m.castShadow=m.receiveShadow=true;p.add(m);return m;
    }
    const iron=0x293f49, plank=0xa88052;
    box(scene,iron,0,-.3,0,11,.5,7);
    box(scene,0xd0c4ab,0,-.035,0,10.9,.13,6.9);
    box(scene,0x64868b,0,.65,-3.45,11,1.4,.16);
    for(let i=-4;i<=4;i+=2)box(scene,iron,i,.7,-3.33,.08,1.4,.09);
    // The belt connects every bench in traversal order.
    stops.slice(1).forEach(([x,z],i)=>{
      const [a,b]=stops[i],len=Math.hypot(x-a,z-b);
      const belt=new T.Group();scene.add(belt);belt.position.set((a+x)/2,0,(b+z)/2);
      belt.rotation.y=Math.atan2(x-a,z-b);
      box(belt,iron,0,.69,0,.54,.15,len);
      for(let k=.15;k<len;k+=.28)box(belt,0x7a9192,0,.78,k-len/2,.45,.025,.052);
    });
    const textures:T.CanvasTexture[]=[];
    const signs:T.SpriteMaterial[]=[];
    function sign(text:string,x:number,z:number){
      const c=document.createElement("canvas");c.width=512;c.height=80;
      const ctx=c.getContext("2d")!;ctx.fillStyle="#192f3a";ctx.fillRect(0,0,512,80);
      ctx.font="bold 38px system-ui";ctx.fillStyle="#f6f4e8";ctx.textAlign="center";ctx.fillText(text,256,54);
      const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;textures.push(tex);
      const mat=new T.SpriteMaterial({map:tex}); signs.push(mat);
      const sprite=new T.Sprite(mat);sprite.position.set(x,2.23,z);sprite.scale.set(1.95,.31,1);scene.add(sprite);
    }
    const crew=stops.map(([x,z],i)=>{
      const worker=new T.Group();scene.add(worker);worker.position.set(x,0,z-.59);
      const fabric=[0x386e89,0x41816e,0x865f8c,0xb16c42,0x536eaa][i];
      const skin=[0xc3906e,0x976343,0xe8b18c,0xb97b59,0xca9675][i];
      for(const s of [-1,1]){box(worker,iron,s*.12,.28,0,.19,.49,.2);box(worker,0x273239,s*.12,.08,.045,.2,.13,.28);}
      box(worker,fabric,0,.73,0,.54,.55,.31);
      box(worker,0xe8cba0,0,.72,.17,.33,.37,.035);
      box(worker,skin,0,1.23,0,.43,.46,.38);
      box(worker,0x493a35,0,1.45,-.025,.46,.14,.41);
      box(worker,fabric,0,1.53,.025,.51,.08,.48);
      for(const s of [-1,1])box(worker,iron,s*.105,1.26,.194,.043,.045,.02);
      const arms=[-1,1].map(s=>{
        const arm=new T.Group();arm.position.set(s*.31,.92,0);worker.add(arm);
        box(arm,fabric,0,-.13,0,.17,.28,.19);box(arm,skin,0,-.3,.08,.15,.18,.25);return arm;
      });
      box(scene,plank,x,.72,z,1.35,.12,.78);
      for(const s of [-1,1])box(scene,iron,x+s*.53,.35,z,.1,.7,.56);
      sign(NODE_TITLE[AGENT_ORDER[i]]+" Agent",x,z-.65);
      return arms;
    });
    const parcel=new T.Group();scene.add(parcel);
    box(parcel,0xc28b4c,0,.16,0,.48,.32,.37);
    const lids=[-1,1].map(s=>{
      const hinge=new T.Group();hinge.position.set(s*.24,.32,0);parcel.add(hinge);
      box(hinge,0xe4b477,-s*.12,0,0,.24,.035,.37);return hinge;
    });
    box(parcel,0xf9f3cf,0,.16,.19,.19,.12,.012);
    let position=state.current.target,frame=0,previous=performance.now(),visible=true;
    const handoffSeconds = 1.35;
    const inspectionSeconds = 0.85;
    let pauseRemaining = inspectionSeconds;
    let delivered = false;
    function draw(){
      cancelAnimationFrame(frame);if(!visible && position===state.current.target && !state.current.reducedMotion && position!==reportIndex)return;
      const now=performance.now(),dt=Math.min((now-previous)/1000,.08);previous=now;
      const {target,status,reducedMotion}=state.current;
      if(position<0 || reducedMotion || target<position)position=target;
      else if (Number.isInteger(position) && pauseRemaining > 0) {
        pauseRemaining = Math.max(0, pauseRemaining - dt);
      } else if (position < target) {
        const nextBench = Math.floor(position) + 1;
        position = Math.min(nextBench, position + dt / handoffSeconds);
        if (position === nextBench) pauseRemaining = inspectionSeconds;
      }
      parcel.visible=position>=0;
      const i=Math.max(0,Math.floor(position)),fraction=Math.max(0,position-i);
      const [x,z]=stops[i],[a,b]=stops[Math.min(i+1,4)];
      parcel.position.set(x+(a-x)*fraction,.8,z+(b-z)*fraction);
      const active=(position===target && status==="working") ||
        (position>=0 && position<target && fraction===0 && pauseRemaining>0);
      const motion=active && !reducedMotion ? (1+Math.sin(now*.0016))/2 : 0;
      lids.forEach((hinge,k)=>hinge.rotation.z=(k?1:-1)*(active?.45+motion*.85:0));
      crew.forEach((arms,j)=>arms.forEach((arm,k)=>{
        const passing=fraction>0 && (j===i || j===i+1);
        arm.rotation.x=active && i===j ? -.85-motion*.48 : passing ? -.85*Math.sin(fraction*Math.PI) : -.1;
        arm.rotation.z=active && i===j ? (k?-.18:.18) : 0;
      }));
      if (visible) gl.render(scene,camera);
      if (position === reportIndex && !delivered) { delivered = true; onDelivered(); }
      if(!reducedMotion && (position!==target || (visible && active)))frame=requestAnimationFrame(draw);
    }
    wake.current=draw;orbit.addEventListener("change",draw);
    const observer=new ResizeObserver(()=>{
      const {width,height}=el.getBoundingClientRect();if(!width||!height)return;
      const half=Math.max(3.5,6.15*height/width);
      camera.top=half;camera.bottom=-half;camera.right=half*width/height;camera.left=-camera.right;
      camera.updateProjectionMatrix();gl.setSize(width,height,false);draw();
    });observer.observe(el);
    const intersection=new IntersectionObserver(([entry])=>{visible=entry.isIntersecting;draw();});intersection.observe(el);
    return ()=>{cancelAnimationFrame(frame);wake.current=()=>{};observer.disconnect();intersection.disconnect();orbit.dispose();cube.dispose();mats.forEach(m=>m.dispose());textures.forEach(t=>t.dispose());signs.forEach(m=>m.dispose());gl.dispose();};
  },[onDelivered,reportIndex]);
  return unsupported ? <p className="p-4">3D preview unavailable. Live stage details appear below.</p> :
    <canvas ref={canvas} aria-label="3D parcel sorting room. Drag to rotate the view." className="block h-[clamp(230px,38vw,420px)] w-full cursor-grab" />;
}
