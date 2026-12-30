// Jolts in time with music. Everything is a pure function of the moment, so scrubbing, looping and export all agree.
export const BEAT = { on: false, amt: 1, bpm: 140, pat: 'burst', off: 0, len: .42, seam: false, rise: 0, drive: .6, marks: [], zoom: 1, blur: 1, flash: 1, flashKind: 'mix', inv: 1, tint: 1, color: '#14d8d2', rgb: 1, bend: 1, shake: .6, flick: .8 };
export const LAYERS = ['zoom', 'blur', 'flash', 'inv', 'tint', 'rgb', 'bend', 'shake', 'flick'];
/** Ready mixes: how much of each layer, in the order of LAYERS. */
export const MIXES = { clip: ['Giống clip', 1, 1, 1, 1, 1, 1, 1, .6, .8], soft: ['Không chớp', 1, .8, 0, 0, .35, .8, .7, .5, .4], zoom: ['Chỉ zoom', 1, .8, 0, 0, 0, .25, .4, .3, 0], lamp: ['Chỉ đèn loé', 0, 0, 0, 0, 0, .3, 0, 0, 1.2] };
const EIGHT = { burst: [1, 2, 3, 6], even: [0, 1, 2, 3, 4, 5, 6, 7], half: [0, 2, 4, 6], bar: [0, 4] };
const rnd = (a, b) => { const x = Math.sin(a * 127.1 + b * 311.7) * 43758.5453; return x - Math.floor(x); }, sat = x => Math.max(0, Math.min(1, x)), ramp = (a, b, x) => { x = sat((x - a) / (b - a)); return x * x * (3 - 2 * x); };

