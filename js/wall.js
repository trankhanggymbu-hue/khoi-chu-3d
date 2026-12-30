// A tiled room round the water: a wall behind the letters, set as near or as far as wanted, with walls at the sides. Glazed tiles in many bonds; stains, pits, crackle and the light the water throws up.
import * as THREE from 'three';
import { fsq, VS } from './env.js';
import { waterU, WAVES } from './waves.js';
const V3 = THREE.Vector3, PER = 8, BAKE = 2048, OC = 256, D = Math.PI / 180;
/** Name, how large one is beside a plain square, pattern colour used. */
export const TILES = { vuong: ['Gạch vuông', 1, 0], the: ['Gạch thẻ so le', 1, 0], dung: ['Gạch thẻ đứng', 1, 0], luc: ['Lục giác', 1, 0], vay: ['Vảy cá', 1, 0], xuong: ['Xương cá', 1, 0], tron: ['Bi tròn', 1, 0], hat: ['Mosaic hạt nhỏ', 1, 1], caro: ['Ca rô', 1, 1], bong: ['Gạch bông', 1, 1], sao: ['Sao tám cánh', 1, 1], gan: ['Gân dọc', 1, 0] };
const KEYS = Object.keys(TILES), perOf = k => k === 'luc' || k === 'tron' ? [PER, 5 * Math.sqrt(3)] : [PER, PER];

