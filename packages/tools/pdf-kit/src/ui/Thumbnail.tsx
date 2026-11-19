import {formatNumber} from '@repo/core';
import { useEffect, useRef, useState } from 'react';
import type { ArtifactRef, WorkspaceHost } from '@repo/core/contract';
import { resolveContent } from '@repo/core';
export interface PageItem { key: number; page: number; rotation: number; originalRotation: number }
interface Queue { current: Promise<unknown> }
/** Prime the visible first row without waiting for an observer; queue the rest lazily. */
/** With `input`, the picture is the first page of that one file (for file lists) rather than a page of the whole selection. */
export function Thumbnail({host,page,queue,active,input,compact}:{host:WorkspaceHost;page:PageItem;queue:Queue;active:boolean;input?:ArtifactRef;compact?:boolean}) {
  const c=resolveContent(host.manifest,host.locale),root=useRef<HTMLDivElement>(null),preview=useRef<HTMLImageElement>(null);
  const [data,setData]=useState<Blob>(),[failed,setFailed]=useState(false);
  useEffect(()=>{
    if(!data || !preview.current)return;
    const image=preview.current,url=URL.createObjectURL(data);image.src=url;
    // Detach the image before releasing its URL, including when a page is
    // removed or processing pauses previews while an image is still loading.
    return()=>{image.removeAttribute('src');URL.revokeObjectURL(url);};
  },[data]);
  useEffect(()=>{
    let disposed=false,version=0,scheduled=false;
    setData(undefined);setFailed(false);
    const clear=()=>{scheduled=false;version++;setData(undefined);};
    const render=()=>{
      if(scheduled)return;scheduled=true;
      const token=++version;
      queue.current=queue.current.catch(()=>{}).then(async()=>{
        if(disposed || token!==version || !active)return;
        let ref:ArtifactRef|undefined;
        try {
          const result=await host.run('thumbnail',{inputs:input?[input]:host.inputs,params:{page:page.page}});ref=result.outputs[0];
          if(!ref || disposed || token!==version)return;
          const data=await host.files.read(ref);
          if(disposed || token!==version)return;
          setData(new Blob([new Uint8Array(data)],{type:'image/png'}));
        }catch{if(!disposed && token===version)setFailed(true);}
        finally{if(ref)await host.files.remove(ref.id);}
      });
    };
    const observer=new IntersectionObserver(entries=>{if(entries[0]?.isIntersecting)render();else clear();},{rootMargin:'80px'});
    if(active && root.current){
      const rect=root.current.getBoundingClientRect(),first=root.current.closest('ol')?.querySelector('.pdf-thumbnail')?.getBoundingClientRect();
      if(rect.height>0 && rect.top===first?.top && rect.bottom>0 && rect.top<window.innerHeight)render();
      observer.observe(root.current);
    }
    return()=>{disposed=true;observer.disconnect();};
  },[host,page.page,active,input?.id]);
  return <div className={compact?'pdf-thumbnail pdf-thumbnail-small':'pdf-thumbnail'} ref={root}>{data ? <img ref={preview} alt={c.ui.preview!.replace('{n}',formatNumber(page.page,host.locale))} style={{transform:`rotate(${page.rotation}deg)`}} /> : <span>{failed ? c.ui.previewError : c.ui.preview!.replace('{n}',formatNumber(page.page,host.locale))}</span>}</div>;
}
