// Run from frontend with node demo/headphones.mjs. No network or catalog writes.
import * as T from "three"
import {GLTFExporter} from "three/examples/jsm/exporters/GLTFExporter.js"
import {writeFileSync} from "node:fs"
globalThis.FileReader=class {
 async readAsArrayBuffer(blob){this.result=await blob.arrayBuffer();this.onloadend()}
}
const root=new T.Group(), pi=Math.PI
function finish(color,metalness,roughness,name=""){
 const m=new T.MeshStandardMaterial({color,metalness,roughness})
 m.name=name
 return m
}
const graphite=finish(0x38383b,.9,.29,"Shell"),alum=finish(0x989391,1,.26,"Shell"), leather=finish(0x18181c,.03,.54), black=finish(0x060608,.2,.68), edge=finish(0xc8c5bf,1,.18), mint=finish(0x85ebbe,.4,.3)
function part(group,g,m,x=0,y=0,z=0){
 const mesh=new T.Mesh(g,m);mesh.position.set(x,y,z);group.add(mesh);return mesh
}
function band(radius,width,depth,start,end,m){
 const arc=new T.CatmullRomCurve3(Array.from({length:65},(_,i)=>{
 const a=start+(end-start)*i/64
 return new T.Vector3(radius*Math.cos(a),.22+radius*1.17*Math.sin(a),0)
 }))
 part(root,new T.TubeGeometry(arc,80,width,20),m).scale.z=depth/width
}
band(1.34,.07,.32,0,pi,graphite)
band(1.35,.115,.335,.4,pi-.4,alum)
band(1.26,.139,.34,.49,pi-.49,leather)
for(const side of [-1,1]){
 const cup=new T.Group();root.add(cup)
 cup.position.set(side*1.07,-.43,0)
 cup.rotation.z=-side*.25
 function plate(x,r,w,m){
 const p=part(cup,new T.CylinderGeometry(r,r,w,96),x===0?graphite:m,side*x)
 p.rotation.z=pi/2;p.scale.x=1.14
 }
 function ring(x,r,w,m,segments=96){
 const p=part(cup,new T.TorusGeometry(r,w,w<.005?4:24,segments),m,side*x)
 p.rotation.y=pi/2;p.scale.y=1.14
 return p
 }
 plate(0,.796,.31,graphite)
 plate(.17,.769,.08,black)
 plate(.217,.746,.063,alum)
 plate(.25,.721,.01,graphite)
 ring(.147,.78,.014,edge)
 ring(.25,.72,.009,edge)
 for(let i=1;i<35;i++)ring(.255,i*.0205,.0016,alum,64)
 plate(-.17,.72,.08,black)
 ring(-.21,.735,.025,graphite)
 const pad=ring(-.38,.559,.222,leather,128)
 const pos=pad.geometry.attributes.position
 for(let i=0;i<pos.count;i++){
 const a=Math.atan2(pos.getY(i),pos.getX(i))
 pos.setZ(i,pos.getZ(i)*(1+.013*Math.cos(96*a)+.008*Math.cos(141*a)))
 }
 pad.geometry.computeVertexNormals()
 ring(-.415,.775,.006,black)
 part(cup,new T.BoxGeometry(.18,.42,.36),graphite,side*.11,.896)
 part(cup,new T.BoxGeometry(.19,.024,.37),edge,side*.11,1.02)
 for(let i=0;i<7;i++)part(cup,new T.SphereGeometry(.013,10,8),black,side*.043,.03*i,-.796+(.03*i)**2*.48)
 part(cup,new T.BoxGeometry(.072,.16,.026),black,side*.01,-.23,-.766)
 part(cup,new T.SphereGeometry(.019,12,8),mint,side*.06,.32,-.746)
}
root.rotation.set(.16,-.68,-.43)
const scene=new T.Scene();scene.add(root)
const bytes=await new GLTFExporter().parseAsync(scene,{binary:true})
writeFileSync("demo/Studio.glb",Buffer.from(bytes))
