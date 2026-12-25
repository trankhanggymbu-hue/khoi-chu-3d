// Procedural studio environments: softboxes painted into an equirect map, then prefiltered for reflections.
import * as THREE from 'three';
import { NOISE } from './material.js';

// each box: [azimuth, elevation, width, height, softness, intensity, colour]  (degrees)
export const ENVS = {
  // photographed all around in high dynamic range (Poly Haven, CC0); boxes stand in while the picture loads
  softbox: { name: 'Phòng chụp thật: softbox', photo: 'scan/env-softbox.jpg', turn: 0, top: '#2a2b2d', mid: '#1c1d1f', bot: '#d9d9d9', boxes: [[-50, 30, 34, 34, .2, 9, '#ffffff'], [60, 28, 34, 34, .2, 9, '#ffffff'], [180, 10, 120, 50, .4, 2, '#ffffff']] },
  window: { name: 'Phòng chụp thật: cửa sổ', photo: 'scan/env-warm.jpg', turn: .07, top: '#5b5f66', mid: '#8b8780', bot: '#d9d6d2', boxes: [[-30, 14, 60, 34, .2, 6, '#ffffff']] },
  studio: { name: 'Studio softbox', top: '#5b5f66', mid: '#2a2c30', bot: '#0d0e10', boxes: [[-50, 30, 50, 34, .25, 7, '#ffffff'], [60, 15, 26, 60, .2, 5, '#ffffff'], [180, 40, 90, 30, .4, 3, '#dfe8ff'], [0, 82, 80, 20, .5, 5, '#ffffff'], [10, -45, 60, 10, .5, 1.2, '#ffffff']] },
  chrome: { name: 'Chrome tương phản', top: '#7d8086', mid: '#050506', bot: '#1a1613', bands: 1, boxes: [[-38, 26, 34, 14, .1, 10, '#ffffff'], [-10, 58, 120, 10, .15, 7, '#f3f6ff'], [55, 5, 9, 70, .15, 8, '#fff7ee'], [120, 20, 40, 30, .3, 4, '#cfdcff'], [-120, 0, 16, 80, .2, 5, '#ffffff'], [20, -38, 90, 8, .3, 3, '#ffe2c4']] },
  pearl: { name: 'Bàn chụp trang sức', top: '#d9dcdf', mid: '#8d9095', bot: '#060607', boxes: [[-8, 12, 40, 34, .9, 1.1, '#ffffff'], [-50, 38, 44, 26, .3, 9, '#ffffff'], [62, 5, 12, 80, .25, 6, '#ffffff'], [-88, -5, 22, 90, .3, -0.92, '#ffffff'], [105, 0, 30, 90, .3, -0.9, '#ffffff'], [0, 60, 120, 9, .3, -0.85, '#ffffff']] },
  jewel: { name: 'Đèn soi kim cương', top: '#2a2b30', mid: '#101115', bot: '#060607', spots: 1, boxes: [[-52, 34, 30, 22, .25, 9, '#ffffff'], [48, 28, 14, 46, .2, 8, '#f4f6ff'], [0, 76, 90, 12, .4, 6, '#ffffff'], [-105, 5, 18, 80, .2, 6, '#fff2f6'], [110, -5, 14, 80, .2, 6, '#eaf0ff'], [10, -48, 60, 8, .3, 4, '#ffffff']] },
  dark: { name: 'Tối điện ảnh', top: '#0c0d0f', mid: '#050505', bot: '#020202', boxes: [[-70, 40, 40, 12, .3, 9, '#ffffff'], [75, 25, 8, 70, .3, 6, '#dfeaff'], [0, 75, 60, 10, .5, 4, '#ffffff']] },
  white: { name: 'Phòng trắng', top: '#ffffff', mid: '#e9ebee', bot: '#c9ccd1', boxes: [[-45, 45, 60, 40, .4, 2.4, '#ffffff'], [90, 0, 14, 90, .3, -0.8, '#ffffff'], [-90, 0, 10, 90, .3, -0.8, '#ffffff'], [0, -70, 90, 14, .4, -0.6, '#ffffff'], [35, 78, 50, 7, .4, -0.7, '#ffffff']] },
  sunset: { name: 'Hoàng hôn', top: '#3b5a9a', mid: '#ff9a5c', bot: '#3a1d1a', boxes: [[35, 8, 14, 14, .5, 22, '#ffd9a0'], [-60, 45, 60, 20, .6, 2, '#9fc0ff'], [0, 2, 180, 5, .8, 2, '#ff7a3c']] },
  sky: { name: 'Trời nắng', top: '#4f8fe0', mid: '#dbeaf7', bot: '#8d9a7c', boxes: [[-35, 50, 12, 12, .5, 30, '#fff3d6'], [90, 30, 60, 18, .9, 1.4, '#ffffff'], [-120, 25, 70, 16, .9, 1.4, '#ffffff']] },
  neon: { name: 'Neon hai màu', top: '#0d0716', mid: '#07040c', bot: '#040208', boxes: [[-65, 10, 26, 70, .3, 9, '#ff2d78'], [65, 10, 26, 70, .3, 9, '#2d8bff'], [0, 70, 60, 12, .4, 4, '#ffffff'], [180, 0, 50, 50, .5, 2, '#8b3dff']] },
  retro: { name: 'Chân trời thập niên 80', top: '#1c4fb8', mid: '#eaf4ff', bot: '#0b1a3a', horizon: 1, boxes: [[-60, 35, 30, 10, .6, 5, '#ffffff'], [70, -20, 20, 40, .5, 3, '#5fa0ff'], [-110, 0, 30, 60, .6, 4, '#ffffff'], [120, 10, 24, 50, .6, 3, '#8fc0ff']] },
  prism: { name: 'Lăng kính', top: '#1a1c20', mid: '#030303', bot: '#0a0a0c', boxes: [[-65, 20, 10, 110, .15, 11, '#ffffff'], [55, 0, 7, 120, .15, 10, '#ffffff'], [0, 68, 140, 9, .2, 9, '#ffffff'], [0, -62, 140, 7, .2, 7, '#ffffff'], [150, 10, 14, 90, .2, 8, '#ffffff'], [-150, -10, 12, 90, .2, 8, '#ffffff']] },
  holo: { name: 'Cầu vồng', top: '#ff9ae0', mid: '#8fd3ff', bot: '#b79bff', boxes: [[-60, 30, 30, 50, .5, 3, '#fff6a8'], [40, 20, 24, 60, .5, 3, '#8affd9'], [110, -10, 40, 40, .6, 2, '#ff8ac2'], [0, 75, 60, 14, .4, 5, '#ffffff'], [0, -30, 60, 10, .5, -0.6, '#ffffff']] },
};
const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2)), qs = new THREE.Scene(), qc = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1); quad.frustumCulled = false; qs.add(quad);
export function fsq(r, mat, target) { quad.material = mat; r.setRenderTarget(target); r.render(qs, qc); }
export const VS = 'varying vec2 vUv;void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}';

