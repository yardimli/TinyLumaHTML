// SPDX-License-Identifier: AGPL-3.0-or-later
// src/pipeline/grain.rs: 3-octave simplex and the 128² paper-response LUT.
import { clamp } from './math.js';
const PERM=[151,160,137,91,90,15,131,13,201,95,96,53,194,233,7,225,140,36,103,30,69,142,8,99,37,240,21,10,23,190,6,148,247,120,234,75,0,26,197,62,94,252,219,203,117,35,11,32,57,177,33,88,237,149,56,87,174,20,125,136,171,168,68,175,74,165,71,134,139,48,27,166,77,146,158,231,83,111,229,122,60,211,133,230,220,105,92,41,55,46,245,40,244,102,143,54,65,25,63,161,1,216,80,73,209,76,132,187,208,89,18,169,200,196,135,130,116,188,159,86,164,100,109,198,173,186,3,64,52,217,226,250,124,123,5,202,38,147,118,126,255,82,85,212,207,206,59,227,47,16,58,17,182,189,28,42,223,183,170,213,119,248,152,2,44,154,163,70,221,153,101,155,167,43,172,9,129,22,39,253,19,98,108,110,79,113,224,232,178,185,112,104,218,246,97,228,251,34,242,193,238,210,144,12,191,179,162,241,81,51,145,235,249,14,239,107,49,192,214,31,181,199,106,157,184,84,204,176,115,121,50,45,127,4,150,254,138,236,205,93,222,114,67,29,24,72,243,141,128,195,78,66,215,61,156,180];
const GRAD=[[1,1,0],[-1,1,0],[1,-1,0],[-1,-1,0],[1,0,1],[-1,0,1],[1,0,-1],[-1,0,-1],[0,1,1],[0,-1,1],[0,1,-1],[0,-1,-1]],p=i=>PERM[i&255];
export function simplex3(x,y,z){const skew=(x+y+z)/3,i=Math.floor(x+skew),j=Math.floor(y+skew),k=Math.floor(z+skew),t=(i+j+k)/6,x0=x-i+t,y0=y-j+t,z0=z-k+t;let first,second;
  if(x0>=y0){if(y0>=z0){first=[1,0,0];second=[1,1,0];}else if(x0>=z0){first=[1,0,0];second=[1,0,1];}else{first=[0,0,1];second=[1,0,1];}}else if(y0<z0){first=[0,0,1];second=[0,1,1];}else if(x0<z0){first=[0,1,0];second=[0,1,1];}else{first=[0,1,0];second=[1,1,0];}
  let sum=0;[[0,0,0],first,second,[1,1,1]].forEach(([dx,dy,dz],n)=>{const xx=x0-dx+n/6,yy=y0-dy+n/6,zz=z0-dz+n/6,q=.6-xx*xx-yy*yy-zz*zz,g=GRAD[p(i+dx+p(j+dy+p(k+dz)))%12];if(q>0)sum+=q**4*(g[0]*xx+g[1]*yy+g[2]*zz);});return 32*sum;
}
const frequencies=[.491,.9441,1.728],amplitudes=[.234,.785,1.215];
// Rust divides the f32 slider before promoting it to f64 for noise coordinates.
export const grainZoom=size=>Math.max(1e-6,1.728*(.1+7.9*Math.fround(clamp(Math.fround(size)/100)))/1080);
export function grainNoise(x,y,w,h,size,roughness,seed=42){const dim=Math.max(1,Math.min(w,h)),z=grainZoom(size);const field=(offset,zoom)=>frequencies.reduce((sum,f,o)=>sum+simplex3((x/dim+offset)*f/zoom,y/dim*f/zoom,o)*amplitudes[o],0),base=field((seed%100000)*.137,z);return roughness>0?base+(field(((seed+7)%100000)*.137,z/.6)-base)*clamp(roughness/100):base;}
const delta=.0002,paper=e=>1.0004/(1+Math.exp(4*(.5-e)/1.0004))-delta,inverse=d=>-Math.log(1.0004/(d+delta)-1)*1.0004/4+.5;
const lut=Float32Array.from({length:128*128},(_,i)=>{const l=Math.floor(i/128)/127,gu=(i%128)/127-.5;return 100*(paper(gu+inverse(l))-l);});
export function grainDelta(noise,strength,luma){const sx=clamp((noise*strength*.15+.5)*127,0,127),sy=clamp(luma*127,0,127),x=Math.min(126,Math.floor(sx)),y=Math.min(126,Math.floor(sy)),dx=sx-x,dy=sy-y;return ((lut[y*128+x]*(1-dy)+lut[(y+1)*128+x]*dy)*(1-dx)+(lut[y*128+x+1]*(1-dy)+lut[(y+1)*128+x+1]*dy)*dx)/100;}
