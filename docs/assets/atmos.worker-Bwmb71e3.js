var N=Object.defineProperty;var W=(x,p,y)=>p in x?N(x,p,{enumerable:!0,configurable:!0,writable:!0,value:y}):x[p]=y;var a=(x,p,y)=>W(x,typeof p!="symbol"?p+"":p,y);(function(){"use strict";var M,S;const x="attribute vec2 p; varying vec2 vUv; void main(){ vUv = vec2(p.x*0.5+0.5, 0.5-p.y*0.5); gl_Position = vec4(p,0.,1.); }",p=`
precision highp float;
varying vec2 vUv;
uniform sampler2D uA, uDA, uB, uDB;
uniform float uMix, uT, uSeed, uAspect, uZoom, uRot, uDof, uCone, uDust, uGrain, uBreath, uHalo;
uniform vec2 uRes, uImg, uDrift, uPar;
uniform vec4 uLA[6], uLB[6];
uniform float uFA[6], uFB[6];
uniform vec3 uLamp, uLampHot, uInk, uSoot, uAmb1, uAmb2, uAmb3;
uniform vec4 uScrim; // alpha at 0, .38, .75, 1
uniform vec3 uAmbA;   // alpha of the three ambient gradient stops
uniform float uSway;

float hash(vec2 p){ p = fract(p*vec2(123.34, 456.21)); p += dot(p, p+45.32); return fract(p.x*p.y); }
float noise(vec2 p){ vec2 i=floor(p), f=fract(p); vec2 u=f*f*(3.-2.*f);
  return mix(mix(hash(i),hash(i+vec2(1,0)),u.x), mix(hash(i+vec2(0,1)),hash(i+vec2(1,1)),u.x), u.y); }
float fbm(vec2 p){ float v=0., a=.5; for(int i=0;i<2;i++){ v+=a*noise(p); p*=2.03; a*=.5; } return v*1.33; }

vec2 coverUv(vec2 s){
  float sc = max(uRes.x/uImg.x, uRes.y/uImg.y);
  vec2 k = uRes/(uImg*sc);
  vec2 c = s-0.5;
  float cr = cos(uRot), sr = sin(uRot);
  c = vec2(c.x*cr - c.y*sr*(uRes.y/uRes.x), c.x*sr*(uRes.x/uRes.y) + c.y*cr);
  return 0.5 + c*k/uZoom + uDrift;
}
vec3 grade(vec3 c){
  c *= 0.74;
  float l = dot(c, vec3(0.2126,0.7152,0.0722)); c = mix(vec3(l), c, 1.02);
  c = (c-0.5)*1.04+0.5;
  vec3 sp = vec3(dot(c,vec3(.393,.769,.189)), dot(c,vec3(.349,.686,.168)), dot(c,vec3(.272,.534,.131)));
  return clamp(mix(c, sp, 0.08), 0., 1.);
}
vec3 photo(sampler2D img, sampler2D dep, vec2 uv, out float d){
  d = texture2D(dep, uv).r;
  vec2 puv = uv + uPar*(d-0.35)*0.034;
  float r = uDof*pow(1.-d, 1.4)/uRes.y;
  vec3 c = texture2D(img, puv).rgb*0.28;
  vec2 o[6]; o[0]=vec2(1.,0.); o[1]=vec2(-.5,.87); o[2]=vec2(-.5,-.87); o[3]=vec2(.5,.87); o[4]=vec2(-1.,0.); o[5]=vec2(.5,-.87);
  if (uDof < 1.2) return grade(texture2D(img, puv).rgb);
  for(int i=0;i<6;i++) c += texture2D(img, puv + o[i]*r*vec2(uRes.y/uRes.x,1.)*(i<3?1.:2.)).rgb*0.12;
  return grade(c);
}
// light from one source at screen position L (xy), brightness b (z), window flag (w)
float lightAt(vec2 s, vec4 L, float f, float haze){
  if (L.z <= 0.) return 0.;
  vec2 v = (s - L.xy)*vec2(uAspect, 1.);
  float glow;
  if (L.w < .5) {
    vec2 ax = normalize(vec2((0.5-L.x)*0.18 + uSway, 1.));
    float along = dot(v, ax);
    float across = abs(v.x*ax.y - v.y*ax.x);
    float w = along*0.42*uCone + 0.01;
    float cone = smoothstep(w, w*0.2, across) * smoothstep(0., 0.04, along) * exp(-along*1.9) * step(0., along);
    glow = cone*(0.5+0.9*haze)*0.8;
  } else {
    vec2 ax = normalize(vec2(0.5, 1.25) - L.xy);
    float along = dot(v, ax);
    float across = abs(v.x*ax.y - v.y*ax.x);
    float ang = atan(across, max(along, 1e-3));
    float rays = 0.55 + 0.45*noise(vec2(ang*38., uT*0.08));
    float shaft = smoothstep(0.3*uCone, 0.04, ang) * smoothstep(0., 0.06, along) * exp(-along*1.5) * step(0., along);
    glow = shaft*rays*(0.6+0.7*haze)*0.2;
  }
  return glow*L.z*f;
}
float haloAt(vec2 s, vec4 L, float f){
  if (L.z <= 0.) return 0.;
  vec2 v = (s - L.xy)*vec2(uAspect, 1.);
  float r2 = dot(v, v);
  if (L.w > .5) return exp(-r2/0.02)*0.08*L.z*f*uHalo;
  return (exp(-r2/0.00045)*0.85 + exp(-r2/0.006)*0.28) * L.z * f * uHalo;
}
vec3 over(vec3 c, vec3 col, float a){ return mix(c, col, clamp(a,0.,1.)); }

void main(){
  vec2 s = vUv;
  vec2 uv = coverUv(s);
  float dA, dB;
  vec3 c = photo(uA, uDA, uv, dA);
  if (uMix > 0.001) { vec3 cb = photo(uB, uDB, uv, dB); c = mix(c, cb, uMix); }

  // the .ambient scrim (linear soot gradient, then two lamp-warm radial washes)
  float y = s.y;
  float a = y < .38 ? mix(uScrim.x, uScrim.y, y/.38) : y < .75 ? mix(uScrim.y, uScrim.z, (y-.38)/.37) : mix(uScrim.z, uScrim.w, (y-.75)/.25);
  c = over(c, uSoot, a);
  float r2 = length((s-vec2(.5,0.))/vec2(1.2,.7));
  c = over(c, uAmb3, uAmbA.z*clamp(1.-r2/.6,0.,1.)*uBreath);
  float r1 = length((s-vec2(.5,0.))/vec2(1.2,.55));
  vec3 a1 = r1 < .45 ? mix(uAmb1, uAmb2, r1/.45) : uAmb2;
  float a1a = r1 < .45 ? mix(uAmbA.x, uAmbA.y, r1/.45) : mix(uAmbA.y, 0., clamp((r1-.45)/.25,0.,1.));
  c = over(c, a1, a1a);

  // volumetric light, dust in the light, halation
  float haze = fbm(s*vec2(3.,5.) + vec2(uT*0.015, -uT*0.03));
  float lit = 0., halo = 0.;
  for (int i=0;i<6;i++){
    lit += lightAt(s, uLA[i], uFA[i], haze)*(1.-uMix) + lightAt(s, uLB[i], uFB[i], haze)*uMix;
    halo += haloAt(s, uLA[i], uFA[i])*(1.-uMix) + haloAt(s, uLB[i], uFB[i])*uMix;
  }
  float dust = 0.;
  vec2 q = s*vec2(uAspect,1.);
  for (int l=0;l<3;l++){
    float fl = float(l);
    vec2 g = q*(14.+fl*9.) + vec2(uT*(0.05+fl*0.03), uT*(0.11+fl*0.05)) + vec2(sin(uT*0.3+fl)*0.4, 0.);
    vec2 id = floor(g); vec2 f = fract(g)-0.5;
    float h = hash(id+fl*17.);
    vec2 off = (vec2(hash(id+3.1), hash(id+9.7))-0.5)*0.7;
    float sz = 0.045 + 0.05*h;
    float sp = smoothstep(sz, 0., length(f-off)) * step(0.62, h);
    dust += sp*(0.35+0.65*hash(id+floor(uT*0.5+h*4.)));
  }
  float field = lit*1.6 + 0.05;
  vec3 light = uLamp*lit*uCone + uLampHot*halo + uInk*dust*field*uDust*0.55;
  c = 1. - (1.-c)*(1.-clamp(light, 0., 1.));

  // breathing vignette, then 24 fps grain
  float vg = smoothstep(1.02 + 0.05*uBreath, 0.32, length((s-vec2(.5,.45))*vec2(1.,.92)));
  c *= mix(0.74, 1., vg);
  float n = hash(s*uRes + uSeed) - 0.5;
  c += n*uGrain*(1.-dot(c, vec3(.33))*0.6);
  gl_FragColor = vec4(c, 1.);
}`,y=((M=globalThis.requestAnimationFrame)==null?void 0:M.bind(globalThis))??(T=>setTimeout(()=>T(performance.now()),16)),I=((S=globalThis.cancelAnimationFrame)==null?void 0:S.bind(globalThis))??(T=>clearTimeout(T));class P{constructor(i,t,e,o,h,u,l){a(this,"gl");a(this,"u",{});a(this,"texs",new Map);a(this,"A",null);a(this,"B",null);a(this,"mix",0);a(this,"mixStart",0);a(this,"pendingB",null);a(this,"raf",0);a(this,"t0",performance.now());a(this,"par",{x:0,y:0,tx:0,ty:0});a(this,"gyro",{x:0,y:0});a(this,"drag",{x:0,y:0});a(this,"scroll",0);a(this,"dof",0);a(this,"zoom",{v:1,from:1,to:1,start:0,dur:1,ease:i=>i});a(this,"dolly",0);a(this,"cone",{v:1,from:1,to:1,start:0,dur:1});a(this,"strike",0);a(this,"sway",{a:0,v:0});a(this,"flare",0);a(this,"drawn",!1);a(this,"still");a(this,"visible",!0);a(this,"cssW");a(this,"lastDraw",0);a(this,"samples",[]);a(this,"prevRaf",0);a(this,"slow",!1);a(this,"moving",!1);a(this,"frame",i=>{if(this.raf=0,!this.A||!this.visible)return;if(this.prevRaf&&!this.slow&&this.samples.length<8&&(this.samples.push(i-this.prevRaf),this.samples.length===8&&[...this.samples].sort((D,b)=>D-b)[4]>34&&(this.slow=!0,this.par.tx=this.par.x,this.par.ty=this.par.y)),this.prevRaf=i,!this.moving&&this.drawn&&i-this.lastDraw<1e3/24-2){this.kick();return}this.lastDraw=i;const t=this.gl,e=this.u,o=this.still||this.slow,h=o?4.2:(i-this.t0)/1e3;let u=!o;this.slow&&(this.zoom.start=-1e9,this.cone.start=-1e9,this.strike=0,this.flare=0,this.sway={a:0,v:0},this.dolly&&(this.dolly=1));const l=this.zoom,s=Math.min(1,Math.max(0,(i-l.start)/l.dur));this.zoom.v=l.from+(l.to-l.from)*l.ease(s),this.dolly&&s>=1&&l.to>1.1&&(this.pendingB&&(this.B=this.pendingB,this.pendingB=null,this.mix=0,this.mixStart=i),this.zoom={v:1.1,from:1.1,to:1,start:i,dur:760,ease:g=>1-Math.pow(1-g,3)},this.dolly=0),this.pendingB&&!this.dolly&&(this.B=this.pendingB,this.pendingB=null,this.mix=0,this.mixStart=i),this.B&&(this.mix=Math.min(1,(i-this.mixStart)/(o?1:560)),this.slow&&(this.mix=1),this.mix>=1&&(this.A=this.B,this.B=null,this.mix=0),u=!0);const m=o?[0,0,0]:[Math.sin(h*.31)*.0035+Math.sin(h*.83+1)*.0015,Math.sin(h*.27+2)*.003+Math.sin(h*.71)*.0012,Math.sin(h*.19+.5)*.0028];this.drag.x*=.93,this.drag.y*=.93,this.slow||(this.par.tx=(o?0:this.gyro.x)+this.drag.x),this.slow||(this.par.ty=(o?0:this.gyro.y)+this.drag.y-Math.min(1.2,this.scroll/700)),this.par.x+=(this.par.tx-this.par.x)*.12,this.par.y+=(this.par.ty-this.par.y)*.12,(Math.abs(this.par.tx-this.par.x)>.001||Math.abs(this.par.ty-this.par.y)>.001)&&(u=!0);const c=.8+Math.min(1,this.scroll/500)*3.2;this.dof+=(c-this.dof)*.15,this.sway.v+=-this.sway.a*.06,this.sway.v*=.9,this.sway.a+=this.sway.v*.016,(Math.abs(this.sway.a)>5e-4||Math.abs(this.sway.v)>5e-4)&&(u=!0);const A=Math.min(1,Math.max(0,(i-this.cone.start)/this.cone.dur)),E=this.cone.from+(this.cone.to-this.cone.from)*(1-Math.pow(1-A,3)),r=(i-this.strike)/1e3,v=this.strike&&r<1.4?r<.08?0:r<.14?1.3:r<.3?.15:r<.38?1:r<.5?.4:r<1.4?.7+.3*Math.min(1,(r-.5)/.9):1:1,n=(i-this.flare)/1e3,d=this.flare&&n<1.6?1+.9*Math.exp(-n*2.6)*(n<.05?n/.05:1):1,f=this.canvas.width,B=this.canvas.height,z=(g,D)=>{const b=new Float32Array(24),L=new Float32Array(6);if(!g)return{v:b,f:L};const F=Math.max(f/g.w,B/g.h),X=f/(g.w*F),C=B/(g.h*F);return g.lamps.slice(0,6).forEach((w,k)=>{const G=.5+(w[0]-.5-m[0])*this.zoom.v/X,H=.5+(w[1]-.5-m[1])*this.zoom.v/C;b.set([G,H,w[2]*(w[3]?.9:1),w[3]],k*4),L[k]=(o?1:this.flick(k+D,h))*v*d}),{v:b,f:L}},_=z(this.A,0),U=z(this.B,6);t.uniform2f(e.uRes,f,B),t.uniform2f(e.uImg,this.A.w,this.A.h),t.uniform1f(e.uAspect,f/B),t.uniform1f(e.uT,h),t.uniform1f(e.uSeed,o?1:Math.floor(h*24)*7.13),t.uniform1f(e.uZoom,this.zoom.v*(1+m[2])),t.uniform1f(e.uRot,o?0:Math.sin(h*.23)*.0035),t.uniform2f(e.uDrift,m[0],m[1]),t.uniform2f(e.uPar,this.par.x,this.par.y),t.uniform1f(e.uDof,this.dof*(f/this.cssW)),t.uniform1f(e.uCone,E*(.9+(d-1)*.4)),t.uniform1f(e.uDust,1),t.uniform1f(e.uGrain,.055),t.uniform1f(e.uHalo,1),t.uniform1f(e.uBreath,1+Math.sin(h*.42)*.35),t.uniform1f(e.uSway,this.sway.a*.35),t.uniform1f(e.uMix,this.mix),t.uniform4fv(e.uLA,_.v),t.uniform4fv(e.uLB,U.v),t.uniform1fv(e.uFA,_.f),t.uniform1fv(e.uFB,U.f),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,this.A.img),t.activeTexture(t.TEXTURE1),t.bindTexture(t.TEXTURE_2D,this.A.dep),t.activeTexture(t.TEXTURE2),t.bindTexture(t.TEXTURE_2D,(this.B??this.A).img),t.activeTexture(t.TEXTURE3),t.bindTexture(t.TEXTURE_2D,(this.B??this.A).dep),t.drawArrays(t.TRIANGLE_STRIP,0,4),this.drawn||(this.drawn=!0,this.onFirst()),this.moving=s<1||A<1||!!this.dolly||!!this.B||Math.abs(this.par.tx-this.par.x)>.002||Math.abs(this.par.ty-this.par.y)>.002||Math.abs(this.sway.v)>.002,(u||this.moving)&&this.kick()});this.canvas=i,this.scale=h,this.onFirst=l;const s=i.getContext("webgl",{alpha:!1,antialias:!1,premultipliedAlpha:!1,powerPreference:"default"});if(!s)throw new Error("no webgl");this.gl=s,this.still=u,this.cssW=e;const m=(n,d)=>{const f=s.createShader(n);if(s.shaderSource(f,d),s.compileShader(f),!s.getShaderParameter(f,s.COMPILE_STATUS))throw new Error(s.getShaderInfoLog(f)??"shader");return f},c=s.createProgram();if(s.attachShader(c,m(s.VERTEX_SHADER,x)),s.attachShader(c,m(s.FRAGMENT_SHADER,p)),s.linkProgram(c),!s.getProgramParameter(c,s.LINK_STATUS))throw new Error(s.getProgramInfoLog(c)??"link");s.useProgram(c);const A=s.createBuffer();s.bindBuffer(s.ARRAY_BUFFER,A),s.bufferData(s.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),s.STATIC_DRAW);const E=s.getAttribLocation(c,"p");s.enableVertexAttribArray(E),s.vertexAttribPointer(E,2,s.FLOAT,!1,0,0);for(const n of["uA","uDA","uB","uDB","uMix","uT","uSeed","uAspect","uZoom","uRot","uDof","uCone","uDust","uGrain","uBreath","uHalo","uRes","uImg","uDrift","uPar","uLA","uLB","uFA","uFB","uLamp","uLampHot","uInk","uSoot","uAmb1","uAmb2","uAmb3","uScrim","uAmbA","uSway"])this.u[n]=s.getUniformLocation(c,n);s.uniform1i(this.u.uA,0),s.uniform1i(this.u.uDA,1),s.uniform1i(this.u.uB,2),s.uniform1i(this.u.uDB,3);const r=t,v=(n,d)=>s.uniform3f(this.u[n],d[0],d[1],d[2]);v("uLamp",r.lamp),v("uLampHot",r.hot),v("uInk",r.ink),v("uSoot",r.soot),r.amb.length===3&&(v("uAmb1",r.amb[0]),v("uAmb2",r.amb[1]),v("uAmb3",r.amb[2]),v("uAmbA",r.ambA)),s.uniform4f(this.u.uScrim,r.scrim[0],r.scrim[1],r.scrim[2],r.scrim[3]),this.resize(e,o)}handle(i){var t;switch(i.t){case"resize":this.resize(i.w,i.h);break;case"zone":this.texs.set(i.key,this.upload(i));break;case"show":{const e=this.texs.get(i.key);if(!e)return;this.A?(this.A!==e||this.B)&&(this.pendingB=e):this.A=e;break}case"scroll":if(this.scroll=i.y,this.slow)return;break;case"gyro":this.gyro={x:i.x,y:i.y};break;case"drag":if(this.slow)return;this.drag.x+=i.dx,this.drag.y+=i.dy;break;case"still":this.still=i.v;break;case"visible":this.visible=i.v;break;case"cue":this.cue(i.c);break;case"dispose":I(this.raf),this.raf=0,(t=this.gl.getExtension("WEBGL_lose_context"))==null||t.loseContext();return}this.kick()}resize(i,t){this.cssW=i,this.canvas.width=Math.round(i*this.scale),this.canvas.height=Math.round(t*this.scale),this.gl.viewport(0,0,this.canvas.width,this.canvas.height)}upload(i){var h,u,l,s;const t=this.gl,e=(m,c)=>{const A=t.createTexture();return t.bindTexture(t.TEXTURE_2D,A),t.texImage2D(t.TEXTURE_2D,0,c?t.LUMINANCE:t.RGB,c?t.LUMINANCE:t.RGB,t.UNSIGNED_BYTE,m),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MAG_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),A},o={img:e(i.img,!1),dep:e(i.dep,!0),w:i.img.width,h:i.img.height,lamps:i.lamps};return(u=(h=i.img).close)==null||u.call(h),(s=(l=i.dep).close)==null||s.call(l),o}cue(i){const t=performance.now(),e=this.still;i==="coldopen"&&!e&&(this.zoom={v:1.1,from:1.1,to:1,start:t,dur:2600,ease:o=>1-Math.pow(1-o,3)},this.cone={v:0,from:0,to:1,start:t+650,dur:1100},this.strike=t),i==="dolly"&&!e&&(this.dolly=t,this.zoom={v:this.zoom.v,from:1,to:1.24,start:t,dur:430,ease:o=>o*o*o}),i==="settle"&&!e&&(this.zoom={v:.96,from:.96,to:1,start:t,dur:900,ease:o=>1-Math.pow(1-o,3)}),i==="impact"&&!e&&(this.sway.v+=.9,this.strike=t-1500),i==="pr"&&!e&&(this.sway.v+=2.2,this.flare=t),this.kick()}flick(i,t){const e=u=>Math.sin(u)*.5+Math.sin(u*2.31+1.7)*.3+Math.sin(u*5.13+.4)*.2;let o=1+e(t*1.7+i*11)*.05+e(t*9+i*3)*.018;const h=(t+i*3.7)%9.3;return h<.22&&(o*=h<.07||h>.13&&h<.17?.55:.92),o}kick(){this.raf||(this.raf=y(this.frame))}}let R=null;self.onmessage=T=>{const i=T.data;if(i.t==="init"){try{R=new P(i.canvas,i.colours,i.w,i.h,i.scale,i.still,()=>self.postMessage("first"))}catch{self.postMessage("fail")}return}R==null||R.handle(i)}})();
