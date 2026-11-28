// Compile dependency-free copies of the ORIGINAL algorithms for numeric fixtures.
// Only serde/parallel iterator adapters are removed; formulas are not rewritten.
import {readFile,writeFile,mkdir} from 'node:fs/promises';
import {execFileSync} from 'node:child_process';
import path from 'node:path';
await mkdir('.reference',{recursive:true});
async function source(file){let s=await readFile('../src/'+file,'utf8');const test=s.search(/#\[cfg\(test\)\]\s*mod\s/);if(test>=0)s=s.slice(0,test);s=s.replace(/^\s*\/\/!.*$/gm,'').replace(/^use (serde|rayon).*;$/gm,'').replace(/#\[(?:derive|serde|cfg|allow)[^\n]*\]\s*/g,'').replace(/\.par_iter/g,'.iter').replace(/\.par_chunks/g,'.chunks').replace(/\.into_par_iter/g,'.into_iter');s=s.replace('pub(crate) struct GradingWheel', '#[derive(Default)] pub(crate) struct GradingWheel');return s;}
let curve=await source('pipeline/curve.rs');curve=curve.replace(/impl Serialize for Curve[\s\S]*?(?=pub\(crate\) struct ToneCurves)/,'');
const code=`#![allow(dead_code, unused_imports)]
mod color { pub mod oklab { ${await source('color/oklab.rs')} } }
mod pipeline {
pub mod curve { ${curve} }
pub mod color { ${await source('pipeline/color.rs')} }
pub mod hsl { ${await source('pipeline/hsl.rs')} }
pub mod grading { ${await source('pipeline/grading.rs')} }
pub mod noise { ${await source('pipeline/noise.rs')} }
pub mod grain { ${await source('pipeline/grain.rs')} }
pub mod creative { ${await source('pipeline/creative.rs')} }
pub mod flare { ${await source('pipeline/flare.rs')} }
}
mod retouch { pub mod poisson { ${await source('retouch/poisson.rs')} } pub mod inpaint { ${await source('retouch/inpaint.rs')} } }
fn main() {
let c=pipeline::curve::Curve::from_points(&[[0.,0.05],[0.22,0.35],[0.5,0.42],[0.78,0.9],[1.,0.95]]);
println!("curve {:?}",(0..21).map(|i|c.evaluate(i as f32/20.)).collect::<Vec<_>>());
let mut hs=pipeline::hsl::HslSettings {bands:[[0.;3];8]};hs.bands[0]=[25.,-30.,20.];hs.bands[5]=[-40.,50.,-25.];
let mut hsl=Vec::new();for rgb in [[0.8,0.1,0.05],[0.05,0.15,0.8],[0.3,0.3,0.3]] {let mut p=color::oklab::rgb_to_oklab(rgb[0],rgb[1],rgb[2]);pipeline::hsl::apply_hsl(&mut p,&hs);hsl.extend(p);}println!("hsl {:?}",hsl);
let mut g=pipeline::grading::ColorGrading::default();g.shadows=pipeline::grading::GradingWheel{hue:220.,sat:65.,lum:15.};g.highlights=pipeline::grading::GradingWheel{hue:40.,sat:30.,lum:-10.};g.balance=20.;g.blending=70.;let gp=pipeline::grading::GradingParams::new(&g);let mut grade=Vec::new();for l in [0.1,0.3,0.5,0.7,0.9]{let mut p=[l,0.02,-0.01];pipeline::grading::apply_grading(&mut p,&gp);grade.extend(p);}println!("grading {:?}",grade);
let mut wb=Vec::new();for (t,i) in [(-60.,20.),(0.,0.),(40.,-30.),(100.,100.)]{let mut rgb=[0.2,0.5,0.8];pipeline::color::WhiteBalance::new(t,i).apply_linear(&mut rgb);wb.extend(rgb);}println!("wb {:?}",wb);
let mut picker=Vec::new();for rgb in [[0.2,0.3,0.4],[0.4,0.3,0.2],[0.5,0.5,0.5]]{let (t,i)=pipeline::color::sliders_from_linear(rgb).unwrap();picker.extend([t,i]);}println!("picker {:?}",picker);
let mut gamut=Vec::new();for p in [[0.5,0.4,-0.3],[0.9,-0.3,0.2],[0.2,0.1,0.1]]{gamut.extend(pipeline::color::gamut_map_linear(p[0],p[1],p[2]));}println!("gamut {:?}",gamut);
let mut grain: Vec<f32>=Vec::new();for size in [0.,25.,70.,100.]{let map=pipeline::grain::generate_map_interleaved(16,12,42,size,true);grain.extend(map.iter().take(12).copied());}println!("grain {:?}",grain);
println!("grainDelta {:?}",[-1.,0.,0.5,1.].iter().map(|n|pipeline::grain::grain_delta(*n,0.7,0.45)).collect::<Vec<_>>());
let mut src=vec![0u8;24*20*3];for y in 8..11{for x in 11..14{for c in 0..3{src[(y*24+x)*3+c]=255;}}}let flare=pipeline::flare::generate(&src,24,20);println!("flare {:?}",[flare.sample(2,10,24,20),flare.sample(12,4,24,20),flare.sample(19,15,24,20)].concat());
let w=16usize;let h=16usize;let mut img=vec![0f32;w*h];let mut mask=vec![false;w*h];for y in 0..h{for x in 0..w{img[y*w+x]=0.2+x as f32*0.012+y as f32*0.005+((x*13+y*17)%7) as f32*0.008;mask[y*w+x]=(6..10).contains(&x)&&(6..10).contains(&y);}}let filled=retouch::inpaint::complete(w,h,1,&img,&mask);println!("inpaint {:?}",filled);println!("membrane {:?}",retouch::poisson::membrane_fill(w,h,1,&img,&mask));println!("poisson {:?}",retouch::poisson::seamless_clone(w,h,1,&filled,&img,&mask));
}
`;
await writeFile('.reference/reference.rs',code);
const binary=path.resolve('.reference/reference'+(process.platform==='win32'?'.exe':''));
execFileSync('rustc',['--edition','2024','-O','.reference/reference.rs','-o',binary],{stdio:'inherit'});
const result=execFileSync(binary,{encoding:'utf8'}),fixtures={};for(const line of result.trim().split(/\r?\n/)){const i=line.indexOf(' ');fixtures[line.slice(0,i)]=JSON.parse(line.slice(i+1));}
await writeFile('test/fixtures/rust-reference.json',JSON.stringify(fixtures,null,2)+'\n');console.log('Generated fixtures by executing original Rust algorithms.');

