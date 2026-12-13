import {WebGLRenderer,Scene,OrthographicCamera,Mesh,MeshBasicMaterial,CanvasTexture,SRGBColorSpace} from 'three';
import {RoundedBoxGeometry} from 'three/addons/geometries/RoundedBoxGeometry.js';
import {diceSetFor} from './js/dice-sets.mjs';

const images=new Map(), pips=[[],[4],[0,8],[0,4,8],[0,2,6,8],[0,2,4,6,8],[0,2,3,5,6,8]];
let renderer,scene,camera,cube,failed=false;
function faceTexture(value,theme,shade){
 const canvas=document.createElement('canvas');canvas.width=canvas.height=128;const c=canvas.getContext('2d');c.scale(2,2);c.fillStyle=theme.body;c.fillRect(0,0,64,64);
 c.globalAlpha=.29;for(const [color,path] of theme.printLayers){c.fillStyle=color;c.fill(new Path2D(path))}
 c.globalAlpha=shade ? .24 : 1;c.fillStyle=theme.pip;
 if(value===0){c.font='bold 36px system-ui';c.textAlign='center';c.textBaseline='middle';c.fillText('?',32,33)}
 for(const i of pips[value]){c.beginPath();c.arc(14+i%3*18,14+Math.floor(i/3)*18,7.1,0,Math.PI*2);c.fill()}
 if(shade){c.globalAlpha=shade;c.fillStyle='#192a37';c.fillRect(0,0,64,64)}
 return canvas;
}
function setup(){
 renderer=new WebGLRenderer({alpha:true,antialias:true,preserveDrawingBuffer:true});renderer.setSize(160,160);renderer.outputColorSpace=SRGBColorSpace;
 scene=new Scene();camera=new OrthographicCamera(-.88,.88,.88,-.88,.1,20);camera.position.set(1.2,5,2.8);camera.lookAt(0,0,0);
 cube=new Mesh(new RoundedBoxGeometry(1,1,1,6,.14),Array.from({length:6},()=>new MeshBasicMaterial()));scene.add(cube);
}
export function sprite(set,value){
 const key=set+'/'+value;if(images.has(key))return images.get(key);
 const theme=diceSetFor(set), side=value===2?3:2, front=value===3?4:3;
 const top=faceTexture(value,theme,0),right=faceTexture(side,theme,.34),near=faceTexture(front,theme,.23);
 let url;
 try{if(failed)throw Error();if(!renderer)setup();const textures=[right,right,top,near,near,right].map(img=>{const tex=new CanvasTexture(img);tex.colorSpace=SRGBColorSpace;return tex});cube.material.forEach((m,i)=>{m.map=textures[i];m.needsUpdate=true});renderer.render(scene,camera);url=renderer.domElement.toDataURL();textures.forEach(t=>t.dispose())}
 catch{failed=true;const out=document.createElement('canvas');out.width=out.height=160;const c=out.getContext('2d');function draw(img,x,y,ax,ay,bx,by){c.setTransform(ax/128,ay/128,bx/128,by/128,x,y);c.save();c.beginPath();c.roundRect(0,0,128,128,10);c.clip();c.drawImage(img,0,0);c.restore()}draw(near,12,85,103,20,0,36);draw(right,115,105,32,-35,0,36);draw(top,44,50,103,20,-32,35);url=out.toDataURL()}
 images.set(key,url);return url
}