import React,{createElement,useMemo} from 'react';
import {Link,useLocation} from 'react-router-dom';
export function Status({loading,error,children}){if(loading)return <p className="request-status" role="status">불러오는 중…</p>;if(error)return <div className="request-status" role="alert">{error.message}</div>;return children;}
export function RichText({html='',className=''}){
 const nodes=useMemo(()=>{
  const document=new DOMParser().parseFromString(String(html),'text/html');
  const blocked=new Set(['SCRIPT','STYLE','OBJECT','EMBED','FORM','INPUT','BUTTON','LINK','META','BASE']);
  const convert=(node,key)=>{if(node.nodeType===3)return node.textContent;if(node.nodeType!==1||blocked.has(node.tagName))return null;
   const props={key};for(const attr of node.attributes){let name=attr.name,value=attr.value;if(/^on/i.test(name)||name==='srcdoc')continue;if(['href','src','poster'].includes(name)&&! /^(?:https?:|mailto:|tel:|\/|#)/i.test(value))continue;
    if(name==='style'){props.style=Object.fromEntries(value.split(';').map(v=>v.split(/:(.*)/s).slice(0,2)).filter(([k,v])=>k&&v&&!/url\(|expression\(/i.test(v)).map(([k,v])=>[k.trim().replace(/-([a-z])/g,(_,c)=>c.toUpperCase()),v.trim()]));continue;}
    name=({class:'className',colspan:'colSpan',rowspan:'rowSpan',frameborder:'frameBorder',allowfullscreen:'allowFullScreen',tabindex:'tabIndex'})[name]||name;props[name]=value;
   }
   if(node.tagName==='IFRAME'&&!/^https:\/\/(?:www\.youtube\.com|player\.vimeo\.com)\//.test(props.src||''))return null;
   if(node.tagName==='A'&&props.target==='_blank')props.rel='noopener noreferrer';
   const voids=['IMG','BR','HR','SOURCE','WBR','COL'];return createElement(node.tagName.toLowerCase(),props,...(voids.includes(node.tagName)?[]:[...node.childNodes].map(convert)));
  };return [...document.body.childNodes].map(convert);
 },[html]);return <div className={'rich-content '+className}>{nodes}</div>;
}
export function Pagination({total,scale=10,offset=0}){const location=useLocation();const page=Math.floor(Number(offset)/scale),count=Math.ceil(total/scale);if(count<2)return null;const url=index=>{const params=new URLSearchParams(location.search);params.set('offset',String(index*scale));return location.pathname+'?'+params;};const first=Math.max(0,Math.min(page-4,count-9));return <nav className="paginate" aria-label="페이지"><Link to={url(0)} aria-label="첫 페이지">«</Link><Link to={url(Math.max(0,page-1))} aria-label="이전 페이지">‹</Link>{Array.from({length:Math.min(9,count)},(_,i)=>first+i).map(index=><Link key={index} className={index===page?'active':''} aria-current={index===page?'page':undefined} to={url(index)}>{index+1}</Link>)}<Link to={url(Math.min(count-1,page+1))} aria-label="다음 페이지">›</Link><Link to={url(count-1)} aria-label="마지막 페이지">»</Link></nav>;}
export function PageFrame({title,wide=false,children}){return <main id="container"><div className="sub-title"><h2>{title}</h2></div><div id="contArea" className={wide?'wide':''}><div className="real-cont">{children}</div></div></main>;}
export const decode=value=>{const textarea=document.createElement('textarea');textarea.innerHTML=value||'';return textarea.value;};
export const textContent=value=>new DOMParser().parseFromString(value||'','text/html').body.textContent||'';
