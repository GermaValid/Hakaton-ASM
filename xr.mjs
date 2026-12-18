import {winterScene} from './winter.mjs';
// Both rendering and picking use the same local-space basis, in metres.
export const W = 1600, H = 960;
export function anchor(m) {
  const d = Math.hypot(m[8], m[10]);
  const x = d > .001 ? m[8]/d : 0, z = d > .001 ? m[10]/d : 1;
  return {x,z, center:[m[12]-1.45*x, m[13]-.09, m[14]-1.45*z], width:2.05};
}

export function hit(p, m) {
  const denom = m[8]*p.x + m[10]*p.z;
  if (denom < .001) return;
  const dx = m[12]-p.center[0], dz = m[14]-p.center[2];
  const t = (dx*p.x + dz*p.z)/denom;
  if (t <= 0) return;
  const u = W/2 + ((dx-t*m[8])*p.z - (dz-t*m[10])*p.x)*W/p.width;
  const v = H/2 - (m[13]-p.center[1]-t*m[9])*W/p.width;
  if (u>=0 && u<=W && v>=0 && v<=H) return [u,v];
}

export function controls(source, state, time, ui) {
  const pad = source.gamepad;
  if (pad?.mapping !== 'xr-standard') return;
  const left = source.handedness === 'left';
  const actions = left ? ['previous','add','center'] : ['next','accept','back'];
  actions.forEach((action,i)=>{
    const down = !!pad.buttons[3+i]?.pressed;
    if (down && !state[i]) ui.command(action);
    state[i] = down;
  });
  const x = pad.axes[2] || 0, y = pad.axes[3] || 0;
  if (Math.max(Math.abs(x),Math.abs(y)) < .55) state.repeat = 0;
  else if (!state.repeat || time >= state.repeat) {
    if (Math.abs(x)>Math.abs(y)) ui.command(x>0?'right':'left');
    else ui.scroll(Math.sign(y),left);
    state.repeat = time + (state.repeat ? 135 : 360);
  }
}

function renderer(gl) {
  const program = gl.createProgram();
  function shader(type, source) {
    const s = gl.createShader(type);
    gl.shaderSource(s, source);
    gl.compileShader(s);
    if (!gl.getShaderParameter(s,gl.COMPILE_STATUS)) throw Error(gl.getShaderInfoLog(s));
    gl.attachShader(program,s);
    gl.deleteShader(s);
  }
  shader(gl.VERTEX_SHADER,`
    attribute vec2 pos;
    uniform mat4 projection, view;
    uniform vec3 center, right;
    varying vec2 uv;
    void main(){
      uv = vec2(pos.x, -pos.y)*.5+.5;
      vec3 world = center + right*pos.x + vec3(0., length(right)*.6*pos.y, 0.);
      gl_Position = projection*view*vec4(world,1.);
    }`);
  shader(gl.FRAGMENT_SHADER,`
    precision mediump float;
    varying vec2 uv;
    uniform sampler2D panel;
    uniform vec2 leftDot, rightDot;
    vec3 pointer(vec3 base, vec2 point, vec3 tint){
      float d = distance(uv*vec2(1600.,960.),point);
      return mix(mix(tint,vec3(.04),smoothstep(6.,8.,d)),base,smoothstep(9.,11.,d));
    }
    void main(){
      vec3 c = texture2D(panel,uv).rgb;
      gl_FragColor = vec4(pointer(pointer(c,leftDot,vec3(.1,1.,.8)),rightDot,vec3(1.,.72,.2)),1.);
    }`);
  gl.linkProgram(program);
  if (!gl.getProgramParameter(program,gl.LINK_STATUS)) throw Error(gl.getProgramInfoLog(program));
  gl.useProgram(program);
  const uniform = name=>gl.getUniformLocation(program,name);
  const projection=uniform('projection'), view=uniform('view'), center=uniform('center'),
    right=uniform('right'), leftDot=uniform('leftDot'), rightDot=uniform('rightDot');
  const buffer=gl.createBuffer(), texture=gl.createTexture();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,new Float32Array([-1,-1,1,-1,-1,1,1,1]),gl.STATIC_DRAW);
  const pos=gl.getAttribLocation(program,'pos');
  gl.enableVertexAttribArray(pos);
  gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
  gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  for (const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T]) gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE);
  gl.clearColor(.027,.047,.095,1);
  let scene, base;
  const reduced=matchMedia('(prefers-reduced-motion: reduce)');
  return {
    draw(layer,pose,p,dots,canvas,ui,time) {
      gl.bindFramebuffer(gl.FRAMEBUFFER,layer.framebuffer);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      if(ui.cold) {
        scene ||= winterScene(gl);
        const m=pose.transform.matrix;
        base ||= [m[12],m[13]-1.55,m[14]];
        for (const eye of pose.views) {
          const v=layer.getViewport(eye);
          gl.viewport(v.x,v.y,v.width,v.height);
          scene.draw(eye.projectionMatrix,eye.transform.inverse.matrix,base,reduced.matches?0:time/1000);
        }
      } else base=null;
      gl.useProgram(program);
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      gl.enableVertexAttribArray(pos);
      gl.vertexAttribPointer(pos,2,gl.FLOAT,false,0,0);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D,texture);
      if (canvas) gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,gl.RGBA,gl.UNSIGNED_BYTE,canvas);
      if(ui.looking) return;
      gl.uniform3fv(center,p.center);
      gl.uniform3f(right,p.z*p.width/2,0,-p.x*p.width/2);
      gl.uniform2fv(leftDot,dots.left || [-50,-50]);
      gl.uniform2fv(rightDot,dots.right || [-50,-50]);
      for (const eye of pose.views) {
        const v=layer.getViewport(eye);
        gl.viewport(v.x,v.y,v.width,v.height);
        gl.uniformMatrix4fv(projection,false,eye.projectionMatrix);
        gl.uniformMatrix4fv(view,false,eye.transform.inverse.matrix);
        gl.drawArrays(gl.TRIANGLE_STRIP,0,4);
      }
    },
    dispose(){ scene?.dispose(); gl.deleteTexture(texture); gl.deleteBuffer(buffer); gl.deleteProgram(program); }
  };
}

