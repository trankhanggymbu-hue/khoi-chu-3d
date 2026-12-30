// One physically based material whose colour, relief, glow and glass are all driven by uniforms.
import * as THREE from 'three';
import { SKIN, SKIN_USE, rainU } from './wetskin.js';
import { waterU, WATER_ON } from './world.js';
import { kinhU, TRACE, TRACE_ENV, TRACE_USE } from './glass.js';
import { SCANS, scanU, useScan } from './scan.js';

export const NOISE = /* glsl */`
float h31(vec3 p){p=fract(p*.1031);p+=dot(p,p.zyx+31.32);return fract((p.x+p.y)*p.z);}
vec3 h33(vec3 p){p=fract(p*vec3(.1031,.1030,.0973));p+=dot(p,p.yxz+33.33);return fract((p.xxy+p.yxx)*p.zyx);}
float vn(vec3 p){vec3 i=floor(p),f=fract(p);f=f*f*f*(f*(f*6.-15.)+10.);
 return mix(mix(mix(h31(i),h31(i+vec3(1,0,0)),f.x),mix(h31(i+vec3(0,1,0)),h31(i+vec3(1,1,0)),f.x),f.y),
  mix(mix(h31(i+vec3(0,0,1)),h31(i+vec3(1,0,1)),f.x),mix(h31(i+vec3(0,1,1)),h31(i+vec3(1,1,1)),f.x),f.y),f.z);}
float fbm(vec3 p){float a=.5,s=0.;for(int i=0;i<4;i++){s+=a*vn(p);p=p*2.03+17.1;a*=.5;}return s/.9375;}
vec2 voro(vec3 p){vec3 i=floor(p),f=fract(p);vec2 r=vec2(9.);for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){vec3 g=vec3(x,y,z),o=g+h33(i+g)-f;float d=dot(o,o);if(d<r.x){r.y=r.x;r.x=d;}else if(d<r.y)r.y=d;}return sqrt(r);}
`;