const BASE = /* glsl */`float w1(vec2 p){p=fract(p*vec2(.1031,.1030)+.013);p+=dot(p,p.yx+33.33);return fract((p.x+p.y)*p.x*7.13+p.y);}
vec2 w2(vec2 p){return vec2(w1(p),w1(p+19.7));}
float wn(vec2 p){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);return mix(mix(w1(i),w1(i+vec2(1,0)),f.x),mix(w1(i+vec2(0,1)),w1(i+vec2(1,1)),f.x),f.y);}
float wf(vec2 p){float s=0.,a=.5;for(int i=0;i<4;i++){s+=a*wn(p);p=mat2(.8,.6,-.6,.8)*p*2.03+7.1;a*=.5;}return s/.9375;}
`;
/* Where a point falls in the bond: distance to the edge of its tile, which tile, the drawing on it, place on the tile. Tiles repeat every PER, so the picture used in the water matches. */
const BOND = /* glsl */`uniform float uKind,uGrout,uPillow,uPit,uCrack,uTone,uRelief;uniform vec2 uPer,uPi;
/* noise that closes on itself over the repeat */
float wp(vec2 p,vec2 n){vec2 i=floor(p),f=fract(p);f=f*f*(3.-2.*f);
#define WM(a) w1(mod(i+a,n)+3.)
 return mix(mix(WM(vec2(0)),WM(vec2(1,0)),f.x),mix(WM(vec2(0,1)),WM(vec2(1,1)),f.x),f.y);}
struct Tl{float d;vec2 id;float m;vec2 c;};
float box(vec2 c,vec2 h,float r){vec2 q=h-abs(c);float k=min(h.x,h.y)*.2,e=max(k-abs(q.x-q.y),0.)/k;return min(q.x,q.y)-e*e*k*.25;}
Tl bond(vec2 p,float px){Tl t;t.m=0.;float a=max(px,.003);
 if(uKind<.5||uKind>7.5&&uKind<10.5){vec2 i=floor(p),c=p-i-.5;t.id=mod(i,uPer);t.c=c;t.d=box(c,vec2(.5),.03);
  if(uKind>7.5&&uKind<8.5)t.m=mod(i.x+i.y,2.);
  else if(uKind>8.5&&uKind<9.5){vec2 k=abs(c);float r=length(k-.5),q=length(c),an=atan(c.y,c.x),pt=.2+.075*cos(8.*an);t.m=smoothstep(a,-a,abs(r-.37)-.035)+smoothstep(a,-a,r-.2)-smoothstep(a,-a,r-.1);t.m=max(t.m,smoothstep(a,-a,q-pt)-smoothstep(a,-a,q-.07));t.m=max(t.m,smoothstep(a,-a,abs(max(k.x,k.y)-.0)-.018)*smoothstep(.27,.3,q)*step(min(k.x,k.y),.02));t.m=max(t.m,smoothstep(a,-a,min(k.x,k.y)-.012)*smoothstep(.27,.29,q)*smoothstep(.49,.47,q));}
  else if(uKind>9.5){vec2 k=abs(c);float s=max(max(k.x,k.y)-.34,(k.x+k.y)*.7071-.34),n=min(max(k.x,k.y)-.34,(k.x+k.y)*.7071-.34);t.m=smoothstep(a,-a,n);float e=abs(n);t.d=min(t.d,e*.9);if(n<0.)t.id+=.37;}
 }else if(uKind<1.5){float r=floor(p.y*2.),x=p.x+.5*mod(r,2.),i=floor(x);t.c=vec2(x-i-.5,p.y-r*.5-.25);t.id=vec2(mod(i,uPer.x),mod(r,uPer.y*2.));t.d=box(t.c,vec2(.5,.25),.025);}
 else if(uKind<2.5){float i=floor(p.x*4.),y=p.y+.5*mod(i,2.),r=floor(y);t.c=vec2(p.x-i*.25-.125,y-r-.5);t.id=vec2(mod(i,uPer.x*4.),mod(r,uPer.y));t.d=box(t.c,vec2(.125,.5),.03);}
 else if(uKind<3.5||uKind>5.5&&uKind<6.5){vec2 s=vec2(1.,1.7320508),h=s*.5,A=mod(p,s)-h,B=mod(p-h,s)-h;bool f=dot(A,A)<dot(B,B);t.c=f?A:B;vec2 q=(p-t.c)/h;t.id=mod(floor(q+.5),vec2(uPer.x*2.,10.));vec2 k=abs(t.c);float x5=k.x*.5,y8=k.y*.8660254;t.d=uKind<3.5?.5-log(exp(38.*k.x)+exp(38.*(x5+y8))+exp(38.*(y8-x5)))/38.:.475-length(t.c);}
 else if(uKind<4.5){float j0=floor(p.y*2.);t.d=0.;t.c=vec2(0.);t.id=vec2(0.);float over=9.;for(int k=2;k>=-2;k--){float j=j0+float(k),o=.5*mod(j,2.),i=floor(p.x-o+.5);vec2 c=p-vec2(i+o,j*.5);float l=length(c);if(l<.5){t.c=c;t.id=vec2(mod(i,uPer.x),mod(j,uPer.y*2.));t.d=min(.5-l,over);break;}over=min(over,l-.5);float s=c.x>0.?1.:-1.;over=min(over,length(c-vec2(s,0.))-.5);}}
 else if(uKind<5.5){vec2 q=p*2.,i=floor(q),f=q-i;float k=mod(i.x-i.y,4.);vec2 h=vec2(1.,.5);if(k<.5){t.c=f-vec2(1.,.5);t.id=i;}else if(k<1.5){t.c=f-vec2(0.,.5);t.id=i-vec2(1.,0.);}else if(k>2.5){t.c=f-vec2(.5,1.);t.id=i;h=vec2(.5,1.);}else{t.c=f-vec2(.5,0.);t.id=i-vec2(0.,1.);h=vec2(.5,1.);}t.c*=.5;t.d=box(t.c,h*.5,.025);t.id=mod(t.id,uPer*2.);if(h.y>.75)t.c=t.c.yx;}
 else if(uKind<7.5){vec2 q=p*4.,i=floor(q);t.c=(q-i-.5)*.25;t.id=mod(i,uPer*4.);t.d=box(t.c,vec2(.125),.02);float r=w1(t.id+5.);t.m=smoothstep(.62,.64,r)*(.55+.45*w1(t.id+8.));}
 else{float x=p.x*5.,i=floor(x);t.c=vec2((x-i-.5)*.2,fract(p.y*.5)-.5);t.id=vec2(mod(i,uPer.x*5.),0.);t.d=.1-abs(t.c.x);}
 return t;}
Tl bnd(vec2 p,float px){Tl t=bond(p,px);vec2 P=p*uPi/uPer;t.d+=uRelief*((wp(P*5.+2.,uPi*5.)-.5)*.012+(wp(P*19.,uPi*19.)-.5)*.009);return t;}
float gw(){return uKind>10.5?.004:uGrout*(uKind>6.5&&uKind<7.5||uKind>1.5&&uKind<2.5?.6:1.);}
float relief(vec2 p,float px){vec2 P=p*uPi/uPer;Tl t=bnd(p,px);float g=gw(),b=max(px,.022),e=smoothstep(g-b*.2,g+b,t.d),h=e*.55;if(uKind>10.5)return sqrt(max(0.,1.-pow(abs(t.c.x)/.1,2.)))*1.6;
 vec2 r=w2(t.id+.5)-.5;h+=e*(uPillow*.5*(1.-pow(1.-clamp((t.d-g)/.3,0.,1.),3.))+dot(t.c,r)*.45*uTone+uRelief*.22*wp(P*3.,uPi*3.)+uRelief*.07*wp(P*11.,uPi*11.));
 if(uPit>0.&&px<.034){vec2 q=P*13.,i=floor(q),c=q-i-.5;vec2 o=w2(mod(i,uPi*13.)+7.)-.5;float s=w1(mod(i,uPi*13.)+31.),R=.05+.3*fract(s*91.)*fract(s*57.);c-=o*.55;float pt=smoothstep(.45,.7,wp(P*1.0+5.,uPi));h+=e*uPit*smoothstep(.034,.008,px)*step(.9-.42*pt,s)*(fract(s*37.)>.3?-.34:.16)*smoothstep(R,R*.3,length(c*(.8+.5*w2(mod(i,uPi*13.)+3.))));}
 return h;}
float net(vec2 p,float n,float px){vec2 q=p*n,i=floor(q),f=q-i;float a=9.,b=9.;for(int y=-1;y<=1;y++)for(int x=-1;x<=1;x++){vec2 g=vec2(x,y),o=w2(mod(i+g,uPi*n)+11.);float d=length(g+o-f);if(d<a){b=a;a=d;}else b=min(b,d);}float w=max(px*n*.8,.012);return smoothstep(w*1.7,w*.3,b-a)*min(1.,.016/w);}
float crack(vec2 p,float px){p*=uPi/uPer;vec2 k=vec2(wp(p*4.,uPi*4.),wp(p*4.+9.3,uPi*4.))-.5,m=vec2(wp(p*17.,uPi*17.),wp(p*17.+5.1,uPi*17.))-.5,q=p+k*.16+m*.035;q=p+(q-p);float a=net(q,5.,px)*smoothstep(.3,.6,wp(p*6.+3.,uPi*6.)),b=net(q+.013*m.yx,14.,px)*smoothstep(.45,.75,wp(p*3.+1.7,uPi*3.))*.7;return min(1.,(a+b)*1.6);}
/* light and dark of the surface, drawing, joint, which tile; n: the way it leans */
vec4 surf(vec2 p,float px,vec3 L,out vec3 n){float e=max(px*.75,.0035);Tl t=bnd(p,px);float h=relief(p,px);vec2 s=vec2(relief(p+vec2(e,0.),px)-h,relief(p+vec2(0.,e),px)-h)/e;s*=.1*min(1.,.05/max(px,.001));n=normalize(vec3(-s,1.));float g=gw(),b=max(px,.012),j=1.-smoothstep(g-b,g+b*.6,t.d);if(uKind>10.5)j*=.5;
 float r=w1(t.id+2.3),k=.52+.62*max(dot(n,L),0.);k*=1.+(r-.5)*.55*uTone*(1.-j);if(j>.01){vec2 P=p*uPi/uPer;float sd=wp(P*61.,uPi*61.)*.6+wp(P*127.,uPi*127.)*.4;k=mix(k,(.55+.95*sd)*(.75+.5*wp(P*7.,uPi*7.)),j*smoothstep(.03,.008,px));}k*=mix(1.,.93+.14*wp(p*uPi/uPer*23.,uPi*23.),uRelief*(1.-smoothstep(.02,.06,px)));k*=mix(1.,.62+.38*smoothstep(0.,.07,t.d-g),.5*(1.-j));if(uCrack>0.)k*=1.-.55*uCrack*crack(p,px)*(1.-j);return vec4(k,t.m*(1.-j),j,r);}
`;
/* Shared by the wall and by the water that mirrors it. q: place in the room; p: along the wall. */
const ROOM = BASE + /* glsl */`uniform vec3 uWO,uWU,uWN,uTc,uTc2,uTc3,uGc,uSc,uLc,uHz;uniform vec4 uWB,uWk,uOb;uniform float uU,uSpot,uOk,uOd;uniform sampler2D uOcc;uniform vec2 uOs;
vec3 inRoom(vec3 P){P-=uWO;return vec3(dot(P,uWU),P.y,dot(P,uWN));}
vec2 along(vec3 q,out float back){float W=uWB.x,l=q.z+uWB.y,s=W-abs(q.x),f=uWB.z-q.z;back=0.;if(l<=s&&l<=f){back=1.;return vec2(q.x,q.y);}if(s<=f)return vec2(sign(q.x)*(W+l),q.y);return vec2(2.*W+uWB.y+uWB.z+q.x,q.y);}
/* colour of the glaze over a wide stretch, stains and light; then the joints and the drawing */
vec3 coat(vec4 s,vec2 p,float back,float dist,float fine){vec2 P=p/uU;float a=wf(P*.36+3.),b=wn(P*.9+20.),k=clamp(smoothstep(.3,.72,a*.75+b*.25+.10*(.9-P.y*.35))+(s.a-.5)*.5*uWk.w,0.,1.)*uWk.x;
 vec3 c=mix(uTc,uTc2,k);c=mix(c,uTc3,s.g);float f=wf(P*2.3+40.),ff=mix(.5,wf(P*9.+11.),fine),fw=mix(.5,wf(P*24.+5.),fine),st=smoothstep(.54,.66,wf(P*.55+61.)*.5+f*.3+ff*.16+fw*.09)*(.25+.8*ff);st+=.5*smoothstep(.62,.74,ff*.6+fw*.45)*smoothstep(.35,.7,f);st+=.55*smoothstep(.55,.85,wn(vec2(P.x*5.,P.y*.55)+9.))*smoothstep(.42,.7,wf(P*.8+77.))*ff;
 st+=.8*exp(-max(P.y,0.)*5.)*(.4+.8*f);st=clamp(st*uWk.y,0.,.92);c=mix(c,uSc*(.72+.5*ff),st*(1.-.4*s.b));c=mix(c,uGc*(.75+.5*ff),s.b);c*=s.r;c*=.93+.14*fw;c*=1.-.35*exp(-max(P.y,0.)*14.); // a dark tide line
 float r=length((P-vec2(0.,1.2))*vec2(.8,1.));c*=uLc*mix(1.,.16+1.5*exp(-r*r*.16),uSpot)*mix(.72,1.,back);
 if(back>.5&&uOk>0.){vec2 u=vec2(-1.,1.)*(p+uOs-uOb.xy)/(2.*uOb.z)+.5,e=smoothstep(vec2(0.),vec2(.12),u)*smoothstep(vec2(0.),vec2(.12),1.-u);float m=e.x*e.y;c*=1.-uOk*m*texture2D(uOcc,u).a;vec2 u2=vec2(-1.,1.)*(p-uOb.xy)/(2.*uOb.z)+.5;e=smoothstep(vec2(0.),vec2(.2),u2)*smoothstep(vec2(0.),vec2(.2),1.-u2);c+=texture2D(uOcc,u2).rgb*e.x*e.y*(c*1.1+.015);}
 return mix(c,uHz,1.-exp(-uWk.z*max(dist,0.)));}
`;
/** For the water: what a ray from the surface finds on the walls. */
export const WALL_IN = ROOM + /* glsl */`uniform sampler2D uBake;uniform vec2 uPer;uniform float uRoom,uBk;
vec3 toWall(vec3 P,vec3 d){vec3 q=inRoom(P),r=vec3(dot(d,uWU),d.y,dot(d,uWN));float x=(sign(r.x)*uWB.x-q.x)/(abs(r.x)>1e-5?r.x:1e-5),z=(r.z>0.?uWB.z-q.z:-uWB.y-q.z)/(abs(r.z)>1e-5?r.z:1e-5);if(x<0.)x=1e4;if(z<0.)z=1e4;float t=min(x,z);return vec3(t,q.x,q.z);}
vec4 wallTap(vec3 P,vec3 d,float sp,out vec2 p,out float b,out float t){vec3 h=toWall(P,d);t=h.x;p=along(inRoom(P+d*t),b);float px=t*sp/uWB.w;vec4 s=textureLod(uBake,p/uWB.w/uPer,log2(max(px*uBk,1.)));s.r*=2.;return s;}
`;
export const wallU = { uRoom: { value: 0 }, uBake: { value: null }, uBk: { value: BAKE / PER }, uPer: { value: new THREE.Vector2(PER, PER) }, uWO: { value: new V3() }, uWU: { value: new V3(1, 0, 0) }, uWN: { value: new V3(0, 0, 1) }, uWB: { value: new THREE.Vector4(6, 3, 9, 1) }, uWk: { value: new THREE.Vector4() }, uOb: { value: new THREE.Vector4(0, 0, 1, 0) }, uOs: { value: new THREE.Vector2() }, uOd: { value: 0 }, uOk: { value: 0 }, uOcc: { value: null }, uU: { value: 1 }, uSpot: { value: 0 }, ...Object.fromEntries(['uTc', 'uTc2', 'uTc3', 'uGc', 'uSc', 'uLc', 'uHz'].map(k => [k, { value: new THREE.Color() }])) };