export class Env {
  constructor(r, onload) {
    this.pics = {}; this.jobs = {}; this.done = onload; this.r = r; this.pm = new THREE.PMREMGenerator(r); this.key = '';
    this.src = new THREE.WebGLRenderTarget(2048, 1024, { type: THREE.HalfFloatType, depthBuffer: false }); this.src.texture.mapping = THREE.EquirectangularReflectionMapping;
    this.mat = new THREE.ShaderMaterial({
      vertexShader: VS, depthTest: false, depthWrite: false,
      uniforms: { top: { value: new THREE.Color() }, mid: { value: new THREE.Color() }, bot: { value: new THREE.Color() }, tint: { value: new THREE.Color() }, bands: { value: 0 }, spots: { value: 0 }, hor: { value: 0 }, contrast: { value: 1 }, n: { value: 0 }, A: { value: [...Array(6)].map(() => new THREE.Vector4()) }, B: { value: [...Array(6)].map(() => new THREE.Vector4()) }, S: { value: new Float32Array(6) }, img: { value: null }, useImg: { value: 0 }, turn: { value: 0 } },
      fragmentShader: `varying vec2 vUv;uniform vec3 top,mid,bot,tint;uniform float spots,bands,contrast,useImg,hor,turn;uniform int n;uniform vec4 A[6],B[6];uniform float S[6];uniform sampler2D img;${NOISE}
      vec3 dir(float az,float el){return vec3(cos(el)*cos(az),sin(el),cos(el)*sin(az));}
      void main(){float az=(vUv.x-.5)*6.28318,el=(vUv.y-.5)*3.14159;vec3 d=dir(az,el),c;
       if(useImg>1.5){vec2 q=vec2(fract(vUv.x+turn),vUv.y*.5),t=.75/vec2(textureSize(img,0));q.y=clamp(q.y,t.y,.5-t.y);vec3 a=texture2D(img,q+vec2(0.,.5)).rgb,b=texture2D(img,q).rgb;c=pow(a,vec3(2.2))+b*b*b*59.;}
       else if(useImg>.5){c=pow(texture2D(img,vUv).rgb,vec3(2.2));c*=1.+3.*smoothstep(.75,1.,max(c.r,max(c.g,c.b)));}
       else{c=el>0.?mix(mid,top,pow(sin(el),.7)):mix(mid,bot,pow(-sin(el),.6));
       if(hor>0.){float s=sin(el)+.035*sin(az*3.);c=s>0.?mix(vec3(1.35),mix(vec3(.25,.52,1.),top,smoothstep(.25,.85,s)),smoothstep(.08,.62,s)):mix(vec3(.004,.006,.012),mix(vec3(.12,.3,.75),vec3(.8,.92,1.2),smoothstep(-.6,-.95,s)),smoothstep(-.16,-.55,s));}
       if(bands>0.){float w=fbm(d*2.2);c+=bands*vec3(.95,.98,1.)*smoothstep(.62,.7,fbm(vec3(d.x*1.4,d.y*7.+w*1.5,d.z*1.4)))*1.1;c*=mix(1.,smoothstep(.25,.6,w)*1.7,.8*bands);}
       if(spots>0.){vec3 q=d*3.6;vec3 id=floor(q+h33(floor(q)));float r=voro(q).x;c+=spots*vec3(1.,.985,.99)*smoothstep(.27,.17,r)*(4.+14.*vn(d*5.+3.))*step(.3,vn(d*4.+11.));}
       for(int i=0;i<6;i++){if(i>=n)break;vec3 f=dir(A[i].x+1.5708,A[i].y),r=normalize(cross(vec3(0,1,0),f)+vec3(1e-4,0,0)),u=cross(f,r);float z=dot(d,f);if(z<=.0)continue;
        vec2 q=abs(vec2(dot(d,r),dot(d,u))/z)/A[i].zw;float s=S[i];float m=(1.-smoothstep(1.-s,1.+s*.4,q.x))*(1.-smoothstep(1.-s,1.+s*.4,q.y));c=max(vec3(0.),B[i].w<0.?c*(1.+B[i].w*m):c+B[i].rgb*B[i].w*m);}}
       float l=max(dot(c,vec3(.3,.59,.11)),1e-4);c*=pow(l/.5,contrast-1.);gl_FragColor=vec4(min(c*tint,vec3(60.)),1.);}`
    });
  }
  /** The photographed room for this light, or null while it is still on its way. */
  photo(L) {
    const src = ENVS[L.env]?.photo; if (!src) return null; if (this.pics[src]) return this.pics[src];
    this.jobs[src] ||= new Promise(ok => { const im = new Image(); im.onload = () => { const t = new THREE.Texture(im); t.generateMipmaps = false; t.minFilter = THREE.LinearFilter; t.wrapS = THREE.RepeatWrapping; t.needsUpdate = true; this.pics[src] = t; ok(); this.done?.(); }; im.onerror = () => { console.warn('Không tải được ' + src); setTimeout(() => { delete this.jobs[src]; }, 4000); ok(); }; im.src = src; });
    return null;
  }
  ready() { return Promise.all(Object.values(this.jobs)); }
  update(L, img) {
    const ph = img ? null : this.photo(L), key = JSON.stringify([!!ph, L.env, L.envContrast, L.envTint, img ? L.envImg : 0]); if (key === this.key) return this.rt.texture; this.key = key;
    const e = ENVS[L.env] || ENVS.studio, u = this.mat.uniforms, D = Math.PI / 180;
    u.top.value.set(e.top); u.mid.value.set(e.mid); u.bot.value.set(e.bot); u.tint.value.set(L.envTint); u.bands.value = e.bands || 0; u.spots.value = e.spots || 0; u.hor.value = e.horizon || 0; u.contrast.value = L.envContrast; u.n.value = e.boxes.length;
    e.boxes.forEach((b, i) => { u.A.value[i].set(-b[0] * D, b[1] * D, Math.tan(b[2] * D / 2), Math.tan(b[3] * D / 2)); const c = new THREE.Color(b[6]); u.B.value[i].set(c.r, c.g, c.b, b[5]); u.S.value[i] = b[4]; });
    u.useImg.value = img ? 1 : ph ? 2 : 0; u.img.value = img || ph; u.turn.value = e.turn || 0;
    fsq(this.r, this.mat, this.src); this.r.setRenderTarget(null);
    const old = this.rt; this.rt = this.pm.fromEquirectangular(this.src.texture); old?.dispose(); return this.rt.texture;
  }
}
