import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import nodemailer from 'nodemailer';
import sanitizeHtml from 'sanitize-html';
import {identifier,boardIds} from './repository.js';
import {str,num,escapeHtml} from './utils.js';
export const fail=(message,status=400)=>Object.assign(new Error(message),{status});
export const now=()=>{const parts=Object.fromEntries(new Intl.DateTimeFormat('en-CA',{timeZone:process.env.APP_TIMEZONE||'Asia/Seoul',year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'}).formatToParts(new Date()).map(p=>[p.type,p.value]));return `${parts.year}-${parts.month}-${parts.day} ${parts.hour}:${parts.minute}:${parts.second}`;};
export function passwordHash(password){const salt=crypto.randomBytes(24).toString('base64');return `sha256:12000:${salt}:${crypto.pbkdf2Sync(str(password),salt,12000,24,'sha256').toString('base64')}`;}
export function checkPassword(password,hash){const parts=str(hash).split(':');if(parts.length!==4||!['sha256','sha1','sha512'].includes(parts[0]))return false;const iterations=Number(parts[1]);if(iterations<1||iterations>1000000)return false;const expected=Buffer.from(parts[3],'base64');const actual=crypto.pbkdf2Sync(str(password),parts[2],iterations,expected.length,parts[0]);return actual.length===expected.length&&crypto.timingSafeEqual(actual,expected);}
export function cleanRich(html){return sanitizeHtml(str(html),{allowedTags:sanitizeHtml.defaults.allowedTags.concat(['img','iframe','video','source','span','h1','h2']),allowedAttributes:{'*':['class','style','id'],a:['href','target','title','rel'],img:['src','alt','width','height'],iframe:['src','width','height','allow','allowfullscreen','frameborder'],video:['src','poster','controls','width','height'],source:['src','type']},allowedSchemes:['http','https','mailto','tel'],allowedIframeHostnames:['www.youtube.com','player.vimeo.com']});}
export function authorize(req,permission){const a=req.session?.admin;if(!a)throw fail('로그인이 필요합니다.',401);if(a.a_grade!=='ROOT'&&!str(a.a_auth).split(',').includes(permission))throw fail('권한이 없습니다.',403);}
export function captcha(req){if(!req.session.captcha||req.session.captcha.expires<Date.now()||str(req.body.writekey).toLowerCase()!==req.session.captcha.value)throw fail('보안단어가 일치하지 않습니다.');delete req.session.captcha;}
const schemas=new Map();
export async function save(repo,table,data,key='idx',id=null){
 const name=identifier(table);let columns=schemas.get(table);if(!columns){columns=await repo.query(`SHOW COLUMNS FROM ${name}`);schemas.set(table,columns);}
 const result={};for(const col of columns){if(col.Field===key&&id!==null||col.Extra.includes('auto_increment'))continue;if(Object.hasOwn(data,col.Field)&&data[col.Field]!==undefined)result[col.Field]=data[col.Field]!==null&&typeof data[col.Field]==='object'?Object.values(data[col.Field]).join('|'):data[col.Field];else if(id===null&&col.Null==='NO'&&col.Default===null)result[col.Field]=/int|decimal|float|double|bit/.test(col.Type)?0:'';}
 if(!Object.keys(result).length)throw fail('저장할 항목이 없습니다.');
 const fields=Object.keys(result).map(k=>'`'+k+'`');const values=Object.values(result);
 if(id!==null){await repo.query(`UPDATE ${name} SET ${fields.map(f=>f+'=?').join(',')} WHERE \`${key}\`=?`,[...values,id]);return id;}
 const inserted=await repo.query(`INSERT INTO ${name} (${fields.join(',')}) VALUES (${fields.map(()=>'?').join(',')})`,values);return inserted.insertId||data[key];
}
const allowedExt=new Set(['jpg','jpeg','png','gif','webp','pdf','txt','csv','zip','doc','docx','xls','xlsx','ppt','pptx','mp4']);
export async function storeFiles(repo,root,files,folder,table,parent,extra={}){
 for(const file of files||[]){const ext=path.extname(file.originalname).slice(1).toLowerCase();if(!allowedExt.has(ext))throw fail('지원하지 않는 첨부파일 형식입니다.');const name=crypto.randomBytes(20).toString('hex')+'.'+ext;const dir=path.join(root,'uploaded',folder);await fs.mkdir(dir,{recursive:true});await fs.writeFile(path.join(dir,name),file.buffer,{mode:0o640});try {await save(repo,table,{b_idx:parent,ori_name:path.basename(file.originalname),re_name:name,thum_name:'',type:file.mimetype,ext,size:file.size,download:0,wdate:now(),...extra});}catch(e){await fs.unlink(path.join(dir,name));throw e;}}
}
export async function removeFiles(repo,root,table,where,args,folder){const files=await repo.query(`SELECT * FROM ${identifier(table)} WHERE ${where}`,args);for(const file of files){const base=path.resolve(root,'uploaded',folder);const target=path.resolve(base,path.basename(file.re_name));if(target.startsWith(base+path.sep))await fs.unlink(target).catch(e=>{if(e.code!=='ENOENT')throw e;});}await repo.query(`DELETE FROM ${identifier(table)} WHERE ${where}`,args);}
export async function sendNotification(repo,record,{reply=false,files=[]}={}){
 if(process.env.SMTP_SEND_ENABLED!=='1')return {sent:false,reason:'SMTP delivery is disabled by SMTP_SEND_ENABLED'};
 const setting=(await repo.rows('tbl_shop_set'))[0]||{};if(!setting.smtp_host)return {sent:false,reason:'SMTP is not configured'};
 const user=setting.smtp_username+(setting.smtp_domain?'@'+setting.smtp_domain:'');
 const transport=nodemailer.createTransport({host:setting.smtp_host,port:num(setting.smtp_port)||587,secure:['Y','ssl','SSL','1'].includes(str(setting.smtp_ssl))&&num(setting.smtp_port)===465,auth:{user,pass:setting.smtp_password}});
 const to=reply?record.email:setting.admin_email;if(!to)return {sent:false,reason:'Recipient is not configured'};
 let subject='[문의] 새 글이 등록 되었습니다.',html=Object.entries({회사명:record.company,이름:record.user_name,연락처:record.phone,이메일:record.email,내용:record.contents}).map(([k,v])=>`<p><b>${k}</b>: ${escapeHtml(v)}</p>`).join('');
 if(reply){const template=(await repo.find('tbl_mail_config','code','online'))[0];if(!template)throw fail('온라인문의 답변 메일 양식이 없습니다.',409);const tokens={NAME:record.user_name,EMAIL:record.email,ONLINE_TITLE:record.title,ONLINE_CONTENTS:record.contents,ONLINE_RE_CONTENTS:record.re_contents,SITE_NAME:setting.shop_name};const replace=(text,allowed)=>str(text).replace(/\\([\\'"\x00])/g,'$1').replace(/\{([A-Z_]+)\}/g,(match,key)=>allowed.includes(key)?str(tokens[key]??match):match);subject=replace(template.subject,['NAME','SITE_NAME']);html=replace(template.contents,Object.keys(tokens));}
 await transport.sendMail({from:{name:setting.shop_name||'아스트론',address:user},replyTo:reply?setting.admin_email:user,to,subject,html,attachments:files.map(f=>({filename:f.originalname,content:f.buffer}))});return {sent:true};
}
export async function inquiry(req,repo,root){captcha(req);if(!req.body.chk)throw fail('개인정보 수집 및 이용에 동의해주세요.');const b=req.body;for(const key of ['phone_1','phone_2','phone_3'])if(!/^\d{1,4}$/.test(str(b[key])))throw fail('연락처를 확인해주세요.');const data={...b,contents:escapeHtml(b.contents),email:b.email||`${b.email_id||''}@${b.email_domain||''}`,phone:b.phone||[b.phone_1,b.phone_2,b.phone_3].join('-'),mobile:b.mobile||[b.mobile_1,b.mobile_2,b.mobile_3].map(str).join('-'),fax:b.fax||[b.fax_1,b.fax_2,b.fax_3].map(str).join('-'),status:'N',reply_type:b.reply_type==='PHONE'?'PHONE':'EMAIL',user_id:'',ip:req.ip,wdate:now()};
 const idx=await save(repo,'tbl_online_form',data);await storeFiles(repo,root,req.files,'online','tbl_online_files',idx,{boardid:'online_form'});let mail;try{mail=await sendNotification(repo,data,{files:req.files});}catch{mail={sent:false,reason:'SMTP delivery failed; inquiry is saved'};}return {idx,mail};
}
export async function boardWrite(req,repo,root){
 const b=req.body,id=str(b.boardid),mode=str(b.evnMode);if(!/^[a-z][a-z0-9_]{0,49}$/.test(id))throw fail('게시판이 없습니다.',404);
 const config=(await repo.find('tbl_board_info','boardid',id))[0];if(!config)throw fail('게시판이 없습니다.',404);
 const admin=Boolean(req.session.admin);if(admin)authorize(req,'board_manage');
 if(config.useintranet==='Y'&&!admin)throw fail('관리자 전용 게시판입니다.',403);
 if(!admin&&config.useadminonly==='Y')throw fail('관리자 전용 게시판입니다.',403);
 const idx=num(b.idx);const article=idx?(await repo.find('tbl_board_'+id,'idx',idx))[0]:null;
 if(['unlock','modify','delete'].includes(mode)){
  if(!article)throw fail('게시물이 없습니다.',404);
  if(!admin&&!checkPassword(str(b.pass).trim(),article.pass))throw fail('비밀번호가 일치하지 않습니다.',403);
 }
 if(mode==='unlock'){req.session.unlocked=[...new Set([...(req.session.unlocked||[]),id+'|'+idx])];return {idx};}
 if(mode==='delete'){
  await removeFiles(repo,root,'tbl_board_files','boardid=? AND b_idx=?',[id,idx],'board/'+id);
  await repo.query(`DELETE FROM ${identifier('tbl_board_'+id)} WHERE idx=?`,[idx]);await repo.query('DELETE FROM tbl_board_summary WHERE boardid=? AND b_idx=?',[id,idx]);return {idx};
 }
 if(!['write','modify','reply'].includes(mode))throw fail('지원하지 않는 게시판 요청입니다.');
 if(!admin){if(num(config.writelevel)>0)throw fail('권한이 없습니다.',403);captcha(req);}
 if(mode==='reply'&&config.usereply!=='Y')throw fail('답글쓰기가 제한된 게시판입니다.',403);
 if(str(b.subject).trim().length<2)throw fail('제목을 입력해주세요.');
 const contents=b.usehtml==='Y'?cleanRich(b.contents):str(b.contents1??b.contents);
 const data={...b,contents,subject:escapeHtml(str(b.subject).replaceAll('"',"'")),name:escapeHtml(b.name),w_user:admin?req.session.admin.a_id:'',r_user:admin?req.session.admin.a_id:'',no:b.is_notice==='Y'?0:1,usehtml:b.usehtml==='Y'?'Y':'N',uselock:b.uselock==='Y'?'Y':'N',usereplyemail:b.usereplyemail==='Y'?'Y':'N',email:b.email||`${b.email_id||''}@${b.email_domain||''}`,ip:req.ip};
 if(mode==='write'||mode==='reply'){
  const rows=await repo.rows('tbl_board_'+id);Object.assign(data,{main:rows.length?Math.min(...rows.map(r=>num(r.main)))-1:99999999,sub:0,depth:0,hit:0,pass:passwordHash(b.pass),wdate:now(),wdatetime:now()});
  if(mode==='reply'){const parent=(await repo.find('tbl_board_'+id,'idx',idx))[0];if(!parent)throw fail('원글이 없습니다.',404);data.main=parent.main;data.sub=num(parent.sub)+1;data.depth=num(parent.depth)+1;await repo.query(`UPDATE ${identifier('tbl_board_'+id)} SET sub=sub+1 WHERE main=? AND sub>=?`,[data.main,data.sub]);}
 }else {delete data.pass;delete data.wdate;delete data.hit;}
 const saved=await save(repo,'tbl_board_'+id,data,'idx',mode==='modify'?idx:null);
 const summary=(await repo.query('SELECT * FROM tbl_board_summary WHERE boardid=? AND b_idx=?',[id,saved]))[0];await save(repo,'tbl_board_summary',{boardid:id,b_idx:saved,name:data.name,subject:data.subject,wdate:now()},'idx',summary?.idx??null);
 for(const fileId of Object.values(b.filedel||{}))await removeFiles(repo,root,'tbl_board_files','idx=? AND b_idx=? AND boardid=?',[num(fileId),saved,id],'board/'+id);
 const uploaded=req.files||[];for(const [i,file]of uploaded.entries())await storeFiles(repo,root,[file],'board/'+id,'tbl_board_files',saved,{boardid:id,alt_text:str(b.upfiles_text?.[i])});return {idx:saved};
}
export async function adminWrite(req,repo,root,section){
 const permission={product:'product_manage',category:'product_manage',online:'online_manage',popup:'popup_manage',admin:'admin_manage',board:'board_manage'}[section];if(!permission)throw fail('지원하지 않는 관리 기능입니다.',404);if(section==='admin'&&req.body.evnMode==='updateMyInfo'){if(!req.session.admin)throw fail('로그인이 필요합니다.',401);}else authorize(req,permission);
 const b=req.body,mode=str(b.evnMode),idx=num(b.idx);let table,key='idx',id=idx||null,back;
 if(section==='online'){table='tbl_online_form';back='online_list.php';if(mode==='edit'){await save(repo,table,{status:b.status,re_contents:escapeHtml(b.re_contents)},key,idx);if(b.sendMail==='Y')await sendNotification(repo,(await repo.find(table,key,idx))[0],{reply:true});return back;}}
 if(section==='product'){table='tbl_product';back='product.php';if(['insert','edit'].includes(mode)){const category=(await repo.find('tbl_category','cat_no',b.cat_no))[0];if(!category)throw fail('분류를 선택해주세요.');const data={...b,cat_code:category.cat_code,main_show:b.main_show==='Y'?'Y':'N',main_top:b.main_top==='Y'?'Y':'N',rel_g_idx:[...new Set(str(b.rel_product_hidden).split('|').filter(Boolean))].join(',')};for(const k of Object.keys(data))if(/^contents\d*$/.test(k))data[k]=cleanRich(data[k]);if(mode==='insert')data.wdate=now();const saved=await save(repo,table,data,key,mode==='edit'?idx:null);for(const [field,suffix,del]of [['photo_file','files','delPhoto'],['photo_file_large','large_files','delPhotoLarge'],['photo_file_top','top_files','delPhotoTop'],['catalog_file','catalog_files','delCatalog'],['brochure_file','brochure_files','delBrochure'],['manual_file','manual_files','delManual']]){const fileTable=['catalog_files','brochure_files','manual_files'].includes(suffix)?'tbl_'+suffix:'tbl_product_'+suffix;for(const fileId of Object.values(b[del]||{}))await removeFiles(repo,root,fileTable,'idx=? AND b_idx=?',[num(fileId),saved],'product/'+saved);await storeFiles(repo,root,(req.files||[]).filter(f=>f.fieldname.replace(/\[.*$/,'')===field),'product/'+saved,fileTable,saved);}await repo.query('DELETE FROM tbl_product_etc WHERE p_idx=?',[saved]);for(const [i,title]of Object.entries(b.title||{}))if(title)await save(repo,'tbl_product_etc',{p_idx:saved,title,con:b.con?.[i]||'',wdate:now()});return back;}}
 if(section==='popup'){table='tbl_popup';back='popup_list.php';if(['createPopup','editPopup'].includes(mode)){const data={...b,contents:cleanRich(b.contents)};if(mode==='createPopup')data.w_date=now();for(const [field,column]of [['photo_file','p_image'],['mp4_file','p_mp4']]){const file=(req.files||[]).find(f=>f.fieldname===field);if(file){const ext=path.extname(file.originalname).slice(1).toLowerCase();if(!(field==='mp4_file'?['mp4']:['png','gif','jpg','jpeg','webp']).includes(ext))throw fail('팝업 첨부파일 형식을 확인해주세요.');const name=crypto.randomBytes(20).toString('hex')+'.'+ext;await fs.mkdir(path.join(root,'uploaded/popup'),{recursive:true});await fs.writeFile(path.join(root,'uploaded/popup',name),file.buffer,{mode:0o640});data[column]=name;}}await save(repo,table,data,key,mode==='editPopup'?idx:null);return back;}}
 if(section==='category'){
  table='tbl_category';key='cat_no';id=num(b.cat_no)||null;back='category.php';
  if(mode==='createCategory'){const rows=await repo.rows(table);const cat_no=Math.max(0,...rows.map(r=>num(r.cat_no)))+1;const siblings=rows.filter(r=>num(r.cat_depth)===num(b.s_depth)&&r.cat_code.startsWith(str(b.s_category)));await save(repo,table,{cat_no,cat_code:str(b.s_category)+cat_no+'/',cat_depth:num(b.s_depth),cat_name:b.new_name,cat_sort:Math.max(0,...siblings.map(r=>num(r.cat_sort)))+1});return back;}
  if(mode==='sort_up'||mode==='sort_down'){const row=(await repo.find(table,key,id))[0];if(!row)throw fail('분류가 없습니다.',404);const prefix=row.cat_code.split('/').slice(0,-2).join('/');const siblings=(await repo.rows(table)).filter(r=>r.cat_depth===row.cat_depth&&r.cat_code.startsWith(prefix)).sort((x,y)=>num(x.cat_sort)-num(y.cat_sort));const index=siblings.findIndex(r=>r.cat_no===row.cat_no),other=siblings[index+(mode==='sort_up'?-1:1)];if(other){await save(repo,table,{cat_sort:other.cat_sort},key,id);await save(repo,table,{cat_sort:row.cat_sort},key,other.cat_no);}return back;}
  if(mode==='editCategory'){await save(repo,table,b,key,id);for(const [field,t,del]of [['category_file','tbl_category_files','delCategory'],['category_file2','tbl_category_se_files','delCategory2']]){for(const fileId of Object.values(b[del]||{}))await removeFiles(repo,root,t,'idx=? AND b_idx=?',[num(fileId),id],'category');await storeFiles(repo,root,(req.files||[]).filter(f=>f.fieldname.replace(/\[.*$/,'')===field),'category',t,id);}return back;}
  if(mode==='deleteCategory'){const row=(await repo.find(table,key,id))[0];if(!row)throw fail('분류가 없습니다.',404);const children=(await repo.rows(table)).filter(r=>r.cat_code.startsWith(row.cat_code));for(const child of children){for(const t of ['tbl_category_files','tbl_category_se_files'])await removeFiles(repo,root,t,'b_idx=?',[child.cat_no],'category');await repo.query('DELETE FROM tbl_category WHERE cat_no=?',[child.cat_no]);}return back;}
 }
 if(section==='admin'){
  back='admin.php';table='tbl_admin';id=idx||null;
  if(mode==='updateMyInfo'){const data=Object.fromEntries(['a_pw','a_name','a_class','a_phone','a_mobile','a_fax','a_email','a_address','a_addr_url'].map(k=>[k,b[k]||'']));await save(repo,table,data,'a_id',req.session.admin.a_id);return 'info.php';}
  if(mode==='createAdmin'){if(!/^[a-zA-Z0-9_-]{2,100}$/.test(str(b.id)))throw fail('관리자 ID를 확인해주세요.');await save(repo,table,{a_id:b.id,a_grade:'ADMIN',a_date:now()});return back;}
  if(mode==='updateAdmin'){const data={...b,a_auth:Object.values(b.a_auth||{}).join(',')};await save(repo,table,data,'idx',idx);return back;}
  if(mode==='setAdmin'){const mapped={...b,smtp_username:b.email_id,smtp_domain:b.email_domain,admin_mobile:[b.admin_mobile1,b.admin_mobile2,b.admin_mobile3].map(str).join('-'),set_mobile:[b.set_mobile1,b.set_mobile2,b.set_mobile3].map(str).join('-')};const columns=await repo.query('SHOW COLUMNS FROM tbl_shop_set');const data=Object.fromEntries(columns.filter(c=>Object.hasOwn(mapped,c.Field)&&mapped[c.Field]!==undefined).map(c=>[c.Field,mapped[c.Field]]));if(!Object.keys(data).length)throw fail('설정 항목이 없습니다.');await repo.query(`UPDATE tbl_shop_set SET ${Object.keys(data).map(k=>'`'+k+'`=?').join(',')}`,Object.values(data));return 'admin_set.php';}
  if(mode==='updateMenuSet'){const names=Object.values(b.a_menu_name||{});const rows=await repo.rows('tbl_admin_menu_code');for(const [i,row]of rows.entries())await save(repo,'tbl_admin_menu_code',{is_use:Object.values(b.a_menu||{}).map(str).includes(str(row.idx))?'Y':'N',m_name:names[i]??row.m_name},'idx',row.idx);return 'menu_set.php';}
  if(mode==='updateConfigSet'){const map={PG:'shop_pg',PC:'shop_product_c',GC:'shop_gallery_c',SC:'shop_store_c',PTC:'shop_patents_c',PIMGC:'shop_product_imgc',GIMGC:'shop_gallery_imgc',SIMGC:'shop_store_imgc',PTIMGC:'shop_patents_imgc',BU:'board_use',BC:'banner_content',AE:'use_email',AM:'use_mobile',AGREE:'use_agree',REACT:'use_react'};const column=map[b.str];if(!column)throw fail('초기화 기능은 운영 데이터 보호를 위해 자동 실행하지 않습니다.',409);await repo.query(`UPDATE tbl_shop_set SET \`${column}\`=?`,[b.str_val==='true'?'Y':b.str_val]);return 'menu_set.php';}
  if(['createAdminIp','delAdminIp','createGuestBlockIp','delGuestIp'].includes(mode)){const adminIp=mode.includes('AdminIp'),t=adminIp?'tbl_admin_login_ip':'tbl_guest_block_ip';if(mode.startsWith('create'))await save(repo,t,{[adminIp?'a_ip':'r_ip']:str(b.ip).trim(),a_id:req.session.admin.a_id,r_id:req.session.admin.a_id,wdate:now(),w_date:now(),a_date:now(),r_date:now()});else await repo.query(`DELETE FROM ${identifier(t)} WHERE idx=?`,[idx]);return adminIp?'admin_ip.php':'admin_guest_block_ip.php';}
 }
 if(section==='board'){
  table='tbl_board_info';back='board.php';
  if(mode==='editBBS'){const data=Object.fromEntries(Object.entries(b).filter(([k])=>k.startsWith('f_')).map(([k,value])=>[k.slice(2),value]));for(const field of ['useadminonly','usepds','usereply','usememo','usecat','usereplyemail','useintranet','uselock','useyoutube','usevimeo','usewebsite'])data[field]=b['f_'+field]==='on'?'Y':'N';await save(repo,table,data,'idx',idx);return back;}
  if(mode==='editAdminBBS'){for(const [i,boardIdx]of Object.entries(b.sub_idx||{})){const fields=['useadminonly','usepds','usereply','usememo','listlevel','writelevel','readlevel','replylevel','scale','thumwidth','boardlink','skin'];const data={boardname:b.boardname?.[i]};for(const field of fields)data[field]=b['f_'+field]?.[i];await save(repo,table,data,'idx',num(boardIdx));}return 'admin_board.php';}
  if(mode==='createBBS'){const id=str(b.id).trim();if(!/^[a-z][a-z0-9_]{1,49}$/.test(id))throw fail('게시판 ID 형식을 확인해주세요.');if((await repo.find(table,'boardid',id)).length)throw fail('이미 존재하는 게시판입니다.');await repo.query(`CREATE TABLE ${identifier('tbl_board_'+id)} LIKE tbl_board_notice`);const template=(await repo.find(table,'boardid','notice'))[0];const data={...template,boardid:id,boardname:b.name||id,wdate:now().slice(0,10)};delete data.idx;await save(repo,table,data);await fs.mkdir(path.join(root,'uploaded/board',id),{recursive:true});return back;}
  if(mode==='deleteBBS'||mode==='deleteAdminBBS'){const row=(await repo.find(table,'idx',idx))[0];if(!row)throw fail('게시판이 없습니다.',404);const id=row.boardid;await removeFiles(repo,root,'tbl_board_files','boardid=?',[id],'board/'+id);await repo.query(`DROP TABLE ${identifier('tbl_board_'+id)}`);await repo.query('DELETE FROM tbl_board_summary WHERE boardid=?',[id]);await repo.query('DELETE FROM tbl_board_info WHERE idx=?',[idx]);return back;}
 }
 if(!table)throw fail('지원하지 않는 관리 요청입니다.');
 if(/delete/i.test(mode)) {if(!id)throw fail('삭제 대상을 선택해주세요.');if(section==='online')await removeFiles(repo,root,'tbl_online_files','b_idx=?',[id],'online');if(section==='product')for(const t of ['tbl_product_files','tbl_product_large_files','tbl_product_top_files','tbl_catalog_files','tbl_brochure_files','tbl_manual_files'])await removeFiles(repo,root,t,'b_idx=?',[id],'product/'+id);await repo.query(`DELETE FROM ${identifier(table)} WHERE \`${key}\`=?`,[id]);return back;}
 throw fail('지원하지 않는 관리 요청: '+mode,501);
}
