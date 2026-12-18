import {deflateRawSync,gzipSync} from 'node:zlib';
import {MAX_LIBRARY_BYTES} from '../src/features/requests/services/sandboxLibraryCodec.js';

// Pack independently so only requested packages are inflated. Prefer original
// source for tiny/incompressible inputs or when gzip transfer would grow too far.
export function packLibrarySource(source){
  const input=Buffer.from(source,'utf8');
  if(input.length>MAX_LIBRARY_BYTES)throw Error('Sandbox library exceeds 3 MiB byte limit');
  if(input.toString('utf8')!==source)return source;
  const packed={size:input.length,block:deflateRawSync(input,{level:9}).toString('base64')};
  const raw=JSON.stringify(source),encoded=JSON.stringify(packed);
  return encoded.length<raw.length&&gzipSync(encoded).length<=gzipSync(raw).length*1.08?packed:source;
}
