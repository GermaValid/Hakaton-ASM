// Shared geometry for both eyes. Coordinates in metres, Y up.
const columns=192, rows=128, domeVertices=columns*rows*6, flakes=740;
export function taiga() {
  let seed=739;
  const rand=()=> (seed=seed*16807%2147483647)/2147483647;
  const {sin,cos,PI}=Math, tau=2*PI;
  const data=[];
  let motion=0;
  const ring=(x,y,z,r,a,depth=r)=>[x+r*cos(a),y,z+depth*sin(a)];
  function tri(a,b,c,color,shade=1) {
    const rgb=[color>>16,(color>>8)&255,color&255].map(n=>n*shade/255);
    for(const v of [a,b,c]) data.push(...v,...rgb,motion);
    if(motion<1 || motion>4 || color===0x151721 || color===0x211d21)return;
    // Short, tapered guard hairs break the silhouette and catch rim light.
    for(let i=0;i<3;i++){
      const u=rand(),v=rand()*(1-u);
      const [x,y,z]=a.map((p,j)=>p+u*(b[j]-p)+v*(c[j]-p));
      const length=.009+rand()*.035;
      const light=.7+rand()*.53;
      const fur=rgb.map(k=>k*light);
      data.push(x-.009,y,z,...fur,motion,x+.009,y,z+.004,...fur,motion,
        x-.012,y-length,z+(rand()-.5)*.032,...fur,motion);
    }
  }
  function oval(x,y,z,w,h,d,color,n=8){
    const point=(i,j)=>ring(x,y+h*sin(j),z,w*cos(j),tau*i/n,d*cos(j));
    for(let i=0;i<n;i++) for(let j=-5;j<5;j++){
      const lo=j*PI/10,hi=lo+PI/10;
      const a=point(i,lo),b=point(i+1,lo),c=point(i,hi),e=point(i+1,hi);
      const shade=.83+.11*sin(lo)+.14*sin(tau*i/n);
      if(j>-5)tri(a,b,c,color,shade);
      if(j<4)tri(c,b,e,color,shade);
    }
  }
  // Project the lake onto the horizontal plane for stereo parallax. Beyond
  // the shoreline the mesh curves up to a dome. UVs follow the original rays.
  function landscape(u,v){
    const az=tau*(u-.5),el=PI*(.5-v);
    const radius=1/Math.max(1/58,-sin(el)/1.55);
    return [radius*cos(el)*sin(az),1.55+radius*sin(el),-radius*cos(el)*cos(az),u,v,.5+.5*Math.tanh(5.1*(v-.5)), -1];
  }
  for(let i=0;i<columns;i++)for(let j=0;j<rows;j++){
    const a=landscape(i/columns,j/rows),b=landscape((i+1)/columns,j/rows);
    const c=landscape(i/columns,(j+1)/rows),d=landscape((i+1)/columns,(j+1)/rows);
    data.push(...a,...b,...c,...c,...b,...d);
  }
  // Body, shoulder hump, muzzle, round ears, haunches and paws.
  function bear(x,z,s,id){
    function part(a,b,c,w,h,d,color=0x503934,n=20){
      oval(x+a*s,b*s,z+c*s,w*s,h*s,d*s,color,n);
    }
    motion=id;
    part(-.14,.86,0,.92,.57,.45);
    part(.4,1.08,0,.48,.41,.42);
    part(.62,.95,0,.51,.425,.375);
    part(.96,.93,0,.38,.345,.33,0x634535);
    part(1.2,.815,0,.265,.145,.2,0x936b50);
    part(1.408,.84,0,.085,.075,.121,0x211d21);
    for(const side of [-1,1]){
      part(.85,1.21,side*.215,.104,.125,.09,0x392827);
      part(1.17,.975,side*.255,.037,.036,.03,0x151721);
      for(const end of [-1,1]){
        const a=.57*end-.065;
        motion=id+side*end*.25;
        part(a,.68,side*.246,.295,.496,.191,0x533527);
        part(a-.024,.313,side*.261,.159,.315,.147,0x422c26);
        part(a+.045,.10,side*.261,.213,.096,.162,0x302227);
      }
    }
    motion=0;
  }
  bear(-8.2,-8.6,1,2);
  bear(-10.2,-8.25,.62,3);
  motion=5;
  for(let i=0;i<flakes;i++){
    const x=rand()*32-16,y=rand()*13,z=rand()*32-16,r=.011+rand()*.018;
    data.push(x-r,y-r,z,-1,-1,0,5,x+3*r,y-r,z,3,-1,0,5,x-r,y+3*r,z,-1,3,0,5);
  }
  return new Float32Array(data);
}

