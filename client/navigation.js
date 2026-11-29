export const groups=[
 {label:['회사 소개','Company'],title:['회사소개','Company'],items:[['about/overview','기업개요','Overview'],['about/philosophy','경영이념','Philosophy'],['about/ceo','CEO 인사말','CEO Message'],['about/history','연혁','History'],['about/identity','CI 소개','CI']]},
 {label:['주요연구분야','Research'],title:['주요연구분야','Research'],items:[['research/brain-cooling','선택적 뇌 냉각 기술','Selective Brain Cooling'],['research/angiogenesis','최소침습 신생 혈관 생성','Minimally Invasive Angiogenesis']]},
 {label:['제품소개','Products'],title:['제품소개','Products'],items:[]},
 {label:['알림·홍보','Community'],title:['알림·홍보','Community'],items:[['community/notices','공지사항','Notice'],['community/newsletters','뉴스레터','Newsletter'],['contact/inquiry','고객문의','Inquiry'],['contact/location','오시는길','Location']]},
 {label:['채용정보','Careers'],title:['채용정보','Careers'],items:[['careers/talent','인재상','Talent'],['careers/benefits','복리후생','Benefits'],['careers/process','채용절차','Recruitment Process'],['careers/openings','채용공고','Job Openings']]}
];
export const localPath=(path,en)=>`${en?'/en':''}/${path}`.replace(/\/$/,'')||'/';
export const isEnglish=path=>/^\/en(?:\/|$)/.test(path);
export const withoutLanguage=path=>path.replace(/^\/en(?=\/|$)/,'')||'/';
