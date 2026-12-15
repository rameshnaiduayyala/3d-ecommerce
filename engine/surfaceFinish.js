import * as T from "three";

// One metre of surface per tile. The Blender geometry stays unchanged apart
// from UVs on the two untextured, horizontal surfaces.
function tileMap(pavement){
 const c=document.createElement("canvas");c.width=c.height=256;
 const ctx=c.getContext("2d"),pixels=ctx.createImageData(256,256);
 let seed=327;const random=()=>((seed=Math.imul(1664525,seed)+1013904223>>>0)/4294967296);
 for(let y=0;y<256;y++)for(let x=0;x<256;x++){
   const index=(y*256+x)*4;
   const seamX=pavement?(x+(y>=128?128:0))%256:x%128,seamY=y%128;
   const seam=seamX<2||seamY<2;
   const base=pavement?150:187;
   const value=base+(pavement?16:5)*(random()-.5)+(seam?(pavement?-34:-20):0)+((x>>7)^(y>>7))*3;
   pixels.data[index]=value+4;pixels.data[index+1]=value+2;pixels.data[index+2]=value-3;pixels.data[index+3]=255;
 }
 ctx.putImageData(pixels,0,0);const tex=new T.CanvasTexture(c);tex.colorSpace=T.SRGBColorSpace;
 tex.wrapS=tex.wrapT=T.RepeatWrapping;tex.anisotropy=8;return tex;
}
export function finishFloor(mesh,pavement){
 const material=mesh.material;if(material.map)return;
 const geometry=mesh.geometry.clone(),position=geometry.attributes.position,uv=new Float32Array(position.count*2);
 for(let i=0;i<position.count;i++){uv[i*2]=position.getX(i)/(pavement?2.4:1.6);uv[i*2+1]=position.getZ(i)/(pavement?2.4:1.6)}
 geometry.setAttribute("uv",new T.BufferAttribute(uv,2));mesh.geometry=geometry;
 material.map=tileMap(pavement);material.color.set(0xffffff);material.roughness=pavement?.93:.57;material.metalness=0;
 if(material.isMeshPhysicalMaterial){material.clearcoat=.10;material.clearcoatRoughness=.48}
 material.envMapIntensity=pavement?.28:.45;material.needsUpdate=true;
}
let contactMaterial;
let contactGeo;
export function contactShadow(parent,x,y,z,width,depth){
 if(!contactMaterial){
  const c=document.createElement("canvas");c.width=c.height=96;const ctx=c.getContext("2d"),data=ctx.createImageData(96,96);
  for(let j=0;j<96;j++)for(let i=0;i<96;i++){
    const dx=Math.max(0,(Math.abs((i+.5)/48-1)-.51)/.49),dz=Math.max(0,(Math.abs((j+.5)/48-1)-.51)/.49);
    data.data[(j*96+i)*4+3]=Math.round(75*Math.max(0,1-Math.hypot(dx,dz))**2)
  }
  ctx.putImageData(data,0,0);contactMaterial=new T.MeshBasicMaterial({map:new T.CanvasTexture(c),transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,toneMapped:false})
 }
 if(!contactGeo)contactGeo=new T.PlaneGeometry(1,1);
 const shadow=new T.Mesh(contactGeo,contactMaterial);shadow.userData.assetUrl="procedural:contactShadow";shadow.userData.assetCategory="procedural";shadow.position.set(x,y,z);shadow.scale.set(width,depth,1);shadow.rotation.x=-Math.PI/2;parent.add(shadow);
}
