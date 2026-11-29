export const str=value=>value==null||value===false?'':value===true?'1':String(value);
export const num=value=>Number.parseFloat(value)||0;
export const escapeHtml=value=>str(value).replace(/[&<>"']/g,char=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#039;'}[char]));
