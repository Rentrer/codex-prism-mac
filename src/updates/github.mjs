/* Codex Prism · GPL-3.0-only · Only reached by a manual Dock action. */
import {ASSET,PROJECT,LIMIT,digest,validVersion} from './release.mjs';
import {setTimeout as wait} from 'node:timers/promises';

const api='https://api.github.com/repos/'+PROJECT+'/releases/';
const storage=new Set(['release-assets.githubusercontent.com','objects.githubusercontent.com']);
const headers={'User-Agent':'Codex-Prism-Updater','X-GitHub-Api-Version':'2022-11-28'};

async function read(url,binary,limit,request) {
  const signal=AbortSignal.timeout(binary?20000:10000);
  const init={redirect:'manual',credentials:'omit',referrerPolicy:'no-referrer',signal,
    headers:{...headers,Accept:binary?'application/octet-stream':'application/vnd.github+json'}};
  // One retry per user action, sharing the original deadline across both
  // hosts. Never retry rate limits, verification failures or redirects.
  let retried=false;
  async function get(address,options) {
    const result=await request(address,options);
    if (retried || ![502,503,504].includes(result.status) || result.headers.has('retry-after')) return result;
    retried=true;
    await result.body?.cancel();
    await wait(300,undefined,{signal});
    return request(address,options);
  }
  let response=await get(url,init);
  if(binary && [301,302,303,307,308].includes(response.status)){
    await response.body?.cancel();
    const dest=new URL(response.headers.get('location'));
    if(dest.protocol!=='https:'||dest.port||dest.username||dest.password||!storage.has(dest.hostname)) throw Error('redirect');
    response=await get(dest.href,{...init,headers:{Accept:'application/octet-stream'}});
  }
  if(!response.ok || !response.body || Number(response.headers.get('content-length'))>limit){
    await response.body?.cancel();
    if(!binary && response.status===404) throw Error('unpublished');
    if(response.status===429 || (response.status===403 &&
      (response.headers.get('x-ratelimit-remaining')==='0'||response.headers.has('retry-after')))) throw Error('rate');
    if(response.status===403)throw Error('denied');
    throw Error('download');
  }
  let size=0;
  const chunks=[];
  for await(const bytes of response.body){
    size+=bytes.byteLength;
    if(size>limit) throw Error('limit');
    chunks.push(bytes);
  }
  return Buffer.concat(chunks);
}

export async function latest(request=fetch){
  const raw=await read(api+'latest',false,512*1024,request);
  const release=JSON.parse(raw.toString('utf8'));
  const version=typeof release.tag_name==='string'?release.tag_name.replace(/^v/,''):'';
  if(!validVersion(version)||release.draft!==false||release.prerelease!==false) throw Error('incompatible');
  const asset=Array.isArray(release.assets)&&release.assets.find(x=>x?.name===ASSET && x.state==='uploaded');
  if(!asset || !Number.isSafeInteger(asset.id)||asset.id<1 || !Number.isSafeInteger(asset.size)||
      asset.size<1 || asset.size>LIMIT || (asset.digest!=null && !/^sha256:[a-f0-9]{64}$/.test(asset.digest))) {
    return {version,manual:true};
  }
  // Never follow URLs supplied by a renderer or by release text.
  return {version,id:asset.id,size:asset.size,digest:asset.digest};
}
export async function download(asset,request=fetch){
  const bytes=await read(api+'assets/'+asset.id,true,asset.size,request);
  if(bytes.length!==asset.size || (asset.digest && asset.digest!==digest(bytes))) throw Error('integrity');
  return new TextDecoder('utf-8',{fatal:true}).decode(bytes);
}

// Rate-limit-free release tag check using github.com/releases/latest 302 Location.
export async function latestReleaseTag(request=fetch){
  const url='https://github.com/'+PROJECT+'/releases/latest';
  const signal=AbortSignal.timeout(10000);
  const init={
    redirect:'manual',
    credentials:'omit',
    referrerPolicy:'no-referrer',
    signal,
    headers:{'User-Agent':'Codex-Prism-Updater'},
  };
  let retried=false;
  async function get(address){
    const res=await request(address,init);
    if(retried || ![502,503,504].includes(res.status) || res.headers.has('retry-after')) return res;
    retried=true;
    await res.body?.cancel?.();
    await wait(300,undefined,{signal});
    return request(address,init);
  }
  const response=await get(url);
  await response.body?.cancel?.();
  if([301,302,303,307,308].includes(response.status)){
    const loc=response.headers.get('location')||'';
    const dest=new URL(loc,'https://github.com');
    const prefix='/'+PROJECT+'/releases/tag/';
    if(dest.protocol!=='https:' || dest.hostname!=='github.com') throw Error('redirect');
    if(dest.pathname==='/'+PROJECT+'/releases' || dest.pathname==='/'+PROJECT+'/releases/') throw Error('unpublished');
    if(!dest.pathname.startsWith(prefix)) throw Error('incompatible');
    const rawTag=decodeURIComponent(dest.pathname.slice(prefix.length).replace(/\/+$/,''));
    const version=rawTag.replace(/^v/,'');
    if(!validVersion(version)) throw Error('incompatible');
    return {
      version,
      releaseUrl:'https://github.com/'+PROJECT+'/releases/tag/v'+version,
    };
  }
  if(response.status===404) throw Error('unpublished');
  if(response.status===429 || (response.status===403 &&
    (response.headers.get('x-ratelimit-remaining')==='0' || response.headers.has('retry-after')))) throw Error('rate');
  if(response.status===403) throw Error('denied');
  throw Error('network');
}
