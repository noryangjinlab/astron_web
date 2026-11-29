import express from 'express';
import session from 'express-session';
import multer from 'multer';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {FileSessionStore} from './file-session-store.js';
import {cleanByLegacy} from './routes.js';
import {fail} from './writes.js';
import {installNativeApi} from './native-api.js';
export async function createApplication({root,repo,preview=false,dev=false,legacy:assetRoot,sessionDirectory}){
 const app=express();app.disable('x-powered-by');app.set('trust proxy','loopback');
 const legacy=path.resolve(assetRoot||process.env.LEGACY_ROOT||path.join(root,'public'));
 app.use((req,res,next)=>{const canonical=cleanByLegacy.get(req.path);if(canonical&&canonical!==req.path)return res.redirect(308,canonical+(req.url.includes('?')?req.url.slice(req.url.indexOf('?')):''));next();});
 app.use(express.urlencoded({extended:true,limit:'10mb'}));app.use(express.json({limit:'10mb'}));
 const sessions=session({name:'astron.sid',secret:process.env.SESSION_SECRET||crypto.randomBytes(32).toString('hex'),resave:false,saveUninitialized:false,store:preview?new session.MemoryStore():new FileSessionStore(sessionDirectory||path.join(root,'var/sessions')),cookie:{httpOnly:true,sameSite:'lax',secure:!preview&&process.env.NODE_ENV==='production',maxAge:8*3600000}});
 app.use('/api',sessions,(req,res,next)=>{req.session.csrf ||=crypto.randomBytes(24).toString('hex');res.set('Cache-Control','no-store');next();});
 app.use('/uploaded/board',sessions);app.use('/uploaded/online',sessions);
 app.use((req,res,next)=>{res.set('X-Content-Type-Options','nosniff');next();});
 const allowedUploads=new Set(['jpg','jpeg','png','gif','webp','pdf','txt','csv','zip','doc','docx','xls','xlsx','ppt','pptx','mp4']);
 const upload=multer({storage:multer.memoryStorage(),limits:{fileSize:20*1024*1024,files:12,fields:500},fileFilter:(req,file,callback)=>callback(allowedUploads.has(path.extname(file.originalname).slice(1).toLowerCase())?null:fail('지원하지 않는 첨부파일 형식입니다.'),true)}).any();
 const csrf=(req,res,next)=>{if(req.get('origin')){try{if(new URL(req.get('origin')).host!==req.get('host'))throw Error();}catch{return next(fail('잘못된 요청 출처입니다.',403));}}if(req.body?._csrf!==req.session.csrf&&req.get('x-csrf-token')!==req.session.csrf)return next(fail('요청이 만료되었습니다. 페이지를 새로고침해주세요.',403));next();};
 const readonly=(req,res,next)=>preview?next(fail('읽기 전용 미리보기입니다. 저장 및 관리자 기능은 운영 MySQL 설정 후 사용할 수 있습니다.',503)):next();
 app.get('/api/health',(req,res)=>res.json({ok:true,mode:preview?'read-only-preview':'mysql',framework:'React + Express',rendering:'native-react-components'}));
 installNativeApi(app,{repo,legacy,preview,upload,csrf,readonly});
 app.use('/api',(req,res)=>res.status(404).json({error:'API가 없습니다.'}));
 app.use('/assets',express.static(path.join(root,'dist/assets'),{maxAge:'1y',immutable:true}));
 app.get(/^\/(?:en\/)?sub\/astron_(?:ko|en)\.(?:ai|jpg)$/, (req,res)=>res.sendFile(path.join(legacy,req.path.slice(1))));
 app.use((req,res,next)=>{
  let decoded;try{decoded=decodeURIComponent(req.path);}catch{return res.sendStatus(400);}
  if(!/^\/(?:en\/)?(?:css|fonts|images|vodData|uploaded)\//.test(decoded)||/(?:^|\/)\.|\.\.(?:\/|$)/.test(decoded))return next();
  if(/^\/uploaded\/(?:board|online)(?:\/|$)/.test(decoded))return res.sendStatus(404);
  const ext=path.extname(decoded).toLowerCase();if(!['.css','.png','.jpg','.jpeg','.gif','.webp','.ico','.svg','.woff','.woff2','.ttf','.eot','.otf','.pdf','.mp4','.m3u8','.ts','.txt','.xml','.zip','.doc','.docx','.xls','.xlsx','.ppt','.pptx'].includes(ext)||decoded.startsWith('/uploaded/')&&ext==='.svg')return res.sendStatus(404);
  return express.static(legacy,{index:false,dotfiles:'deny',fallthrough:true})(req,res,next);
 });
 let vite;
 if(dev){const {createServer}=await import('vite');vite=await createServer({configFile:path.join(root,'client/vite.config.js'),root,server:{middlewareMode:true,hmr:{port:Number(process.env.HMR_PORT)||24679}},appType:'custom'});app.use(vite.middlewares);}
 app.get('/sitemap.xml',(req,res)=>{const routes=['/','/about/overview','/about/philosophy','/about/ceo','/about/history','/about/identity','/research/brain-cooling','/research/angiogenesis','/products','/products/category','/community/notices','/community/newsletters','/contact/inquiry','/contact/location','/careers/talent','/careers/benefits','/careers/process','/careers/openings'];res.type('xml').send(`<?xml version="1.0"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">${routes.flatMap(route=>[route,'/en'+(route==='/'?'':route)]).map(route=>`<url><loc>https://astronhealthcare.co.kr${route}</loc></url>`).join('')}</urlset>`);});
 app.get('*',async(req,res,next)=>{try{if(/\.(?:php|sql|inc|env|bak|js|css|map|json)$/i.test(req.path))return res.sendStatus(404);let html=fs.readFileSync(path.join(root,dev?'index.html':'dist/index.html'),'utf8');if(vite)html=await vite.transformIndexHtml(req.originalUrl,html);const prefix=/^\/en(?:\/|$)/.test(req.path)?'/en':'';const styles=req.path.startsWith('/admin')?'':['pretendard','notosanskr','animate','reset','doc','board','layout','responsive'].map(name=>'<link rel="stylesheet" data-astron-style="'+name+'" href="'+prefix+'/css/'+name+'.css">').join('');html=html.replace('<!--astron-styles-->',styles);res.set('Cache-Control','no-store').type('html').send(html);}catch(error){next(error);}});
 app.use((error,req,res,next)=>{if(res.headersSent)return next(error);const status=error.status||500;if(status>=500)console.error(`${req.method} ${req.path}: ${error.message}`);res.status(status).json({error:status===500?'서버 요청을 처리하지 못했습니다.':error.message});});
 return {app,close:async()=>vite?.close()};
}
