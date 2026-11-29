import session from 'express-session';
import fs from 'node:fs/promises';
import path from 'node:path';
export class FileSessionStore extends session.Store {
 constructor(directory){super();this.directory=directory;this.pending=new Map();}
 file(sid){if(!/^[A-Za-z0-9_-]{10,200}$/.test(sid))throw new Error('Invalid session ID');return path.join(this.directory,sid+'.json');}
 get(sid,callback){Promise.resolve(this.pending.get(sid)).then(()=>fs.readFile(this.file(sid),'utf8')).then(text=>{const data=JSON.parse(text);if(data.cookie?.expires&&Date.parse(data.cookie.expires)<Date.now())return this.destroy(sid,()=>callback(null,null));callback(null,data);}).catch(e=>callback(e.code==='ENOENT'?null:e,null));}
 enqueue(sid,operation,callback){const work=(this.pending.get(sid)||Promise.resolve()).catch(()=>{}).then(operation);this.pending.set(sid,work);work.then(()=>callback?.(),error=>callback?.(error)).finally(()=>{if(this.pending.get(sid)===work)this.pending.delete(sid);});}
 set(sid,data,callback){const filename=this.file(sid),temp=filename+'.'+Math.random().toString(16).slice(2)+'.tmp',text=JSON.stringify(data);this.enqueue(sid,async()=>{try{await fs.mkdir(this.directory,{recursive:true,mode:0o700});await fs.writeFile(temp,text,{mode:0o600});for(let attempt=0;;attempt++){try{await fs.rename(temp,filename);break;}catch(error){if(!['EPERM','EBUSY','EACCES'].includes(error.code)||attempt>=7)throw error;await new Promise(resolve=>setTimeout(resolve,10*(attempt+1)));}}}catch(error){await fs.unlink(temp).catch(()=>{});throw error;}},callback);}
 destroy(sid,callback){this.enqueue(sid,()=>fs.unlink(this.file(sid)).catch(error=>{if(error.code!=='ENOENT')throw error;}),callback);}
 touch(sid,data,callback){this.set(sid,data,callback);}
}
