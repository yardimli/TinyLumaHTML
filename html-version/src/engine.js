import { gamutMap } from './gamut.js';
import { clamp, smooth, linear, srgb, toLab, fromLab } from './math.js';
export { clamp, linear, srgb, toLab, fromLab } from './math.js';
import { defaultCurves, defaultGrading, whiteBalance, matApply, applyHsl, gradingParams, applyGrading, bakeCurves, readCurve } from './color-tools.js';
import { spatialPass } from './spatial.js';
export const groups = {
  Light: [['exposure','Exposure',-5,5,.05],['brightness','Brightness'],['contrast','Contrast'],['highlights','Highlights'],['shadows','Shadows'],['whites','Whites'],['blacks','Blacks']],
  Color: [['temp','Temperature'],['tint','Tint'],['vibrance','Vibrance'],['saturation','Saturation'],['hue','Hue',-180,180]],
  Details: [['texture','Texture'],['clarity','Clarity'],['sharpen','Sharpen',0,150],['structure','Structure'],['detail_masking','Detail masking',0]],
  Effects: [['dehaze','Dehaze'],['grain','Film grain',0],['grain_size','Grain size',0],['grain_roughness','Grain roughness',0],['vignette','Vignette'],['glow','Glow',0],['halation','Halation',0],['flare','Light flares',0]]
};
export const defaults = () => ({...Object.fromEntries(Object.values(groups).flat().map(([k])=>[k,0])),grain_size:25,grain_seed:42,curves:defaultCurves(),hsl:Array.from({length:8},()=>[0,0,0]),grading:defaultGrading(),noise:{luma:0,chroma:0,detail:50},spots:[],lut:null,lutIntensity:100,crop:null,rotation:0,flip:false});
export function normalizeSettings(settings){const d=defaults();return {...d,...settings,curves:{...d.curves,...settings.curves},grading:{...d.grading,...settings.grading},noise:{...d.noise,...settings.noise,luma:settings.noise?.luma??settings.denoise??0}};}
export function light(p,s) {
  let [l,a,b]=p; const ev=s.exposure*Math.sqrt(Math.abs(s.exposure/5)),f=2**(ev/3); l*=f;a*=f;b*=f;
  const bright=s.brightness/100, w=clamp(4*l*(1-l));
  if(bright) l=Math.max(0,l)**(bright>0?1/(1+bright*w*.86):1-bright*w*.71);
  const c=s.contrast/100;
  if(c){const x=clamp(l,.0001,.9999),k=2**(c*1.25),t=clamp(Math.abs((x-.5686)/(x<.5686?.5686:.4314))),scale=1+c*(c>=0?.6:.5)*(1-t*t)**2;l=1/(1+Math.exp(-(k*Math.log(x/(1-x))+(1-k)*Math.log(.5686/.4314))));a*=scale;b*=scale;}
  if(l>0){l=l**Math.max(.001,2**(-s.highlights/100*3*clamp((l-.5)/.5)**2)/Math.max(.00001,1+s.shadows/100*clamp(1-l/.5)**2));
    l*=2**(s.whites/100*.8/3);let v=s.whites/100,t=smooth(.6,1,l);l=l**(v>0?1/(1+v*t):1-v*t);
    v=s.blacks/100;t=smooth(.4,0,l);l=l**(v>0?1/(1+v*t):1-v*t);}
  return [l,a,b];
}
export function parseCube(text) {
  let size=0,min=[0,0,0],max=[1,1,1],data=[];
  for(const raw of text.split(/\r?\n/)){const line=raw.split('#')[0].trim();if(!line)continue;const [key,...parts]=line.split(/\s+/);
    if(key==='TITLE')continue;
    if(key==='LUT_3D_SIZE'){size=Number(parts[0]);continue;}
    if(key==='DOMAIN_MIN'){min=parts.map(Number);continue;}
    if(key==='DOMAIN_MAX'){max=parts.map(Number);continue;}
    const row=[key,...parts].map(Number);if(row.length!==3||row.some(x=>!Number.isFinite(x)))throw Error('Unsupported or malformed CUBE data (3D LUTs only).');data.push(row);
  }
  if(!Number.isInteger(size)||size<2||size>65||data.length<size**3||min.length!==3||max.length!==3||min.some((v,i)=>!Number.isFinite(v)||!Number.isFinite(max[i])||max[i]<=v))throw Error('Invalid CUBE size, domain, or number of entries. Supported size: 2–65.');
  // Match the native loader: some libraries append a numeric trailer after the cube.
  data.length=size**3;
  return {size,min,max,data};
}
export function sampleLut(lut,rgb){const {size,min,max,data}=lut,p=rgb.map((x,i)=>clamp((x-min[i])/(max[i]-min[i]))*(size-1)),lo=p.map(Math.floor),f=p.map((x,i)=>x-lo[i]),out=[0,0,0],packed=ArrayBuffer.isView(data);
  for(let z=0;z<2;z++)for(let y=0;y<2;y++)for(let x=0;x<2;x++){const weight=(x?f[0]:1-f[0])*(y?f[1]:1-f[1])*(z?f[2]:1-f[2]),index=Math.min(size-1,lo[0]+x)+Math.min(size-1,lo[1]+y)*size+Math.min(size-1,lo[2]+z)*size*size;for(let c=0;c<3;c++)out[c]+=(packed?data[index*3+c]:data[index][c])*weight;}return out;
}
export function processPixels(data,w,h,settings,lut=null){const s=normalizeSettings(settings),out=new Uint8ClampedArray(data.length),wb=whiteBalance(s.temp,s.tint),curves=bakeCurves(s.curves),grade=gradingParams(s.grading),hslActive=s.hsl.some(b=>b.some(v=>v!==0)),gradingActive=grade.wheels.some(w=>w.some(v=>v!==0)),curveActive=Object.values(s.curves).some(points=>points.some(p=>Math.abs(p[0]-p[1])>=.001));
  for(let i=0;i<w*h;i++){const k=i*4;let rgb=matApply(wb,[data[k],data[k+1],data[k+2]].map(x=>linear(x/255))),p=light(toLab(...rgb),s);if(hslActive)p=applyHsl(p,s.hsl);
    let [l,a,b]=p;const angle=s.hue*Math.PI/180,aa=a*Math.cos(angle)-b*Math.sin(angle);b=a*Math.sin(angle)+b*Math.cos(angle);a=aa;
    const sat=s.saturation/100;let f=sat>0?1+sat*(1-.5*Math.min(1,Math.hypot(a,b)/.32)):1+sat;a*=f;b*=f;
    const norm=Math.min(1,Math.hypot(a,b)/.32),v=s.vibrance/100;f=v>0?1+v*(1-norm)**2:1+v*smooth(.05,.75,Math.min(1,norm*2));a*=f;b*=f;
    p=gradingActive?applyGrading([l,a,b],grade):[l,a,b];rgb=gamutMap(...p).map(srgb);
    if(curveActive)rgb=rgb.map((v,c)=>readCurve(curves[c],v));
    if(lut&&s.lutIntensity){const filtered=sampleLut(lut,rgb);rgb=rgb.map((x,c)=>x+(filtered[c]-x)*s.lutIntensity/100);}
    for(let c=0;c<3;c++)out[k+c]=clamp((rgb[c]-.5)*(1+s.dehaze/200)+.5)*255;out[k+3]=data[k+3];
  }return spatialPass(out,w,h,s);
}
