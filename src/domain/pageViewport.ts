/**
 * Reader geometry is vertically ordered. Binary search avoids reading the
 * bounding rectangles of every page on each scroll for very long chapters.
 * Returns -1 for empty chapters; when below the end, selects the final page.
 */
export function anchoredPageIndex(count:number,anchor:number,
  bottomAt:(index:number)=>number):number {
  if(!Number.isSafeInteger(count)||count<=0||!Number.isFinite(anchor))return -1;
  let lower=0,upper=count;
  while(lower<upper){
    const middle=lower+Math.floor((upper-lower)/2);
    if(bottomAt(middle)>anchor)upper=middle;
    else lower=middle+1;
  }
  return Math.min(lower,count-1);
}
/** Hard limit for short pages, whatever the viewport or chapter size. */
export const MAX_PAGE_WINDOW=12;
/**
 * Three pages for normal portrait chapters. When shorter pages need more to fill
 * the viewport (first to last visible), cover them plus one on each side.
 */
export function pagePrefetchWindow(index:number,count:number,first=index,last=index):number[] {
  if(!Number.isSafeInteger(count)||count<=0||!Number.isSafeInteger(index))return [];
  const safe=Math.max(0,Math.min(index,count-1));
  let start=Math.max(0,safe-1);
  let end=Math.min(count-1,safe+1);
  if(first<safe-1||last>safe+1){
    const wantedStart=Math.max(0,Math.min(start,first-1));
    start=Math.max(wantedStart,safe-Math.floor(MAX_PAGE_WINDOW/3));
    end=Math.min(count-1,Math.max(end,last+1),start+MAX_PAGE_WINDOW-1);
    start=Math.max(wantedStart,end-MAX_PAGE_WINDOW+1);
  }
  return Array.from({length:end-start+1},(_,offset)=>start+offset);
}