const COMMON = NOISE + /* glsl */`
varying vec3 vP; varying vec3 vN0; varying vec2 vI;
varying vec4 vCh, vCl; uniform vec4 uCh; varying float vKd; uniform float uChM; uniform vec4 uChV,uBk; uniform vec2 uBk2; uniform vec3 uChH, uChG, uChC, uChA, uCkC, uCl[5]; // broken stone: how fresh and how deep, across a crack, its strength, light of the tracks | light of four lamps. grain, light inside, glow in the cracks, height of a letter (0: whole)
uniform vec4 uFl, uMx, uMa[8], uMb[8], uMc[8]; varying float vLt; float gPx; /* foil that shifts colour: strength, how fast, which hue, pearl in the middle | a style per letter: how many; pattern, its scale, its turn, metal; colour, roughness; colour of the pattern, foil */ uniform mat3 normalMatrix; varying float vBr; uniform vec4 uBare; // bare skin inside the holes of a furry letter: colour, on
uniform vec4 uBox; uniform float uTime, uSeed;
uniform vec3 uC2, uSideC, uEdgeC, uPatC, uEm1, uEm2;
uniform vec4 uGrad;   // amount, angle, position, softness
uniform vec4 uEdge;   // amount, width, side mix, -
uniform vec4 uPat;    // kind, scale, bump, colour
uniform vec4 uPat2;   // rough, angle, stretch, -
uniform vec4 uLa[3], uLb[3]; uniform vec3 uLc[3]; // extra pattern layers: like uPat, uPat2 (w = where), uPatC
uniform vec4 uEmit;   // strength, mode, noise, radius
uniform vec2 uEmitPos;
uniform vec4 uGlass;  // amount, ior, density1, density2
uniform vec4 uSg; uniform vec3 uSgC; // side walls: fade amount, middle, own light, - | colour at the back
uniform vec4 uLz, uLz2, uDu; uniform vec3 uLzC, uDuC; uniform vec4 uBd, uRg; /* rounds pressed along the outline: depth, how many, reach | colours splitting in the reflections */ uniform vec3 uH1, uH2; /* beads: how many, size | colour by distance to the outline: strength, reach */ /* laser lines: strength, how many, width, length | bend, seed, moment of the clip, glow. dust: cover, size of a grain */ uniform vec4 uHt; /* fired steel: colour, lip along the outline, its width, seed */ uniform float uGlassEdge; uniform vec4 uExt; // reflection bend, dispersion, bright glass edge, -
uniform sampler2D uTex; uniform vec4 uTexP; // on, scale, colour mix, bump
uniform vec4 uTexR; // original mapping flag, aspect
uniform vec4 uWt; uniform vec4 uBl, uBl2; uniform vec3 uBlC; // stains: cover, scale, glow, black flecks | edge pull, wetness, seed, -
uniform sampler2DArray uScan; uniform vec4 uZn, uZn2; // tinted light on part of the metal: strength, centre, reach | colour, which way the lit faces look
uniform vec4 uSc, uSc2, uSc3, uSc4; // uSc4: colour of the metal under the paint | scan: layer+1, scale, relief, photo colour | moss: layer+1, cover, scale, patch size | cavity shading, shift, moss thickness, where the paint ends
#ifndef TXA
#define CHLIT (uCl[0]*vCl.x+uCl[1]*vCl.y+uCl[2]*vCl.z+uCl[3]*vCl.w+uCl[4]*vCh.w)
#define TXA(u,l) texture(uScan,vec3(u,l))
#define TXL(u,l) textureLod(uScan,vec3(u,l),1.)
#define FW(x) fwidth(x)
#define VDIR normalize(vViewPosition)
#define GEON normalize(cross(dFdx(vP),dFdy(vP))+1e-12)
#endif
vec4 gFk; float gCf,gCd,gCk,gCg,gAc,gFc; vec3 gCa,gEm,gKc; vec3 gN; float gOp, gFl, gFr, gFm, gGrad, gPat, gRough, gMet, gSl; vec3 gBl; float gBd; vec3 gTint, gG, gSide;
vec2 rot2(vec2 p,float a){float c=cos(a),s=sin(a);return vec2(c*p.x-s*p.y,s*p.x+c*p.y);}
float gradAt(vec3 p){vec2 q=(p.xy-uBox.xy)/max(uBox.w,.001);vec2 d=vec2(sin(uGrad.y),-cos(uGrad.y));float e=abs(d.x)*uBox.z/uBox.w+abs(d.y);float t=dot(q,d)/max(e,.01)*.5+.5;return smoothstep(uGrad.z-uGrad.w*.5-.001,uGrad.z+uGrad.w*.5+.001,t+(uPat2.w>0.?(fbm(p*2.6+uSeed)*.7+fbm(p*9.)*.3-.5)*uPat2.w*1.6:0.));}
vec4 texAt(vec3 p,vec3 n){
 if(uTexR.x>.5){vec2 u=(p.xy-uBox.xy)/(uBox.zw*2.)+.5;return texture2D(uTex,u);}
 vec3 w=pow(abs(n),vec3(4.));w/=w.x+w.y+w.z;p*=uTexP.y;
 return texture2D(uTex,p.yz)*w.x+texture2D(uTex,p.xz)*w.y+texture2D(uTex,p.xy)*w.z;}
vec3 patP(vec3 p,vec4 A,vec4 B,float sd){p.xy=rot2(p.xy,B.y);p*=A.y;p.x/=B.z;return p+sd;}
float pits(vec3 q,float dn){vec3 w=q+vec3(vn(q*1.6),vn(q*1.6+5.2),vn(q*1.6+9.4))*.45-.22;float nr=(vn(w*6.)-.5)*.55+(vn(w*15.)-.5)*.22,d0=9.;vec3 i=floor(w),f=fract(w);
 for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){vec3 g=vec3(x,y,z),r=h33(i+g);if(h31(i+g+17.3)>dn)continue;vec3 o=g+r-f;float a=r.x*6.2832;vec2 e=vec2(cos(a),sin(a));float el=1.+1.8*r.y*r.y;vec3 t=vec3(dot(o.xy,e)/el,dot(o.xy,vec2(-e.y,e.x)),o.z);d0=min(d0,length(t)/(.1+.32*r.z*r.z));}
 float d=d0*(1.+nr),bot=.04+.14*vn(w*9.)+.12*d*d,h=mix(bot,1.,smoothstep(.62,1.,d));h-=smoothstep(1.35,1.,d)*smoothstep(.45,.75,vn(w*12.))*.12;return clamp(h,0.,1.);}
/* Things laid into the surface: 1 is the ground, 0 the inlay. Bits of leaf, a net of hexagons, specks in the glaze. */
float fleck(vec3 p,vec3 n){vec3 q=p*1.6,i=floor(q),f=fract(q);float m=0.,rg=.6+.8*vn(q*13.);
 for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){vec3 g=vec3(x,y,z),r=h33(i+g);if(h31(i+g+9.1)>.85)continue;vec3 o=g+.1+.8*r-f;float dn=dot(o,n);if(abs(dn)>.5||dot(o,o)>.4)continue;o-=n*dn*.92;vec3 r2=h33(i+g+31.7);
  vec3 a=normalize(cross(n,r2-.5)+1e-4),b=cross(n,a);float t=dot(o,a),s=dot(o,b)+(r2.y-.5)*3.4*t*t+.03*sin(t*(16.+12.*r2.z)+r.x*6.),L=.06+.2*r2.x*r2.x,w=(.03+.03*r.z)*rg;m=max(m,smoothstep(w,w*.7,length(vec2(max(abs(t)-L,0.),s))));}
 return 1.-m*(.84+.16*vn(q*30.));}
float hexnet(vec3 p,vec3 n){vec2 u=(abs(n.z)>.45?p.xy:vec2(dot(p.xy,normalize(vec2(-n.y,n.x)+1e-4)),p.z))*1.5,s=vec2(1.,1.7320508),h=mod(u,s)-s*.5,h2=mod(u-s*.5,s)-s*.5,v=dot(h,h)<dot(h2,h2)?h:h2,id=u-v;
 float e=.5-max(dot(abs(v),vec2(.5,.8660254)),abs(v.x)),a=floor(atan(v.y,v.x)/1.0471976+.5)*1.0471976;vec2 md=floor((id+.5*vec2(cos(a),sin(a)))*8.+.5);vec3 r=h33(vec3(md,3.));
 float w=.03+.045*r.x*r.x,l=step(.2,r.y)*smoothstep(w,w-.014,e),c=step(.94,h31(vec3(floor(id*8.+.5),7.)))*smoothstep(.05,.064,e);return 1.-max(l,c);}
/* Cut glitter: six-sided flakes of film lying over each other at their own angles, set in clear glue. Gives the lean of the flake on top, and its number (0 = glue); k is how deep it lies. */
vec4 flakes(vec3 p,vec3 n,float sd,out float k){vec3 a=abs(n);bool Z=a.z>.6,X=!Z&&a.x>a.y;vec2 b=Z?p.xy:X?p.yz:p.xz;k=1.;
 for(int l=0;l<4;l++){float an=float(l)*.83+.2,s=1.+.42*float(l);vec2 q=mat2(cos(an),sin(an),-sin(an),cos(an))*b*s+float(l)*17.3,i=floor(q);float top=0.;vec4 r=vec4(0.);
  for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++){vec2 c=i+vec2(x,y);vec3 h=h33(vec3(c,sd+float(l)*3.7)),g=h33(vec3(c,sd+float(l)*3.7+51.));if(g.x>.8||g.y<=top)continue;
   vec2 d=q-c-.5-(h.xy-.5)*.8;float ro=h.z*1.0472;d=abs(mat2(cos(ro),sin(ro),-sin(ro),cos(ro))*d);float R=.36+.22*g.z*g.z,e=max(d.x*.866+d.y*.5,d.y);if(e<R){top=g.y;float t=h.x*6.2832*3.,m=.12+1.15*h.y*h.y*h.y;vec2 o=vec2(cos(t),sin(t))*m;r=vec4(Z?vec3(o,0.):X?vec3(0.,o):vec3(o.x,0.,o.y),.05+.95*g.y);}}
  if(top>0.)return r;k*=.72;}
 return vec4(0.);}
float specks(vec3 p,vec3 n){vec3 q=p*2.+(vec3(vn(p*17.),vn(p*17.+5.),vn(p*17.+9.))-.5)*.16,i=floor(q),f=fract(q);float m=0.;
 for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){vec3 g=vec3(x,y,z),r=h33(i+g),o=g+r-f;o-=n*dot(o,n)*.6;float k=h31(i+g+4.7),w=.045+.17*k*k*k;m=max(m,smoothstep(w,w*.75,length(o)));}return 1.-m;}
float patK(int k,vec3 p,vec3 n){
 if(k==1)return fbm(p*6.);
 if(k==2){float s=0.;for(int i=0;i<4;i++){float a=float(i)*1.9+.4;vec3 q=p;q.xy=rot2(q.xy,a);float n1=vn(vec3(q.x*.7+vn(q*2.)*.3,q.y*26.,float(i)*9.+q.z*4.));s=max(s,smoothstep(.86,.97,n1)*smoothstep(.42,.75,vn(vec3(q.xy*1.4,float(i)*3.+q.z))));}return 1.-s;}
 if(k==3){vec2 v=voro(p*2.4);return smoothstep(0.,.8,v.x);}
 if(k==4){float l=abs(n.z)>.6?(p.x+p.y)*.7071:p.z;float j=vn(vec3(p.xy*.6,floor(l*9.)))*.35;return pow(abs(sin(l*28.27)),.6)*(.75+j)+vn(p*14.)*.12;}
 if(k==5)return vn(vec3(p.x*.8,p.y*46.,p.z*46.))*.6+vn(vec3(p.x*2.,p.y*110.,p.z*110.))*.4;
 if(k==6){float f=fbm(p*1.1+fbm(p*.9)*2.2);return 1.-pow(1.-abs(sin(f*8.5)),2.4)*smoothstep(.25,.6,fbm(p*1.6+4.))*1.15;}
 if(k==7){vec3 q=p*1.5+vn(p*2.)*.45;vec2 v=voro(q);return smoothstep(.0,.13,v.y-v.x);}
 if(k==8)return smoothstep(.46,.54,abs(fract(p.x*1.6)-.5)*2.);
 if(k==9){vec2 g=fract(p.xy*3.)-.5;return smoothstep(.34,.28,length(g));}
 if(k==10){vec3 q=p*.75;float f=fbm(q+vec3(fbm(q*1.3+3.),fbm(q*1.1+9.),0.)*1.9);return .5+.5*sin(f*9.);}
 if(k==11){vec3 q=p*vec3(.35,1.6,1.6);float r=length(q.yz+vn(q*1.1)*.7)*4.;return .65*abs(fract(r)-.5)*2.+.35*vn(vec3(p.x*1.5,p.yz*34.));}
 if(k==12){vec3 q=floor(p*1.7+.001);return mod(q.x+q.y+q.z,2.);}
 if(k==13){vec2 q=p.xy*vec2(5.,6.);float r=floor(q.x);q.y+=abs(fract(q.x)-.5)*1.1;return pow(abs(sin(q.x*3.1416)),.7)*(.45+.55*abs(sin(q.y*3.1416)));}
 if(k==14){float f=fbm(p*2.2),g=voro(p*3.).x;return smoothstep(.35,.62,f+.25*(g-.5));}
 if(k==15){vec3 q=p*1.2+vn(p*1.7)*.8;float a=fbm(q),b=1.-abs(fbm(q*1.9+7.)*2.-1.);vec2 v=voro(q*1.3+a);float cr=smoothstep(0.,.09,abs(vn(q*1.15+31.)-.5)+.02*vn(q*9.));return clamp(a*.45+b*.3+v.x*.3+vn(p*17.)*.1-(1.-cr)*.07,0.,1.);}
 if(k==16){float big=fbm(p*.55),s1=0.;for(int i=0;i<3;i++){float an=float(i)*1.05-.75;vec3 q=p;q.xy=rot2(q.xy,an);float zone=smoothstep(.46,.66,vn(vec3(p.xy*1.1+vn(p*2.)*.5,float(i)*7.)));s1+=zone*(vn(vec3(q.x*2.2+vn(q*3.),q.y*52.,float(i)*5.))*.55+vn(vec3(q.x*5.,q.y*120.,float(i)*3.))*.45-.5)*(.4+vn(q*vec3(3.,7.,3.)));}float pit=smoothstep(.62,.78,fbm(p*3.3+vec3(0.,p.y*.8,0.)))*smoothstep(.4,.62,fbm(p*.9+11.));return clamp(.62+(big-.5)*1.1+s1*.5+(fbm(p*5.)-.5)*.45-pit*.8,0.,1.);}
 if(k==17)return h31(floor(p*16.)+floor(vn(p*9.)*3.));
 if(k==18){vec3 q=p+vn(p*2.3)*.4;float a=fbm(q*1.1),ch=smoothstep(.5,.535,a)*.5+smoothstep(.6,.63,fbm(q*1.7+13.))*.35;float sc=smoothstep(.55,.75,vn(vec3(p.xy*.8,4.)))*(vn(vec3(p.x*26.,p.y*1.4,2.))-.5);return clamp(.22+ch*.55+(fbm(p*7.)-.5)*.75+(vn(p*38.)-.5)*.22+sc*.3,0.,1.);}
 if(k==19){float s=0.;for(int i=0;i<6;i++){float a=float(i)*.83+.35;vec3 q=p;q.xy=rot2(q.xy,a)+vec2(0.,vn(p*.9+float(i))*.35);float l=smoothstep(.9,.98,vn(vec3(q.x*.45,q.y*(24.+float(i)*7.),float(i)*11.)));s=max(s,l*smoothstep(.45,.7,vn(vec3(q.xy*1.3,float(i)*5.+2.)))*(.45+.55*vn(q*5.)));}
  float zone=smoothstep(.38,.66,fbm(p*1.1+5.)),d1=smoothstep(.2,.1,voro(p*6.).x)*step(.52,vn(floor(p*3.)+.5)),d2=smoothstep(.22,.1,voro(p*15.+3.).x)*smoothstep(.45,.7,vn(p*1.7+9.));float sm=smoothstep(.5,.8,fbm(p*vec3(1.6,2.4,2.)+21.))*.22;return clamp(1.-max(s*(.45+.55*zone),max(d1*.9,d2*.8)*(.3+.7*zone))-sm,0.,1.);}
 if(k==20){vec3 q=p*4.6+vn(p*3.)*.5;vec2 v=voro(q);return clamp(smoothstep(0.,.3,v.y-v.x)*.4+.6*(1.-v.x*v.x*1.3)*(.8+.2*vn(q*.6)),0.,1.);}
 if(k==21){float c=fbm(p*1.3),z=smoothstep(.46,.68,fbm(p*1.15+13.)),g=smoothstep(.5,.78,fbm(p*vec3(11.,15.,11.)))*z,b=smoothstep(.11,.05,voro(p*3.3+7.).x)*.5,st=smoothstep(.55,.8,vn(vec3(p.x*2.,p.y*9.,p.z*5.)+vn(p*3.)*1.5))*smoothstep(.45,.6,vn(p*1.6+30.))*.55;return clamp(1.-max(g*.8,st)-b-(c-.5)*.2,0.,1.);}
 if(k==22){float a=pits(p*1.5,.18),b=pits(p*3.6+7.,.5),c=pits(p*8.+3.,.42);return min(a,min(.3+.7*b,.6+.4*c))*(.95+.05*vn(p*24.));}
 if(k==23){vec2 u=(abs(n.z)>.6?p.xy:vec2(dot(p.xy,normalize(vec2(-n.y,n.x)+1e-4)),p.z))*2.;vec2 c=floor(u),f=fract(u)-.5;vec2 r=mod(c.x+c.y,2.)<.5?vec2(f.x+f.y,f.y-f.x)*.7071:vec2(f.x-f.y,f.x+f.y)*.7071;float t=clamp(abs(r.x)/.44,0.,1.),w=.15*(1.-t*t)+.006,b=clamp((w-abs(r.y))/w,0.,1.);return .2+.8*sqrt(b)*step(t,.999);}
 if(k==24){vec3 q=p+vec3(vn(p*1.3),vn(p*1.3+4.),0.)*.8;float a=fbm(q*1.9),g=(vn(q*10.)-.5)*.42+(vn(q*26.)-.5)*.18,sp=smoothstep(.73,.78,a+g),dr=smoothstep(.62,.76,vn(vec3(q.x*6.,q.y*.7,q.z*6.))+g*.5)*smoothstep(.48,.66,fbm(p*1.2+3.)),fl=smoothstep(.8,.86,vn(q*7.+11.)+g*.6)*.8;return clamp(1.-max(max(sp,fl)*(.65+.35*vn(p*40.)),dr*.5),0.,1.);}
 /* Prints for balloons. Their edges stay one pixel sharp at any zoom. */
 if(k==28){vec3 i=floor(p),f=fract(p);float m=1.;for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){vec3 g=vec3(x,y,z),r=h33(i+g);if(h31(i+g+3.7)>.85)continue;vec3 o=g+.12+.76*r-f;float d=length(o),dn=dot(o,n),R=.17+.27*h31(i+g+8.1),r2=sqrt(max(d*d-dn*dn,1e-5)),w=(.05+.03*r.x)*clamp(r2/d,.35,1.),aw=clamp(gPx*r2/d,.004,.2);m=min(m,smoothstep(w-aw,w+aw,abs(d-R)));}return m;}
 if(k==29){vec3 q=p+(vec3(vn(p*1.7),vn(p*1.7+5.),vn(p*1.7+9.))-.5)*.34,i=floor(q),f=fract(q);float m=1.,aw=clamp(gPx*.8,.004,.2);for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){vec3 g=vec3(x,y,z),r=h33(i+g);float k0=h31(i+g+2.3);if(k0>.95)continue;vec3 o=g+.1+.8*r-f;float R=.13+.36*k0*k0/.9;m=min(m,smoothstep(R-aw,R+aw,length(o)));}return m;}
 if(k==30){vec3 q=p*.5+vec3(vn(p*.6+3.),vn(p*.6+11.),0.)*.55;float v=(vn(q)*.8+vn(q*2.1+7.)*.2)*14.,t=fract(v),aw=clamp(gPx*5.,.008,.3),c=mod(floor(v),3.);float a=smoothstep(.5-aw,.5+aw,t)-smoothstep(1.-aw*2.,1.,t);return 1.-a*(c<.5?.42:1.);}
 if(k==31){float v=p.y*1.5+(vn(p*.75+2.)-.5)*3.4+(vn(p*vec3(1.9,1.4,1.9)+9.)-.5)*.9,t=abs(fract(v)-.5)*2.,w=.42+.3*(vn(p*1.3+21.)-.5),aw=clamp(gPx*3.2,.01,.35);return smoothstep(w-aw,w+aw,t);}
 if(k==32){float c=smoothstep(.36,.78,fbm(p*.62+4.)),g=vn(p*13.+vn(p*31.)*1.7)*.45+vn(p*37.+vec3(vn(p*61.),vn(p*61.+5.),0.)*1.9)*.55,far=smoothstep(.5,1.6,gPx*37.),t=mix(.86,.27,c),k0=smoothstep(t-.03,t+.03,g);return 1.-mix(k0*(.55+.45*c),c*c*.8,far);}
 if(k==33){vec3 q=p*vec3(1.,.8,1.);q+=(vec3(vn(q*1.6),vn(q*1.6+4.),vn(q*1.6+8.))-.5)*.9;float v=vn(q*.95+2.)*.72+vn(q*2.7+5.)*.28,aw=clamp(gPx*1.1,.004,.2);return 1.-smoothstep(.575-aw,.575+aw,v);}
 if(k==34){float t=abs(fract(p.x*.8+(vn(p*.7)-.5)*.22)-.5)*2.,aw=clamp(gPx*1.7,.006,.3);return smoothstep(.5-aw,.5+aw,t);}
 if(k==25)return fleck(p,n);if(k==26)return hexnet(p,n);if(k==27)return specks(p,n);
 return .5;}
/* Mylar that splits light: the hue runs with the angle it is seen at, silver-white where it faces you. */
vec3 foil(vec3 c,vec3 n,vec3 V,float a){float nv=clamp(abs(dot(n,V)),0.,1.),e=1.-nv,t=uFl.z+uFl.y*(e*1.15+.42*n.y+.26*n.x+(fbm(vP*1.5+uSeed)-.5)*1.1);t=fract(t)*5.;float i=floor(t),f=smoothstep(.1,.9,t-i);
 #define HU(k) (k<.5?vec3(.93,.13,.80):k<1.5?vec3(.33,.22,.96):k<2.5?vec3(.16,.74,.98):k<3.5?vec3(.66,1.,.86):vec3(1.,.72,.62))
 vec3 h=mix(mix(HU(i),HU(mod(i+1.,5.)),f),vec3(1.),.2);return mix(c,c*mix(h,vec3(1.,.97,1.),uFl.w*smoothstep(.45,.95,nv)*.85)*1.25,a);}
/* A photo-scanned surface wrapped from three sides. c colour, h height, g slope of the surface in object space, r roughness, ao cavity shading. */
struct Scan{vec3 c;float h;vec3 g;float r,ao;};
vec2 slope(vec4 d){vec2 t=d.xy*2.-1.;return -t/sqrt(max(.08,1.-dot(t,t)));}
Scan scanAt(vec3 p,vec3 n,float l){
 vec2 X=p.zy,Y=p.xz,Z=p.xy;l=l*2.+1.;vec4 x=TXA(X,l),y=TXA(Y,l),z=TXA(Z,l),a=TXA(X,l+1.),b=TXA(Y,l+1.),c=TXA(Z,l+1.);
 vec3 w=pow(abs(n)+1e-4,vec3(4.))*(.4+vec3(x.a,y.a,z.a));w/=w.x+w.y+w.z;vec2 sx=slope(a)*w.x,sy=slope(b)*w.y,sz=slope(c)*w.z;vec4 q=x*w.x+y*w.y+z*w.z,d=a*w.x+b*w.y+c*w.z;
 Scan s;s.c=pow(max(q.rgb,vec3(0.)),vec3(2.2));s.h=q.a;s.g=vec3(sy.x+sz.x,sx.y+sz.y,sx.x+sy.y);s.r=d.z;s.ao=d.w;return s;}
/* Blood on top of whatever is below, from the scanned splats. x hides the surface, y how deep the film is, z where there is film at all; g its slope. */
float rimAt(vec3 q,vec3 w,float l){return TXA(q.zy,l).r*w.x+TXA(q.xz,l).r*w.y+TXA(q.xy,l).r*w.z-.5;}
vec3 rimTo(vec3 q,vec3 w,float l,float c){const float e=.0025;vec3 G=(vec3(rimAt(q+vec3(e,0,0),w,l),rimAt(q+vec3(0,e,0),w,l),rimAt(q+vec3(0,0,e),w,l))-c)/(e*21.3);return G/max(1.,length(G));}
vec3 blood(vec3 p,vec3 n,float d,float side,out vec3 g){g=vec3(0.);if(uBk.w<.5)return vec3(0.);
 float l=uBk.w*2.-1.;vec3 w=pow(abs(n)+1e-4,vec3(8.));w/=w.x+w.y+w.z;vec3 q=p*uBl.y*.8+vec3(.37,.61,.13)*(uBl2.z+1.),r=q*2.7+vec3(.21,.43,.77);
 float edge=(1.-smoothstep(0.,.12,d))*(1.-side),zone=fbm(p*1.7*uBl.y+uBl2.z*3.1+4.)-.5,full=smoothstep(.75,1.,uBl.x),t=clamp(mix(.6,-.42,uBl.x)-zone*1.6-edge*uBl2.x*.12-full*.8,-.13-full,1.);
 float a=rimAt(q,w,l),b=rimAt(r,w,l);vec4 A=TXA(q.zy,l+1.)*w.x+TXA(q.xz,l+1.)*w.y+TXA(q.xy,l+1.)*w.z,B=TXA(r.zy,l+1.)*w.x+TXA(r.xz,l+1.)*w.y+TXA(r.xy,l+1.)*w.z; // big splats and runs, then the same sheet small for the spray around them
 float rag=(vn(q*150.)-.5)*.014,fa=a+rag-t,fb=b*.6+rag-t-.1,ka=clamp(FW(a)*.8,.008,.12),kb=clamp(FW(b)*.5,.008,.12),ma=smoothstep(-ka,ka,fa),mb=smoothstep(-kb,kb,fb)*(1.-ma),m=ma+mb;
 // the film stands on its edge like a drop does: steep at the rim, flat inside
 if(ma>0.&&fa<.3)g+=rimTo(q,w,l,a)*ma*pow(1.-clamp(fa/.3,0.,1.),2.)*.5;if(mb>0.&&fb<.2)g+=rimTo(r,w,l,b)*mb*pow(1.-clamp(fb/.2,0.,1.),2.)*.5;
 vec3 o=vec3(vn(q*9.),vn(q*9.+7.3),vn(q*9.+3.1))-.5;g=(g+o*.12*m)*uBk2.y;
 float wipe=max(A.z,.6*B.z)*uBk2.x*smoothstep(.3,-.2,t)*(1.-m),y=(ma*(.07+.22*smoothstep(0.,.07,fa)+1.15*smoothstep(.02,.5,fa)*mix(.3,1.,A.w*A.w)*mix(.75,1.2,vn(q*5.)))+mb*(.07+.45*smoothstep(0.,.2,fb)))*mix(.5,1.,uBk2.y)+wipe*.2;
 return vec3(1.-exp(-y*4.5),y,max(m,wipe*.55));}
/* Paint on metal. a is the scan, f the same scan much smaller; bc comes in as the paint's colour. */
float edgeAt(vec3 p,vec3 w,float l){l=l*2.+1.;return TXL(p.zy,l).a*w.x+TXL(p.xz,l).a*w.y+TXL(p.xy,l).a*w.z;}
vec3 painted(inout Scan a,Scan f,vec3 bc,vec3 q,vec3 n){
 float t=uSc3.w,h=a.h+(vn(q*90.)-.5)*.05+(vn(q*260.)-.5)*.03,aw=clamp(FW(a.h),.012,.12),k=smoothstep(t-aw,t+aw,h),own=smoothstep(.49,.54,a.h);bool rust=uSc3.y>2.5;
 float lf=dot(f.c,vec3(.3,.59,.11));vec3 metal=mix(a.c,vec3(.42,.4,.39),own)*mix(1.,clamp(lf*2.2+.25,.35,1.5),.4),paint=mix(vec3(.72),a.c*a.c*1.25,own)*mix(1.,clamp(lf*2.6+.2,.3,1.15),.45)*(.72+.5*fbm(q*2.6+4.));
 if(rust){metal=mix(a.c,vec3(.56,.55,.54),own)*mix(.85,1.1,vn(q*5.));paint=mix(vec3(.2,.075,.03)*(.35+lf*3.2),a.c*.85,own)*mix(.6,1.25,fbm(q*4.+2.));}
 float gap=(1.-k)*smoothstep(t-.17,t-.02,h);metal*=rust?mix(vec3(1.),vec3(.72,.5,.36),gap):vec3(1.-.6*gap);
 gMet=mix(mix(a.ao,1.,own),0.,k);
 vec3 o=vec3(vn(q*70.),vn(q*70.+7.3),vn(q*70.+3.1))-.5;a.g=a.g*mix(1.,mix(.35,.6,own),k)+mix(f.g*.35,o*.03+f.g*.03,k);a.r=mix(a.r+(f.r-.4)*.4,mix(rust?.8:.33,a.r,own)+o.x*.08+(lf-.15)*.25,k);if(rust)a.g+=(f.g*.5+o*.12)*k;
 float lip=smoothstep(t-.035,t,h)*(1.-smoothstep(t+.02,t+.075,h));
 if(lip>0.){vec3 w=pow(abs(n)+1e-4,vec3(4.));w/=w.x+w.y+w.z;float e=.003,c=edgeAt(q,w,uSc.x-1.);vec3 G=vec3(edgeAt(q+vec3(e,0,0),w,uSc.x-1.),edgeAt(q+vec3(0,e,0),w,uSc.x-1.),edgeAt(q+vec3(0,0,e),w,uSc.x-1.))-c;a.g+=G/max(length(G),.004)*lip*.45*(1.-smoothstep(.03,.12,aw));}
 return mix(metal*uSc4.rgb,paint*bc,k);}
/* Skin that slid and folded over itself: x its height, y the shade under a lip. */
vec2 foldAt(vec3 p){vec3 q=p+uSeed*.37;float m=smoothstep(.62-.5*uSc.w,.78-.5*uSc.w,vn(q*1.9+21.));if(m<=0.)return vec2(0.);
 float f0=vn(q*vec3(1.7,2.6,1.7)+3.)-.5,f=f0+(vn(q*7.)-.5)*.2+(vn(q*19.)-.5)*.13+(vn(q*43.)-.5)*.05;
 float up=smoothstep(-.03,.015,f);return vec2(m*up*(.3+.7*exp(-max(mix(f,f0,smoothstep(.0,.1,f)),0.)*11.)),m*(1.-up)*exp(min(f,0.)*13.));}
/* Leathery steel, with patches eaten into pores. a is the scan of the steel. */
#define uPore (1.02-uSc3.w)/1.04
vec3 slick(inout Scan a,vec3 bc,vec3 q,vec3 n,float side){
 float l=uSc.x*2.-1.;vec3 w=pow(abs(n)+1e-4,vec3(4.));w/=w.x+w.y+w.z;vec3 u=q*.5+.31;vec4 A=TXA(u.zy,l),B=TXA(u.xz,l),C=TXA(u.xy,l);float d=TXA(u.zy,l+1.).a*w.x+TXA(u.xz,l+1.).a*w.y+TXA(u.xy,l+1.).a*w.z;
 vec2 sx=slope(A.gbgb)*w.x,sy=slope(B.gbgb)*w.y,sz=slope(C.gbgb)*w.z;vec3 pg=vec3(sy.x+sz.x,sx.y+sz.y,sx.x+sy.y);float ph=A.a*w.x+B.a*w.y+C.a*w.z,g=(TXA(q.zy,l).r*w.x+TXA(q.xz,l).r*w.y+TXA(q.xy,l).r*w.z)*2.;
 float z=vn(vP*1.25+uSeed*1.7+40.)*.75+fbm(vP*4.5+uSeed)*.25+(.5-ph)*.1-side*.16,t=.92-.72*uPore,k=smoothstep(t,t+.05,z);
 vec2 f=foldAt(vP);vec3 G=vec3(0.);float e=.0035,far=1.-smoothstep(.006,.03,FW(vP.x)+FW(vP.y));if(side<.98){vec3 b=vec3(foldAt(vP+vec3(e,0,0)).x,foldAt(vP+vec3(0,e,0)).x,foldAt(vP+vec3(0,0,e)).x)-f.x;G=b/e*.026*(1.-side)*far;float L=length(G);G*=min(1.,2.2/max(L,.001));}
 float str=vn(vec3(vP.xy*34.,vP.z*2.5))*.6+vn(vec3(vP.xy*90.,vP.z*5.))*.4,scr=smoothstep(.8,.9,vn(vec3(rot2(vP.xy,.7)*vec2(4.,120.),2.))) *smoothstep(.55,.75,vn(vP*3.+9.));
 a.g=a.g*mix(.8,.35,side)*(1.-.4*k)+pg*k*2.1+G;a.r=mix(.56+(str-.5)*.4*side-scr*.14,.8,k)+(fbm(vP*3.)-.5)*.24;
 float hole=k*max(1.-smoothstep(.5,.97,d),(1.-smoothstep(.18,.5,ph))*.85);a.ao=1.;gMet=1.;a.h=.5;
 float lip=(1.-smoothstep(.004,.03,vI.x+(vn(vP*30.)-.5)*.012))*(1.-side);a.r-=.16*lip;
 return mix(bc*mix(.7,1.15,clamp(g*.8,0.,1.))*mix(1.,mix(.5,1.2,smoothstep(.3,.72,fbm(vP*1.7+uSeed+8.))),1.-side*.6)*(1.+.5*scr)*(1.+.9*lip)*mix(1.,.72,k),uSc4.rgb,clamp(max(hole*1.05,f.y*(1.-side)*.8)*uSc3.x,0.,1.));}
/* Modelling clay: skin prints, seams of pressed-on clay, and the warm depth soft clay has where light gets in less. */
/* Freshly broken stone, from a photograph at two sizes. p in letter heights. g comes back as the slope; the answer is the colour (1 on average), a the shade in the hollows. */
vec4 brk(vec3 p,vec3 n,out vec3 g){g=vec3(0.);if(uBk.x<.5)return vec4(1.);Scan a=scanAt(p*2.3+uSeed*.17,n,uBk.x-1.),f=scanAt(p.zxy*9.7+uSeed*.31,n.zxy,uBk.x-1.);f.g=f.g.yzx;float la=dot(a.c,vec3(.3,.59,.11))/.78,lf=dot(f.c,vec3(.3,.59,.11))/.78,m=vn(p*7.+3.);
 g=a.g*1.5+f.g*.95;return vec4(mix(vec3(1.),a.c/max(dot(a.c,vec3(.3333)),.01),.6)*pow(la,1.7)*pow(lf,1.3)*(.78+.44*m),mix(1.,a.ao,.8)*mix(1.,f.ao,.6));}
vec3 clay(inout Scan a,vec3 bc,vec3 q,vec3 n,vec3 on){
 float l=uSc.x*2.-1.;vec3 w=pow(abs(n)+1e-4,vec3(4.));w/=w.x+w.y+w.z;vec3 u=q*.55+.31;vec4 A=TXA(u.zy,l),B=TXA(u.xz,l),C=TXA(u.xy,l);float d=TXA(u.zy,l+1.).a*w.x+TXA(u.xz,l+1.).a*w.y+TXA(u.xy,l+1.).a*w.z,g=(TXA(q.zy,l).r*w.x+TXA(q.xz,l).r*w.y+TXA(q.xy,l).r*w.z)*2.-1.;
 vec2 sx=slope(A.gbgb)*w.x,sy=slope(B.gbgb)*w.y,sz=slope(C.gbgb)*w.z;vec3 pg=vec3(sy.x+sz.x,sx.y+sz.y,sx.x+sy.y);float k=clamp(uPore,0.,1.),z=smoothstep(.75-.75*k,1.05-.75*k,vn(vP*1.3+uSeed+7.)),pr=.45+.9*smoothstep(.3,.7,vn(vP*2.1+uSeed+31.)); // some places were smoothed over, others keep every print
 a.g=a.g*pr+pg*z*k*1.9;float s=z*k*(1.-d),lo=clamp(s*1.6+(.5-a.h)*.5*pr,-.3,1.);a.ao=1.-clamp(s*.9,0.,.7)*uSc3.x;a.r=.5+(a.r-.5)*.5+(pr-.9)*-.1;a.h=.5;
 float v=g*1.1*uSc.w+(vn(vP*2.7+uSeed)-.5)*.14*uSc.w;bc*=1.+v;float turn=1.-clamp(on.y*.45+abs(on.z)*.62+.1,0.,1.);vec3 dp=bc*bc/max(max(bc.r,max(bc.g,bc.b)),.05);return mix(bc,dp*vec3(1.,.9,.85),clamp(.08+lo*.6+turn*.95-v*.8,0.,.95));}
/* What floats inside ice: the same photo at four depths along the bent line of sight. rgb colour, a how much it hides. */
vec4 iceIn(vec3 p,vec3 n,vec3 V,float l,float s,vec3 tint,float amt){
 if(dot(V,n)<.02)return vec4(0.);vec3 D=refract(-V,n,.76),w=pow(abs(gN)+1e-4,vec3(4.)),c=vec3(0.);w/=w.x+w.y+w.z;float clr=1.;l=l*2.+1.;
 for(int i=0;i<4;i++){float f=float(i);vec3 q=(p+D*(.006+.07*f))*s*(1.+.23*f)+f*vec3(.37,.71,.19);float t=TXA(q.zy,l).r*w.x+TXA(q.xz,l).r*w.y+TXA(q.xy,l).r*w.z;
  float a=clamp((t*t*.5+t*.62)*amt*(1.-.17*f),0.,.96);c+=clr*a*mix(vec3(.94,.98,1.),tint,.14+.2*f);clr*=1.-a;}
 return vec4(c/max(1.-clr,.001),1.-clr);}
/* Grains of dust: where the middle of the nearest one lies, and a number of its own. */
vec4 grain(vec3 p){vec3 i=floor(p),f=fract(p),b=vec3(0.),id=i;float d=9.;for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){vec3 g=vec3(x,y,z),o=g+h33(i+g)*.9+.05-f;float e=dot(o,o);if(e<d){d=e;b=o;id=i+g;}}return vec4(b,h31(id+.37));}
/* Thin sheets of light that cut the letters. Where one meets the surface it draws a line that bends with the relief. x the line, y the glow round it. */
vec2 laser(vec3 p,vec3 n){vec2 r=vec2(0.);int N=int(uLz.y+.5);for(int i=0;i<10;i++){if(i>=N)break;float f=float(i);vec3 a=h33(vec3(f*3.7+1.3,uLz2.y*1.91+.7,5.1)),b=h33(vec3(f*5.1+8.2,uLz2.y*2.33+3.9,2.6));
  float ph=6.2832*(uLz2.z*(1.+floor(b.z*2.))+a.y),th=(mod(f,2.)<.5?0.:1.5708)+(a.z-.5)*.95,sw=uLz2.w>1.5?1.:0.;vec2 e=vec2(cos(th),sin(th)),c=uBox.xy+(vec2((f+.5)/float(N),b.x)*2.-1.)*uBox.zw*vec2(.92,.7)+e*sin(ph)*.22*sw;
  vec2 q=p.xy-c;float s=dot(q,e)+(p.z*(b.y<.5?-1.:1.)*(.5+.7*a.x))*uLz2.x+(vn(p*5.+f)-.5)*.02*uLz2.x,l=dot(q,vec2(-e.y,e.x)),L=uLz.w*(.55+.9*b.z),k=1.-smoothstep(L*.72,L,abs(l)),w=uLz.z*(.8+.4*vn(vec3(l*9.,f,1.)));s=abs(s);
  k*=smoothstep(.02,.3,n.z*sign(n.z));float aw=max(FW(s),1e-5);r.x=max(r.x,k*smoothstep(w+aw,0.,s)*min(1.,w*2.5/aw));r.y+=k*(exp(-s/(uLz.z*2.2))*.42+exp(-s/(uLz.z*8.))*.07);}return r;}
/* Colours steel takes in the fire, cold to hot. */
vec3 fired(float t){vec3 c=mix(vec3(.2,.36,.6),vec3(.44,.52,.6),smoothstep(0.,.28,t));c=mix(c,vec3(.66,.6,.54),smoothstep(.25,.46,t));c=mix(c,vec3(.84,.42,.2),smoothstep(.46,.62,t));c=mix(c,vec3(1.,.56,.12),smoothstep(.6,.76,t));return mix(c,vec3(1.,.86,.36),smoothstep(.76,1.,t));}
float pat(vec3 p,vec3 n){int k=int(uPat.x+.5);return k==0?.5:patK(k,patP(p,uPat,uPat2,uSeed),n);}
`;
const COLOR = /* glsl */`
 vec3 oN=normalize(vN0);
 gGrad=gradAt(vP); vec4 tx=vec4(1.); if(uTexP.x>.5)tx=texAt(vP,oN);
 vec3 bc=mix(diffuseColor.rgb,uC2,gGrad*uGrad.x);gPx=0.;float pxl=FW(vP.x)+FW(vP.y);int sl=uMx.x>.5&&vLt>.5?int(mod(vLt-1.,uMx.x)+.5):-1;vec4 sA=vec4(0.),sB=vec4(0.),sC=vec4(0.);if(sl>=0)for(int i=0;i<8;i++)if(i==sl){sA=uMa[i];sB=uMb[i];sC=uMc[i];bc=sB.rgb;}
 float side=smoothstep(.6,.95,vI.y); {float k=clamp(vI.y-1.,0.,1.)+oN.y*.16+(vn(vP*2.2+uSeed)-.5)*.14;gSide=mix(uSideC,uSgC,uSg.x*smoothstep(uSg.y-.42,uSg.y+.42,k));}bc=mix(bc,gSide,side*uEdge.z);vec3 bcW=bc;
 gFk=vec4(0.);gN=oN;if(uSc3.y<.5||uSc3.y>3.5||uBl2.w>.5)gN=GEON;gPat=.5;gOp=0.;gFl=0.;gFr=.2;gFm=1.;gSl=.2;gRough=0.;gMet=1.;gG=vec3(0.);if(sl>=0){gMet=sA.w;gRough=sB.w;}else if(uMx.x>.5)gMet=uMx.y;float nearEdge=max(side,1.-smoothstep(.012,.08,vI.x));
 if(uSc.x>.5||uSc2.x>.5){Scan a;a.c=vec3(.5);a.h=.5;a.g=vec3(0.);a.r=.8;a.ao=1.;vec3 off=vec3(.37,.61,.13)*uSeed;
  if(uSc.x>.5){a=scanAt(vP*uSc.y+off,gN,uSc.x-1.);gSl=dot(a.c,vec3(.3,.59,.11));bool mt=uSc3.y>.5&&uSc3.y<4.5;Scan f;if(mt)f=scanAt(vP*uSc.y*5.3+off,gN,uSc.x-1.);else{f=scanAt(vP.yxz*uSc.y*5.3+off,gN.yxz,uSc.x-1.);f.g=f.g.yxz;} // the same rock again, much smaller, so close-ups keep their grain
   if(uSc3.y>3.5&&uSc3.y<4.5){vec4 I=iceIn(vP+off,oN,normalize(VDIR*normalMatrix),uSc.x-1.,uSc.y,bc,uSc.w);gOp=I.a;bc=mix(bc,I.rgb,I.a);a.g=a.g*.8+f.g*.12;a.r=.5+(a.r-.5)*.5+I.a*.1;a.ao=1.;a.h=.5;}
   else if(uSc3.y>8.5){a.g+=f.g*.16;bc=clay(a,bc,vP*uSc.y+off,gN,oN);}
   else if(uSc3.y>7.5){bc=slick(a,bc,vP*uSc.y+off,gN,side);}
   else if(uSc3.y>6.5){vec3 q=vP*uSc.y+off;float g0=sqrt(gSl)/.5,gf=sqrt(dot(f.c,vec3(.3,.59,.11)))/.5,sp=vn(q*150.)*.6+vn(q*330.)*.4,near=1.-smoothstep(.25,1.,FW(q.x)*150.+FW(q.y)*150.); // red skin, black crust, and bare flecks that catch the light
    sp=mix(.5,sp,near);float h=a.h+(f.h-.5)*.3+(sp-.5)*.5+(1.-g0)*.5,t=uSc3.w,kw=clamp(FW(h)*.9,.06,.3),k=smoothstep(t-kw,t+kw,h),rim=smoothstep(t-.3,t-.02,h)*(1.-k);
    float fl=a.ao*.55+f.ao*.3+(sp-.5)*.75+(g0-1.)*.6,fw=clamp(FW(fl)*.8,.1,.35),fleck=smoothstep(.52-fw,.52+fw,fl);
    float v=clamp(pow(clamp(g0,0.,2.),1.9)*mix(.72,1.22,smoothstep(.35,.7,sp))*mix(.7,1.2,clamp(gf*.5,0.,1.)),0.,1.7);v*=mix(1.,.5+.62*fbm(q*3.1+4.),.75);
    bc=mix(bc*mix(1.,v,uSc.w)*(1.-.72*rim),uSc4.rgb*(.35+.8*gf*g0),k);float wear=fleck*(1.-k)*(1.-smoothstep(.012,.05,vI.x+(sp-.5)*.03))*(1.-side*.6)*uSc3.x;bc=mix(bc,vec3(1.,.66,.62),wear);gMet=mix(.12*(1.-k),1.,wear);a.r=mix(mix(mix(.86,.42,fleck),.9,k),.3,wear);a.g+=f.g*.35+(vec3(vn(q*150.+3.),vn(q*150.+9.),vn(q*150.+15.))-.5)*.16*near;a.ao=1.;}
   else if(uSc3.y>5.5){vec3 q=vP*uSc.y+off;float v=pow(clamp(gSl,0.,1.),.4545)+(vn(q*170.)-.5)*.06;v*=mix(1.,(.25+.75*smoothstep(.36,.56,fbm(q*2.6+3.))),uSc4.w);v=clamp(v*uSc.w,0.,1.);
    bc=mix(bc*mix(.7,1.3,a.h)*(.94+.12*vn(q*60.)),uSc4.rgb,v);a.r=.5+v*.06;a.g=a.g*.12*v;a.ao=1.;a.h=.5;}
   else if(uSc3.y>1.5&&uSc3.y<3.5){bc=painted(a,f,bc,vP*uSc.y+off,oN);a.ao=1.;a.h=.5;}else{
   a.c*=mix(1.,f.h*1.1+.45,mt?.12:.45);a.g+=f.g*.3;if(uSc3.y<.5){vec3 q=vP*uSc.y*21.;float nr=1.-smoothstep(.004,.014,FW(q.x)+FW(q.y)+FW(q.z));if(nr>0.){Scan z=scanAt(q.zxy+off,gN.zxy,uSc.x-1.);a.c*=mix(1.,pow(clamp(dot(z.c,vec3(.3,.59,.11))/max(gSl,.03),.2,2.2),.7)*mix(1.,z.ao,.5),nr*.8);a.g+=z.g.yzx*.55*nr;a.r+=(z.r-.5)*.3*nr;}}if(mt){gMet=a.ao;a.r+=(f.r-.5)*.35;a.ao=1.;}a.c=mix(vec3(dot(a.c,vec3(.3,.59,.11))),a.c,uSc.w);bc*=a.c;
   if(uSc3.y>4.5){vec3 gp=vec3(dot(vP,vec3(.58,.62,.53)),dot(vP,vec3(-.73,.68,.004)),dot(vP,vec3(-.36,-.39,.85)))*150.,cq=floor(gp),r=h33(cq+vec3(11.7,3.3,41.9));float near=(1.-smoothstep(.15,.6,FW(gp.x)+FW(gp.y)))*smoothstep(.34,.12,length(gp-cq-.3-.4*r));if(h31(cq*1.37+5.1)>.93){bc*=1.+1.1*near;a.r-=.45*near;}}}}
  a.g*=uSc.z;float ao=a.ao,rg=a.r;
  if(uSc2.x>.5&&uSc2.y>0.&&uBl2.w>.5){ // hoar frost: feathers of ice that start at the edges, with a thin haze between them
   Scan m=scanAt(vP*uSc2.z+off,gN,uSc2.x-1.);float n0=fbm(vP*uSc2.w+uSeed+5.),ed=max(1.-smoothstep(0.,.16,vI.x),side*.6),z=m.h*.62+(n0-.5)*1.5+ed*.3,t=mix(1.25,-.55,uSc2.y),k=smoothstep(t,t+.3,z),hz=smoothstep(t-.55,t+.15,z)*.42,o=max(k*(.55+.45*m.h),hz);
   vec3 fc=mix(vec3(.62,.72,.82),vec3(.95,.975,1.),m.h)*(.55+.5*m.c.g);bc=mix(bc,fc,o);gOp=max(gOp,o);a.g=mix(a.g,m.g*uSc3.z*1.6,max(k,hz));ao=mix(ao,m.ao,k*.7);rg=mix(rg,.98,o);gMet*=1.-o;}
  else if(uSc2.x>.5&&uSc2.y>0.){Scan m=scanAt(vP*uSc2.z+off,oN,uSc2.x-1.);float up=normalize(oN-a.g*.7).y,mq=uSc2.w,n0=fbm(vP*mq+uSeed);
   float z=up*.5+(n0-.5)*1.9+(.5-a.h)*.55+(m.h-.5)*.4,t=mix(1.5,-1.3,uSc2.y),k=smoothstep(t,t+.16,z),near=smoothstep(t-.3,t+.02,z)*(1.-k);
   bc=mix(bc*(1.-.6*near),m.c*mix(.72,1.18,smoothstep(t,t+.9,z)),k);ao=mix(ao,m.ao,k);rg=mix(rg,.95,k);gMet=mix(gMet,0.,k);vec3 mg=m.g*1.15;
   float lip=smoothstep(t-.02,t+.1,z)*(1.-smoothstep(t+.1,t+.4,z));if(lip>0.&&uSc3.z>0.){float e=.012;vec3 G=vec3(fbm((vP+vec3(e,0,0))*mq+uSeed),fbm((vP+vec3(0,e,0))*mq+uSeed),fbm((vP+vec3(0,0,e))*mq+uSeed))-n0;mg+=G/e*lip*uSc3.z;}
   a.g=mix(a.g,mg,k);}
  gG+=a.g;gRough+=rg-.5;bc*=mix(1.,ao,uSc3.x);} // worn edges use the same slider as the hollows, whose ao is then 1
 for(int i=0;i<4;i++){vec4 A,B;vec3 C;float sd=uSeed+float(i)*7.31;if(i==0){A=uPat;B=vec4(uPat2.xyz,uEdge.w);C=uPatC;}else{A=uLa[i-1];B=uLb[i-1];C=uLc[i-1];}if(sl>=0){if(i>0)break;A=vec4(sA.x,sA.y,0.,1.);B=vec4(0.,sA.z,1.,0.);C=sC.rgb;}gPx=pxl*A.y;
  int k=int(A.x+.5);if(k==0)continue;if(i==0&&k==17){float dk;gFk=flakes(vP*A.y*16.,oN,uSeed,dk);bc=gFk.w>0.?bc*mix(1.,dk*(.8+.35*fract(gFk.w*13.7)),clamp(A.w*2.,0.,1.)):mix(bc*.3,C,A.w);gRough+=gFk.w>0.?0.:.3;continue;}float wm=B.w<.5?1.:B.w<1.5?1.-side:B.w<2.5?side:nearEdge;if(wm<=0.)continue;
  float e=.012/max(A.y,.1),h=.5;vec3 g=vec3(0.);bool bmp=A.z!=0.&&!(i==0&&k==17);
  for(int j=0;j<4;j++){if(j>0&&!bmp)break;vec3 o=j==1?vec3(e,0,0):j==2?vec3(0,e,0):j==3?vec3(0,0,e):vec3(0.);float v=patK(k,patP(vP+o,A,B,sd),oN);if(j==0)h=v;else g[j-1]=v-h;}
  if(i==0)gPat=h;if(uSc.x>.5&&k==22){gMet*=1.-(1.-h)*A.w*wm;C*=.45+gSl*.75;}bc=mix(bc,C,(1.-h)*A.w*wm);if(k==25||k==26){float q=clamp((1.-h)*1.2,0.,1.)*A.w*wm;gFl=max(gFl,q);if(k==25)gFm=.55;gFr=mix(gFr,clamp(.18+B.x,.02,1.),q);}else gRough+=(1.-h)*B.x*wm;gG+=g/.012*A.z*.16*wm;}
 {float fo=sl>=0?sC.w:uFl.x;if(fo>0.&&gFk.w>0.){float h=dot(normalize(oN+gFk.xyz*.6),normalize(VDIR*normalMatrix))*1.6*uFl.y+gFk.w*.9;bc=mix(bc,bc*pow(.5+.5*cos(6.2832*(h+vec3(0.,.67,.33))),vec3(1.5))*2.3,fo);}else if(fo>0.)bc=foil(bc,oN,normalize(VDIR*normalMatrix),fo);}
 if(uTexP.x>.5)bc=mix(bc,tx.rgb,uTexP.z*tx.a);
 if(uZn.x>0.){vec2 q=(vP.xy-uBox.xy)/max(uBox.zw,vec2(.01))-uZn.yz;float d=length(q*vec2(1.,.9)),f=dot(normalize(oN-(gG-dot(gG,oN)*oN)).xy,vec2(cos(uZn2.w),sin(uZn2.w)));
  float k=smoothstep(uZn.w,uZn.w*.25,d+(fbm(vP*5.+uSeed)-.5)*uZn.w*1.1)*smoothstep(.12,.62,f)*(1.-side*.6);bc=mix(bc,uZn2.rgb*(.75+.5*dot(bc,vec3(.33))),clamp(k*uZn.x,0.,1.));}
 if(uWt.x>0.){ // where the metal has gone liquid: no grain left, a mirror with slow swells
  float fr=(vn(vP*26.+uSeed)-.5)*.3+(vn(vP*70.)-.5)*.14,k=max(smoothstep(.42,.58,vI.y+fr*step(.02,vI.y)*step(vI.y,.98)),1.-smoothstep(uWt.z*.7,uWt.z,vI.x+fr*uWt.z*.8+1e-4)),e=.02;k*=uWt.x;vec3 q=vP*vec3(4.2,2.6,4.2)+uSeed;float s0=vn(q);vec3 g=vec3(vn(q+vec3(e*5.,0,0)),vn(q+vec3(0,e*5.,0)),vn(q+vec3(0,0,e*5.)))-s0;
  float rim=k*(1.-k)*4.;bc=mix(bc*mix(vec3(1.),bc/max(max(bc.r,max(bc.g,bc.b)),.01),.3),bcW,k)*(1.-.22*rim);gG=mix(gG,g*3.4*uWt.w,k);gRough=mix(gRough,uWt.y+.03*s0,k);gMet=mix(gMet,1.,k);}
 gBl=vec3(0.);gBd=0.;if(uBl.x>0.){vec3 bg;gBl=blood(vP,oN,vI.x,side,bg);float dry=(1.-uBl2.y)*(1.-uBl2.y),y=gBl.y*(.5+1.3*uBl.w);vec3 ab=(1.-uBlC)*(1.-uBlC),thin=mix(uBlC*.5,vec3(.15,.035,.02),dry*.75),film=thin*exp(-y*(vec3(1.25,2.6,2.4)+ab*.6));bc=mix(bc*exp(-gBl.y*ab*7.),film,gBl.x);gG=gG*(1.-gBl.z*.85)+bg;}
 float edgeM=(1.-smoothstep(uEdge.y*.6,uEdge.y,vI.x))*(1.-side); bc=mix(bc,uEdgeC,edgeM*uEdge.x);
 bc*=1.-uExt.w*smoothstep(0.,.45,vI.y)*(1.-side);
 float skin=uBare.w*vBr;if(skin>0.){float n1=vn(vP*5.+uSeed),n2=vn(vP*34.);bc=mix(bc,uBare.rgb*mix(vec3(1.),vec3(1.,.8,.7),clamp((1.-vBr)*2.2+(n1-.4)*.8,0.,1.)*.8)*(.9+.2*n2),smoothstep(0.,.45,skin));gRough-=.42*skin;}
 if(uHt.x>0.){float t=.47+.36*dot(oN.xy,vec2(.42,.9))+(fbm(vP*1.5+uSeed+3.)-.5)*.9;bc*=mix(vec3(1.),fired(clamp(t,0.,1.))*1.25,uHt.x*(1.-.5*side));}
 if(uHt.y>0.){float x=(vI.x-uHt.z)/(uHt.z*.42),e=exp(-x*x)*(1.-side)*uHt.y*(1.-smoothstep(.3,1.,FW(vI.x)/uHt.z));vec3 T=vec3(0.,0.,oN.z<0.?-1.:1.)-oN*abs(oN.z);T/=max(length(T),.05);gG+=T*x*e*1.9;gRough+=e*min(.34,.1+2.4*FW(vI.x)/uHt.z);bc*=1.-.72*e;}
 if(uRg.x>0.){float W=uRg.z*(1.+(vn(vP*2.6+uSeed+2.)-.5)*.7),t=vI.x/W,fw=FW(vI.x)/W*uRg.y;if(t<1.){vec3 T=vec3(0.,0.,oN.z<0.?-1.:1.)-oN*abs(oN.z);T/=max(length(T),.05);gG+=T*sin(6.28318*uRg.y*pow(t,.85))*pow(1.-t,.7)*uRg.x*(1.-side)*smoothstep(.08,.45,abs(oN.z))*(1.-smoothstep(.12,.45,fw));}}
 gCf=0.;gCd=0.;gCk=0.;gCg=0.;gAc=0.;gFc=0.;gEm=vec3(0.);gKc=uCkC;gCa=bc;if(uCh.w>0.){
  gCf=smoothstep(0.,.28,vCh.x);gCd=clamp((vCh.x-.3)/.7,0.,1.);
  int kd=vKd>.5?int(vKd+.5):uCh.x<-9.?3:uCh.x<0.?2:1;float kR=uCh.x<-9.?-uCh.x-10.:abs(uCh.x);
  if(kd==4){ // cut with a laser: scorched skin, a bead of melt along the edge, runs of slag, a wall that is hottest at the top
   float L=uCh.w,h=clamp(vCh.x/.28,0.,1.)*(1.-step(.285,vCh.x)),n0=fbm(vP*(24./L)+uSeed),n1=vn(vP*(110./L)),gr=1.-smoothstep(.3,1.4,FW(vP.x*110./L)+FW(vP.y*110./L));gCf=smoothstep(.27,.3,vCh.x);
   float t=clamp(h*1.2+(n0-.5)*.5*smoothstep(0.,.2,h),0.,1.);vec3 tc=mix(vec3(1.),vec3(1.,.74,.36),smoothstep(.1,.28,t));tc=mix(tc,vec3(.6,.27,.42),smoothstep(.28,.42,t));tc=mix(tc,vec3(.2,.33,.72),smoothstep(.42,.6,t));tc=mix(tc,vec3(.1,.09,.09),smoothstep(.62,.88,t));vec3 so=mix(vec3(1.),vec3(.07,.06,.055),smoothstep(.1,.85,t));bc*=mix(mix(so,tc,uChM),vec3(1.),gCf);gRough+=.3*smoothstep(.6,.9,t)*(1.-gCf);
   float co=max(0.,-vCh.z),T=clamp(1.12-gCd*1.5-co*1.15+(n0-.5)*.7,0.,1.),cr=smoothstep(.44,.62,n0*.62+n1*.38+(gCd+co*.8-.1)*1.1);
   if(gCf>0.){vec3 q=vP*vec3(170.,170.,16.)/L;float e=.3,s0=vn(q),wl=smoothstep(.45,.75,gCd);vec3 g=vec3(vn(q+vec3(e,0,0)),vn(q+vec3(0,e,0)),vn(q+vec3(0,0,e)))-s0,q2=vP*(60./L);float b0=fbm(q2);vec3 g2=vec3(fbm(q2+vec3(e,0,0)),fbm(q2+vec3(0,e,0)),fbm(q2+vec3(0,0,e)))-b0;gG=mix(gG,(g*.1*wl*gr+g2*(.25+.5*cr))/e*kR,gCf);bc=mix(bc,vec3(.13,.115,.11)*(.55+.9*n0),gCf)*mix(1.,.55,gCd);gFl=max(gFl,gCf);gFr=mix(.2,.55,cr);gFm=.85;gOp=max(gOp,gCf);}
   gCa=bc;gEm=gCf*(uChH*T*T*(.9+.7*n1)+mix(uChH,vec3(1.,.62,.16),.75)*pow(T,5.)*2.2)*(1.-.93*cr)*uCh.z*1.5+uChH*pow(h,7.)*.8*uCh.z*(1.-gCf);
   if(vCh.z>.02){float w=L*.0036*(.4+.6*vCh.z),aw=max(FW(vCh.y),1e-5),d=abs(vCh.y),k=(1.-smoothstep(w,w+aw,d))*(1.-gCf)*smoothstep(.08,.3,vCh.z),hl=exp(-d/(L*.006))*vCh.z*(1.-gCf);bc*=1.-.9*max(k,hl*.75);gCk=k;gEm+=(uChH*1.2+mix(uChH,vec3(1.,.62,.16),.75)*2.2*(1.-smoothstep(0.,w*.8,d)))*k*vCh.z*uCh.z*1.5+uChH*hl*hl*.35*uCh.z;}
  }else if(kd==5||kd>6){ // gone to cubes: every face is flat, the freshly bared ones dark with lit edges
   float L=uCh.w,ac=vCh.z>3.?vCh.z-4.:vCh.z,loose=step(3.,vCh.z);if(ac>.01||vCh.x>.02){gFc=1.;oN=kd==7&&loose>.5?normalize(oN):GEON;float wl=(1.-smoothstep(.3,.6,abs(oN.z)))*(1.-loose),f=max(smoothstep(.27,.3,vCh.x),wl);gCf=f;
    float d=mix(abs(vCh.y),kd>6?gCd*.5*L:abs(fract(gCd*.5*L/max(uChV.w,1e-4)+.5)-.5)*uChV.w,step(.5,wl)),aw=max(FW(vCh.y),L*.0003),w=L*.0013,ln=(1.-smoothstep(w,w+aw,d))*min(1.,ac*1.3),fl=clamp(ac-1.,0.,1.),n0=vn(vP*(9./L)+uSeed),s0=fbm(vP*vec3(30.,210.,30.)/L);
    vec3 pc=mix(bc,uChC,.55)*(.2+.16*n0+.14*s0);bc=mix(bc,pc,f)*mix(1.,.6,gCd*gCd);gFl=max(gFl,f);gFr=.24+.22*s0;gFm=.6;if(kd>6&&loose<.5){float in5=wl*smoothstep(0.,.25,gCd);bc*=1.-.8*in5;gFr=mix(gFr,.75,in5);gFm=mix(gFm,.1,in5);}gOp=max(gOp,f);gG*=1.-f;gCa=bc;bc*=1.-.7*fl*f;
    float gl=ac*ac;gEm=uChV.rgb*uCh.z*(ln*(.05+3.*min(gl,1.4))*(1.-.75*gCd)+exp(-d/(L*.005))*.5*min(1.,gl)*(1.-gCd)+fl*f*(1.5+1.1*n0)*(.55+.45*exp(-d/(L*.01)))+wl*exp(-gCd*7.)*.22*step(.02,gCd));}
  }else if(kd==6){ // a geode: rough rind, bands of agate, then a hollow lined with crystal
   float L=uCh.w;gCf=smoothstep(0.,.28,vCh.x);float gl0=dot(uChG,vec3(.3,.5,.2));vec3 gm=mix(uChG,vec3(gl0),.22),gd=gm*mix(gm/max(max(gm.r,max(gm.g,gm.b)),.01),vec3(1.),.62)*.5;
   if(vCh.z<-.5){ // a crystal: cloudy at the root, deep in colour at the tip, cracks and veils inside, chipped along its edges
    gFc=1.;oN=GEON;gN=oN;gCf=1.;gOp=1.;gG=vec3(0.);vec3 vd=normalize(VDIR*normalMatrix),r1=refract(-vd,oN,.65);float t=clamp(vCh.y,0.,1.),e1=clamp((vCh.x-.35)/.6,0.,1.),nv=clamp(abs(dot(oN,vd)),0.,1.),fr=pow(1.-nv,3.),near=1.-smoothstep(.2,1.,FW(vP.x*90./L)+FW(vP.y*90./L)),veil=0.,clr=1.;
    vec3 w=pow(abs(oN)+1e-4,vec3(4.));w/=w.x+w.y+w.z;float ly=max(0.,uBk.z*2.-1.);
    if(uBk.z>.5)for(int i=0;i<3;i++){float f=float(i);vec3 q=(vP/L+r1*(.002+.011*f))*(5.2+1.7*f)+f*vec3(.37,.71,.19)+uSeed;float z=TXA(q.zy,ly).r*w.x+TXA(q.xz,ly).r*w.y+TXA(q.xy,ly).r*w.z,k=clamp(z*z*1.5+z*.25,0.,1.)*(1.-.22*f);veil+=clr*k;clr*=1.-k*.8;}
    vec4 g1=grain(r1*2.7+vP*(9./L)+uSeed),g2=grain(r1*5.5+vP*(21./L)+7.); // the far faces, seen through the near one
    float back=mix(g1.w,g2.w,.4),lg=pow(clamp(dot(r1,vec3(-.42,.66,-.62))*.6+.5*back,0.,1.),2.2),zone=smoothstep(.12,.85,t+(vn(vP*(40./L))-.5)*.25+(back-.5)*.3);
    vec3 pale=mix(vec3(.8,.77,.8),gm,.4),deep=gd*mix(.16,1.,back*back),c=mix(pale*(.24+.45*back),deep*(.45+2.1*lg),zone);c=mix(c,mix(gm,vec3(1.),.4)*(.22+.85*lg),clamp(veil,0.,1.)*mix(.85,.5,zone));c+=mix(gm,vec3(1.),.25)*lg*lg*lg*1.1;
    float st=vn(vec3(t*95.,oN.xy*7.))*.6+vn(vec3(t*240.,oN.yx*9.))*.4,nk=vn(vP*(150./L)),ed=(1.-smoothstep(.0,.03+.09*nk*nk,e1))*smoothstep(.42,.75,nk)*near;c=mix(c,mix(gm,vec3(1.),.6)*.45,ed*.5+fr*.18);
    float dirt=smoothstep(.3,.0,t)*smoothstep(.35,.7,vn(vP*(60./L)+3.));c=mix(c,uChC*vec3(.55,.42,.3)*.5,dirt*.55);
    bc=c*.62;gFl=1.;gFr=clamp(.035+.1*st*near+.35*ed+.3*dirt+.12*clamp(veil,0.,1.),.03,.9);gFm=0.;gCa=c;gEm=c*uCh.z*(.05+.6*lg);
   }else if(gCf>0.){gOp=max(gOp,gCf);gN=normalize(oN*1.5+GEON);vec3 p=vP/L,g,q3=p*130.;vec4 k=brk(p,gN,g);float n0=fbm(p*34.+uSeed*3.1);
    float x=gCd+(fbm(p*11.+uSeed)-.5)*.3*smoothstep(.0,.12,gCd)+(n0-.5)*.05+(k.r-1.)*.03,ag=smoothstep(.1,.12,x),dz=smoothstep(.55,.66,x),along=(p.x-p.y*.8+p.z*.9)*.55;
    float ly=max(0.,uBk.y*2.-1.),t0=uBk.y<.5?.5:TXA(vec2(x*.8+uSeed*.13,along),ly).r,t1=uBk.y<.5?.5:TXA(vec2(x*1.9+.4,along*2.3+.2),ly).r,bt=clamp(t0*.72+t1*.28,0.,1.),wide=vn(vec3(x*9.,uSeed,3.+along));
    vec3 grey=vec3(.62,.59,.57),mid=mix(grey,gm,.34),dk=mix(gd,vec3(.12,.1,.11),.35),bd=mix(dk*.45,mid*.55,smoothstep(.2,.42,bt));bd=mix(bd,vec3(.72,.69,.66),smoothstep(.46,.72,bt)*.85);bd=mix(bd,mix(dk*.7,mid*.6,bt),smoothstep(.45,.65,wide)*.75);bd*=.75+.3*k.r;
    vec4 s1=grain(p*150.),s2=grain(p*61.+4.);float nr=1.-smoothstep(.5,1.8,FW(q3.x)+FW(q3.y));vec3 h=h33(vec3(s1.w*91.,s2.w*57.,3.))-.5;vec3 dr=mix(gd*.35,mix(gm,vec3(1.),.35)*.5,mix(.35,s1.w*s1.w,nr)*.8+.2*s2.w);bd=mix(bd,dr,dz); // sugar of tiny crystals where the big ones stand
    vec3 rk=uChC*k.rgb*k.a*(1.-.45*uChM)*mix(vec3(1.),vec3(.72,.5,.36),smoothstep(.0,.1,x)*smoothstep(.4,.62,n0)*.7);
    gG=mix(gG,mix(g*kR*1.35,g*.1,ag)*(1.-dz)+(h*2.6+s1.xyz*1.2)*nr*dz,gCf);bc=mix(bc,mix(rk,bd,ag),gCf);gFl=max(gFl,gCf);gFr=mix(.86-.12*(k.r-1.),mix(.16+.2*(1.-bt),mix(.4,.12+.3*s1.w,nr),dz),ag);gFm=0.;gCa=bc;gEm=uChG*dz*.03*uCh.z;}
   gKc=uChG;
  }else if(kd==3){ // eaten by acid: crust and froth on the way in, then black etched metal, a bright knife edge, wet all over
   float k=kR,h=clamp(vCh.x/.28,0.,1.)*(1.-step(.29,vCh.x)),e=.3;vec3 q=vP*(75./uCh.w),q2=vP*(210./uCh.w);float n0=fbm(vP*(15./uCh.w)+uSeed),b0=vn(q),s0=vn(q2),gr=1.-smoothstep(.3,1.4,FW(q2.x)+FW(q2.y)),g1=1.-smoothstep(.3,1.4,FW(q.x)+FW(q.y));gCf=smoothstep(.27,.3,vCh.x);
   float t=clamp(h*1.15+(n0-.5)*.7*smoothstep(0.,.15,h),0.,1.),cr=smoothstep(.08,.2,t)*(1.-smoothstep(.5,.8,t))*smoothstep(.5,.66,n0*.6+b0*.4),et=smoothstep(.1,.34,t+(b0-.5)*.18),on1=max(max(cr,et),gCf);
   vec3 dg=(vec3(vn(q+vec3(e,0,0)),vn(q+vec3(0,e,0)),vn(q+vec3(0,0,e)))-b0)*g1*.2+(vec3(vn(q2+vec3(e,0,0)),vn(q2+vec3(0,e,0)),vn(q2+vec3(0,0,e)))-s0)*gr*.13;gG+=dg/e*k*on1*(1.-.6*gCf);
   bc=mix(bc,vec3(.05,.062,.055)*(.6+.9*n0)+uChA*.05*b0,et*.92);bc=mix(bc,mix(vec3(.2,.16,.09),uChA*uChA,.4)*(.25+.3*s0+.25*b0),cr*.6);bc=mix(bc,vec3(.75,.78,.76),smoothstep(.9,1.,h)*.85);
   float in1=smoothstep(.34,.6,vCh.x);gCa=mix(vec3(.5,.53,.51),uChA,.08)*(.16+.3*b0);bc=mix(bc,gCa*mix(1.,.3,in1),gCf)*mix(1.,.4,gCd*gCd);
   float wet=smoothstep(.42,.6,fbm(vP*(9./uCh.w)+uSeed+4.)+.25*et+.2*gCf);gRough=mix(gRough,mix(.62,.1,wet),max(cr*.5,et));gRough=mix(gRough,mix(.4,.14,wet),gCf);gMet=mix(gMet,mix(.15,.75,et),max(cr,et));gMet=mix(gMet,.8,gCf);
   gCg=.0;gAc=(cr*.12*s0+smoothstep(.8,1.,h)*.8*n0*1.6)*(1.-gCf)+gCf*(1.-smoothstep(.31,.4,vCh.x))*.8;gAc*=1.-smoothstep(.6,.95,vI.y);
  }else if(kd==2){ // torn metal: up to .28 heat and soot on the skin, from .3 on the bare edge and the inside
   float n0=fbm(vP*(17./uCh.w)+uSeed),n1=vn(vP*(70./uCh.w)),h=clamp(vCh.x/.28,0.,1.)*(1.-step(.285,vCh.x));gCf=smoothstep(.27,.3,vCh.x);
   float t=clamp(h*1.25+(n0-.5)*.55*smoothstep(0.,.2,h),0.,1.);vec3 tc=mix(vec3(1.),vec3(1.,.74,.36),smoothstep(.12,.3,t));tc=mix(tc,vec3(.6,.27,.42),smoothstep(.3,.44,t));tc=mix(tc,vec3(.22,.34,.72),smoothstep(.44,.6,t));tc=mix(tc,vec3(.09,.085,.09),smoothstep(.6,.82,t));bc*=mix(tc,vec3(1.),gCf);gRough+=(.4*smoothstep(.55,.85,t)+.12*n1*smoothstep(.4,.7,t))*(1.-gCf);
   if(gCf>0.){vec3 q=vP*(60./uCh.w)*vec3(1.,.22,.5);float e=.3,s0=fbm(q),gr=1.-smoothstep(.3,1.4,FW(q.x)+FW(q.y)+FW(q.z));vec3 g=vec3(fbm(q+vec3(e,0,0)),fbm(q+vec3(0,e,0)),fbm(q+vec3(0,0,e)))-s0;gG=mix(gG,g*.16*gr/e*kR,gCf);gCa=uChC*(.72+.5*s0);float in1=smoothstep(.34,.6,vCh.x);bc=mix(bc,gCa*mix(1.,.3+.22*n0,in1),gCf)*mix(1.,.4,gCd*gCd);gRough=mix(gRough,mix(.2,.4,in1)+.12*n1,gCf);gMet=mix(gMet,1.,gCf);}
  }else if(gCf>0.){vec3 p=vP/uCh.w,g;gN=normalize(oN*1.5+GEON);vec4 k=brk(p,gN,g);float n0=fbm(p*34.+uSeed*3.1);gG=mix(gG,g*kR*1.35,gCf);gCa=uChC*k.rgb*k.a*.9;bc=mix(bc,gCa,gCf*.95)*mix(1.,.34,gCd*gCd);gRough=mix(gRough,gRough+.25,gCf);if(uChM>.01){float cm=gCf*uChM;gRough=mix(gRough,max(gRough,.66),cm);bc*=mix(1.,.55+.35*n0,cm);gMet*=1.-.35*cm;} /* brittle cast metal, not foil */}
  float ns=vn(vP*(60./uCh.w)),w=uCh.w*.0035*vCh.z*(.45+1.1*ns),aw=max(FW(vCh.y),1e-5);float gh=1.-smoothstep(1.3,2.,FW(vCh.y)/max(FW(vP.x)+FW(vP.y)+FW(vP.z),1e-7));if(vCh.z>.02&&kd!=4&&kd!=5&&kd<7){gCk=gh*(1.-smoothstep(w*.55,w+aw,abs(vCh.y)))*min(1.,w*2.4/aw)*(1.-smoothstep(0.,.2,gCd));gCg=exp(-abs(vCh.y)/(uCh.w*.0055))*vCh.z*(1.-smoothstep(0.,.2,gCd));bc*=1.-.93*gCk;if(kd==6){float z=uBk.z<.5?.4:TXA(vP.xy*(7./uCh.w),uBk.z*2.-1.).r,v=smoothstep(.05,.6,z)*.7+.5*ns*ns;bc=mix(bc,mix(uChG*uChG*.5,mix(uChG,vec3(1.),.6),v),gCk);gRough-=.35*gCk;gKc=uChG*(.1+.5*v);gCg*=.35;}}}
 if(uDu.x>0.){ // dust: every grain is a tiny bead with its own tilt. Too small to see, it only evens the colour out
  float fq=330./uDu.y,sz=FW(vP.x*fq)+FW(vP.y*fq),near=1.-smoothstep(.7,2.6,sz),n2=fbm(vP*4.+uSeed+9.),up=normalize(oN-gG*.4).y,cv=clamp(uDu.x*(.8+.5*up*.5+(n2-.5)*1.3)+(uDu.x-.5)*.5,0.,1.)*(1.-max(gCf,gCk));
  vec4 q=grain(vP*fq),q2=grain(vP*fq*.43+7.);float on=mix(cv,smoothstep(q.w-.04,q.w+.04,cv),near),big=smoothstep(.8,.84,q2.w)*cv*(1.-smoothstep(.6,1.6,sz*.43));
  bc=mix(bc,uDuC*(.8+.3*mix(.5,q.w,near)),clamp(max(on,big),0.,1.));vec3 r=h33(vec3(q.w*91.,q.w*17.,3.))-.5;gG+=(q.xyz*1.1+r*1.9)*mix(.45,1.,on)*near*.72*(1.-.8*gCf)+q2.xyz*big*1.1*(1.-.8*gCf);gRough+=.3*on;}
 if(uBd.z>0.){float w=uBd.w*(1.+(fbm(vP*2.2+uSeed+6.)-.5)*.5),x=clamp(vI.x/w,0.,1.)*(1.-side);vec3 hc=x<.42?mix(uH2,uH1,smoothstep(0.,.42,x)):mix(uH1,bc,smoothstep(.42,1.,x));bc=mix(bc,hc,uBd.z);}
 if(uBd.x>0.){float fq=30./uBd.y,nr=1.-smoothstep(.25,.7,FW(vP.x*fq)+FW(vP.y*fq));vec3 ps=vP*fq,i0=floor(ps),f0=fract(ps),bs=vec3(0.);float cl=smoothstep(.3,.7,vn(vP*3.+uSeed));for(int x=-1;x<=1;x++)for(int y=-1;y<=1;y++)for(int z=-1;z<=1;z++){vec3 g=vec3(x,y,z),r=h33(i0+g+5.3);if(h31(i0+g+2.9)>uBd.x*(.25+.75*cl))continue;vec3 o=g+r-f0;float dn=dot(o,oN);if(abs(dn)>.5)continue;o-=oN*dn;float R=.1+.24*r.z*r.z*r.x;o/=R;float e=dot(o,o);if(e<1.)bs+=o*(1.-e*.55)*1.5;}gG+=bs*nr*(1.-side);gRough-=.1*min(1.,length(bs))*nr;}
 vec2 lz=vec2(0.);if(uLz.x>0.){lz=laser(vP,oN)*(1.-gCd)*(1.-gCk);bc*=mix(vec3(1.),uLzC*.8+.04,clamp(lz.x+lz.y*2.6*fract(uLz2.w),0.,.94));}
 gTint=bc; float stain=gBl.x;diffuseColor.rgb=mix(bc,vec3(0.),uGlass.x*(1.-max(stain,gOp)));
`;
const NORMAL = /* glsl */`
 float nS=1./max(length(normalMatrix[0]),1e-6); // cancels the layer scale, so relief looks the same at any size
 if(uExt.x!=0.){vec2 q=(vP.xy-uBox.xy)/max(uBox.zw,vec2(.01));normal=normalize(normal+nS*normalMatrix*vec3(q*uExt.x*abs(oN.z),0.)*faceDirection);}
 if(gFk.w>0.){float keep=max(smoothstep(uEdge.y*.9,uEdge.y*1.1,vI.x)*(1.-side),smoothstep(.96,1.,side));normal=normalize(normal+nS*normalMatrix*gFk.xyz*uPat.z*keep*faceDirection);roughnessFactor=mix(roughnessFactor*.4,roughnessFactor*(.55+.7*fract(gFk.w*7.3)),keep);}
 {vec3 g=gG;
 if(uTexP.x>.5&&uTexP.w!=0.){float t=.004;vec3 L=vec3(.3,.59,.11);float h0=dot(tx.rgb,L);g+=vec3(dot(texAt(vP+vec3(t,0,0),oN).rgb,L)-h0,dot(texAt(vP+vec3(0,t,0),oN).rgb,L)-h0,0.)*uTexP.w*3.;}
 if(skin>.01){float e=.0016;vec3 q=vP;
#define SKN(p) (vn((p)*vec3(150.,150.,95.))*.6+vn((p)*330.)*.4)
 float s0=SKN(q);g+=vec3(SKN(q+vec3(e,0,0))-s0,SKN(q+vec3(0,e,0))-s0,SKN(q+vec3(0,0,e))-s0)/e*.0011*skin;}
 if(dot(g,g)>0.||gFc>0.){g-=dot(g,oN)*oN;normal=normalize(normalMatrix*normalize(oN-g))*(gFc>0.?1.:faceDirection);}}
`;
const EMIT = /* glsl */`
 if(uCh.w>0.){totalEmissiveRadiance+=gEm+gCa*gCa*CHLIT*uCh.y*1.5*smoothstep(.0,.45,gCd)+uChA*uChA*uCh.z*gAc*1.4+gKc*uCh.z*(gCk*2.2+gCg*.3*(.4+gCg));}
 if(uLz.x>0.){float g=.6+.8*vn(vP*190.);totalEmissiveRadiance+=(uLzC*(lz.x*1.3+lz.y*g*fract(uLz2.w)*1.5)+vec3(.9,.5,.12)*pow(lz.x,3.)*.4)*uLz.x;}
 if(uSg.z>0.)totalEmissiveRadiance+=gSide*side*uEdge.z*uSg.z*(.55+.9*gSl);
 if(uBl.x>0.&&uBl.z>0.)totalEmissiveRadiance+=uBlC*uBlC*gBl.x*uBl.z*.6;
 if(uEmit.x>0.){int m=int(uEmit.y+.5);float k=1.,nv0=saturate(dot(normal,normalize(vViewPosition)));vec2 q=(vP.xy-uBox.xy)/max(max(uBox.z,uBox.w),.001);
 float nz=fbm(vP*3.2+uSeed);
 if(m==1){float r=length((q-uEmitPos)*vec2(1.,1.35))/max(uEmit.w,.01);k=1.-smoothstep(.35,1.15,r+(nz-.5)*uEmit.z*1.8);}
 else if(m==2)k=pow(1.-gPat,1.3);
 else if(m==3){k=pow(1.-smoothstep(0.,max(uEmit.w,.01)*.25,vI.x),1.6);if(uSg.x>0.){float up=smoothstep(-.7,.7,oN.y);totalEmissiveRadiance+=mix(uEm1,uEm2,up)*k*uEmit.x*(1.-side)*step(vI.y,.4);k=0.;}} // with two-colour sides the lit rim turns from one colour to the other
 else if(m==4)k=gGrad;
 else if(m==5||m==8)nv0=1.;
 else if(m==9){float sd=side*(1.-.25*vn(vP*2.+uSeed)),cl=fbm(vP*1.9+uSeed+3.),fr=pow(1.-nv0,1.5),t=.6+(cl-.5)*2.4*uEmit.z+smoothstep(0.,max(uEmit.w,.01)*.4,vI.x)*(1.-side)*.42-fr*.65-sd*(.52-.75*smoothstep(.42,.68,vn(vP*vec3(3.,3.,6.)+9.)));t=smoothstep(.05,.95,t);vec3 b=mix(uEm1*(.25+.75*t),uEm2,t*t);b*=mix(vec3(1.),uEm1*.35,(1.-gPat)*(.55+.45*max(side,1.-t)));totalEmissiveRadiance+=b*uEmit.x;k=0.;}
 else if(m==6){float z=smoothstep(.62-.45*(1.-uEmit.z),.72,vn(vP*1.7+uSeed*3.+4.)*.75+nz*.35),e=pow(1.-smoothstep(0.,uEmit.w*.3,vI.x),2.);k=(side*mix(1.,smoothstep(.1,.75,vn(vP*vec3(4.,4.,7.)+uSeed)),.7)+(1.-side)*e*.3)*z;nv0=1.;}
 else if(m==7){float c=uEmit.w*.1,d=vI.x,w=c*.34,n1=vn(vec3(vP.xy*2.3,uSeed)),gap=mix(1.,smoothstep(.27,.3,n1),step(.01,uEmit.z)*min(1.,uEmit.z*2.)),rib=.5+.5*sin(vP.y*330.);rib=mix(rib,.5,smoothstep(.006,.016,fwidth(vP.y)));
  float core=exp(-(d-c)*(d-c)/(w*w)*1.6)*gap,glow=exp(-max(0.,d-c)/(c*.8))*.12*mix(.35,1.,gap)*(.35+1.3*rib)*smoothstep(c*.35,c*.8,d);
  float thin=exp(-(d-c*2.05)*(d-c*2.05)/(w*w*.0484))*.35*step(.5,vn(vec3(vP.xy*1.9,uSeed+7.)))*gap;
  totalEmissiveRadiance+=(uEm1*(core+glow+thin)+uEm2*pow(core,3.)*.9)*uEmit.x*(1.-side);k=0.;}
 if(m!=1&&uEmit.z>0.&&m<5)k*=mix(1.,smoothstep(.2,.8,nz),uEmit.z);
 float hot=saturate(k*(.45+.9*nz));k*=mix(1.,smoothstep(.15,.85,nv0),.75);
 if(m==8){hot=.0;totalEmissiveRadiance+=mix(uEm1,uEm2,gGrad*uGrad.x)*uEmit.x;}else totalEmissiveRadiance+=mix(uEm1,uEm2,smoothstep(.45,.95,hot))*k*uEmit.x*(m==1?.35+hot:1.);}
`;
const GLASS = /* glsl */`
 if(uGlass.x>0.){
 vec3 Vv=normalize(vViewPosition);float nv=saturate(abs(dot(normal,Vv))),fr=pow(1.-nv,2.2);
 vec3 T=vec3(1.);
 #ifdef USE_ENVMAP
 vec3 Rr=inverseTransformDirection(refract(-Vv,normal,1./uGlass.y),viewMatrix);float rg=clamp(roughness,.02,1.);
 T=textureCubeUV(envMap,envMapRotation*Rr,rg).rgb;
 if(uExt.y>0.){vec3 r1=inverseTransformDirection(refract(-Vv,normal,1./(uGlass.y+uExt.y*.22)),viewMatrix),r2=inverseTransformDirection(refract(-Vv,normal,1./max(1.01,uGlass.y-uExt.y*.22)),viewMatrix);T=vec3(textureCubeUV(envMap,envMapRotation*r1,rg).r,T.g,textureCubeUV(envMap,envMapRotation*r2,rg).b);}
 T*=envMapIntensity;
 #endif
 float lum=dot(T,vec3(.3,.59,.11));float bend=smoothstep(.02,.6,1.-nv);
 float shade=mix(1.,smoothstep(.15,1.25,lum),bend);
 float dn=mix(uGlass.z,uGlass.w,gGrad);dn=mix(dn,min(1.,dn+.5),fr*uGlassEdge*.8);
 vec3 tint=pow(max(gTint,vec3(.001)),vec3(1.+fr*uGlassEdge*.9));
 float g1=1.-nv,line=(smoothstep(.22,.42,g1)*(1.-smoothstep(.42,.62,g1))*.5+smoothstep(.72,.95,g1))*uGlassEdge;
 vec3 ink=mix(vec3(.38,.42,.5),tint*.5,clamp(dn*.9,0.,1.));
 vec3 body=mix(tint*mix(.42,1.05,shade),ink,clamp(line,0.,1.)*.7);
 float a=clamp(dn+(1.-shade)*.4*uGlassEdge+line*.6,0.,1.);
 vec3 lit=outgoingLight+T*(bend*.5+line*.7)*mix(vec3(1.),tint*1.4,clamp(dn,0.,1.))*uGlassEdge;
 body=mix(body,mix(tint*(.35+.65*shade),tint,.4),uExt.z);a=mix(a,clamp(dn*(.75+.25*bend),0.,1.),uExt.z);
 outgoingLight=mix(outgoingLight*(1.-clamp(line,0.,1.)*.75),lit,uExt.z);
 if(uExt.y>0.){float w0=vI.x*52.+nv*9.;outgoingLight*=mix(vec3(1.),.55+.75*cos(vec3(0.,2.1,4.2)+w0),clamp(uExt.y,0.,1.)*.75*smoothstep(.12,.5,g1)*uExt.z);}

 if(!gl_FrontFacing){outgoingLight*=.35;a*=.55;}
 vec3 premul=body*a+outgoingLight+totalEmissiveRadiance*0.;
 float aa=clamp(max(a,max(max(outgoingLight.r,outgoingLight.g),outgoingLight.b)*.8),0.,1.);
 float gk=uGlass.x*(1.-max(stain,gOp));outgoingLight=mix(outgoingLight+totalEmissiveRadiance*0.,premul/max(aa,.001),gk);diffuseColor.a=mix(1.,aa,gk);}
`;

