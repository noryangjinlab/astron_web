import crypto from 'node:crypto';
import path from 'node:path';
import {identifier} from './repository.js';
import {str,num} from './utils.js';
import {authorize,fail,cleanRich,checkPassword,boardWrite,inquiry,adminWrite,save,removeFiles,now} from './writes.js';
import {recordVisit} from './analytics.js';

export const resourceDefinitions={
 products:{table:'tbl_product',permission:'product_manage',section:'product',create:'insert',edit:'edit',remove:'delete'},
 categories:{table:'tbl_category',key:'cat_no',permission:'product_manage',section:'category',create:'createCategory',edit:'editCategory',remove:'deleteCategory'},
 boards:{table:'tbl_board_info',permission:'board_manage',section:'board',create:'createBBS',edit:'editBBS',remove:'deleteBBS'},
 inquiries:{table:'tbl_online_form',permission:'online_manage',section:'online',edit:'edit',remove:'delete'},
 requests:{table:'tbl_online_form',permission:'online_manage',section:'online',edit:'edit',remove:'delete'},
 popups:{table:'tbl_popup',permission:'popup_manage',section:'popup',create:'createPopup',edit:'editPopup',remove:'deletePopup'},
 users:{table:'tbl_admin',permission:'admin_manage',section:'admin',create:'createAdmin',edit:'updateAdmin',remove:'deleteAdmin'},
 settings:{table:'tbl_shop_set',permission:'admin_manage',section:'admin',edit:'setAdmin'},
 menus:{table:'tbl_admin_menu_code',permission:'admin_manage'},
 'allowed-ips':{table:'tbl_admin_login_ip',permission:'admin_manage',section:'admin',create:'createAdminIp',remove:'delAdminIp'},
 'blocked-ips':{table:'tbl_guest_block_ip',permission:'admin_manage',section:'admin',create:'createGuestBlockIp',remove:'delGuestIp'},
 specifications:{table:'tbl_spec',key:'cat_no',permission:'product_manage'},
 comments:{table:'tbl_comment',permission:'board_manage'}
};
export const publicBoardId=(kind,language)=>({notices:'notice_en',newsletters:'news_en',openings:language==='en'?'recruit_en':'recruit'}[kind]);
const safeRow=row=>Object.fromEntries(Object.entries(row||{}).filter(([key])=>!['pass','a_pw','smtp_password','ip','email','homepage','user_id'].includes(key)));
const plainBoard=row=>{const result=safeRow(row);if(result.uselock==='Y'){delete result.contents;for(let i=1;i<=5;i++)delete result['etc_'+i];}return result;};
const richProduct=pack=>({...pack, list:pack.list.map(row=>({...row,...Object.fromEntries(Object.entries(row).filter(([key])=>/^contents/.test(key)).map(([key,value])=>[key,cleanRich(value)]))}))});
function requireRead(config,req){if(!config)throw fail('게시판이 없습니다.',404);if(!req.session.admin&&(config.useintranet==='Y'||num(config.readlevel)>0||num(config.listlevel)>0))throw fail('로그인이 필요합니다.',403);}
const rootOnly=req=>{authorize(req,'admin_manage');if(req.session.admin.a_grade!=='ROOT')throw fail('최고 관리자 권한이 필요합니다.',403);};

