// SPDX-License-Identifier: AGPL-3.0-or-later
// Ports of src/pipeline/{curve,hsl,grading,color}.rs, (C) 2026 ThetaCursed.
import { clamp, smooth, linear, toLab } from './math.js';
export const bandNames = ['Red','Orange','Yellow','Green','Aqua','Blue','Purple','Magenta'];
export const wheelNames = ['shadows','midtones','highlights','global'];
export const curveNames = ['master','red','green','blue'];
export const defaultCurves = () => Object.fromEntries(curveNames.map(k=>[k,[[0,0],[1,1]]]));
export const defaultGrading = () => ({...Object.fromEntries(wheelNames.map(k=>[k,{hue:0,sat:0,lum:0}])),blending:50,balance:0});
export function curveValue(points,x) {
  x=clamp(x); const n=points.length;
  if(x<=points[0][0])return points[0][1];if(x>=points[n-1][0])return points[n-1][1];
  const slope=i=>(points[i+1][1]-points[i][1])/Math.max(1e-6,points[i+1][0]-points[i][0]);
  const tangent=i=>{if(i===0)return slope(0);if(i===n-1)return slope(n-2);const a=slope(i-1),b=slope(i);if(a*b<=0)return 0;const h0=points[i][0]-points[i-1][0],h1=points[i+1][0]-points[i][0],w0=2*h1+h0,w1=h1+2*h0;return(w0+w1)/(w0/a+w1/b);};
  let i=0;while(x>points[i+1][0])i++;const p=points[i],q=points[i+1],h=Math.max(1e-6,q[0]-p[0]),t=(x-p[0])/h,t2=t*t,t3=t2*t;
  return clamp((2*t3-3*t2+1)*p[1]+(t3-2*t2+t)*h*tangent(i)+(-2*t3+3*t2)*q[1]+(t3-t2)*h*tangent(i+1),Math.min(p[1],q[1]),Math.max(p[1],q[1]));
}
export function bakeCurves(curves){return ['red','green','blue'].map(ch=>Float32Array.from({length:256},(_,i)=>curveValue(curves[ch],curveValue(curves.master,i/255))));}
export function readCurve(table,v){const x=clamp(v)*255,i=Math.min(254,Math.floor(x));return table[i]+(table[i+1]-table[i])*(x-i);}
export function hueRGB(h){h=((h%360)+360)%360/60;const x=1-Math.abs(h%2-1);return [[1,x,0],[x,1,0],[0,1,x],[0,x,1],[x,0,1],[1,0,x]][Math.floor(h)];}
const labHue=deg=>{const p=toLab(...hueRGB(deg).map(linear));return Math.atan2(p[2],p[1]);};
export const bandHues=[0,30,60,120,180,225,270,315].map(labHue);
const tau=Math.PI*2,mod=x=>((x%tau)+tau)%tau;
export function bandWeights(h){const weights=Array(8).fill(0);for(let i=0;i<8;i++){const span=mod(bandHues[(i+1)%8]-bandHues[i]),d=mod(h-bandHues[i]);if(d<=span){const s=.5-.5*Math.cos(d/span*Math.PI);weights[i]+=1-s;weights[(i+1)%8]+=s;break;}}return weights;}
export function applyHsl(p,bands){const c0=Math.hypot(p[1],p[2]),gate=Math.min(1,c0/.12),h=Math.atan2(p[2],p[1]),weights=bandWeights(h);let dh=0,ds=0,dl=0;for(let i=0;i<8;i++){dh+=weights[i]*bands[i][0]/100*.5;ds+=weights[i]*bands[i][1]/100;dl+=weights[i]*bands[i][2]/100*.18;}const c=c0*Math.max(0,1+ds),angle=h+dh*gate;return [p[0]+dl*gate*Math.sqrt(Math.max(.05,p[0])),c*Math.cos(angle),c*Math.sin(angle)];}
export function gradingParams(g){return {wheels:wheelNames.map(k=>{const w=g[k],h=labHue(w.hue),s=Math.max(0,w.sat/100)*.09;return [s*Math.cos(h),s*Math.sin(h),w.lum/100*.12];}),blending:clamp(g.blending/100),balance:clamp(g.balance/100,-1,1)};}
export function applyGrading(p,g){const out=[...p],mid=.5-g.balance*.25,width=.15+g.blending*.5,shadow=1-smooth(mid-width,mid+width*.25,p[0]),highlight=smooth(mid-width*.25,mid+width,p[0]),weights=[shadow,Math.max(0,1-shadow-highlight),highlight,1];g.wheels.forEach((v,i)=>{out[0]+=v[2]*weights[i];out[1]+=v[0]*weights[i];out[2]+=v[1]*weights[i];});return out;}
export const RGB_XYZ=[[.4124564,.3575761,.1804375],[.2126729,.7151522,.072175],[.0193339,.119192,.9503041]];
const XYZ_RGB=[[3.2404542,-1.5371385,-.4985314],[-.969266,1.8760108,.041556],[.0556434,-.2040259,1.0572252]],BRADFORD=[[.8951,.2664,-.1614],[-.7502,1.7135,.0367],[.0389,-.0685,1.0296]],INV=[[.9869929,-.1470543,.1599627],[.4323053,.5183603,.0492912],[-.0085287,.0400428,.9684867]],D65=[.3127,.329];
export const matApply=(m,v)=>m.map(row=>row.reduce((sum,a,i)=>sum+a*v[i],0));
const matMul=(a,b)=>a.map(row=>[0,1,2].map(j=>row.reduce((sum,v,k)=>sum+v*b[k][j],0)));
export function cctXY(t){const x=t<=4000?-.2661239e9/t**3-.2343589e6/t**2+.8776956e3/t+.17991:-3.0258469e9/t**3+2.1070379e6/t**2+.2226347e3/t+.24039;const y=t<=2222?-1.1063814*x**3-1.3481102*x*x+2.1855583*x-.2021968:t<=4000?-.9549476*x**3-1.3741859*x*x+2.0913702*x-.1674887:3.081758*x**3-5.8733868*x*x+3.75113*x-.3700148;return [x,y];}
const xyXYZ=([x,y])=>[x/y,1,(1-x-y)/y];
const xyUV=([x,y])=>{const d=-2*x+12*y+3;return [4*x/d,6*y/d];};
const uvXY=([u,v])=>{const d=2*u-8*v+4;return[3*u/d,2*v/d];};
function locus(k){const uv=xyUV(cctXY(k)),next=xyUV(cctXY(k*1.001)),tx=next[0]-uv[0],ty=next[1]-uv[1],len=Math.max(1e-9,Math.hypot(tx,ty));return{uv,perp:[-ty/len,tx/len]};}
const perpendicular=(k,xy)=>{const {uv,perp}=locus(k),p=xyUV(xy);return(p[0]-uv[0])*perp[0]+(p[1]-uv[1])*perp[1];};
const d65duv=perpendicular(6500,D65);
export const sliderKelvin=s=>1e6/(1e6/6500+(1e6/(s>=0?15000:2000)-1e6/6500)*Math.abs(clamp(s/100,-1,1)));
export function whitePoint(temp,tint){const {uv,perp}=locus(sliderKelvin(temp)),duv=d65duv-clamp(tint/100,-1,1)*.02;return uvXY([uv[0]+perp[0]*duv,uv[1]+perp[1]*duv]);}
export function whiteBalance(temp,tint){if(!temp&&!tint)return[[1,0,0],[0,1,0],[0,0,1]];const src=matApply(BRADFORD,xyXYZ(whitePoint(temp,tint))),dst=matApply(BRADFORD,xyXYZ(D65)),scale=src.map((x,i)=>[0,1,2].map(j=>i===j?dst[i]/Math.max(1e-9,x):0));return matMul(matMul(XYZ_RGB,matMul(matMul(INV,scale),BRADFORD)),RGB_XYZ);}
export function pickWhiteBalance(rgb){if(!rgb.every(v=>v>1e-6))return null;const xyz=matApply(RGB_XYZ,rgb),sum=xyz.reduce((a,b)=>a+b),target=xyUV([xyz[0]/sum,xyz[1]/sum]);const dist=k=>{const uv=xyUV(cctXY(k));return(uv[0]-target[0])**2+(uv[1]-target[1])**2;};let best=6500,score=Infinity;for(let k=2000;k<=15000;k+=50){const d=dist(k);if(d<score){best=k;score=d;}}let lo=Math.max(2000,best-50),hi=Math.min(15000,best+50);for(let i=0;i<48;i++){const m1=lo+(hi-lo)*.382,m2=hi-(hi-lo)*.382;if(dist(m1)<dist(m2))hi=m2;else lo=m1;}const k=(lo+hi)/2,m=1e6/k,ref=1e6/6500,temp=m<=ref?(m-ref)/(1e6/15000-ref)*100:-(m-ref)/(1e6/2000-ref)*100,{uv,perp}=locus(k),duv=(target[0]-uv[0])*perp[0]+(target[1]-uv[1])*perp[1];return {temp:clamp(temp,-100,100),tint:clamp((d65duv-duv)/.02*100,-100,100)};}
