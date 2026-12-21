/* Codex Prism · GPL-3.0-only · Only reached by a manual Dock action. */
import { PROJECT, validVersion } from './release.mjs';
import { proxyFetch } from './proxy-fetch.mjs';
import { setTimeout as wait } from 'node:timers/promises';

// Rate-limit-free release tag check using github.com/releases/latest 302 Location.
export async function latestReleaseTag(request=proxyFetch){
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
      tag:rawTag,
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
