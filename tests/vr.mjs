import assert from 'node:assert/strict';
import {anchor, hit, controls} from '../xr.mjs';

const m=[1,0,0,0,0,1,0,0,0,0,1,0,0,1.6,0,1];
const plane=anchor(m);
m[13]-=.09;
assert.deepEqual(hit(plane,m),[800,480]);
m[12]=2;
assert.equal(hit(plane,m),undefined);
m[12]=0;
m[10]=-1;
assert.equal(hit(plane,m),undefined);
m[10]=0;
m[8]=1;
const rotated=anchor(m);
m[13]-=.09;
assert.deepEqual(hit(rotated,m),[800,480]);
const history=[];
const ui={command:x=>history.push(x),scroll:(d,left)=>history.push([d,left])};
for (const handedness of ['left','right']) {
  const pad={mapping:'xr-standard',axes:[0,0,0,0],buttons:[]};
  const source={handedness,gamepad:pad},state={};
  for(let i=3;i<=5;i++){
    pad.buttons[i]={pressed:true};
    controls(source,state,1,ui);
    controls(source,state,2,ui);
    pad.buttons[i].pressed=false;
  }
  pad.axes[3]=-1;
  controls(source,state,10,ui);
  controls(source,state,15,ui);
}
assert.deepEqual(history,['previous','add','center',[-1,true],'next','accept','back',[-1,false]]);

export async function testVR(query,click) {
  // Use real WebGL, with synthetic XR poses and a pair of viewports.
  await query(`(()=>{
    const session=window.testSession=new EventTarget();
    const m=new DOMMatrix().toFloat32Array();
    const controller={targetRaySpace:{},handedness:'right',gamepad:{mapping:'xr-standard',axes:[0,0,0,0],buttons:[]}};
    // A short far plane intentionally clips a conventional 58 m sky dome.
    const views=[0,1].map(i=>({
      x:i*150,
      transform:{inverse:{matrix:new DOMMatrix().translate(i?-.032:.032,0,0).toFloat32Array()}},
      projectionMatrix:new Float32Array([.95,0,0,0, 0,.95,0,0, 0,0,-1.01,-1, 0,0,-.201,0])
    }));
    const frame={getViewerPose:()=>({transform:{matrix:m},views}),getPose:()=>({transform:{matrix:m}})};
    Object.assign(session,{
      inputSources:[controller],visibilityState:'visible',views:0,
      requestReferenceSpace:async()=>new EventTarget(),updateRenderState(){},
      requestAnimationFrame(fn){this.tick=()=>fn(100,frame)},
      async end(){ this.dispatchEvent(new Event('end'));this.ended=true; },
      button(i){ controller.gamepad.buttons[i]={pressed:true};this.tick();controller.gamepad.buttons[i].pressed=false;this.tick(); },
      press(x,y){
        m[12]=(x-800)*2.05/1600;
        m[13]=(480-y)*2.05/1600-.09;
        this.dispatchEvent(Object.assign(new Event('selectstart'),{frame,inputSource:controller}));
        m[12]=m[13]=0;
        this.tick();
      }
    });
    Object.defineProperty(navigator,'xr',{configurable:true,value:{requestSession:async type=>type==='immersive-vr'?session:null}});
    window.XRWebGLLayer=class {
      constructor(s,gl){ this.framebuffer=null;session.gl=gl; }
      getViewport(eye){session.views++;return {x:eye.x,y:0,width:150,height:150}}
    };
    const upload=WebGLRenderingContext.prototype.texSubImage2D;
    session.tiles=[];session.restoreUpload=()=>{WebGLRenderingContext.prototype.texSubImage2D=upload;};
    WebGLRenderingContext.prototype.texSubImage2D=function(...args){
      if(this===session.gl && args[4]===1408 && args[5]===1024)session.tiles.push(args.slice(2,4));
      return upload.apply(this,args);
    };
    WebGLRenderingContext.prototype.makeXRCompatible=async()=>{};
  })()`);
  await click('.top-actions [data-action=vr]');
  assert.equal(await query("typeof testSession.tick"),'function');
  assert.equal(await query("testSession.tick();testSession.views"),2);
  assert.equal(await query("testSession.gl.getError()"),0);
  const title=await query("document.querySelector('#document-title').textContent");
  for(const [x,y,button,expected] of [[94,485,5,title],[94,485,4,title+'й'],[1470,775,4,title]]){
    await query("testSession.press(500,50)");
    await query(`testSession.press(${x},${y});testSession.button(${button})`);
    assert.equal(await query("document.querySelector('#document-title').textContent"),expected);
  }
  await query("testSession.press(910,50)");
  assert.equal(await query("localStorage.getItem('list:winter')"),'on');
  const eyes = await query(`(async()=>{
    testSession.press(1180,50);
    const gl=testSession.gl;
    const pixels=new Uint8Array(150*150*4);
    function measure(x){
      gl.readPixels(x,0,150,150,gl.RGBA,gl.UNSIGNED_BYTE,pixels);
      const colors=new Set();
      let lit=0, panel=0;
      for(let i=0;i<pixels.length;i+=4){
        const [r,g,b]=pixels.subarray(i,i+3);
        if(b>75 && g>50)lit++;
        if(r===10 && g===19 && b===34)panel++;
        colors.add(r*65536+g*256+b);
      }
      return {lit,colors:colors.size,panel};
    }
    let frames;
    for(let i=0;i<60;i++){
      await new Promise(resolve=>setTimeout(resolve,35));
      testSession.tick();
      frames=[measure(0),measure(150)];
      if(testSession.tiles.length===4 && frames.every(f=>f.colors>3000))break;
    }
    testSession.button(5);
    return {frames,restored:[measure(0),measure(150)]};
  })()`);
  assert.deepEqual(await query('testSession.tiles'),[[0,0],[1408,0],[0,1024],[1408,1024]]);
  for(const eye of eyes.frames){
    assert(eye.lit>18000 && eye.colors>3000,'Missing panorama '+JSON.stringify(eyes));
  }
  for(const eye of eyes.restored){
    assert(eye.panel>100 && eye.lit>9000,'Missing notebook or background '+JSON.stringify(eyes));
  }
  console.log('Winter XR pixels',JSON.stringify(eyes));
  assert(await query("!testSession.ended && testSession.gl.getError()===0"));
  await query("testSession.press(670,700);testSession.press(430,230);testSession.button(5);testSession.button(5)");
  assert.equal(await query("document.querySelector('#document-title').textContent"),title);
  await query("testSession.press(1400,50)");
  assert(await query('testSession.ended && testSession.gl.getError()===0'));
  await query('testSession.restoreUpload();delete navigator.xr');
  await click('.top-actions [data-action=vr]');
  await click('[data-action=vr-demo]');
  assert(await query("document.querySelector('.vr-panel canvas').width===1600"));
  assert(await query("!!document.querySelector('.vr-panel.winter .winter-preview:not([hidden])')"));
  await query("document.querySelector('.vr-panel').close()");
}
