// SPDX-License-Identifier: AGPL-3.0-or-later
// Oklab/light/chroma formulas ported from TinyLuma, Copyright (C) 2026 ThetaCursed.
export const clamp = (x, a=0, b=1) => Math.min(b, Math.max(a,x));
export const smooth = (a,b,x) => { const t=clamp((x-a)/(b-a)); return t*t*(3-2*t); };
export const linear = x => x<=.04045?x/12.92:((x+.055)/1.055)**2.4;
export const srgb = x => x<=.0031308?12.92*x:1.055*Math.max(0,x)**(1/2.4)-.055;
export function toLab(r,g,b) {
  const l=Math.cbrt(.41222147*r+.53633254*g+.051445995*b),m=Math.cbrt(.2119035*r+.6806995*g+.10739696*b),s=Math.cbrt(.08830246*r+.28171885*g+.6299787*b);
  return [.21045426*l+.7936178*m-.004072047*s,1.9779985*l-2.4285922*m+.4505937*s,.025904037*l+.78277177*m-.80867577*s];
}
export function fromLab(l,a,b) {
  const x=(l+.39633778*a+.21580376*b)**3,y=(l-.105561346*a-.06385417*b)**3,z=(l-.08948418*a-1.2914855*b)**3;
  return [4.0767417*x-3.3077116*y+.23096994*z,-1.268438*x+2.6097574*y-.34131938*z,-.0041960863*x-.7034186*y+1.7076147*z];
}

