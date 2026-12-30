// Rain water lying on a surface: beads that gather, and drops that run down and wipe a path through them. Used by the letters, the stones and the leaves.
import * as THREE from 'three';
/** uRnA: how wet, beads per unit, how many beads, how much runs down; uRnB: place in the clip, bead lives per clip, runs per clip, scale of the runs. */
export const rainU = { uRnA: { value: new THREE.Vector4() }, uRnB: { value: new THREE.Vector4(0, 1, 1, 1) } };
export const SKIN = /* glsl */`
uniform vec4 uRnA,uRnB;
vec4 rnH(vec3 p,float c){vec4 q=fract(vec4(p.xyz,p.x+c*1.37)*vec4(.1031,.1030,.0973,.1099)+c*.0713);q+=dot(q,q.wzxy+33.33);return fract((q.xxyz+q.yzzw)*q.zywx);}
/* A bead is a small ball sunk into the surface: where the two meet is always a round spot, whichever way the surface faces. */
void rnBeads(vec3 P,vec3 N,float px,float f,float cyc,float dens,float keep,inout vec3 g,inout float m,inout float rim){
 vec3 q=P*f,b=floor(q-.5);px*=f;float see=1.-smoothstep(.12,.42,px);if(see<=0.||dens<=0.)return;
 for(int i=0;i<8;i++){vec3 id=b+vec3(float(i&1),float((i>>1)&1),float(i>>2));if(abs(dot(q-id-.5,N))>.8)continue;vec4 s=rnH(id,3.);float t=uRnB.x*cyc+s.w,c=mod(floor(t),cyc);t=fract(t);vec4 r=rnH(id+19.,c+1.);if(r.w>dens)continue;
  vec3 d=q-id-.5-(vec3(r.x,s.y,r.z)-.5)*.62;if(dot(d,d)>.42)continue;float R=mix(.1,.44,s.x*s.x*(.4+.6*s.z))*smoothstep(0.,.03,t)*(.82+.18*t)*(1.-smoothstep(.94,1.,t));if(dot(d,d)>R*R*2.6)continue;d+=.3*R*(vec3(vn(q*2.1/max(R*2.4,.3)+s.xyz*37.),vn(q*2.1/max(R*2.4,.3)+s.yzx*53.+9.),.5)-.5)*2.;float h=dot(d,N),R2=R*R-h*h;if(R2<=1e-4)continue;R=sqrt(R2);d-=h*N;
  d.y+=R*.16*(1.-abs(N.y));float e=length(d)/R,a=max(px/R,.02);if(e>1.+a)continue;float k=(1.-smoothstep(1.-a,1.+a,e))*keep*see;e=min(e,1.);g=mix(g,d/max(length(d),1e-5)*e*e/sqrt(1.42-e*e)*.85,k);m=max(m,k);rim=mix(rim,smoothstep(.55,1.,e)*(.55-.45*d.y/R),k);}
}
/* returns a slope to lean the normal by; m: under water, w: how freshly a drop ran past, rim: dark edge of a bead */
vec3 rnSkin(vec3 P,vec3 N,float px,float many,out float m,out float w,out float rim){
 vec3 g=vec3(0.);m=0.;w=0.;rim=0.;float up=smoothstep(-.75,-.15,N.y),steep=1.-smoothstep(.55,.9,abs(N.y)),f=uRnB.w;
 if(uRnA.w>0.&&steep>0.&&many>0.){vec3 q=P*f;vec2 b=floor(q.xz-.5);float pf=px*f,see=1.-smoothstep(.1,.35,pf);
  for(int i=0;i<4;i++){vec2 id=b+vec2(float(i&1),float(i>>1));vec4 s=rnH(vec3(id,5.),7.);if(s.x>uRnA.w)continue;
   float T=uRnB.x*uRnB.z,t=T+.055*sin(6.2832*(2.*T+s.y))+.035*sin(6.2832*(3.*T+s.z)),L=.19,yy=q.y*L+t+s.w,c=mod(floor(yy),max(uRnB.z,1.));yy=fract(yy);vec4 r=rnH(vec3(id,9.),c+2.);if(r.w>.72)continue;
   vec2 o=id+.5+(vec2(s.y,s.z)-.5)*.5;o.x+=.17*sin(q.y*1.7+s.x*40.)+.07*sin(q.y*4.3+s.y*30.);float R=mix(.09,.18,r.x),y=(yy-.16)/L; // above the head runs the trail it left
   vec3 d=vec3(q.x-o.x,y>0.?0.:y*.92,q.z-o.y);float len=2.3+1.6*r.y,k=clamp(y/len,0.,1.);float W=y>0.?R*(1.-.62*sqrt(k)):R;if(y>0.&&y<R*2.6)d.y=y*.38;if(k>=1.)continue;
   float h=dot(d,N),R2=W*W-h*h*.09;if(R2<=1e-4)continue;W=sqrt(R2);d-=h*N;float e=length(d)/W,a=max(pf/W,.03);if(e>1.+a)continue;float z=(1.-smoothstep(1.-a,1.+a,e))*steep*see,head=1.-smoothstep(R*1.6,R*3.4,y);
   e=min(e,1.);vec3 n=d/max(length(d),1e-5)*e/sqrt(1.1-e*e)*mix(.3*(1.-k),.75,head);w=max(w,z*(1.-k)*(1.-head*.5));g=mix(g,n,z*mix(.75*(1.-k),1.,head));m=max(m,z*mix(.5*(1.-k),1.,head));rim=mix(rim,smoothstep(.55,1.,e)*(.5-.4*d.y/W)*head,z);}
 }
 float keep=(1.-smoothstep(.05,.5,w))*up;
 if(keep>0.&&many>0.&&m<.9){vec3 g1=vec3(0.);float m1=0.,r1=0.;rnBeads(P,N,px,uRnA.y*2.3,uRnB.y*2.,uRnA.z*.7*many,keep,g1,m1,r1);rnBeads(P+7.3,N,px,uRnA.y,uRnB.y,uRnA.z*.45*many,keep,g1,m1,r1);g=mix(g1,g,m/max(m+m1,1e-4));rim=max(rim,r1);m=max(m,m1);}
 return g;}
`;
/** Laid over the finished surface of a letter. */
export const SKIN_USE = /* glsl */`
float rnM=0.;if(uRnA.x>0.){float w,rim,poor=smoothstep(.42,.8,roughnessFactor)*(1.-metalnessFactor),px=length(fwidth(vP));vec3 s=rnSkin(vP,oN,px,1.-.93*poor,rnM,w,rim);float wet=min(1.,uRnA.x*1.4)*smoothstep(-.7,.1,oN.y);
 if(dot(s,s)>0.){s-=dot(s,oN)*oN;normal=normalize(normal+nS*normalMatrix*s*faceDirection);}
 diffuseColor.rgb*=1.-poor*wet*.5;diffuseColor.rgb*=mix(1.,1.-.5*rim+.16*(1.-rim),rnM);roughnessFactor=mix(mix(roughnessFactor,roughnessFactor*mix(.62,.34,poor),wet),.03,rnM);}
`;
