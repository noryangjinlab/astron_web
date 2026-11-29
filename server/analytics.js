import {identifier} from './repository.js';
export async function recordVisit(repo,req){
 if(repo.preview)return true;
 const ua=req.get?.('user-agent')||'';const first=(items)=>items.find(([re])=>re.test(ua))?.[1]||'Unknown';
 const os=first([[/windows nt 10/i,'Windows 10'],[/windows nt 6.3/i,'Windows 8.1'],[/windows nt 6.1/i,'Windows 7'],[/macintosh|mac os x/i,'Mac OS X'],[/iphone/i,'iPhone'],[/ipad/i,'iPad'],[/android/i,'Android'],[/linux/i,'Linux']]);
 const browser=first([[/msie/i,'Explorer'],[/chrome/i,'Chrome'],[/edg/i,'Edge'],[/firefox/i,'Firefox'],[/safari/i,'Safari'],[/opera/i,'Opera'],[/mobile/i,'Mobile Browser']]);
 const referer=req.get?.('referer')||'직접입력';let domain='직접입력';try{domain=new URL(referer).hostname;}catch{}
 const values={os,browser,referer,domain,ip:req.ip.replace(/^::ffff:/,''),page:req.originalUrl};
 const engines=['naver.com','daum.net','google.com','google.co.kr','bing.com'];const engine=engines.find(e=>domain===e||domain.endsWith('.'+e));if(engine){values.searchengin=engine;const q=new URLSearchParams((req.originalUrl||'').split('?')[1]);values.keyword=q.get(['naver.com','daum.net'].includes(engine)?'q':'p')||'';}
 const ids={};for(const key of ['os','browser','referer','domain','ip','page','searchengin','keyword']){if(!values[key]){ids[key]=0;continue;}const table=identifier('tbl_websight_log_'+key);const existing=(await repo.query(`SELECT idx FROM ${table} WHERE \`${key}\`=? LIMIT 1`,[values[key]]))[0];if(existing){ids[key]=existing.idx;await repo.query(`UPDATE ${table} SET hit=hit+1 WHERE idx=?`,[existing.idx]);}else ids[key]=(await repo.query(`INSERT INTO ${table} (\`${key}\`,hit) VALUES (?,1)`,[values[key]])).insertId;}
 await repo.query('INSERT INTO tbl_websight_log (browser,domain,referer,ip,searchengin,keyword,os,page,wdate) VALUES (?,?,?,?,?,?,?,?,NOW())',[ids.browser,ids.domain,ids.referer,ids.ip,ids.searchengin,ids.keyword,ids.os,ids.page]);
 const d=new Date();const hour='h'+d.getHours();await repo.query(`INSERT INTO tbl_websight_log_counter (yyyy,mm,dd,\`${hour}\`,week,hit) VALUES (?,?,?,?,?,1) ON DUPLICATE KEY UPDATE \`${hour}\`=\`${hour}\`+1,hit=hit+1`,[d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0'),1,String(d.getDay())]);return true;
}