export function installNativeApi(app,{repo,legacy,preview,upload,csrf,readonly}){
 const run=fn=>(req,res,next)=>Promise.resolve(fn(req,res,next)).catch(next);
 const write=[upload,csrf,readonly];
 app.get('/api/session',(req,res)=>res.json({csrf:req.session.csrf,preview,user:req.session.admin||null}));
 app.get('/api/bootstrap',run(async(req,res)=>{
  const categories=await repo.categories(0);const hydrated=await Promise.all(categories.list.map(async row=>{const info=await repo.category(row.cat_no);return {...row,image:info.category_files[0]?.re_name,icon:info.category_se_files[0]?.re_name};}));
  const site=(await repo.rows('tbl_shop_set'))[0]||{};
  const popups=(await repo.rows('tbl_popup')).filter(row=>str(row.s_date).slice(0,10)<=now().slice(0,10)&&str(row.e_date).slice(0,10)>=now().slice(0,10)).map(row=>({...safeRow(row),contents:cleanRich(row.contents)}));
  res.json({csrf:req.session.csrf,preview,user:req.session.admin||null,categories:hydrated,popups,site:Object.fromEntries(['shop_name','shop_title','shop_content','shop_keyword'].map(key=>[key,site[key]||'']))});
 }));
 app.get('/api/public/home',run(async(req,res)=>res.json({notice:(await repo.boards('notice','','','',4,0)).list.map(plainBoard),news:(await repo.boards('news','','','',4,0)).list.map(plainBoard)})));
 app.post('/api/public/visit',csrf,run(async(req,res)=>{const page=str(req.body.path);if(!page.startsWith('/')||page.startsWith('//')||page.startsWith('/admin'))throw fail('잘못된 경로입니다.');if(req.session.lastVisit!==page){await recordVisit(repo,{...req,originalUrl:page,get:req.get.bind(req)});req.session.lastVisit=page;}res.json({ok:true});}));
 app.get('/api/public/products',run(async(req,res)=>{const q=req.query,lang=q.lang==='en'?'en':'ko';const result=await repo.products(q.cat_no,'sort_num desc',q.sw,q.sk,6,Math.max(0,num(q.offset)),lang);const list=await Promise.all(result.list.map(async row=>{const info=await repo.product(row.idx);return {...row,contents:undefined,thumbnail:info.large_files[0]?.re_name};}));res.json({list,total:result.total});}));
 app.get('/api/public/products/:id',run(async(req,res)=>{const result=richProduct(await repo.product(req.params.id));const row=result.list[0];if(!row||(req.query.lang==='en'?row.main_show!=='Y':row.main_show==='Y'))throw fail('제품이 없습니다.',404);res.json(result);}));
 app.get('/api/public/boards/:board',run(async(req,res)=>{
  const id=publicBoardId(req.params.board,req.query.lang);if(!id)throw fail('게시판이 없습니다.',404);const config=(await repo.find('tbl_board_info','boardid',id))[0];requireRead(config,req);
  const scale=Math.max(1,Math.min(100,num(config.scale)||10));const result=await repo.boards(id,req.query.category,req.query.sw,req.query.sk,scale,num(req.query.offset));
  res.json({id,total:result.total,scale,list:result.list.map(plainBoard),config:{boardname:config.boardname,skin:config.skin,categories:str(config.category).split(/[,|\n]/).filter(Boolean),canWrite:config.useadminonly!=='Y'&&num(config.writelevel)===0,usepds:config.usepds,usememo:config.usememo,usereply:config.usereply}});
 }));
 app.get('/api/public/boards/:board/:id',run(async(req,res)=>{
  const id=publicBoardId(req.params.board,req.query.lang);if(!id)throw fail('게시판이 없습니다.',404);const config=(await repo.find('tbl_board_info','boardid',id))[0];requireRead(config,req);
  const result=await repo.article(id,req.params.id,false,req.query.category);if(!result.total)throw fail('게시물이 없습니다.',404);
  const row=result.list[0];if(row.uselock==='Y'&&!req.session.admin&&!req.session.unlocked?.includes(id+'|'+row.idx))return res.json({locked:true,article:{idx:row.idx,subject:row.subject},id});
  const view=await repo.article(id,req.params.id,true,req.query.category);
  res.json({id,article:{...safeRow(view.list[0]),contents:cleanRich(view.list[0].contents)},files:view.files,prev:plainBoard(view.prev),next:plainBoard(view.next),canWrite:config.useadminonly!=='Y'&&num(config.writelevel)===0,usememo:config.usememo,comments:config.usememo==='Y'?(await repo.rows('tbl_comment')).filter(c=>c.boardid===id&&str(c.board_idx||c.b_idx)===str(row.idx)).map(safeRow):[]});
 }));
 app.post('/api/boards/actions',...write,run(async(req,res)=>res.json({ok:true,...await boardWrite(req,repo,legacy)})));
 app.post('/api/inquiries',...write,run(async(req,res)=>{if(!str(req.body.user_name).trim()||!str(req.body.contents).trim())throw fail('이름과 문의 내용을 입력해주세요.');res.json({ok:true,...await inquiry(req,repo,legacy)});}));
 app.post('/api/captcha/session',csrf,(req,res)=>{req.session.captcha={value:crypto.randomInt(100000,1000000).toString(),expires:Date.now()+600000};res.json({image:'/api/captcha/image?t='+Date.now()});});
 app.get('/api/captcha/image',(req,res)=>{const value=req.session.captcha?.value||'';res.set('Cache-Control','no-store').type('svg').send(`<svg xmlns="http://www.w3.org/2000/svg" width="150" height="55"><rect width="150" height="55" fill="#eff3f6"/><path d="M0 12L150 48M0 45L150 15" stroke="#9eb1bd"/><text x="12" y="38" font-size="28" letter-spacing="3" font-family="monospace" fill="#263a50">${value}</text></svg>`);});
 app.get(['/api/boards/files/download','/api/boards/files/preview'],run(async(req,res)=>{
  const id=str(req.query.boardid);const config=(await repo.find('tbl_board_info','boardid',id))[0];requireRead(config,req);const article=await repo.article(id,req.query.b_idx);if(!article.total)throw fail('파일이 없습니다.',404);
  if(article.list[0].uselock==='Y'&&!req.session.admin&&!req.session.unlocked?.includes(id+'|'+req.query.b_idx))throw fail('비밀번호 확인이 필요합니다.',403);
  const file=article.files.find(f=>str(f.idx)===str(req.query.idx));if(!file)throw fail('파일이 없습니다.',404);if(!preview)await repo.query('UPDATE tbl_board_files SET download=download+1 WHERE idx=?',[file.idx]);res.download(path.join(legacy,'uploaded/board',id,path.basename(file.re_name)),path.basename(file.ori_name));
 }));
 app.get('/uploaded/board/:board/:filename',run(async(req,res)=>{
  const id=req.params.board;requireRead((await repo.find('tbl_board_info','boardid',id))[0],req);const file=(await repo.rows('tbl_board_files')).find(f=>f.boardid===id&&f.re_name===req.params.filename);if(!file)throw fail('파일이 없습니다.',404);const article=await repo.article(id,file.b_idx);if(!article.total||article.list[0].uselock==='Y'&&!req.session.admin&&!req.session.unlocked?.includes(id+'|'+file.b_idx))throw fail('권한이 없습니다.',403);res.sendFile(path.join(legacy,'uploaded/board',id,path.basename(file.re_name)));
 }));
 app.get('/uploaded/online/:filename',run(async(req,res)=>{authorize(req,'online_manage');const file=(await repo.rows('tbl_online_files')).find(f=>f.re_name===req.params.filename);if(!file)throw fail('파일이 없습니다.',404);res.sendFile(path.join(legacy,'uploaded/online',path.basename(file.re_name)));}));
 app.post('/api/admin/login',...write,run(async(req,res)=>{
  const id=str(req.body.ID);const ip=req.ip.replace(/^::ffff:/,'');const rules=await repo.rows('tbl_admin_login_ip');if(rules.length&&!rules.some(r=>r.a_ip===ip))throw fail('접근이 허용되지 않은 IP입니다.',403);
  const row=(await repo.find('tbl_admin','a_id',id))[0];const input=Buffer.from(str(req.body.Password)),expected=Buffer.from(str(row?.a_pw));const success=row&&num(row.a_login_fail_count)<=5&&input.length===expected.length&&crypto.timingSafeEqual(input,expected);
  await repo.query('INSERT INTO tbl_admin_login_log (a_id,a_ip,a_login,a_date) VALUES (?,?,?,NOW())',[id,ip,success?'Y':'N']);if(row)await repo.query('UPDATE tbl_admin SET a_login_fail_count=? WHERE a_id=?',[success?0:num(row.a_login_fail_count)+1,id]);if(!success)throw fail('아이디 또는 비밀번호가 다르거나 계정 로그인이 차단되었습니다.',403);
  await new Promise((resolve,reject)=>req.session.regenerate(e=>e?reject(e):resolve()));req.session.admin={a_id:row.a_id,a_name:row.a_name,a_grade:row.a_grade,a_auth:row.a_auth};req.session.csrf=crypto.randomBytes(24).toString('hex');res.json({user:req.session.admin,csrf:req.session.csrf});
 }));
 app.post('/api/admin/logout',csrf,run(async(req,res)=>{await new Promise((resolve,reject)=>req.session.destroy(error=>error?reject(error):resolve()));res.json({ok:true});}));
 app.get('/api/admin/dashboard',run(async(req,res)=>{if(!req.session.admin)throw fail('로그인이 필요합니다.',401);const allowed=permission=>req.session.admin.a_grade==='ROOT'||str(req.session.admin.a_auth).split(',').includes(permission);const counts={};for(const [key,table,permission]of [['products','tbl_product','product_manage'],['inquiries','tbl_online_form','online_manage'],['boards','tbl_board_info','board_manage'],['popups','tbl_popup','popup_manage']])if(allowed(permission))counts[key]=(await repo.rows(table)).length;res.json({counts,user:req.session.admin});}));
 app.get('/api/admin/profile',run(async(req,res)=>{if(!req.session.admin)throw fail('로그인이 필요합니다.',401);res.json({record:safeRow((await repo.find('tbl_admin','a_id',req.session.admin.a_id))[0]),columns:(await repo.query('SHOW COLUMNS FROM tbl_admin')).filter(c=>['a_pw','a_name','a_class','a_phone','a_mobile','a_fax','a_email','a_address','a_addr_url'].includes(c.Field))});}));
 app.post('/api/admin/profile',...write,run(async(req,res)=>{if(!req.session.admin)throw fail('로그인이 필요합니다.',401);const data=Object.fromEntries(['a_pw','a_name','a_class','a_phone','a_mobile','a_fax','a_email','a_address','a_addr_url'].filter(k=>k!=='a_pw'||str(req.body[k])).map(k=>[k,req.body[k]||'']));await save(repo,'tbl_admin',data,'a_id',req.session.admin.a_id);res.json({ok:true});}));
 app.get('/api/admin/analytics/:dimension',run(async(req,res)=>{authorize(req,'log_manage');const dim=req.params.dimension;const start=str(req.query.start||now().slice(0,7)+'-01'),end=str(req.query.end||now().slice(0,10));if(!/^\d{4}-\d{2}-\d{2}$/.test(start)||!/^\d{4}-\d{2}-\d{2}$/.test(end))throw fail('날짜를 확인해주세요.');let rows;
  if(['daily','monthly','hourly'].includes(dim)){rows=(await repo.rows('tbl_websight_log_counter')).filter(r=>`${r.yyyy}-${r.mm}-${r.dd}`>=start&&`${r.yyyy}-${r.mm}-${r.dd}`<=end);if(dim==='hourly')rows=Array.from({length:24},(_,i)=>({hour:i,hit:rows.reduce((n,r)=>n+num(r['h'+i]),0)}));if(dim==='monthly'){const groups={};for(const r of rows){const key=`${r.yyyy}-${r.mm}`;groups[key]=(groups[key]||0)+num(r.hit);}rows=Object.entries(groups).map(([month,hit])=>({month,hit}));}}
  else if(dim==='log')rows=(await repo.rows('tbl_websight_log')).filter(r=>r.wdate>=start&&r.wdate<=end+' 23:59:59').sort((a,b)=>num(b.idx)-num(a.idx));
  else if(['browser','domain','ip','keyword','os','page','referer','searchengin'].includes(dim)){const lookup=await repo.rows('tbl_websight_log_'+dim),logs=(await repo.rows('tbl_websight_log')).filter(r=>r.wdate>=start&&r.wdate<=end+' 23:59:59');rows=lookup.map(row=>({[dim]:row[dim],hit:logs.filter(l=>str(l[dim])===str(row.idx)).length})).filter(r=>r.hit).sort((a,b)=>b.hit-a.hit);}else throw fail('통계 항목이 없습니다.',404);
  res.json({rows,total:rows.length});
 }));
 app.get('/api/admin/board-posts/:board',run(async(req,res)=>{authorize(req,'board_manage');const id=req.params.board;const config=(await repo.find('tbl_board_info','boardid',id))[0];if(!config)throw fail('게시판이 없습니다.',404);if(req.query.idx){const result=await repo.article(id,req.query.idx);if(!result.total)throw fail('게시물이 없습니다.',404);return res.json({id,record:safeRow(result.list[0]),files:result.files});}const result=await repo.boards(id,req.query.category,req.query.sw,req.query.sk,20,num(req.query.offset));res.json({id,rows:result.list.map(safeRow),total:result.total,config});}));
 app.get('/api/admin/resources/:resource',run(async(req,res)=>{
  const def=resourceDefinitions[req.params.resource];if(!def)throw fail('관리 항목이 없습니다.',404);authorize(req,def.permission);const columns=await repo.query('SHOW COLUMNS FROM '+identifier(def.table));let rows=await repo.rows(def.table);
  if(req.params.resource==='requests')rows=rows.filter(row=>row.o_type==='2');
  if(req.params.resource==='inquiries')rows=rows.filter(row=>row.o_type!=='2');
  const key=def.key||'idx';const selected=req.query.id?rows.find(r=>str(r[key])===str(req.query.id)):req.params.resource==='settings'?rows[0]:null;
  if(req.query.id&&!selected)throw fail('항목이 없습니다.',404);
  const record=selected?{...selected}:null;if(record)for(const k of ['a_pw','smtp_password'])delete record[k];
  if(req.query.sk)rows=rows.filter(row=>Object.values(row).some(v=>str(v).toLowerCase().includes(str(req.query.sk).toLowerCase())));
  rows.sort((a,b)=>num(b[key])-num(a[key]));const total=rows.length;
  let details=null;if(selected&&req.params.resource==='products')details=await repo.product(selected.idx);if(selected&&req.params.resource==='categories')details=await repo.category(selected.cat_no);if(selected&&['inquiries','requests'].includes(req.params.resource))details={files:await repo.find('tbl_online_files','b_idx',selected.idx)};
  if(details?.list)delete details.list;
  res.json({key,columns,rows:rows.slice(Math.max(0,num(req.query.offset)),Math.max(0,num(req.query.offset))+20).map(row=>{const r={...row};delete r.a_pw;delete r.smtp_password;return r;}),record,total,details,categories:(await repo.rows('tbl_category')),boards:(await repo.rows('tbl_board_info')).map(r=>({boardid:r.boardid,boardname:r.boardname,idx:r.idx})),capabilities:{create:Boolean(def.create)||req.params.resource==='specifications',edit:Boolean(def.edit)||['specifications','menus'].includes(req.params.resource),remove:Boolean(def.remove)||['specifications','comments'].includes(req.params.resource)}});
 }));
 app.post('/api/admin/resources/:resource',...write,run(async(req,res)=>{
  const name=req.params.resource,def=resourceDefinitions[name];if(!def)throw fail('관리 항목이 없습니다.',404);authorize(req,def.permission);const b=req.body,key=def.key||'idx',id=num(b[key]),operation=str(b.operation||'save');
  if(name==='users')rootOnly(req);
  if(name==='comments'){if(operation!=='delete')throw fail('댓글은 삭제만 가능합니다.');await repo.query('DELETE FROM tbl_comment WHERE idx=?',[id]);return res.json({ok:true});}
  if(name==='menus'){if(!id)throw fail('메뉴를 선택해주세요.');await save(repo,def.table,{m_name:b.m_name,is_use:b.is_use==='Y'?'Y':'N'},key,id);return res.json({ok:true});}
  if(name==='specifications'){
   const rows=await repo.rows(def.table);const row=rows.find(r=>num(r.cat_no)===id);
   if(operation==='delete'){if(!row)throw fail('사양이 없습니다.',404);for(const r of rows.filter(r=>str(r.cat_code).startsWith(row.cat_code)))await repo.query('DELETE FROM tbl_spec WHERE cat_no=?',[r.cat_no]);}
   else if(operation==='up'||operation==='down'){if(!row)throw fail('사양이 없습니다.',404);const prefix=row.cat_code.split('/').slice(0,-2).join('/');const siblings=rows.filter(r=>num(r.cat_depth)===num(row.cat_depth)&&str(r.cat_code).split('/').slice(0,-2).join('/')===prefix).sort((a,b)=>num(a.cat_sort)-num(b.cat_sort));const i=siblings.findIndex(r=>num(r.cat_no)===id),other=siblings[i+(operation==='up'?-1:1)];if(other){await save(repo,def.table,{cat_sort:other.cat_sort},key,id);await save(repo,def.table,{cat_sort:row.cat_sort},key,other.cat_no);}}
   else if(id)await save(repo,def.table,b,key,id);
   else{const parent=rows.find(r=>str(r.cat_no)===str(b.parent));const cat_no=Math.max(0,...rows.map(r=>num(r.cat_no)))+1;await save(repo,def.table,{cat_no,cat_name:b.cat_name,cat_depth:parent?num(parent.cat_depth)+1:0,cat_code:(parent?.cat_code||'')+cat_no+'/',cat_sort:Math.max(0,...rows.map(r=>num(r.cat_sort)))+1});}
   return res.json({ok:true});
  }
  if(name==='categories'&&!id&&operation==='save'){const parent=(await repo.find('tbl_category','cat_no',b.parent))[0];b.new_name=b.cat_name;b.s_category=parent?.cat_code||'';b.s_depth=parent?num(parent.cat_depth)+1:0;}
  if(operation==='up'||operation==='down')b.evnMode='sort_'+operation;
  else b.evnMode=operation==='delete'?def.remove:id||name==='settings'?def.edit:def.create;
  if(!b.evnMode)throw fail('지원하지 않는 요청입니다.');
  if(name==='users'){if(!b.a_pw)delete b.a_pw;const auth=str(b.a_auth).split(',').filter(Boolean);b.a_auth=auth;if(!id){const adminId=str(b.a_id);if((await repo.find('tbl_admin','a_id',adminId)).length)throw fail('이미 사용 중인 ID입니다.');if(!b.a_pw)throw fail('비밀번호를 입력해주세요.');b.id=adminId;await adminWrite(req,repo,legacy,def.section);const inserted=(await repo.find('tbl_admin','a_id',adminId))[0];await save(repo,'tbl_admin',Object.fromEntries(['a_name','a_pw','a_auth','a_phone','a_email'].filter(k=>b[k]!==undefined).map(k=>[k,k==='a_auth'?b[k].join(','):b[k]])),'idx',inserted.idx);return res.json({ok:true});}if(id===num((await repo.find('tbl_admin','a_id',req.session.admin.a_id))[0]?.idx)&&operation==='delete')throw fail('현재 로그인 계정은 삭제할 수 없습니다.');}
  if(name==='settings'){b.email_id=b.smtp_username;b.email_domain=b.smtp_domain;if(!b.smtp_password)delete b.smtp_password;const mobile=str(b.admin_mobile).split('-'),mobile2=str(b.set_mobile).split('-');[b.admin_mobile1,b.admin_mobile2,b.admin_mobile3]=mobile;[b.set_mobile1,b.set_mobile2,b.set_mobile3]=mobile2;}
  if(name==='boards'&&!id){b.id=b.boardid;b.name=b.boardname;}
  if(name==='boards'&&id&&operation==='save'){for(const [field,value]of Object.entries({...b}))if(!['idx','operation','evnMode','boardid'].includes(field))b['f_'+field]=/^use/.test(field)?value==='Y'?'on':'':value;}
  if(name==='products'){b.rel_product_hidden=str(b.rel_g_idx).replaceAll(',','|');if(!Object.hasOwn(b,'title')){const specs=id&&!b.specs_present?await repo.find('tbl_product_etc','p_idx',id):[];b.title=specs.map(r=>r.title);b.con=specs.map(r=>r.con);}}
  await adminWrite(req,repo,legacy,def.section);res.json({ok:true});
 }));
 app.post('/api/admin/boards/bulk',...write,run(async(req,res)=>{authorize(req,'board_manage');const body=req.body;for(const [index,id]of Object.entries(body.sub_idx||{})){const current=(await repo.find('tbl_board_info','idx',id))[0];if(!current)throw fail('게시판이 없습니다.',404);await save(repo,'tbl_board_info',{boardname:body.boardname?.[index],scale:Math.max(1,num(body.f_scale?.[index])||10),useadminonly:body.f_useadminonly?.[index]==='Y'?'Y':'N',usepds:body.f_usepds?.[index]==='Y'?'Y':'N'},'idx',num(id));}res.json({ok:true});}));
}