export async function immerse(createUI, fail) {
  if (!navigator.xr || !window.XRWebGLLayer) throw Error('WebXR недоступен');
  const session = await navigator.xr.requestSession('immersive-vr');
  const events = new AbortController();
  const on = (target,name,fn)=>target.addEventListener(name,fn,{signal:events.signal});
  let ui, gpu, panel, grip, ended=false;
  function cleanup() {
    if (ended) return;
    ended=true;
    events.abort();
    gpu?.dispose();
    ui?.dispose();
  }
  const exit = ()=>session.end().catch(cleanup);
  session.addEventListener('end',cleanup,{once:true});
  try {
    const surface=document.createElement('canvas');
    const gl=surface.getContext('webgl',{xrCompatible:true,alpha:false});
    if (!gl) throw Error('WebGL недоступен');
    if (gl.makeXRCompatible) await gl.makeXRCompatible();
    const space=await session.requestReferenceSpace('local');
    if (ended) return;
    const layer=new XRWebGLLayer(session,gl,{depth:true,ignoreDepthValues:true});
    session.updateRenderState({baseLayer:layer});
    gpu=renderer(gl);
    ui=createUI(exit);
    const states=new WeakMap();
    const center=()=>{ panel=null; grip=null; };
    on(space,'reset',center);
    on(surface,'webglcontextlost',()=>{exit(); fail(Error('Сбой WebGL'));});
    const ray=(frame,src)=>frame.getPose(src.targetRaySpace,space)?.transform.matrix;
    on(session,'selectstart',e=>{
      const m=ray(e.frame,e.inputSource);
      const point=panel && m && hit(panel,m);
      if(ui.looking) { ui.command('back');center();return; }
      if (point && !grip) ui.press(...point);
    });
    on(session,'squeezestart',e=>{
      const m=ray(e.frame,e.inputSource);
      if (m && panel) grip={src:e.inputSource,start:Array.from(m.slice(12,15)),origin:panel.center};
    });
    on(session,'squeezeend',e=>{ if (grip?.src===e.inputSource) grip=null; });
    on(session,'inputsourceschange',e=>{ if (grip && Array.from(e.removed).includes(grip.src)) grip=null; });
    const input={
      command(action){
        if (ui.looking) {ui.command('back');center();}
        else if (action==='center') center();
        else if (panel && !ui.typing && ['left','right'].includes(action))
          panel.width=Math.max(1.2,Math.min(3,panel.width+(action==='right'?.1:-.1)));
        else ui.command(action);
      },
      scroll:ui.scroll
    };
    function frame(time,f) {
      if (ended) return;
      try {
        const pose=f.getViewerPose(space);
        if (pose && session.visibilityState!=='hidden') {
          const dots={};
          panel ||= anchor(pose.transform.matrix);
          for (const src of session.inputSources) {
            const m=ray(f,src);
            const state=states.get(src)||{};
            states.set(src,state);
            if (session.visibilityState==='visible') controls(src,state,time,input);
            panel ||= anchor(pose.transform.matrix);
            if (!m) continue;
            if (grip?.src===src) panel.center=grip.origin.map((v,i)=>v+m[12+i]-grip.start[i]);
            dots[src.handedness==='left'?'left':'right']=hit(panel,m);
          }
          gpu.draw(layer,pose,panel,dots,ui.paint(),ui,time);
        }
        session.requestAnimationFrame(frame);
      } catch(error) { exit(); fail(error); }
    }
    session.requestAnimationFrame(frame);
  } catch(error) { cleanup(); await exit(); throw error; }
}