/* What stands next to a surface, read from a first, smaller render of the same view: neighbours show up in the reflections and take light away where things touch. */
export const nearU = { uNear: { value: null }, uNearD: { value: null }, uNearK: { value: new THREE.Vector4(0, 1, .1, 100) }, uNearP: { value: new THREE.Matrix4() }, uNearS: { value: new THREE.Vector2(1, 1) }, uShade: { value: 0 }, uFine: { value: 1 } };
const NEAR = /* glsl */`
uniform sampler2D uNear;uniform highp sampler2D uNearD;uniform vec4 uNearK;uniform mat4 uNearP;uniform vec2 uNearS;uniform float uShade,uFine;uniform vec4 uMr; // strength, reach, near, far
float nearZ(vec2 u){float z=texture2D(uNearD,u).r;return -uNearK.z*uNearK.w/(uNearK.w-z*(uNearK.w-uNearK.z));}
vec2 nearUV(vec3 p){vec4 q=uNearP*vec4(p,1.);return q.xy/q.w*.5+.5;}
vec3 nearPos(vec2 u){float z=nearZ(u);vec2 n=u*2.-1.;return vec3((n.x+uNearP[2][0])*-z/uNearP[0][0],(n.y+uNearP[2][1])*-z/uNearP[1][1],z);}
float nearNoise(){return fract(52.9829189*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));}
float nearAO(vec3 P,vec3 n){float a=nearNoise()*(uCh.w>0.||uMr.y>0.?.9:6.2832),R=uNearK.y,o=0.,w=0.;vec2 c=nearUV(P),k=vec2(uNearP[0][0],uNearP[1][1])*.5/-P.z;int N=uCh.w>0.?(uFine>0.?48:32):uMr.y>0.?(uFine>0.?48:12):20; // broken stone has deep corners, where few samples leave a dotted grid
 for(int i=0;i<48;i++){if(i>=N)break;float t=(float(i)+.5)/float(N),r=R*t*t+R*.012;a+=2.39996;vec2 u=c+vec2(cos(a),sin(a))*k*r;vec3 v=nearPos(u)-P;float d=length(v)+1e-5,f=max(0.,1.-d/R);o+=max(0.,dot(v/d,n)-.12)*f*(1.2-t);w+=(1.2-t)*(1.-t*t*.8);}
 return clamp(1.-o/w*4.2,0.,1.);}
vec4 nearHit(vec3 P,vec3 g,vec3 D,float rough){float L=uNearK.y*5.,j=uCh.w>0.||uMr.y>0.?.5+.12*nearNoise():nearNoise(),pt=0.,N=uMr.y>0.?(uFine>0.?48.:18.):uFine>0.?26.:16.;vec3 o=P+g*uNearK.y*.02;if(dot(D,g)<0.)return vec4(0.);
 for(int i=0;i<48;i++){if(float(i)>=N)break;float s=(float(i)+.35+j*.65)/N,t=L*s*s+uNearK.y*.012;vec3 q=o+D*t;if(q.z>-uNearK.z)break;vec2 u=nearUV(q);if(u.x<0.||u.y<0.||u.x>1.||u.y>1.)break;
  float e=nearZ(u)-q.z;if(e>0.){float th=(t-pt)*1.6+uNearK.y*.14;if(e<th){float a=pt,b=t;for(int m=0;m<4;m++){float h=(a+b)*.5;vec3 y=o+D*h;if(nearZ(nearUV(y))>y.z)b=h;else a=h;}
    u=nearUV(o+D*b);vec2 px=1.5/uNearS;vec3 h0=nearPos(u),hx=nearPos(u+vec2(px.x,0.))-h0,h1=h0-nearPos(u-vec2(px.x,0.)),hy=nearPos(u+vec2(0.,px.y))-h0,h2=h0-nearPos(u-vec2(0.,px.y));if(abs(h1.z)<abs(hx.z))hx=h1;if(abs(h2.z)<abs(hy.z))hy=h2;float fc=-dot(normalize(cross(hx,hy)),D);if(fc<.02||b<uNearK.y*.03)return uMr.x>0.&&b>uNearK.y*.03?vec4(min(textureLod(uNear,u,3.).rgb/max(textureLod(uNear,u,3.).a,.05),vec3(3.))*.45,.85*(1.-smoothstep(.6,1.,s))):vec4(0.); /* a glaze still shows the dark underside of what lies over it */ // only faces turned towards the ray can be seen in it
    vec4 c=textureLod(uNear,u,clamp(log2(1.+rough*b*uNearP[1][1]*.5/-P.z*uNearS.y*1.4),0.,6.));vec2 m=min(u,1.-u);return vec4(min(c.rgb/max(c.a,.05),vec3(5.)),smoothstep(0.,.05,min(m.x,m.y))*smoothstep(.0,.3,c.a)*smoothstep(.02,.15,fc)*(1.-smoothstep(.6,1.,s)));}}
  pt=t;}
 return vec4(0.);}
`;
/* Each colour looks in a slightly different direction, so every sharp edge in a reflection opens into a small spectrum. */
const SPLIT = /* glsl */`
#if defined(USE_ENVMAP)&&defined(RE_IndirectSpecular)
if(uRg.w>0.){vec3 nn=geometryNormal,vv=geometryViewDir,tl=(nn-vv*dot(nn,vv))*uRg.w*.16,s=vec3(0.),q=vec3(0.);
 for(int i=0;i<6;i++){float f=float(i)*.4-1.;vec3 k=max(vec3(0.),1.-abs(vec3(f+.62,f,f-.62))*1.7)+vec3(.0,.0,.0);if(i==5)k.r+=.12;s+=k*getIBLRadiance(vv,normalize(nn+tl*f),material.roughness);q+=k;}radiance=s/q;}
#endif
`;
const SHADE = /* glsl */`
/* The shadow the main lamp throws, for the light that comes from all around as well: crisp where something touches, softer the further away it hangs. */
#if defined(USE_SHADOWMAP)&&NUM_DIR_LIGHT_SHADOWS>0
float castShade(){vec3 c=vDirectionalShadowCoord[0].xyz/vDirectionalShadowCoord[0].w;if(c.x<.01||c.y<.01||c.x>.99||c.y>.99||c.z>1.)return 1.;
 float a=nearNoise()*1.2,z=c.z-.0008,b=0.,n=0.;float B=uFine>0.?20.:8.,M=uFine>0.?40.:12.;for(int i=0;i<20;i++){if(float(i)>=B)break;float r=sqrt((float(i)+.5)/B)*.02;a+=2.39996;float d=unpackRGBAToDepth(texture2D(directionalShadowMap[0],c.xy+vec2(cos(a),sin(a))*r));if(d<z){b+=d;n+=1.;}}
 if(n<.5)return 1.;float w=clamp((c.z-b/n)*1.2,.0012,.02),l=0.;for(int i=0;i<40;i++){if(float(i)>=M)break;float r=sqrt((float(i)+.5)/M)*w;a+=2.39996;l+=step(z-r*.35,unpackRGBAToDepth(texture2D(directionalShadowMap[0],c.xy+vec2(cos(a),sin(a))*r)));}return l/M;}
#else
float castShade(){return 1.;}
#endif
`;
const WATER_USE = `
#if defined(USE_ENVMAP)&&defined(RE_IndirectSpecular)
if(uWat.x>0.)waterLight(geometryPosition,normal,geometryViewDir,material.roughness,radiance,iblIrradiance);
#endif
`;
const NEAR_LIGHT = /* glsl */`
float nAO=1.,nSh=1.;
if(uNearK.x>0.){float ks=min(1.,uNearK.x)*(1.-uGlass.x*.7);vec3 gv=normalize(nonPerturbedNormal);nAO=mix(1.,pow(nearAO(geometryPosition,gv),max(1.,uNearK.x)*(1.+uMr.y*.5*(1.-material_metal))),ks);
 if(uShade>0.&&material_metal<.98){float up=1.;
 #if NUM_DIR_LIGHTS>0
 up=smoothstep(.0,.35,dot(gv,directionalLights[0].direction));
 #endif
 float cs=castShade();nSh=mix(1.,cs*cs,uShade*up*(1.-material_metal)*(1.-uGlass.x));}
 #if defined(USE_ENVMAP)&&defined(RE_IndirectSpecular)
 float rf=material.roughness;vec4 hit=uMr.x>0.&&material_metal<.5?vec4(0.):nearHit(geometryPosition,gv,reflect(-geometryViewDir,
 #ifdef CHN
 normalize(mix(gv,normal,.2))
 #else
 normal
 #endif
 ),rf);hit.a*=ks;
 #ifdef CHN
 hit.a*=.45*smoothstep(0.,.5,nAO); // turning letters pass close by one another: a hint of the neighbour, not a torn patch of it
 #endif
 radiance=mix(radiance*nAO*mix(1.,nSh,.7),hit.rgb*mix(1.,nAO,.7),hit.a);iblIrradiance*=nAO*mix(1.,nSh,.9);
 #ifdef USE_CLEARCOAT
 vec4 h2=nearHit(geometryPosition,gv,reflect(-geometryViewDir,gv),.05);h2.a*=ks;clearcoatRadiance=mix(clearcoatRadiance*mix(1.,nAO,.7)*mix(1.,nSh,.35),h2.rgb,h2.a);
 #endif
 #endif
 #ifdef RE_IndirectDiffuse
 irradiance*=nAO*mix(1.,nSh,.9);
 #endif
}
`;

