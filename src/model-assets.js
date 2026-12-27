import {throwIfCancelled} from '../mobile/src/operation.js';

// The pinned complete model is about 85 MB. Refuse an unexpectedly oversized
// response before allocating it, including when a mirror omits Content-Length.
const MAX_MODEL_BYTES=128*1024*1024;
export async function readModelResponse(response,report,signal) {
  const encoding=response.headers.get('content-encoding');
  const length=Number(response.headers.get('content-length'));
  const total=(!encoding || encoding==='identity') && Number.isSafeInteger(length) && length>0 ? length : 0;
  if (total>MAX_MODEL_BYTES) throw new Error('Unexpected model file size.');
  report(0,total);
  if (!response.body) {
    const bytes=await response.arrayBuffer();
    throwIfCancelled(signal);
    if (!bytes.byteLength || bytes.byteLength>MAX_MODEL_BYTES || (encoding==='identity' && total && bytes.byteLength!==total)) throw new Error('Unexpected model file size.');
    return bytes;
  }
  const reader=response.body.getReader();
  const cancel=()=>{void reader.cancel().catch(()=>{});};
  signal?.addEventListener('abort',cancel,{once:true});
  // Known-length assets (notably ONNX) fill their final buffer directly.
  let result=null;
  let chunks=null;
  let progressTotal=total;
  let received=0,complete=false;
  try {
    result=total ? new Uint8Array(total) : null;
    chunks=result ? null : [];
    while (true) {
      throwIfCancelled(signal);
      const {done,value}=await reader.read();
      throwIfCancelled(signal);
      if (done) break;
      const next=received+value.byteLength;
      if (next>MAX_MODEL_BYTES) throw new Error('Unexpected model file size.');
      if (result && next>result.length) {
        // Cross-origin mirrors may expose compressed Content-Length without
        // exposing Content-Encoding. Degrade to unknown-length buffering.
        if (encoding==='identity') throw new Error('Unexpected model file size.');
        chunks=[result.subarray(0,received)];result=null;progressTotal=0;
      }
      if (result) result.set(value,received);
      else chunks.push(value);
      received=next;
      report(received,progressTotal);
    }
    if (!received || (encoding==='identity' && total && received!==total)) throw new Error('Model file was incomplete.');
    complete=true;
    if (result) return received===result.length?result.buffer:result.buffer.slice(0,received);
    return await new Blob(chunks).arrayBuffer();
  } finally {
    signal?.removeEventListener('abort',cancel);
    if (!complete) await reader.cancel().catch(()=>{});
    reader.releaseLock();
  }
}
