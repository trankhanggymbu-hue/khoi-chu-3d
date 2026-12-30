// The waves: shared by the water, the letters over it and the walls round it.
import * as THREE from 'three';
export const N = 12, LOW = 5;
const col = v => ({ value: new THREE.Color(v) });
/** Shared by the water and by every letter material, so the light moving on the metal follows the same waves. */
export const waterU = { uWv: { value: [...Array(N)].map(() => new THREE.Vector4()) }, uWat: { value: new THREE.Vector4() }, uWatC: col('#fff') };
export const WAVES = `uniform vec4 uWv[${N}];
vec4 waterAt(vec2 p,vec2 vd,vec2 fp,out float vr){vec2 g=vec2(0.);float h=0.,l=0.;vr=0.;p+=.22*vec2(sin(p.y*1.7+uWv[0].z),sin(p.x*1.3+uWv[1].z)); // slope, height, slow swell alone
 for(int i=0;i<${N};i++){vec4 w=uWv[i];float a=dot(w.xy,p)+w.z,s=sin(a);if(i<${LOW})l+=s*(1.-float(i)*.12);vec2 e=vec2(dot(w.xy,vd)*fp.x,dot(w.xy,vec2(-vd.y,vd.x))*fp.y);float k=exp(-.35*dot(e,e)),m=w.w*length(w.xy);g+=w.xy*w.w*k*cos(a);h+=w.w*k*s;vr+=.5*m*m*(1.-k*k);}
 return vec4(g,h,l*.62);}
float watLine(float l,float a){float f=max(fwidth(l),1e-4);return smoothstep(1.5,.35,abs(l-a)/f)*smoothstep(.5,.12,f);}
`;