/** Every jolt of the clip: [second, strength, number]. */
export function hits(b, dur) {
  const o = [], s = b.len / .42;
  if (b.pat === 'mark') b.marks.forEach(([t, k], i) => { if (t <= dur) o.push([t, k, i + 1]); });
  else { const st = 60 / b.bpm; for (let k = 1; k < 2000; k++) { const t = b.off + k * st; if (t + .3 * s > dur) break; if (t > .12 && EIGHT[b.pat].includes(k % 8)) o.push([t, 1, k]); } if (!o.length) o.push([dur / 2, 1, 1]); }
  if (b.seam) o.push([0, 1, 0]);
  return o.map(([t, k, n]) => [t, k * (1 - b.rise * (1 - (t || dur) / dur)), n]);
}
/** The movement's own clock under the jolts: it rushes ahead on each one and drifts in between, never backwards, and ends where it would have ended. */
const surge = x => { x = 1 - sat((x + .1) / .6); return ramp(0, 1, 1 - x ** 1.7); };
export function ride(b, pose, dur) {
  if (!b?.on || pose == null) return pose; const d = Math.min(.95, b.drive * Math.min(1, b.amt)); if (!(d > 0)) return pose;
  const s = b.len / .42, T = pose * dur; let now = 0, all = 0; for (const [t0, k] of hits(b, dur)) for (const t of t0 ? [t0] : [0, dur]) { const c = surge(-t / s); now += k * (surge((T - t) / s) - c); all += k * (surge((dur - t) / s) - c); }
  return all > 1e-6 ? Math.min(.99999, (1 - d) * pose + d * now / all) : pose;
}
/** What the picture suffers at one moment, or null when it is left alone. */
export function joltAt(b, pose, dur) {
  if (!b?.on || pose == null || !(b.amt > 0)) return null;
  const T = pose * dur, s = b.len / .42, J = { zoom: 0, blur: 0, flash: 0, white: 1, inv: 0, tint: 0, rgb: 0, bend: 0, x: 0, y: 0, roll: 0, flick: 0, cx: 0, cy: 0 }, H = hits(b, dur), lamp = (t, k) => { const x = (T - t) / .06; if (x > -.35 && x < 3) J.flick = Math.max(J.flick, k * (x < 0 ? 1 + x / .35 : Math.exp(-x * 1.5))); };
  for (const [t0, k, n] of H) for (const t of t0 ? [t0] : [0, dur]) {
    const a = b.amt * k, x = (T - t) / s, r = q => rnd(n + 1, q); if (!(a > 0)) continue;
    if (b.flick) { lamp(t - (.15 + .06 * r(1)) * s, a * (.6 + .5 * r(2))); if (r(3) > .35) lamp(t - (.31 + .1 * r(4)) * s, a * (.35 + .5 * r(5))); }
    if (x < -.12 || x > .45) continue;
    const sx = (r(6) - .5) * 2, sy = (r(7) - .5) * 2; let z = 0, m = 0, w = 0;
    if (x < .075) { // rushing in, harder and harder, until the picture is only streaks
      const p = sat((x + .12) / .13); z = 3.2 * p ** 3; m = p ** 2.2; J.rgb += a * p * .5; J.cx = sx * .16 * p; J.cy = sy * .16 * p;
      if (x > -.012) { if (x < .028) J.inv = Math.max(J.inv, a); else { J.flash = Math.max(J.flash, a); J.white = b.flashKind === 'white' ? 1 : b.flashKind === 'black' ? 0 : r(8) > .4 ? 1 : 0; } }
    } else { // thrown back, bent like a wide lens, then it settles with one small bounce
      const q = x - .075; w = Math.exp(-q * 9) * (1 - ramp(.25, .37, q)); z = -.1 * Math.exp(-q * 11) * Math.cos(q * 34) * (1 - ramp(.25, .37, q)); m = .5 * Math.exp(-q * 26);
      J.bend = Math.max(J.bend, a * w); J.rgb += a * w; J.tint = Math.max(J.tint, a * (1 - ramp(.055, .13, q))); J.flick = Math.max(J.flick, a * .5 * Math.exp(-q * 22)); lamp(t + .15 * s, a * .45 * r(9));
    }
    const sh = a * (x < 0 ? sat((x + .12) / .12) : Math.exp(-x * 9) * Math.cos(x * 60) * (1 - ramp(.33, .45, x))); J.x += sx * .05 * sh; J.y += sy * .05 * sh; J.roll += (r(10) - .5) * .16 * sh; J.zoom += a * z; J.blur = Math.max(J.blur, a * m);
  }
  if (b.flick && b.pat !== 'mark') { const st = 60 / b.bpm; for (let k = Math.max(1, Math.floor((T - b.off) / st - 1)), e = k + 2; k <= e; k++) if (!EIGHT[b.pat].includes(k % 8) && rnd(k, 21) > .4) { const t = b.off + (k + .3 * rnd(k, 22)) * st; if (t < dur - .25 && t > .1) lamp(t, b.amt * (.3 + .6 * rnd(k, 23))); } }
  J.zoom = Math.max(.6, 1 + J.zoom * b.zoom); J.blur *= b.blur; J.flash = Math.min(1, J.flash * b.flash); J.inv = ramp(.35, .65, J.inv * b.inv); J.tint = Math.min(1, J.tint * b.tint); J.rgb *= b.rgb; J.bend = Math.min(.93, J.bend * b.bend * .9); J.x *= b.shake; J.y *= b.shake; J.roll *= b.shake; J.flick *= b.flick;
  J.moves = Math.abs(J.zoom - 1) > 1e-3 || J.blur > .004 || J.flash > .004 || J.inv > 0 || J.tint > .004 || J.rgb > .01 || J.bend > .004 || Math.abs(J.x) + Math.abs(J.y) + Math.abs(J.roll) > 4e-4;
  return J.moves || J.flick > .01 ? J : null;
}
/** The last pass: `t` is the finished picture, premultiplied, right way up. */
export const JOLT = `uniform sampler2D t;uniform vec4 frame,sh;uniform vec2 res,mid;uniform vec3 color;uniform float zoom,blur,flash,white,inv,tint,rgb,bend,asp,taps,clear,straight,flip,mask,seed;
 float hh(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
 vec2 fold(vec2 f){return 1.-abs(1.-mod(f,2.));}
 void main(){vec2 u=vUv;if(flip>.5)u.y=1.-u.y;vec2 f=(u-frame.xy)/frame.zw;vec4 o;bool in_=f.x>=0.&&f.x<=1.&&f.y>=0.&&f.y<=1.;
  if(!in_)o=texture2D(t,u);else{
   vec2 A=vec2(asp,1.),c=(f-.5)*A;float R=length(A)*.5;vec2 q=c-sh.xy*A;float cs=cos(sh.z),sn=sin(sh.z);q=mat2(cs,-sn,sn,cs)*q;
   float r2=dot(q,q)/(R*R);q*=mix(1.,(1.+bend*.16)/(1.+bend*r2),step(1e-4,bend));q/=zoom;
   vec2 m=mid*A;float sp=blur*.75+rgb*.045*(.35+r2)+bend*.5*r2;float n=sp>.0015?taps:1.,j=n>1.?hh(gl_FragCoord.xy+seed*17.):.5;vec4 s=vec4(0.);vec3 W=vec3(0.);float k=clamp(rgb*1.2,0.,1.);
   for(float i=0.;i<n;i++){float x=(i+j)/n;vec2 p=m+(q-m)*(1.+sp*(x-.5)*(1.+.6*sp*(x-.5)));vec4 e=texture2D(t,frame.xy+fold(p/A+.5)*frame.zw);vec3 w=mix(vec3(1.),vec3(smoothstep(.6,0.,x),1.-abs(2.*x-1.),smoothstep(.4,1.,x))*2.+.02,k);s+=vec4(pow(max(e.rgb,0.),vec3(2.2))*w,e.a);W+=w;}
   vec3 h=pow(s.rgb/W*(1.+blur*.9+bend*.5),vec3(1./2.2));float a=s.a/n;h=min(h,vec3(1.));if(clear<.5)a=1.;a=max(a,max(h.r,max(h.g,h.b)));
   vec3 v=a>1e-4?h/a:vec3(0.);float l=max(v.r,max(v.g,v.b))*.75+dot(v,vec3(.3333))*.25;
   v=mix(v,l<.62?color*(l/.62):mix(color,vec3(1.),(l-.62)/.38),tint);v=mix(v,vec3(1.-l),inv);float w=white>.5?clamp(pow(flash,7.)+flash*smoothstep(1.-flash,1.35-flash,max(v.r,max(v.g,v.b))),0.,1.):flash;v=mix(v,vec3(white),w);o=vec4(v*a,a);}
  if(mask>.5){if(!in_)o.rgb*=.5;vec2 p=frame.zw*res,d=min(abs(f),abs(f-1.))*p;bool inn=f.x>-.01&&f.x<1.01&&f.y>-.01&&f.y<1.01;if(inn&&((d.x<1.&&f.y>=0.&&f.y<=1.)||(d.y<1.&&f.x>=0.&&f.x<=1.))){o.rgb=mix(o.rgb,vec3(.5)*max(o.a,.5),.45);o.a=max(o.a,.5);}}
  gl_FragColor=straight>.5?vec4(o.a>1e-4?o.rgb/o.a:vec3(0.),o.a):o;}`;
