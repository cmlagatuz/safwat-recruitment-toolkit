import { generate } from './render.mjs';

// Only forward the verified caller's bearer token. Every read is executed under
// the user's own permissions, including each individual private document.
const base=Deno.env.get('SUPABASE_URL')!;
const key=Deno.env.get('SUPABASE_ANON_KEY')!;
const allowed=new Set(['https://safwahr-workspace.web.app','https://safwahr-workspace.firebaseapp.com',
  'https://safwat-recruitment-toolkit.web.app','https://safwat-recruitment-toolkit.firebaseapp.com']);
Deno.serve(async(req:Request)=>{
  const origin=req.headers.get('origin')||'';
  if(origin&&!allowed.has(origin))return new Response(null,{status:403});
  const headers={'Access-Control-Allow-Origin':origin||'null','Vary':'Origin',
    'Access-Control-Allow-Headers':'authorization,apikey,content-type,x-client-info','Access-Control-Allow-Methods':'POST, OPTIONS',
    'Cache-Control':'private, no-store','X-Content-Type-Options':'nosniff'};
  if(req.method==='OPTIONS')return new Response(null,{headers,status:204});
  const authorization=req.headers.get('authorization');
  if(req.method!=='POST'||!authorization?.startsWith('Bearer '))return new Response(null,{headers,status:401});
  const auth={authorization,apikey:key};
  const abort=new AbortController();
  req.signal.addEventListener('abort',()=>abort.abort(),{once:true});
  const signal=abort.signal;
  try{
    const identity=await fetch(base+'/auth/v1/user',{headers:auth,signal});
    if(!identity.ok)return new Response(null,{headers,status:401});
    const actor=(await identity.json()).id;
    const spec=await req.json();
    if(!actor||!spec||typeof spec!=='object'||JSON.stringify(spec).length>65000)return new Response(null,{headers,status:400});
    async function rpc(fn:string,args:unknown){
      const res=await fetch(base+'/rest/v1/rpc/'+fn,{method:'POST',headers:{...auth,'Content-Type':'application/json'},
        body:JSON.stringify({spec:args}),signal});
      if(!res.ok)throw Error('Report unavailable');
      return await res.json();
    }
    const api={
      page:(args:{section:string})=>rpc(['cr','agencies','stages','deployments','leaderboard'].includes(args.section)?'safwat_analysis_page':'safwat_report_page',args),
      tool:(args:Record<string,unknown>)=>rpc('safwat_staff_tool',{...args,actor}),
      async document(path:string){
        const res=await fetch(base+'/storage/v1/object/authenticated/visa-pdfs/'+path.split('/').map(encodeURIComponent).join('/'),{headers:auth,signal});
        if(!res.ok||!res.body||!res.headers.get('content-type')?.startsWith('application/pdf'))throw Error('Attachment unavailable');
        return res.body;
      }
    };
    const data=generate(spec,api);
    const encoder=new TextEncoder();
    // A completion trailer distinguishes a complete download from a gateway
    // truncation. The client removes it before closing the local file.
    const stream=new ReadableStream({
      async pull(controller){
        try{
          const chunk=await data.next();
          if(chunk.done){controller.enqueue(encoder.encode('SAFWAT-FILE-DONE-v1'));controller.close();return;}
          controller.enqueue(typeof chunk.value==='string'?encoder.encode(chunk.value):chunk.value);
        }catch{controller.error(Error('Incomplete export'));abort.abort();}
      },
      cancel(){abort.abort();}
    });
    return new Response(stream,{headers:{...headers,'Content-Type':'application/octet-stream'}});
  }catch{return new Response(null,{headers,status:400});}
});