/* Words in a tunnel are turned and shrunk copies of one phrase. Every copy wears its pattern as if it stood in the first place, so a clip can loop. */
const SPIN = s => s.replace(/uniform mat3 normalMatrix;/, '@').replace(/\bnormalMatrix\b/g, 'nSpin').replace('@', 'uniform mat3 normalMatrix;varying vec3 vS0,vS1,vS2;\n#define nSpin (normalMatrix*mat3(vS0,vS1,vS2))\n');
export const SHADER = { COMMON, COLOR, NORMAL, EMIT };
const white = new THREE.DataTexture(new Uint8Array([255, 255, 255, 255]), 1, 1); white.needsUpdate = true; nearU.uNear.value = nearU.uNearD.value = white;
export function makeMaterial() {
  const V = (...a) => ({ value: a.length === 1 ? a[0] : a.length === 2 ? new THREE.Vector2(...a) : new THREE.Vector4(...a) }), C = () => ({ value: new THREE.Color() });
  const u = { uMr: V(0, 0, 0, 0), uSpA: V(0, 0, 0, 0), uSpB: V(0, 0, 1, 0), uBox: V(0, 0, 1, 1), uTime: V(0), uSeed: V(0), uC2: C(), uSideC: C(), uEdgeC: C(), uPatC: C(), uEm1: C(), uEm2: C(), uGrad: V(0, 0, 0, 0), uEdge: V(0, 0, 0, 0), uPat: V(0, 1, 0, 0), uPat2: V(0, 0, 1, 0), uEmit: V(0, 0, 0, 0), uEmitPos: V(0, 0), uGlass: V(0, 1.4, 0, 0), uGlassEdge: V(1), uHt: V(0, 0, .02, 0), uLz: V(0, 4, .006, .4), uLz2: V(0, 0, 0, 0), uDu: V(0, 1, 0, 0), uLzC: C(), uDuC: C(), uBd: V(0, 1, 0, .1), uRg: V(0, 3, .06, 0), uWt: V(0, 0, .02, 1), uH1: C(), uH2: C(), uExt: V(0, 0, 0, 0), uSg: V(0, .5, 0, 0), uSgC: C(), uTex: { value: white }, uTexP: V(0, 1, 0, 0), uTexR: V(0, 1, 0, 0), uBl: V(0, 1, 0, 0), uBl2: V(0, 0, 0, 0), uBlC: C(), uBare: V(0, 0, 0, 0), uCh: V(0, 0, 0, 0), uChC: C(), uChA: C(), uChH: C(), uChG: C(), uChV: V(0, 0, 0, 0), uChM: V(0), uBk: V(0, 0, 0, 0), uBk2: V(0, 1), uCkC: C(), uCl: { value: [0, 1, 2, 3, 4].map(() => new THREE.Color(0)) }, uScan: scanU, uZn: V(0, 0, 0, 1), uZn2: V(0, 0, 0, 0), uSc: V(0, 1, 0, 0), uSc2: V(0, 0, 1, 1), uSc3: V(0, 0, 0, 0), uSc4: V(1, 1, 1, 0), uFl: V(0, 1, 0, .8), uMx: V(0, 0, 0, 0), ...Object.fromEntries(['uMa', 'uMb', 'uMc'].map(k => [k, { value: Array.from({ length: 8 }, () => new THREE.Vector4(0, 1, 0, 0)) }])), uLa: { value: [0, 1, 2].map(() => new THREE.Vector4(0, 1, 0, 0)) }, uLb: { value: [0, 1, 2].map(() => new THREE.Vector4(0, 0, 1, 0)) }, uLc: { value: [0, 1, 2].map(() => new THREE.Color()) } };
  Object.assign(u, kinhU()); const m = new THREE.MeshPhysicalMaterial(); m.userData.u = u;
  m.onBeforeCompile = s => {
    Object.assign(s.uniforms, u, nearU, waterU, rainU);
    s.vertexShader = s.vertexShader.replace('#include <common>', '#include <common>\nattribute vec2 aInfo;attribute vec4 aChip,aCl;varying vec4 vCh,vCl;attribute float aKd;varying float vKd;attribute float aBare;attribute float aTurn;uniform vec4 uSpA,uSpB;varying vec3 vS0,vS1,vS2;varying float vBr,vLt;varying vec3 vP;varying vec3 vN0;varying vec2 vI;vec3 spin(vec3 v,float a){float c=cos(a);return v*c+cross(uSpB.xyz,v)*sin(a)+uSpB.xyz*dot(uSpB.xyz,v)*(1.-c);}').replace('#include <begin_vertex>', '#include <begin_vertex>\nfloat sA=-uSpB.w*aTurn;vS0=spin(vec3(1.,0.,0.),sA);vS1=spin(vec3(0.,1.,0.),sA);vS2=spin(vec3(0.,0.,1.),sA);vP=aTurn==0.?position:uSpA.xyz+spin(position-uSpA.xyz,-sA)*exp(-uSpA.w*aTurn);vN0=spin(normal,-sA);vLt=floor(aInfo.y*.25);vI=vec2(aInfo.x,aInfo.y-4.*vLt);vBr=aBare;vCh=aChip;vCl=aCl;vKd=aKd;');
    s.fragmentShader = s.fragmentShader.replace('#include <common>', '#include <common>\n' + SPIN(COMMON) + SKIN + NEAR + TRACE + WATER_ON)
      .replace('#include <color_fragment>', SPIN(COLOR))
      .replace('#include <roughnessmap_fragment>', '#include <roughnessmap_fragment>\nroughnessFactor=mix(mix(clamp(roughnessFactor+gRough,.0,1.),gFr,gFl),mix(.62,.075,uBl2.y),gBl.z);')
      .replace('#include <metalnessmap_fragment>', '#include <metalnessmap_fragment>\nmetalnessFactor=mix(metalnessFactor*gMet,gFm,gFl)*(1.-stain);')
      .replace('#include <normal_fragment_maps>', '#include <normal_fragment_maps>\n' + SPIN(NORMAL + SKIN_USE))
      .replace('#include <emissivemap_fragment>', '#ifdef USE_CLEARCOAT\nif(rnM>0.)clearcoatNormal=normalize(mix(clearcoatNormal,normal,rnM));\n#endif\n' + SPIN(EMIT))
      .replace('#include <shadowmap_pars_fragment>', '#include <shadowmap_pars_fragment>\n' + SHADE + TRACE_ENV)
      .replace('#include <lights_physical_fragment>', '#include <lights_physical_fragment>\nfloat material_metal=metalnessFactor;\n#ifdef USE_CLEARCOAT\nmaterial.clearcoatF0=mix(material.clearcoatF0,vec3(.55),uMr.x);\n#endif')
      .replace('#include <lights_fragment_maps>', '#include <lights_fragment_maps>\n' + SPLIT + NEAR_LIGHT + WATER_USE)
      .replace('#include <lights_fragment_end>', '#include <lights_fragment_end>\nreflectedLight.directDiffuse*=mix(1.,nAO,.75);reflectedLight.directSpecular*=mix(1.,nAO,.85);\nif(skin>0.){vec3 dl=reflectedLight.indirectDiffuse;reflectedLight.indirectDiffuse=mix(dl,dl*vec3(1.22,.95,.76),skin);}\n')
      .replace('#include <opaque_fragment>', TRACE_USE + SPIN(GLASS) + '\n#endif\n#include <opaque_fragment>\ngl_FragColor=vec4(outgoingLight,diffuseColor.a);');
  };
  m.customProgramCacheKey = () => 'khoi43';
  return m;
}
const tmp = new THREE.Color();
export function syncMaterial(m, p, box, texture, isPlate, own) {
  const u = m.userData.u, R = Math.PI / 180;
  m.color.set(isPlate && p.plateColorOn ? p.plateColor : p.color); m.metalness = p.metal; m.roughness = Math.max(.02, p.rough);
  { const k = isPlate ? 0 : p.mirror || 0; m.clearcoat = Math.max(p.coat, Math.min(1, k * 5)); m.clearcoatRoughness = k > 0 ? Math.min(p.coatRough, .08) : p.coatRough; u.uMr.value.set(k, m.userData.vine ? 1 : 0, 0, 0); } m.envMapIntensity = p.env;
  m.iridescence = p.irid; m.iridescenceIOR = 1.6; m.iridescenceThicknessRange = [100, p.iridT];
  m.sheen = p.sheen; m.sheenRoughness = .45; m.sheenColor.set(p.color).lerp(new THREE.Color('#fff'), .55);
    u.uC2.value.set(p.color2); u.uSideC.value.set(p.sideColor); u.uSg.value.set(p.sideGrad || 0, p.sideMid ?? .5, p.sideGlow || 0, 0); u.uSgC.value.set(p.sideColor2 || p.sideColor); u.uEdgeC.value.set(p.edgeColor); u.uPatC.value.set(p.patColor); u.uEm1.value.set(p.emitColor); u.uEm2.value.set(p.emitColor2);
  u.uGrad.value.set(p.grad, p.gradAngle * R, p.gradPos, p.gradSoft); u.uEdge.value.set(p.edge, p.edgeW, p.side, p.patWhere || 0);
  u.uPat.value.set(p.pat, p.patScale, p.patBump, p.patMix); u.uPat2.value.set(p.patRough, p.patAngle * R, p.patStretch, p.gradNoise); u.uSeed.value = p.seed;
  for (let i = 0; i < 3; i++) { const q = p.pats?.[i]; if (q?.pat) { u.uLa.value[i].set(q.pat, q.patScale, q.patBump, q.patMix); u.uLb.value[i].set(q.patRough, q.patAngle * R, q.patStretch, q.where); u.uLc.value[i].set(q.patColor); } else u.uLa.value[i].set(0, 1, 0, 0); }
  u.uEmit.value.set(isPlate ? p.plateEmit : p.emit, isPlate ? 5 : p.emitMode, p.emitNoise, p.emitR); u.uExt.value.set(isPlate ? 0 : p.reflect, p.disp, p.glassLit, m.userData.ao || 0); u.uEmitPos.value.set(p.emitX, p.emitY);
  u.uBl.value.set(p.bloodOn ? Math.max(.001, p.blood) : 0, p.bloodScale, p.bloodGlow, p.bloodDark); u.uBl2.value.set(p.bloodEdge, p.bloodWet, p.bloodSeed, 0); u.uBlC.value.set(p.bloodColor);
  const sc = useScan(p.scan), hr = p.hoar > 0, ms = hr ? useScan('hoar') : p.moss > 0 ? useScan('moss') : 0; if (p.scan && !sc) m.color.multiply(new THREE.Color(SCANS[p.scan]?.avg || '#888'));
  u.uSc.value.set(sc, p.scanScale, p.scanBump, p.scanMix); u.uBl2.value.w = hr ? 1 : 0; if (hr) u.uSc2.value.set(ms, p.hoar, p.hoarScale, p.hoarSize); else u.uSc2.value.set(ms, p.moss, p.mossScale, p.mossSize); u.uSc3.value.set(p.scanAO, SCANS[p.scan]?.metal || 0, hr ? p.hoarThick : p.mossThick, 1.02 - 1.04 * p.paintCover);
  { const c = new THREE.Color(p.baseColor); u.uSc4.value.set(c.r, c.g, c.b, SCANS[p.scan]?.calm || 0); }
  { const c = new THREE.Color(p.zoneColor); u.uZn.value.set(p.zone, p.zoneX, p.zoneY, Math.max(.05, p.zoneR)); u.uZn2.value.set(c.r, c.g, c.b, p.zoneAngle * R); }
  { const c = new THREE.Color(p.bareColor || '#000'); u.uBare.value.set(c.r, c.g, c.b, p.bareColor ? 1 : 0); }
  { const k = isPlate ? 0 : m.userData.rock || 0; u.uBk.value.set(k ? useScan('chalk') : 0, k > 1 ? useScan('jade') : 0, k > 1 ? useScan('ice') : 0, p.bloodOn ? useScan('blood') : 0); u.uBk2.value.set(p.bloodWipe, p.bloodThick); }
  u.uCh.value.set(m.userData.torn ? -Math.max(.01, p.chipRough ?? .7) - (m.userData.torn > 1 ? 10 : 0) : p.chipRough ?? .7, p.chipLit ?? 1, p.chipGlow ?? .5, isPlate ? 0 : m.userData.br || 0); u.uChC.value.set(p.chipColor || '#c9cfcb'); u.uChA.value.set(p.chipAcid || '#a6e06a'); u.uChM.value = p.metal || 0; { const k = tmp.set(p.chipVox || '#24dcff'); u.uChV.value.set(k.r, k.g, k.b, m.userData.cube || 0); } u.uChH.value.set(p.chipHot || '#ff5a14'); u.uChG.value.set(p.chipGem || '#a34dff');
  u.uHt.value.set(isPlate ? 0 : p.fired || 0, isPlate ? 0 : p.lip || 0, p.lipW || .02, 0);
  u.uLz.value.set(isPlate ? 0 : p.laser || 0, p.lzN, p.lzW, p.lzLen); u.uLz2.value.set(p.lzBend, p.lzSeed, u.uLz2.value.z, Math.min(.99, (p.lzGlow || 0) / 2) + (p.lzMove ? 2 : 0)); u.uLzC.value.set(p.lzColor || '#ff2a12'); u.uDu.value.set(isPlate ? 0 : p.dust || 0, p.dustSize || 1, 0, 0); u.uDuC.value.set(p.dustColor || '#ffffff');
  u.uBd.value.set(isPlate ? 0 : p.bead || 0, p.beadSize || 1, isPlate ? 0 : p.heat || 0, Math.max(.005, p.heatW || .1)); u.uH1.value.set(p.heat1 || '#e8a020'); u.uH2.value.set(p.heat2 || '#ff2a08');
  u.uRg.value.set(isPlate ? 0 : p.rings || 0, p.ringN || 3, p.ringW || .06, p.split || 0);
  u.uFl.value.set(isPlate ? 0 : p.foil || 0, p.foilN ?? 1, p.foilT || 0, p.foilW ?? .8);
  { const S = !isPlate && p.mixOn ? (p.mix || []).slice(0, 8) : []; u.uMx.value.set(S.length, p.metal, 0, 0); if (S.length) { m.metalness = 1; S.forEach((s, i) => { const c = tmp.set(s.color); u.uMa.value[i].set(s.pat, s.patScale, s.patAngle * R, s.metal); u.uMb.value[i].set(c.r, c.g, c.b, s.rough - p.rough); tmp.set(s.patColor); u.uMc.value[i].set(c.r, c.g, c.b, s.foil); }); } }
  u.uWt.value.set(isPlate ? 0 : p.wet || 0, (p.wetRough ?? .06) - p.rough, .012, 1);
  u.uGlass.value.set(p.glass, p.ior, p.dens1, p.dens2); u.uGlassEdge.value = p.glassEdge;
  u.uTex.value = texture || white; u.uTexP.value.set(texture ? 1 : 0, p.texScale, p.texMix, p.texBump); u.uTexR.value.set(own ? 1 : 0, 1, 0, 0);
  if (box) u.uBox.value.set((box.min.x + box.max.x) / 2, (box.min.y + box.max.y) / 2, (box.max.x - box.min.x) / 2, (box.max.y - box.min.y) / 2);
  const g = p.glass > 0 && !m.defines.KINH; if (m.transparent !== g) { m.transparent = g; m.side = g ? THREE.DoubleSide : THREE.FrontSide; m.needsUpdate = true; }
}
/** Flat colour per vertex, for GLB / OBJ export where the procedural shader cannot travel. */
export function bakeColors(G, p) {
  const P = G.attributes.position, I0 = G.attributes.aInfo, I = { getX: i => I0.getX(i), getY: i => I0.getY(i) % 4 }, mix = p.mixOn && p.mix?.length ? p.mix.map(s => new THREE.Color(s.color)) : null, b = G.boundingBox, n = P.count, o = new Float32Array(n * 3), A = new THREE.Color(p.color), B = new THREE.Color(p.color2), S = new THREE.Color(p.sideColor), S2 = new THREE.Color(p.sideColor2 || p.sideColor), c = new THREE.Color(); if (SCANS[p.scan]) { const a = new THREE.Color(SCANS[p.scan].avg); if (p.moss > 0) a.lerp(new THREE.Color(SCANS.moss.avg), Math.min(1, p.moss)); A.multiply(a); B.multiply(a); const v = SCANS[p.scan].share; if (v) for (const q of [A, B]) q.lerp(new THREE.Color(p.baseColor), v); } if (p.dust > 0) for (const q of [A, B]) q.lerp(new THREE.Color(p.dustColor), p.dust * .8); if (p.hoar > 0) for (const q of [A, B]) q.lerp(new THREE.Color(SCANS.hoar.avg), p.hoar * .8);
  const Kd = G.attributes.aKd, Q = G.attributes.aChip, K = p.bareColor && G.attributes.aBare, E = new THREE.Color(p.bareColor || '#000');
  const cx = (b.min.x + b.max.x) / 2, cy = (b.min.y + b.max.y) / 2, hx = (b.max.x - b.min.x) / 2, hy = (b.max.y - b.min.y) / 2, a = p.gradAngle * Math.PI / 180, dx = Math.sin(a), dy = -Math.cos(a), e = Math.max(.01, Math.abs(dx) * hx / hy + Math.abs(dy));
  const h1 = new THREE.Color(p.heat1 || '#e8a020'), h2 = new THREE.Color(p.heat2 || '#ff2a08'), q = new THREE.Color(), sm = (a, b, v) => { v = Math.min(1, Math.max(0, (v - a) / (b - a))); return v * v * (3 - 2 * v); };
  for (let i = 0; i < n; i++) {
    let t = ((P.getX(i) - cx) / hy * dx + (P.getY(i) - cy) / hy * dy) / e * .5 + .5; const l = p.gradPos - p.gradSoft / 2 - .001, h = p.gradPos + p.gradSoft / 2 + .001; t = Math.min(1, Math.max(0, (t - l) / (h - l))); t = t * t * (3 - 2 * t);
    c.copy(A).lerp(B, t * p.grad); if (mix && I0.getY(i) >= 4) c.copy(mix[(Math.floor(I0.getY(i) / 4) - 1) % mix.length]); if (I.getY(i) >= 1) c.lerp(p.sideGrad ? S.set(p.sideColor).lerp(S2, (I.getY(i) - 1) * p.sideGrad) : S, p.side); if (p.heat > 0) { const x = I.getY(i) >= 1 ? 0 : Math.min(1, I.getX(i) / p.heatW); if (x < .42) q.copy(h2).lerp(h1, sm(0, .42, x)); else q.copy(h1).lerp(c, sm(.42, 1, x)); c.lerp(q, p.heat); } if (K) c.lerp(E, K.getX(i)); if (Q && Q.getX(i) > 0) { const v = Q.getX(i), t9 = Kd ? Kd.getX(i) - 1 : p.torn || 0, tn = t9 > 5 ? 4 : t9; if (tn > 2 && tn < 6) { const z = Q.getZ(i); if (tn === 3) { if (v < .285) c.multiplyScalar(1 - .85 * sm(.13, .28, v)); else c.set('#2a2523').lerp(q.set(p.chipHot || '#ff5a14'), Math.max(0, 1 - (v - .3) * 2.4) * .85); }
      else if (tn === 4) { if (z > 5 || z > 1.5 && z < 3) c.set(p.chipVox || '#24dcff'); else if (v > .02) c.lerp(q.set(p.chipColor), .55).multiplyScalar(.2); }
      else if (z < -.5) c.set(p.chipGem || '#a34dff').lerp(q.set('#ffffff'), .5 * sm(.5, 1, Q.getY(i))).multiplyScalar(.55 + .45 * Q.getY(i)); else { const x = (v - .3) / .7; c.lerp(q.set(p.chipColor), sm(0, .28, v)); if (x > .12) c.set('#d6cfcb').lerp(q.set(p.chipGem || '#a34dff'), x > .62 ? 1 : .3 + .3 * Math.sin(x * 46)).multiplyScalar(x > .62 ? .3 : 1); } }
    else if (tn && v < .285) c.multiplyScalar(1 - .85 * sm(.13, .24, v)); else c.lerp(tn > 1 ? q.set(p.chipAcid || '#a6e06a').multiplyScalar(.22) : q.set(p.chipColor), sm(0, .28, v) * .9).multiplyScalar(1 - .6 * Math.max(0, (v - .3) / .7) ** 2); } if (Q && !(Kd && Kd.getX(i) > 4) && Q.getZ(i) > .3 && Math.abs(Q.getY(i)) < .002) c.multiplyScalar(.3); c.toArray(o, i * 3);
  }
  return new THREE.BufferAttribute(o, 3);
}
