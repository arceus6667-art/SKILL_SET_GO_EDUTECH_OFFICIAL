export const adminViews = {
 overview:"Overview",applications:"Applications",payments:"Payments",candidates:"Students",batches:"Batches",documents:"Documents",support:"Support",
} as const;
export type AdminView=keyof typeof adminViews;
export function adminView(value?:string):AdminView{return value && Object.hasOwn(adminViews,value)?value as AdminView:"overview";}
export function adminFilter(query:{q?:string;page?:string;batch?:string}) {
 const page=Math.max(1,Math.min(10001,Number.parseInt(query.page||"1",10)||1));
 return {q:(query.q||"").slice(0,120),offset:(page-1)*10,limit:10,...(/^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(query.batch||"")?{batch:query.batch}:{})};
}
