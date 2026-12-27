import {prepareModel,identify} from './recognition.js';

let active=null;
self.postMessage({type:'ready'});
self.onmessage=async ({data})=>{
  if (data.type==='cancel') {
    if (active?.id===data.id) active.controller.abort();
    return;
  }
  const {id,method,samples,remembered,base,starts}=data;
  if (active) {
    self.postMessage({id,type:'error',name:'Error',message:'Recognition is already in progress.'});
    return;
  }
  const controller=new AbortController();
  active={id,controller};
  const update=(...args)=>self.postMessage({id,type:'progress',args});
  try {
    const value=method==='prepare'
      ? (await prepareModel(update,controller.signal,base),null)
      : await identify(samples,update,remembered,controller.signal,base,starts);
    self.postMessage({id,type:'result',value});
  } catch(error) {
    self.postMessage({id,type:'error',name:error.name,message:error.message || 'Recognition interrupted.'});
  } finally {active=null;}
};