export function winterScene(gl) {
  const program=gl.createProgram();
  function shader(type,source){
    const obj=gl.createShader(type);
    gl.shaderSource(obj,source);
    gl.compileShader(obj);
    if(!gl.getShaderParameter(obj,gl.COMPILE_STATUS))throw Error(gl.getShaderInfoLog(obj));
    gl.attachShader(program,obj);
    gl.deleteShader(obj);
  }
  shader(gl.VERTEX_SHADER,`
    attribute vec3 point, tint;
    attribute float motion;
    uniform mat4 projection, view;
    uniform vec3 origin;
    uniform float time;
    varying vec3 color;
    varying vec3 surface;
    void main(){
      vec3 p=point;
      color=tint;
      surface=vec3(point.xz,motion);
      if(motion>4.){
        p.y=mod(p.y-time*.43,13.);
        p.x+=sin(time*.61+p.z)*.38;
        surface.xy=tint.xy;
        color=vec3(.94,.97,1.);
      }else if(motion>1.){
        float id=floor(motion+.5);
        float phase=time*1.35+id;
        float size=id<2.5?1.:.62;
        float x=(p.x+(id<2.5?8.2:10.2))/size;
        float neck=smoothstep(.55,1.48,x);
        p.y+=size*(.018*sin(phase)+neck*(.18*cos(phase)-.13));
        p.z+=size*neck*.12*sin(phase*.74);
        color*=.74+.28*p.y/size;
        color+=vec3(.11,.065,.028)*smoothstep(1.05,1.42,p.y/size);
      }
      gl_Position=projection*view*vec4(p+origin,1.);
      // Background has its own pass and cannot be clipped by the headset's far plane.
      if(motion<0.)gl_Position.z=0.;
    }`);
  shader(gl.FRAGMENT_SHADER,`
    #ifdef GL_FRAGMENT_PRECISION_HIGH
    precision highp float;
    #else
    precision mediump float;
    #endif
    varying vec3 color;
    varying vec3 surface;
    uniform highp sampler2D panorama;
    uniform bool detailed;
    // The full horizon is 5632 px across. Two adjacent strips per row
    // keep the largest texture dimension below 4096 on mobile hardware.
    vec3 landscapeColor(vec2 uv) {
      if(!detailed)return texture2D(panorama,uv).rgb;
      float row=step(.5,uv.x);
      float u=clamp(uv.x*2.-row,.5/2816.,1.-.5/2816.);
      return texture2D(panorama,vec2(u,(row+color.z)*.5)).rgb;
    }
    // Keep a visible winter horizon during decoding or if a driver returns black.
    vec3 horizon(vec2 uv){
      float x=uv.x*180.;
      float peak=.47+.018*sin(uv.x*65.)+.009*cos(uv.x*108.);
      float trees=.5-.031*(1.-abs(fract(x)*2.-1.))*(.73+.26*cos(floor(x)*23.));
      vec3 sky=mix(vec3(.13,.36,.68),vec3(.99,.88,.79),smoothstep(.15,.49,uv.y));
      vec3 land=mix(sky,vec3(.68,.77,.87),step(peak,uv.y));
      land=mix(land,vec3(.14,.28,.37),step(trees,uv.y));
      return mix(land,mix(vec3(.38,.57,.72),vec3(.87,.93,1.),smoothstep(.5,.8,uv.y)),step(.5,uv.y));
    }
    float shadow(vec2 p,float scale){
      return 1.-smoothstep(.1,1.35,length(p*vec2(.73,1.58)/scale));
    }
    void main(){
      vec3 rgb=color;
      if(surface.z>4.){
        float alpha=(1.-smoothstep(.0,1.,length(surface.xy)))*smoothstep(.7,3.,1./gl_FragCoord.w);
        gl_FragColor=vec4(rgb,alpha*.8);
        return;
      }
      if(surface.z<0.){
        vec2 uv=color.xy;
        // The HD strips already meet across the rear meridian.
        float edge=min(uv.x,1.-uv.x);
        rgb=landscapeColor(uv);
        if(!detailed && edge<.021)rgb=mix(rgb,texture2D(panorama,vec2(1.-uv.x,uv.y)).rgb,
          .5*(1.-smoothstep(0.,.021,edge)));
        if(max(rgb.r,max(rgb.g,rgb.b))<.007)rgb=horizon(uv);
        rgb=mix(vec3(.05,.24,.5),rgb,smoothstep(.06,detailed ? .29 : .16,uv.y));
        rgb=mix(rgb,vec3(.79,.84,.95),smoothstep(detailed ? .71 : .87,.97,uv.y));
        vec2 a=surface.xy+vec2(8.2,8.6),b=surface.xy+vec2(10.2,8.25);
        float shade=shadow(a,1.)+shadow(b,.62);
        rgb*=1.-.55*shade;
      }
      gl_FragColor=vec4(rgb,1.);
    }`);
  gl.linkProgram(program);
  if(!gl.getProgramParameter(program,gl.LINK_STATUS))throw Error(gl.getProgramInfoLog(program));
  const texture=gl.createTexture();
  // A non-empty texture is required even for the procedural fallback in WebGL 1.
  gl.activeTexture(gl.TEXTURE0);
  gl.bindTexture(gl.TEXTURE_2D,texture);
  gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,1,1,0,gl.RGBA,gl.UNSIGNED_BYTE,new Uint8Array(4));
  gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
  for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE);
  let disposed=false, hd=null, ready=false, pending=null;
  const canvas=document.createElement('canvas');
  const ctx=canvas.getContext('2d',{alpha:false,willReadFrequently:true});
  async function decode(file){
    const urls=new Set([new URL(file,import.meta.url).href,new URL(file,document.baseURI).href]);
    for(const url of urls){
      try{
        const image=new Image();
        image.src=url;
        await image.decode();
        if(disposed)return;
        // Keep the CPU upload path for Quest. Decode one tile at a time.
        canvas.width=image.naturalWidth;
        canvas.height=image.naturalHeight;
        ctx.drawImage(image,0,0);
        return ctx.getImageData(0,0,canvas.width,canvas.height);
      }catch(error){console.warn('Лист VR: не удалось загрузить панораму',error);}
    }
  }
  async function prepare(){
    const files=['winter.webp'];
    if(gl.getParameter(gl.MAX_TEXTURE_SIZE)>=2816)
      for(const suffix of 'abcd')files.push('winter-'+suffix+'.webp');
    for(const [index,file] of files.entries()){
      const pixels=await decode(file);
      if(disposed)break;
      if(!pixels && !index)continue;
      if(!pixels || (index && (pixels.width!==1408 || pixels.height!==1024)))break;
      // Do not display a partial panorama. A failed HD load keeps the preview.
      const ok=await new Promise(resolve=>{pending={index,pixels,resolve};});
      if(!ok || disposed)break;
    }
    canvas.width=canvas.height=1;
  }
  function upload({index,pixels,resolve}){
    const bytes=new Uint8Array(pixels.data.buffer);
    if(!index){
      gl.bindTexture(gl.TEXTURE_2D,texture);
      gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,pixels.width,pixels.height,0,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
    }else{
      if(!hd){
        hd=gl.createTexture();
        if(!hd){resolve(false);return;}
        gl.bindTexture(gl.TEXTURE_2D,hd);
        gl.texImage2D(gl.TEXTURE_2D,0,gl.RGBA,2816,2048,0,gl.RGBA,gl.UNSIGNED_BYTE,null);
        gl.texParameteri(gl.TEXTURE_2D,gl.TEXTURE_MIN_FILTER,gl.LINEAR);
        for(const axis of [gl.TEXTURE_WRAP_S,gl.TEXTURE_WRAP_T])gl.texParameteri(gl.TEXTURE_2D,axis,gl.CLAMP_TO_EDGE);
      }
      gl.bindTexture(gl.TEXTURE_2D,hd);
      gl.texSubImage2D(gl.TEXTURE_2D,0,((index-1)%2)*1408,index>2?1024:0,1408,1024,gl.RGBA,gl.UNSIGNED_BYTE,bytes);
      if(gl.getError()!==gl.NO_ERROR){
        gl.deleteTexture(hd);
        hd=null;
        resolve(false);
        return;
      }
      ready=index===4;
    }
    resolve(true);
  }
  prepare();
  const mesh=taiga(), count=mesh.length/7;
  const buffer=gl.createBuffer();
  gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
  gl.bufferData(gl.ARRAY_BUFFER,mesh,gl.STATIC_DRAW);
  const fields=['point','tint','motion'].map(name=>gl.getAttribLocation(program,name));
  const location=name=>gl.getUniformLocation(program,name);
  const detailed=location('detailed');
  const projection=location('projection'),view=location('view'),origin=location('origin'),time=location('time');
  return {
    draw(proj,inverse,base,seconds){
      gl.useProgram(program);
      gl.activeTexture(gl.TEXTURE0);
      if(pending){
        upload(pending);
        pending=null;
      }
      gl.bindTexture(gl.TEXTURE_2D,ready?hd:texture);
      gl.uniform1i(detailed,ready?1:0);
      gl.bindBuffer(gl.ARRAY_BUFFER,buffer);
      fields.forEach((field,i)=>{
        gl.enableVertexAttribArray(field);
        gl.vertexAttribPointer(field,i===2?1:3,gl.FLOAT,false,28,i*12);
      });
      gl.uniformMatrix4fv(projection,false,proj);
      gl.uniformMatrix4fv(view,false,inverse);
      gl.uniform3fv(origin,base);
      gl.uniform1f(time,seconds);
      // The sky and lake must never compete with the notebook or use stale XR depth.
      gl.disable(gl.DEPTH_TEST);
      gl.drawArrays(gl.TRIANGLES,0,domeVertices);
      gl.enable(gl.DEPTH_TEST);
      gl.drawArrays(gl.TRIANGLES,domeVertices,count-flakes*3-domeVertices);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.SRC_ALPHA,gl.ONE_MINUS_SRC_ALPHA);
      gl.depthMask(false);
      gl.drawArrays(gl.TRIANGLES,count-flakes*3,flakes*3);
      gl.depthMask(true);
      gl.disable(gl.BLEND);
      fields.forEach(field=>gl.disableVertexAttribArray(field));
      gl.disable(gl.DEPTH_TEST);
    },
    dispose(){disposed=true; pending?.resolve(false); pending=null;gl.deleteTexture(hd);gl.deleteTexture(texture);gl.deleteProgram(program);gl.deleteBuffer(buffer);}
  };
}
