var X=Object.defineProperty;var G=(h,e,t)=>e in h?X(h,e,{enumerable:!0,configurable:!0,writable:!0,value:t}):h[e]=t;var a=(h,e,t)=>G(h,typeof e!="symbol"?e+"":e,t);import{o as H,r as W}from"./gyro-CL6J0xtT.js";import{T as N}from"./index-D6lLGb7E.js";const Y={"sun-entrance":[[.6,.388,.99,1],[.922,.188,.95,0],[.256,.188,.94,0],[.733,.325,.92,1],[.633,.531,.89,1],[.7,.456,.85,1]],"sun-bench":[[.267,.3,.98,0],[.767,.156,.96,0],[.456,.237,.96,0],[.144,.338,.92,0],[.911,.394,.86,0]],"sun-wall":[[.033,.45,.99,1],[.089,.381,.95,1],[.033,.588,.94,0],[.078,.3,.91,1],[.322,.25,.91,0],[.233,.125,.9,0]],"sun-floor":[[.5,.394,.99,1],[.867,.206,.92,0],[.211,.206,.9,0],[.478,.6,.9,1],[.5,.525,.88,1],[.744,.3,.82,0]],"sun-ceiling":[[.689,.519,.99,0],[.967,.531,.96,0],[.344,.425,.95,1],[.533,.356,.93,0],[.2,.331,.92,0],[.378,.344,.92,1]]},O="attribute vec2 p; varying vec2 vUv; void main(){ vUv = vec2(p.x*0.5+0.5, 0.5-p.y*0.5); gl_Position = vec4(p,0.,1.); }",V=`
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
}`;var F;const q=((F=globalThis.requestAnimationFrame)==null?void 0:F.bind(globalThis))??(h=>setTimeout(()=>h(performance.now()),16));var _;const Z=((_=globalThis.cancelAnimationFrame)==null?void 0:_.bind(globalThis))??(h=>clearTimeout(h));class ${constructor(e,t,s,r,n,u,c){a(this,"gl");a(this,"u",{});a(this,"texs",new Map);a(this,"A",null);a(this,"B",null);a(this,"mix",0);a(this,"mixStart",0);a(this,"pendingB",null);a(this,"raf",0);a(this,"t0",performance.now());a(this,"par",{x:0,y:0,tx:0,ty:0});a(this,"gyro",{x:0,y:0});a(this,"drag",{x:0,y:0});a(this,"scroll",0);a(this,"dof",0);a(this,"zoom",{v:1,from:1,to:1,start:0,dur:1,ease:e=>e});a(this,"dolly",0);a(this,"cone",{v:1,from:1,to:1,start:0,dur:1});a(this,"strike",0);a(this,"sway",{a:0,v:0});a(this,"flare",0);a(this,"drawn",!1);a(this,"still");a(this,"visible",!0);a(this,"cssW");a(this,"lastDraw",0);a(this,"samples",[]);a(this,"prevRaf",0);a(this,"slow",!1);a(this,"moving",!1);a(this,"frame",e=>{if(this.raf=0,!this.A||!this.visible)return;if(this.prevRaf&&!this.slow&&this.samples.length<8&&(this.samples.push(e-this.prevRaf),this.samples.length===8&&[...this.samples].sort((R,A)=>R-A)[4]>34&&(this.slow=!0,this.par.tx=this.par.x,this.par.ty=this.par.y)),this.prevRaf=e,!this.moving&&this.drawn&&e-this.lastDraw<1e3/24-2){this.kick();return}this.lastDraw=e;const t=this.gl,s=this.u,r=this.still||this.slow,n=r?4.2:(e-this.t0)/1e3;let u=!r;this.slow&&(this.zoom.start=-1e9,this.cone.start=-1e9,this.strike=0,this.flare=0,this.sway={a:0,v:0},this.dolly&&(this.dolly=1));const c=this.zoom,i=Math.min(1,Math.max(0,(e-c.start)/c.dur));this.zoom.v=c.from+(c.to-c.from)*c.ease(i),this.dolly&&i>=1&&c.to>1.1&&(this.pendingB&&(this.B=this.pendingB,this.pendingB=null,this.mix=0,this.mixStart=e),this.zoom={v:1.1,from:1.1,to:1,start:e,dur:760,ease:x=>1-Math.pow(1-x,3)},this.dolly=0),this.pendingB&&!this.dolly&&(this.B=this.pendingB,this.pendingB=null,this.mix=0,this.mixStart=e),this.B&&(this.mix=Math.min(1,(e-this.mixStart)/(r?1:560)),this.slow&&(this.mix=1),this.mix>=1&&(this.A=this.B,this.B=null,this.mix=0),u=!0);const m=r?[0,0,0]:[Math.sin(n*.31)*.0035+Math.sin(n*.83+1)*.0015,Math.sin(n*.27+2)*.003+Math.sin(n*.71)*.0012,Math.sin(n*.19+.5)*.0028];this.drag.x*=.93,this.drag.y*=.93,this.slow||(this.par.tx=(r?0:this.gyro.x)+this.drag.x),this.slow||(this.par.ty=(r?0:this.gyro.y)+this.drag.y-Math.min(1.2,this.scroll/700)),this.par.x+=(this.par.tx-this.par.x)*.12,this.par.y+=(this.par.ty-this.par.y)*.12,(Math.abs(this.par.tx-this.par.x)>.001||Math.abs(this.par.ty-this.par.y)>.001)&&(u=!0);const f=.8+Math.min(1,this.scroll/500)*3.2;this.dof+=(f-this.dof)*.15,this.sway.v+=-this.sway.a*.06,this.sway.v*=.9,this.sway.a+=this.sway.v*.016,(Math.abs(this.sway.a)>5e-4||Math.abs(this.sway.v)>5e-4)&&(u=!0);const d=Math.min(1,Math.max(0,(e-this.cone.start)/this.cone.dur)),y=this.cone.from+(this.cone.to-this.cone.from)*(1-Math.pow(1-d,3)),o=(e-this.strike)/1e3,l=this.strike&&o<1.4?o<.08?0:o<.14?1.3:o<.3?.15:o<.38?1:o<.5?.4:o<1.4?.7+.3*Math.min(1,(o-.5)/.9):1:1,p=(e-this.flare)/1e3,g=this.flare&&p<1.6?1+.9*Math.exp(-p*2.6)*(p<.05?p/.05:1):1,v=this.canvas.width,T=this.canvas.height,B=(x,R)=>{const A=new Float32Array(24),L=new Float32Array(6);if(!x)return{v:A,f:L};const S=Math.max(v/x.w,T/x.h),U=v/(x.w*S),I=T/(x.h*S);return x.lamps.slice(0,6).forEach((b,k)=>{const P=.5+(b[0]-.5-m[0])*this.zoom.v/U,C=.5+(b[1]-.5-m[1])*this.zoom.v/I;A.set([P,C,b[2]*(b[3]?.9:1),b[3]],k*4),L[k]=(r?1:this.flick(k+R,n))*l*g}),{v:A,f:L}},D=B(this.A,0),M=B(this.B,6);t.uniform2f(s.uRes,v,T),t.uniform2f(s.uImg,this.A.w,this.A.h),t.uniform1f(s.uAspect,v/T),t.uniform1f(s.uT,n),t.uniform1f(s.uSeed,r?1:Math.floor(n*24)*7.13),t.uniform1f(s.uZoom,this.zoom.v*(1+m[2])),t.uniform1f(s.uRot,r?0:Math.sin(n*.23)*.0035),t.uniform2f(s.uDrift,m[0],m[1]),t.uniform2f(s.uPar,this.par.x,this.par.y),t.uniform1f(s.uDof,this.dof*(v/this.cssW)),t.uniform1f(s.uCone,y*(.9+(g-1)*.4)),t.uniform1f(s.uDust,1),t.uniform1f(s.uGrain,.055),t.uniform1f(s.uHalo,1),t.uniform1f(s.uBreath,1+Math.sin(n*.42)*.35),t.uniform1f(s.uSway,this.sway.a*.35),t.uniform1f(s.uMix,this.mix),t.uniform4fv(s.uLA,D.v),t.uniform4fv(s.uLB,M.v),t.uniform1fv(s.uFA,D.f),t.uniform1fv(s.uFB,M.f),t.activeTexture(t.TEXTURE0),t.bindTexture(t.TEXTURE_2D,this.A.img),t.activeTexture(t.TEXTURE1),t.bindTexture(t.TEXTURE_2D,this.A.dep),t.activeTexture(t.TEXTURE2),t.bindTexture(t.TEXTURE_2D,(this.B??this.A).img),t.activeTexture(t.TEXTURE3),t.bindTexture(t.TEXTURE_2D,(this.B??this.A).dep),t.drawArrays(t.TRIANGLE_STRIP,0,4),this.drawn||(this.drawn=!0,this.onFirst()),this.moving=i<1||d<1||!!this.dolly||!!this.B||Math.abs(this.par.tx-this.par.x)>.002||Math.abs(this.par.ty-this.par.y)>.002||Math.abs(this.sway.v)>.002,(u||this.moving)&&this.kick()});this.canvas=e,this.scale=n,this.onFirst=c;const i=e.getContext("webgl",{alpha:!1,antialias:!1,premultipliedAlpha:!1,powerPreference:"default"});if(!i)throw new Error("no webgl");this.gl=i,this.still=u,this.cssW=s;const m=(p,g)=>{const v=i.createShader(p);if(i.shaderSource(v,g),i.compileShader(v),!i.getShaderParameter(v,i.COMPILE_STATUS))throw new Error(i.getShaderInfoLog(v)??"shader");return v},f=i.createProgram();if(i.attachShader(f,m(i.VERTEX_SHADER,O)),i.attachShader(f,m(i.FRAGMENT_SHADER,V)),i.linkProgram(f),!i.getProgramParameter(f,i.LINK_STATUS))throw new Error(i.getProgramInfoLog(f)??"link");i.useProgram(f);const d=i.createBuffer();i.bindBuffer(i.ARRAY_BUFFER,d),i.bufferData(i.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),i.STATIC_DRAW);const y=i.getAttribLocation(f,"p");i.enableVertexAttribArray(y),i.vertexAttribPointer(y,2,i.FLOAT,!1,0,0);for(const p of["uA","uDA","uB","uDB","uMix","uT","uSeed","uAspect","uZoom","uRot","uDof","uCone","uDust","uGrain","uBreath","uHalo","uRes","uImg","uDrift","uPar","uLA","uLB","uFA","uFB","uLamp","uLampHot","uInk","uSoot","uAmb1","uAmb2","uAmb3","uScrim","uAmbA","uSway"])this.u[p]=i.getUniformLocation(f,p);i.uniform1i(this.u.uA,0),i.uniform1i(this.u.uDA,1),i.uniform1i(this.u.uB,2),i.uniform1i(this.u.uDB,3);const o=t,l=(p,g)=>i.uniform3f(this.u[p],g[0],g[1],g[2]);l("uLamp",o.lamp),l("uLampHot",o.hot),l("uInk",o.ink),l("uSoot",o.soot),o.amb.length===3&&(l("uAmb1",o.amb[0]),l("uAmb2",o.amb[1]),l("uAmb3",o.amb[2]),l("uAmbA",o.ambA)),i.uniform4f(this.u.uScrim,o.scrim[0],o.scrim[1],o.scrim[2],o.scrim[3]),this.resize(s,r)}handle(e){var t;switch(e.t){case"resize":this.resize(e.w,e.h);break;case"zone":this.texs.set(e.key,this.upload(e));break;case"show":{const s=this.texs.get(e.key);if(!s)return;this.A?(this.A!==s||this.B)&&(this.pendingB=s):this.A=s;break}case"scroll":if(this.scroll=e.y,this.slow)return;break;case"gyro":this.gyro={x:e.x,y:e.y};break;case"drag":if(this.slow)return;this.drag.x+=e.dx,this.drag.y+=e.dy;break;case"still":this.still=e.v;break;case"visible":this.visible=e.v;break;case"cue":this.cue(e.c);break;case"dispose":Z(this.raf),this.raf=0,(t=this.gl.getExtension("WEBGL_lose_context"))==null||t.loseContext();return}this.kick()}resize(e,t){this.cssW=e,this.canvas.width=Math.round(e*this.scale),this.canvas.height=Math.round(t*this.scale),this.gl.viewport(0,0,this.canvas.width,this.canvas.height)}upload(e){var n,u,c,i;const t=this.gl,s=(m,f)=>{const d=t.createTexture();return t.bindTexture(t.TEXTURE_2D,d),t.texImage2D(t.TEXTURE_2D,0,f?t.LUMINANCE:t.RGB,f?t.LUMINANCE:t.RGB,t.UNSIGNED_BYTE,m),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MIN_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_MAG_FILTER,t.LINEAR),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_S,t.CLAMP_TO_EDGE),t.texParameteri(t.TEXTURE_2D,t.TEXTURE_WRAP_T,t.CLAMP_TO_EDGE),d},r={img:s(e.img,!1),dep:s(e.dep,!0),w:e.img.width,h:e.img.height,lamps:e.lamps};return(u=(n=e.img).close)==null||u.call(n),(i=(c=e.dep).close)==null||i.call(c),r}cue(e){const t=performance.now(),s=this.still;e==="coldopen"&&!s&&(this.zoom={v:1.1,from:1.1,to:1,start:t,dur:2600,ease:r=>1-Math.pow(1-r,3)},this.cone={v:0,from:0,to:1,start:t+650,dur:1100},this.strike=t),e==="dolly"&&!s&&(this.dolly=t,this.zoom={v:this.zoom.v,from:1,to:1.24,start:t,dur:430,ease:r=>r*r*r}),e==="settle"&&!s&&(this.zoom={v:.96,from:.96,to:1,start:t,dur:900,ease:r=>1-Math.pow(1-r,3)}),e==="impact"&&!s&&(this.sway.v+=.9,this.strike=t-1500),e==="pr"&&!s&&(this.sway.v+=2.2,this.flare=t),this.kick()}flick(e,t){const s=u=>Math.sin(u)*.5+Math.sin(u*2.31+1.7)*.3+Math.sin(u*5.13+.4)*.2;let r=1+s(t*1.7+e*11)*.05+s(t*9+e*3)*.018;const n=(t+e*3.7)%9.3;return n<.22&&(r*=n<.07||n>.13&&n<.17?.55:.92),r}kick(){this.raf||(this.raf=q(this.frame))}}const E=h=>getComputedStyle(document.documentElement).getPropertyValue(h).trim();function w(h){const e=h.match(/rgba?\(([^)]+)\)/);if(e){const s=e[1].split(",").map(r=>parseFloat(r));return[s[0]/255,s[1]/255,s[2]/255,s[3]??1]}const t=h.replace("#","");return[parseInt(t.slice(0,2),16)/255,parseInt(t.slice(2,4),16)/255,parseInt(t.slice(4,6),16)/255,1]}function j(){const h=document.createElement("div");h.className="ambient",h.style.visibility="hidden",document.body.appendChild(h);const e=(getComputedStyle(h).backgroundImage.match(/rgba?\([^)]+\)/g)??[]).map(w).filter(m=>m[3]>0);h.remove();const[t,s,r,n,u,c,i]=e;return{lamp:w(E("--amber")),hot:w(E("--amber-core")),ink:w(E("--amber-ink")),soot:w(E("--soot")),amb:t&&s&&r?[t,s,r]:[],ambA:t&&s&&r?[t[3],s[3],r[3]]:[0,0,0],scrim:[(n==null?void 0:n[3])??.05,(u==null?void 0:u[3])??.55,(c==null?void 0:c[3])??.92,(i==null?void 0:i[3])??1]}}async function z(h){const e=await(await fetch(h)).blob();return createImageBitmap(e)}class tt{constructor(e,t,s){a(this,"post");a(this,"worker",null);a(this,"local",null);a(this,"sent",new Map);a(this,"off",[]);a(this,"onFirstFrame",()=>{});this.still=t;const r=j(),n={colours:r,w:innerWidth,h:innerHeight,scale:s,still:t()};if("transferControlToOffscreen"in e&&typeof Worker<"u"){const o=e.transferControlToOffscreen(),l=new Worker(new URL(""+new URL("atmos.worker-Bwmb71e3.js",import.meta.url).href,import.meta.url),{type:"module"});l.onmessage=p=>{p.data==="first"&&this.onFirstFrame()},l.postMessage({t:"init",canvas:o,...n},[o]),this.worker=l,this.post=(p,g)=>l.postMessage(p,g??[])}else this.local=new $(e,r,n.w,n.h,s,n.still,()=>this.onFirstFrame()),this.post=o=>this.local.handle(o);const u=()=>this.post({t:"resize",w:innerWidth,h:innerHeight});addEventListener("resize",u),this.off.push(()=>removeEventListener("resize",u));const c=()=>this.post({t:"scroll",y:scrollY});addEventListener("scroll",c,{passive:!0}),this.off.push(()=>removeEventListener("scroll",c));let i=null;const m=o=>{i={x:o.clientX,y:o.clientY}},f=o=>{!i||!o.buttons||(this.post({t:"drag",dx:(o.clientX-i.x)/innerWidth*1.6,dy:(o.clientY-i.y)/innerHeight*.8}),i={x:o.clientX,y:o.clientY})},d=()=>{i=null,W()};addEventListener("pointerdown",m,{passive:!0}),addEventListener("pointermove",f,{passive:!0}),addEventListener("pointerup",d,{passive:!0}),this.off.push(()=>{removeEventListener("pointerdown",m),removeEventListener("pointermove",f),removeEventListener("pointerup",d)}),this.off.push(H((o,l)=>this.post({t:"gyro",x:Math.max(-1,Math.min(1,o/14)),y:Math.max(-1,Math.min(1,l/14))}))),this.off.push(N(o=>this.post({t:"cue",c:o})));const y=()=>this.post({t:"visible",v:!document.hidden});document.addEventListener("visibilitychange",y),this.off.push(()=>document.removeEventListener("visibilitychange",y))}load(e){let t=this.sent.get(e.photo);return t||(t=Promise.all([z(e.photo),z(e.depth)]).then(([s,r])=>this.post({t:"zone",key:e.photo,img:s,dep:r,lamps:e.lamps},[s,r])),this.sent.set(e.photo,t)),t}async show(e){await this.load(e),this.post({t:"show",key:e.photo})}kick(){this.post({t:"still",v:this.still()})}dispose(){var e;this.off.forEach(t=>t()),this.post({t:"dispose"}),(e=this.worker)==null||e.terminate()}}const et=h=>{const e=h.split("/").pop().replace(/\.\w+$/,"");return{photo:h,depth:`assets/art/depth/${e}.webp`,lamps:Y[e]??[]}};export{tt as Atmos,et as zoneFiles};
