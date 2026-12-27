// The EMK Instagram source is owned by Muse운영팀(말랑이).
// Source entries are not derived notices; never rewrite or age them out.
export const isMuseEmkNotice = n => n?.account === 'emk_musical';
export function isVerifiedMuseEmkNotice(n) {
  if(!isMuseEmkNotice(n)||!['schedule','roster','opening','change'].includes(n.kind)||!/^[-\w]+$/.test(n.id??''))return false;
  try {
    const u=new URL(n.url);
    return u.protocol==='https:'&&['instagram.com','www.instagram.com'].includes(u.hostname)&&u.pathname.replace(/\/$/,'').split('/').length===3&&['p','reel'].includes(u.pathname.split('/')[1])&&u.pathname.split('/')[2]===n.id;
  } catch {return false;}
}
export function retainMuseEmkNotices(rows,limit=500) {
  // Existing recent-list policy remains for derived rows only. Keep every EMK raw row.
  return rows.filter((n,i)=>i<limit||isMuseEmkNotice(n));
}