export class Wall {
  constructor(world) {
    this.w = world; this.eng = world.eng; const f = v => ({ value: v }); this.B = { uKind: f(0), uGrout: f(.02), uPillow: f(0), uPit: f(0), uCrack: f(0), uTone: f(1), uRelief: f(1), uPer: wallU.uPer, uPi: f(new THREE.Vector2(PER, PER)) };
    this.U = { ...wallU, ...this.B, ...waterU, uL: f(new V3(-.45, .5, .74).normalize()), uGloss: f(.5), uPx: f(.001), uDance: f(0) };
    this.m = new THREE.Mesh(new THREE.BoxGeometry(1, 1, 1), new THREE.ShaderMaterial({ side: THREE.BackSide, uniforms: this.U, vertexShader: 'varying vec3 vP;void main(){vec4 w=modelMatrix*vec4(position,1.);vP=w.xyz;gl_Position=projectionMatrix*viewMatrix*w;}',
      fragmentShader: `varying vec3 vP;uniform vec3 uL;uniform float uGloss,uPx,uDance;${ROOM}${BOND}${WAVES}
      void main(){vec3 q=inRoom(vP);if(q.y<-.05*uU)discard;vec3 E=cameraPosition-vP;float D=length(E),b,W=uWB.x;vec2 p=along(q,b);vec3 N=b>.5?uWN:W-abs(q.x)<uWB.z-q.z?-sign(q.x)*uWU:-uWN,T=normalize(cross(vec3(0.,1.,0.),N)),V=E/D;
       float ca=max(abs(dot(V,N)),.06),px=D*uPx/uWB.w/sqrt(ca);vec3 n;vec4 s=surf(p/uWB.w,px,uL,n);vec3 c=coat(s,p,b,D-uOd,1.);
       vec3 v=vec3(dot(V,T),V.y,dot(V,N)),R=reflect(-v,n);float F=.04+.5*pow(1.-max(dot(n,v),0.),4.),l=max(dot(R,uL),0.),wet=1.-s.b*.8,gl=uGloss*wet;
       c+=uLc*gl*(.5*pow(l,mix(14.,90.,uGloss))+.05*pow(l,5.)+F*(.16+.5*smoothstep(.1,.9,R.y)))*mix(1.,.16+1.5*exp(-dot(p/uU-vec2(0.,1.2),p/uU-vec2(0.,1.2))*.13),uSpot); // a wide lamp seen in the glaze, each tile leaning its own way
       if(uDance>0.){float r;vec4 w=waterAt(vec2(p.x*2.6,p.y*3.4+p.x*.4)+uWB.y,vec2(1.,0.),vec2(px*uWB.w),r);float k=pow(clamp(1.-abs(w.w-.1)*.8,0.,1.),4.)*(.55+.45*smoothstep(-.6,.9,w.x*3.+w.y*2.));c+=uLc*(c*1.5+.01)*k*uDance*exp(-max(q.y,0.)/uU*.9);}
       c*=exp(-max(q.y/uU-5.,0.)*.14);gl_FragColor=vec4(max(c,vec3(0.)),2.);}` }));
    this.m.frustumCulled = false; this.m.renderOrder = 8.9e3; this.m.visible = false;
  }
  get on() { const w = this.eng.st?.world; return !!(this.w.wet && w?.wall && TILES[w.wall]); }
  sync(w) {
    const on = this.m.visible = this.on, U = this.U; wallU.uRoom.value = on ? 1 : 0; if (!on) return; const e = this.eng, u = this.w.unit, an = e.st.anim, half = Math.hypot(e.size.x, e.size.z) / 2, turn = { spin: 1, lift: 1, keys: 0, still: 0, dive: 0, swing: Math.sin(Math.min(90, an.amp) * D), float: Math.sin(Math.min(90, an.amp * .25) * D) }[an.type] ?? 1, reach = Math.max(e.size.z / 2, half * turn), a = w.wallAz * D;
    U.uU.value = u; U.uWO.value.set(e.center.x, this.w.y, e.center.z); U.uWN.value.set(Math.sin(a), 0, Math.cos(a)); U.uWU.value.set(Math.cos(a), 0, -Math.sin(a)); const back = reach + w.wallD * u, wide = Math.max(e.size.x / 2 + .4 * u, w.wallW * u), front = Math.max(9 * u, half + 5 * u); U.uWB.value.set(wide, back, front, w.wallTile * .5 * u);
    this.m.position.copy(U.uWO.value).addScaledVector(U.uWN.value, (front - back) / 2); this.m.position.y = this.w.y + 18 * u; this.m.rotation.y = a; this.m.scale.set(wide * 2, 40 * u, front + back); this.m.updateMatrixWorld(true);
    for (const [k, c] of [['uTc', 'wallC'], ['uTc2', 'wallC2'], ['uTc3', 'wallC3'], ['uGc', 'groutC'], ['uSc', 'stainC']]) U[k].value.set(w[c]); U.uLc.value.set(w.wallL).multiplyScalar(w.wallLit * 1.25); U.uHz.value.set(w.hor); U.uWk.value.set(w.wallMix, w.wallAge, w.wallHaze * .09 / u, w.wallTone); U.uSpot.value = w.wallSpot; U.uGloss.value = w.wallGloss; U.uDance.value = w.dance;
    const B = this.B; B.uKind.value = KEYS.indexOf(w.wall); B.uGrout.value = .004 + .05 * w.wallGrout; B.uPillow.value = w.wallPillow; B.uPit.value = w.wallPit; B.uCrack.value = w.wallCrack; B.uTone.value = w.wallTone; B.uRelief.value = w.wallRelief; U.uPer.value.set(...perOf(w.wall)); B.uPi.value.set(...perOf(w.wall).map(Math.round)); const l = w.wallLight * D; U.uL.value.set(Math.sin(l) * .72, .5, Math.cos(l) * .72 + .1).normalize();
    this.back = back; this.oKey = ''; const key = [w.wall, w.wallGrout, w.wallPillow, w.wallPit, w.wallCrack, w.wallTone, w.wallRelief, w.wallLight].join(); if (key !== this.bKey) { this.bKey = key; this.bake(); }
    this.cube(w);
  }
  /** One repeat of the bond as a picture, for the water. */
  bake() {
    this.map ||= new THREE.WebGLRenderTarget(BAKE, BAKE, { depthBuffer: false, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter, wrapS: THREE.RepeatWrapping, wrapT: THREE.RepeatWrapping, anisotropy: 4 });
    this.bm ||= new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: `varying vec2 vUv;uniform vec3 uL;${BASE}${BOND}void main(){vec3 n;vec4 s=surf(vUv*uPer,uPer.x/${BAKE}.,uL,n);gl_FragColor=vec4(s.r*.5,s.gba);}`, uniforms: { ...this.B, uL: this.U.uL }, depthTest: false, depthWrite: false, blending: THREE.NoBlending }); fsq(this.eng.r, this.bm, this.map); this.eng.r.setRenderTarget(null); wallU.uBake.value = this.map.texture;
  }
  /** The room as the letters mirror it. */
  cube(w) {
    const e = this.eng, r = e.r, key = JSON.stringify([w, e.size, e.center, this.w.y, e.st.anim.type]); if (key === this.cKey) return; this.cKey = key; this.ct ||= new THREE.WebGLCubeRenderTarget(512, { type: THREE.HalfFloatType, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); this.cc ||= new THREE.CubeCamera(.05, 400, this.ct); const sc = this.cs ||= new THREE.Scene(), up = this.m.parent, U = this.U, k = U.uOk.value, d = U.uDance.value; sc.add(this.m); this.cc.position.set(e.center.x, this.w.y + Math.max(.35 * this.w.unit, e.size.y * .42), e.center.z); this.cc.updateMatrixWorld(true); U.uPx.value = 1 / 256; U.uOk.value = 0; U.uDance.value = 0; U.uOd.value = 0; const ac = r.autoClear; r.setClearColor(0, 0); r.autoClear = true; this.cc.update(r, sc); r.autoClear = ac; r.setRenderTarget(null); U.uOk.value = k; U.uDance.value = d; up.add(this.m); this.turn = (this.turn || 0) + 1;
  }
  /** Shade and light the letters throw on the wall, looked at from the wall. */
  shade() {
    const e = this.eng, r = e.r, U = this.U, w = e.st.world, key = this.w.stamp + ':' + e.pose; if (key === this.oKey) return; this.oKey = key; const u = this.w.unit, N = U.uWN.value, h = Math.hypot(e.size.x, e.size.z) / 2, H = Math.max(h, e.size.y / 2) + Math.min(2.2 * u, .35 * u + this.back * .4), cy = e.center.y; w.wallShade > 0 && this.w.field.glow(true);
    if (!this.oc) { const t = (o = {}) => new THREE.WebGLRenderTarget(OC, OC, { type: THREE.HalfFloatType, depthBuffer: false, ...o }); this.oc = [t({ depthBuffer: true, generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }), t()]; this.cam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); this.om = new THREE.ShaderMaterial({ vertexShader: VS, uniforms: { t: { value: null }, g: { value: null }, R: { value: .1 }, K: { value: 1 } }, fragmentShader: 'varying vec2 vUv;uniform sampler2D t,g;uniform float R,K;void main(){vec4 s=vec4(0.);float W=0.,wd=0.;vec3 far=texture2D(g,vec2(.5)).rgb;for(int i=0;i<64;i++){float f=(float(i)+.5)/64.,a=float(i)*2.39996,q=sqrt(f);vec2 d=q*vec2(cos(a),sin(a));float k=exp(-q*q*2.2);vec4 c=textureLod(t,vUv+d*R,log2(max(1.,R*42.)));s+=min(c,vec4(5.))*k;W+=k;wd+=clamp(textureLod(t,vUv+d*min(R*2.,.45),3.).a,0.,1.)*k;}s/=W;wd/=W;gl_FragColor=vec4((s.rgb*.5+min(far,vec3(3.))*wd*.35)*K,clamp(s.a,0.,1.));}', depthTest: false, depthWrite: false, blending: THREE.NoBlending }); }
    const c = this.cam, L = U.uL.value, gap = Math.max(.05 * u, this.back - (e.size.z / 2)); c.left = -H; c.right = H; c.top = H; c.bottom = -H; c.near = 0; c.far = this.back * 2 + 2 * u; c.position.set(e.center.x, cy, e.center.z).addScaledVector(N, -this.back); c.up.set(0, 1, 0); c.lookAt(e.center.x, cy, e.center.z); c.updateProjectionMatrix(); c.updateMatrixWorld(true);
    const v = this.w.g.visible, sh = r.shadowMap.autoUpdate, k = e.catch?.visible; this.w.g.visible = false; if (e.catch) e.catch.visible = false; r.setRenderTarget(this.oc[0]); r.setClearColor(0, 0); r.clear(); r.render(e.scene, c); if (e.catch) e.catch.visible = k; r.shadowMap.autoUpdate = false; const fall = 1 / (1 + (gap / u) ** 2 * .35); this.om.uniforms.t.value = this.oc[0].texture; this.om.uniforms.g.value = this.w.field.U.uGl.value; this.om.uniforms.R.value = Math.min(.4, (.03 * u + gap * .24) / (2 * H)); this.om.uniforms.K.value = w.wallShade * fall; fsq(r, this.om, this.oc[1]); r.setRenderTarget(null); r.shadowMap.autoUpdate = sh; this.w.g.visible = v;
    U.uOcc.value = this.oc[1].texture; U.uOb.value.set(0, cy - this.w.y, H, 0); U.uOs.value.set(L.x / L.z * gap * .55, L.y / L.z * gap * .55); U.uOk.value = Math.min(.94, w.wallShade * 1.15 * (.4 + .6 * fall));
  }
  before(h, half, alpha) { if (!this.on) return; this.m.visible = !alpha; this.shade(); this.U.uPx.value = 2 * half / h; this.U.uOd.value = Math.max(0, this.eng.dist - this.eng.size.z); }
}
