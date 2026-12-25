// HDR pipeline with a real alpha channel: scene -> depth of field -> bloom -> grade.
import * as THREE from 'three';
import { fsq, VS } from './env.js';
import { nearU } from './material.js';

const mk = (u, f) => new THREE.ShaderMaterial({ vertexShader: VS, fragmentShader: 'varying vec2 vUv;' + f, uniforms: Object.fromEntries(Object.entries(u).map(([k, v]) => [k, { value: v }])), depthTest: false, depthWrite: false, blending: THREE.NoBlending });
const hf = (w, h, o = {}) => new THREE.WebGLRenderTarget(w, h, { type: THREE.HalfFloatType, depthBuffer: false, ...o });

export class Post {
  constructor(r) {
    this.r = r; this.w = 0;
    this.dof = mk({ t: null, d: null, px: new THREE.Vector2(), near: .1, far: 100, focus: 8, amt: 0, range: 1, maxR: 10 }, `uniform sampler2D t,d;uniform vec2 px;uniform float near,far,focus,amt,range,maxR;
      float lin(vec2 u){float z=texture2D(d,u).r;return near*far/(far-z*(far-near));}
      float coc(float z){return clamp((abs(z-focus)-range*.12)/range,0.,1.)*maxR*amt;}
      float cocA(float z,float a){return z>far*.97&&a>.01?0.:coc(z);}
      void main(){vec4 c=texture2D(t,vUv);float cz=lin(vUv),cs=coc(cz);float tot=1.,r=.8;if(maxR*amt>.6)for(float a=0.;r<maxR*amt;a+=2.39996){vec2 u=vUv+vec2(cos(a),sin(a))*px*r;vec4 s=texture2D(t,u);float z=lin(u),sz=cocA(z,s.a);if(z>cz)sz=clamp(sz,0.,cs*2.);float m=smoothstep(r-.6,r+.6,sz);c+=mix(c/tot,min(s,vec4(24.)),m);tot+=1.;r+=max(.42,maxR*amt/52.)/ (r*.12+.6)*1.6;if(tot>160.)break;}
      gl_FragColor=c/tot;}`);
    this.down = mk({ t: null, px: new THREE.Vector2(), th: 0, first: 0 }, `uniform sampler2D t;uniform vec2 px;uniform float th,first;
      vec3 s(vec2 o){vec3 c=min(texture2D(t,vUv+o*px).rgb,vec3(40.));if(first>.5){float l=max(c.r,max(c.g,c.b));c*=max(0.,l-th)/max(l,1e-4);c/=1.+l*.06;}return c;}
      void main(){vec3 c=s(vec2(0))*4.+s(vec2(-1,-1))+s(vec2(1,-1))+s(vec2(-1,1))+s(vec2(1,1))+(s(vec2(-2,0))+s(vec2(2,0))+s(vec2(0,2))+s(vec2(0,-2)))*.5;gl_FragColor=vec4(c/10.,1.);}`);
    this.up = mk({ t: null, b: null, px: new THREE.Vector2(), k: 1 }, `uniform sampler2D t,b;uniform vec2 px;uniform float k;void main(){vec3 c=texture2D(t,vUv).rgb*4.;for(int i=-1;i<=1;i++)for(int j=-1;j<=1;j++){if(i==0&&j==0)continue;c+=texture2D(t,vUv+vec2(i,j)*px).rgb*(i==0||j==0?2.:1.);}gl_FragColor=vec4(texture2D(b,vUv).rgb+c/16.*k,1.);}`);
    this.out = mk({ t: null, b: null, bloom: 0, tint: new THREE.Color(), exposure: 1, tone: 1, contrast: 1, sat: 1, vig: 0, grain: 0, ca: 0, seed: 0, frame: new THREE.Vector4(0, 0, 1, 1), asp: 1, bg: 0, bg1: new THREE.Color(), bg2: new THREE.Color(), bgA: 0, bgImg: null, bgAsp: 1, straight: 0, flip: 0, res: new THREE.Vector2(1, 1), mask: 0 }, `
      uniform sampler2D t,b,bgImg;uniform float bloom,exposure,contrast,sat,vig,grain,ca,seed,asp,bgA,bgAsp,straight,flip,mask;uniform int tone,bg;uniform vec3 tint,bg1,bg2;uniform vec4 frame;uniform vec2 res;
      float hh(vec2 p){vec3 q=fract(vec3(p.xyx)*.1031);q+=dot(q,q.yzx+33.33);return fract((q.x+q.y)*q.z);}
      vec3 aces(vec3 x){x*=.72;return clamp((x*(2.51*x+.03))/(x*(2.43*x+.59)+.14),0.,1.);}
      vec3 neutral(vec3 c){float s=.8-.04,x=min(c.r,min(c.g,c.b)),o=x<.08?x-6.25*x*x:.04;c-=o;float p=max(c.r,max(c.g,c.b));if(p<s)return c;float d=1.-s,n=1.-d*d/(p+d-s);c*=n/p;float g=1.-1./(.15*(p-n)+1.);return mix(c,vec3(n),g);}
      vec3 enc(vec3 c){c=clamp(c,0.,1.);return mix(c*12.92,1.055*pow(max(c,vec3(1e-5)),vec3(1./2.4))-.055,step(.0031308,c));}
      vec3 dec(vec3 c){return pow(c,vec3(2.2));}
      void main(){vec2 u=vUv;if(flip>.5)u.y=1.-u.y;vec2 f=(u-frame.xy)/frame.zw;vec2 c=f-.5;vec4 s=texture2D(t,u);
       if(ca>0.){vec2 o=c*dot(c,c)*ca*.05*frame.zw;s.r=texture2D(t,u+o).r;s.b=texture2D(t,u-o).b;s.a=max(s.a,max(texture2D(t,u+o).a,texture2D(t,u-o).a));}
       vec3 h=(s.rgb+texture2D(b,u).rgb*tint*bloom)*exposure;
       if(tone==1)h=neutral(h);else if(tone==2)h=aces(h);
       h=max(h,vec3(0.));float sa=clamp(s.a,0.,1.);
       h=pow(h/.4+1e-5,vec3(contrast))*.4;float l=dot(h,vec3(.2126,.7152,.0722));h=max(mix(vec3(l),h,sat),vec3(0.));
       float a=1.;vec3 col;
       if(bg==0){a=clamp(max(sa,max(h.r,max(h.g,h.b))),0.,1.);col=a>0.?enc(h/a):vec3(0.);}
       else{vec3 g=bg1;if(bg==2){float k=dot(c*vec2(asp,1.),vec2(sin(bgA),-cos(bgA)))/(abs(sin(bgA))*asp+abs(cos(bgA)))+.5;g=mix(bg1,bg2,smoothstep(0.,1.,k));}
        else if(bg==3)g=mix(bg1,bg2,smoothstep(0.,.75,length(c*vec2(asp,1.))/max(asp,1.)*1.1));
        else if(bg==5){vec2 q=c*vec2(asp,1.)*3.;float n=0.,w=.5;vec2 r=q;for(int i=0;i<5;i++){n+=w*(hh(floor(r))*(1.-fract(r).x)*(1.-fract(r).y)+hh(floor(r)+vec2(1,0))*fract(r).x*(1.-fract(r).y)+hh(floor(r)+vec2(0,1))*(1.-fract(r).x)*fract(r).y+hh(floor(r)+1.)*fract(r).x*fract(r).y);r=r*2.03+vec2(7.1,3.3);w*=.5;}float sp=step(.985,hh(floor(gl_FragCoord.xy*.5)+17.))*.35,sc=smoothstep(.93,1.,hh(vec2(floor(q.y*40.+q.x*3.),9.)))*.25*hh(floor(q*6.));float m=clamp(smoothstep(.35,.8,n)*.85+sp+sc-smoothstep(.55,1.2,length(c*vec2(asp,1.)))*.35,0.,1.);g=mix(bg1,bg2,m);}
        else if(bg==4){vec2 q=c;if(bgAsp>asp)q.x*=asp/bgAsp;else q.y*=bgAsp/asp;g=dec(texture2D(bgImg,q+.5).rgb);}
        col=enc(h+g*(1.-sa));}
       float v=1.-vig*smoothstep(.25,.85,length(c));col*=bg==0?1.:v;
       col+=(hh(gl_FragCoord.xy+seed*61.)-.5)*grain*.22*(1.-.35*dot(col,vec3(.33)))*smoothstep(0.,.12,dot(col,vec3(.33)))*(bg==0?a:1.);col=clamp(col,0.,1.);
       if(mask>.5&&(f.x<0.||f.x>1.||f.y<0.||f.y>1.))col*=.5;
       if(mask>.5){vec2 p=frame.zw*res,m=min(abs(f),abs(f-1.))*p;bool inn=f.x>-.01&&f.x<1.01&&f.y>-.01&&f.y<1.01;if(inn&&((m.x<1.&&f.y>=0.&&f.y<=1.)||(m.y<1.&&f.x>=0.&&f.x<=1.))){col=mix(col,vec3(.5),.45);a=max(a,.5);}}
       gl_FragColor=vec4(straight>.5?col:col*a,a);}`);
  }
  size(w, h) {
    if (this.w === w && this.h === h) return; this.free(); this.w = w; this.h = h;
    this.scene = hf(w, h, { samples: 4, depthBuffer: true, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType) });
    this.blur = hf(w, h); this.mips = []; let a = w, b = h; while (Math.min(a, b) > 12 && this.mips.length < 8) { a = Math.max(1, a >> 1); b = Math.max(1, b >> 1); this.mips.push([hf(a, b), hf(a, b)]); }
  }
  freeNear() { this.near?.depthTexture.dispose(); this.near?.dispose(); this.near = null; }
  free() { this.scene?.depthTexture.dispose(); this.scene?.dispose(); this.blur?.dispose(); this.mips?.flat().forEach(t => t.dispose()); }
  /** frame = export frame rect in uv; fh = its height in pixels */
  render(target, scene, cam, S, o) {
    const r = this.r, { fx, bg } = S, set = (m, v) => { for (const k in v) m.uniforms[k].value = v[k]; }, fh = o.frame[3] * this.h;
    if (o.near > 0 && !o.src) { // the same view once more, smaller, for surfaces to look up what is beside them
      const k = o.nearScale, w = Math.max(8, Math.round(this.w * k)), h = Math.max(8, Math.round(this.h * k)); if (this.near?.width !== w || this.near.height !== h) { this.freeNear(); this.near = hf(w, h, { depthBuffer: true, depthTexture: new THREE.DepthTexture(w, h, THREE.UnsignedIntType), generateMipmaps: true, minFilter: THREE.LinearMipmapLinearFilter }); }
      const u = nearU, wt = this.white ||= (() => { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; return t; })(); u.uNearK.value.x = 0; u.uNear.value = u.uNearD.value = wt;
      r.setRenderTarget(this.near); r.setClearColor(0, 0); r.clear(); r.render(scene, cam); r.shadowMap.autoUpdate = false;
      u.uNear.value = this.near.texture; u.uNearD.value = this.near.depthTexture; u.uNearK.value.set(o.near, o.reach, cam.near, cam.far); u.uNearP.value.copy(cam.projectionMatrix); u.uNearS.value.set(w, h);
    }
    r.setRenderTarget(this.scene); r.setClearColor(0, 0); r.clear(); r.render(scene, cam); r.shadowMap.autoUpdate = true; nearU.uNearK.value.x = 0;
    let src = o.src || this.scene.texture;
    if (fx.dof > 0) { set(this.dof, { t: src, d: this.scene.depthTexture, near: cam.near, far: cam.far, focus: o.focus, amt: fx.dof, range: fx.dofRange, maxR: fh * .028 }); this.dof.uniforms.px.value.set(1 / this.w, 1 / this.h); fsq(r, this.dof, this.blur); src = this.blur.texture; }
    const on = fx.bloom > 0;
    if (on) {
      let t = src, w = this.w, h = this.h;
      this.mips.forEach(([d], i) => { set(this.down, { t, th: fx.bloomTh, first: i ? 0 : 1 }); this.down.uniforms.px.value.set(1 / w, 1 / h); fsq(r, this.down, d); t = d.texture; w = d.width; h = d.height; });
      const n = this.mips.length; for (let i = n - 2; i >= 0; i--) { const [d, u] = this.mips[i]; set(this.up, { t, b: d.texture, k: .35 + fx.bloomR * .85 }); this.up.uniforms.px.value.set(1 / this.mips[i + 1][0].width, 1 / this.mips[i + 1][0].height); fsq(r, this.up, u); t = u.texture; }
      this.out.uniforms.b.value = t;
    } else this.out.uniforms.b.value = this.black ||= (() => { const t = new THREE.DataTexture(new Uint8Array(4), 1, 1); t.needsUpdate = true; return t; })();
    const kind = { none: 0, solid: 1, linear: 2, radial: 3, grunge: 5, image: o.bgImg ? 4 : 1 }[o.alpha ? 'none' : bg.kind];
    set(this.out, { t: src, bloom: on ? fx.bloom * .32 : 0, exposure: fx.exposure, tone: +fx.tone, contrast: fx.contrast, sat: fx.sat, vig: fx.vignette, grain: fx.grain, ca: fx.ca, seed: o.seed || 0, asp: o.aspect, bg: kind, bgA: bg.angle * Math.PI / 180, bgImg: o.bgImg || null, bgAsp: o.bgAsp || 1, straight: o.straight ? 1 : 0, flip: o.flip ? 1 : 0, mask: o.mask ? 1 : 0 });
    this.out.uniforms.tint.value.set(fx.bloomTint); this.out.uniforms.bg1.value.set(bg.c1); this.out.uniforms.bg2.value.set(bg.c2); this.out.uniforms.frame.value.set(...o.frame); this.out.uniforms.res.value.set(this.w, this.h);
    fsq(r, this.out, target);
  }
}
