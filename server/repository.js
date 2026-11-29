import mysql from 'mysql2/promise';
import fs from 'node:fs';
export const boardIds = ['notice','news','recruit','notice_en','news_en','recruit_en'];
export const identifier = value => {if(!/^tbl_[a-z0-9_]+$/.test(value)) throw new Error('Invalid table');return '`'+value+'`';};
export const pack = rows => ({total:rows.length,list:Object.assign([...rows],{total:rows.length})});
export class Repository {
  constructor(config, previewFile) {this.preview=previewFile?JSON.parse(fs.readFileSync(previewFile,'utf8')):null;this.pool=this.preview?null:mysql.createPool({...config,charset:'utf8mb4',dateStrings:true,connectionLimit:5,multipleStatements:false});if(this.pool)this.pool.on('connection',connection=>connection.query('SET SESSION sql_mode = ?',[process.env.DB_SQL_MODE||'NO_ENGINE_SUBSTITUTION']));}
  async rows(table) {return this.preview?this.preview[table]||[]:(await this.pool.query(`SELECT * FROM ${identifier(table)}`))[0];}
  async find(table,key,value) {return (await this.rows(table)).filter(r=>String(r[key])===String(value));}
  async query(sql,args=[]) {if(this.preview) throw Object.assign(new Error('Preview is read-only; configure MySQL to use this function.'),{status:503});return (await this.pool.query(sql,args))[0];}
  async transaction(fn) {if(this.preview) throw Object.assign(new Error('Preview is read-only.'),{status:503});const c=await this.pool.getConnection();try {await c.beginTransaction();const result=await fn({query:async(s,a)=>(await c.query(s,a))[0]});await c.commit();return result;}catch(e){await c.rollback();throw e;}finally{c.release();}}
  async category(id) {const result=pack(await this.find('tbl_category','cat_no',id));for(const name of ['category_files','category_se_files']){result[name]=await this.find('tbl_'+name,'b_idx',id);result['total_'+name]=result[name].length;}return result;}
  async categories(id=0) {const all=await this.rows('tbl_category');const parent=all.find(r=>String(r.cat_no)===String(id));return pack(all.filter(r=>!Number(id)?Number(r.cat_depth)===0:parent&&Number(r.cat_depth)===Number(parent.cat_depth)+1&&r.cat_code.startsWith(parent.cat_code)).sort((a,b)=>Number(a.cat_sort)-Number(b.cat_sort)).map(r=>({...r,total_sub:all.filter(c=>c.cat_code.startsWith(r.cat_code)&&Number(c.cat_depth)>Number(r.cat_depth)).length})));}
  async product(id) {const result=pack(await this.find('tbl_product','idx',id));for(const key of ['files','large_files','top_files','catalog_files','brochure_files','manual_files']) {const table=['catalog_files','brochure_files','manual_files'].includes(key)?'tbl_'+key:'tbl_product_'+key;result[key]=(await this.find(table,'b_idx',id)).sort((a,b)=>(key==='files'?Number(a.photo_sort)-Number(b.photo_sort):0)||Number(a.idx)-Number(b.idx));result['total_'+key]=result[key].length;}result.goods=(await this.find('tbl_product_etc','p_idx',id)).sort((a,b)=>Number(a.idx)-Number(b.idx));result.total_goods=result.goods.length;return result;}
  async products(cat,order,sw,sk,scale=6,offset=0,language=null) {
    const category=(await this.find('tbl_category','cat_no',cat))[0];
    const categories=await this.rows('tbl_category');
    let rows=(await this.rows('tbl_product')).filter(r=>(language===null||language==='en'&&r.main_show==='Y'||language==='ko'&&r.main_show!=='Y')&&(!cat||String(r.cat_code||'').startsWith(category?.cat_code||`${cat}/`))&&(!sk||String(sw==='main_show'?r.main_show:r[{name:'p_name',contents:'contents',list1:'list_1',memo:'memo'}[sw]]??r.p_name+' '+r.contents+' '+(categories.find(c=>String(c.cat_no)===String(r.cat_no))?.cat_name||'')).toLowerCase().includes(String(sk).toLowerCase())));
    rows.sort((a,b)=>(String(order).includes('sort_num')?Number(b.sort_num)-Number(a.sort_num):0)||Number(b.idx)-Number(a.idx));
    const total=rows.length;const size=Number(scale)||rows.length;const start=Math.max(0,Number(offset)||0);return {...pack(rows.slice(start,start+size)),total};
  }
  async boards(id,category,sw,sk,scale=10,offset=0) {
    if(!/^[a-z][a-z0-9_]{0,49}$/.test(id)) throw Object.assign(new Error('Unknown board'),{status:404});
    let rows=(await this.rows('tbl_board_'+id)).filter(r=>(!category||r.category===category)&&(!sk||String((r[{n:'name',s:'subject',c:'contents',u_id:'w_user',d:'etc_1'}[sw]]??[r.name,r.subject,r.contents,r.w_user].join(' '))||'').toLowerCase().includes(String(sk).toLowerCase())));
    rows.sort((a,b)=>Number(a.no)-Number(b.no)||Number(a.main)-Number(b.main)||Number(a.sub)-Number(b.sub));
    const total=rows.length;const size=Number(scale)||total;let start=Math.max(0,Number(offset)||0);if(start>=total)start=Math.max(0,total-size);return {...pack(rows.slice(start,start+size)),total};
  }
  async article(id,idx,read=false,category='') {
    if(!/^[a-z][a-z0-9_]{0,49}$/.test(id)) throw Object.assign(new Error('Unknown board'),{status:404});
    const rows=(await this.find('tbl_board_'+id,'idx',idx)).map(r=>({...r}));if(read&&rows.length&&!this.preview){await this.query(`UPDATE ${identifier('tbl_board_'+id)} SET hit=hit+1 WHERE idx=?`,[idx]);rows[0].hit=Number(rows[0].hit)+1;}
    if(read&&rows[0]&&rows[0].usehtml!=='Y')rows[0].contents=String(rows[0].contents||'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[c])).replace(/\n/g,'<br />\n');
    const files=(await this.rows('tbl_board_files')).filter(r=>r.boardid===id&&String(r.b_idx)===String(idx)).sort((a,b)=>Number(a.idx)-Number(b.idx));const result={...pack(rows),files,total_files:files.length};if(read){const peers=(await this.rows('tbl_board_'+id)).filter(r=>!category||r.category===category).sort((a,b)=>Number(a.idx)-Number(b.idx));result.prev=[...peers].reverse().find(r=>Number(r.idx)<Number(idx))||{idx:0};result.next=peers.find(r=>Number(r.idx)>Number(idx))||{idx:0};}return result;
  }
  async close(){await this.pool?.end();}
}
