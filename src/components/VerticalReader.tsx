import { useEffect, useRef, useState } from 'react';
import { resolveSyntheticPage, type PageSource } from '../data/pageSource';
import { ChangedMediaError, fetchPrivateChapter, resolvePrivatePage } from '../data/privateMedia';
import { createPageRetry } from '../data/pageRetry';
import { preloadChapterPages,discardDistantPageSources,shouldPublishChapterProgress } from '../data/chapterPreloader';
import { anchoredPageIndex, pagePrefetchWindow } from '../domain/pageViewport';
import type { ChapterManifest } from '../domain/types';
import {SESSION_EXPIRED,SessionExpiredError} from '../data/sessionFetch';
import {BookOpenIcon} from './SharedLibraryIcons';
import {SignInAgain} from './SignInAgain';

/**
 * Continuous chapter scrolling with stable image aspect ratios.
 * Private chapters fetch ALL pages as soon as they open, in page order.
 * Only nearby image sources are retained/mounted. Distant verified pages are
 * released and fetched again when reached, avoiding chapter-sized blob memory.
 * Demo chapters keep their verified nearby-page fixture behaviour.
 * Scroll observation never counts an unseen page as read.
 */
/** The reading line, as a fraction of the viewport. Saved offsets are measured
 * here, so a saved place must be restored to the same line. */
const READING_LINE = 0.38;
/** Scroll positions are saved at most this often, and only after moving this far. */
const ANCHOR_SAVE_MS = 1250, ANCHOR_STEP_PX = 24;
const MAX_DEMAND_LOADS = 3;
interface Props {
  manifest: ChapterManifest;
  privateMangaId?: string;
  privateRevision?: string;
  fit?: 'page' | 'width';
  activeIndex: number;
  jumpToken: number;
  onActivePage: (index: number) => void;
  onViewedPage: (index: number) => void;
  onScrollAnchor?: (index: number, offsetRatio: number) => void;
  initialOffsetRatio?: number;
}

export function VerticalReader({ manifest, privateMangaId, privateRevision, fit = 'width', activeIndex, jumpToken, onActivePage, onViewedPage, onScrollAnchor, initialOffsetRatio = 0 }: Props) {
  const root = useRef<HTMLDivElement>(null);
  const visible = useRef(activeIndex);
  const callbacks = useRef({ onActivePage, onViewedPage, onScrollAnchor });
  callbacks.current = { onActivePage, onViewedPage, onScrollAnchor };
  const anchorStamp = useRef({ index: -1, ratio: -1, at: 0 });
  const measure = useRef(() => {});
  const readerTop = useRef<number | null>(null);
  const images = useRef(new Map<number, PageSource>());
  const loaded = useRef(new Set<number>());
  const privateController = useRef<AbortController | null>(null);
  const privateInFlight = useRef(new Set<number>());
  const privateReady = useRef(new Set<number>());
  const privateFailed = useRef(new Set<number>());
  const retrying = useRef(new Set<number>());
  const queued = useRef(new Set<number>());
  const preloadDone = useRef(false);
  const pageRetry = useRef(createPageRetry());
  // The revision pages are requested with. It moves on only if the chapter is unchanged.
  const revision = useRef(privateRevision ?? '');
  const refreshing = useRef<Promise<void> | null>(null);
  const [preload, setPreload] = useState({ready:0,failed:0,attempted:0,done:false});
  const [retryingPages, setRetryingPages] = useState<ReadonlySet<number>>(()=>new Set());
  const lastReported = useRef(-1);
  const nearby = useRef(pagePrefetchWindow(activeIndex, manifest.pages.length));
  const [pageWindow, setPageWindow] = useState(nearby.current);
  const [sources, setSources] = useState<Record<number, string>>({});
  const [errors, setErrors] = useState<Record<number, boolean>>({});
  const [retry, setRetry] = useState(0);
  const [expired, setExpired] = useState(false);
  const [changed, setChanged] = useState(false);

  function publishPreload() {
    setPreload({
      ready:privateReady.current.size,
      failed:privateFailed.current.size,
      attempted:privateReady.current.size+privateFailed.current.size,
      done:preloadDone.current,
    });
  }

  /** After a library change, continue only when a fresh manifest lists identical pages. */
  async function loadPrivatePage(index:number,signal:AbortSignal):Promise<PageSource>{
    const asked=revision.current;
    try{
      return await resolvePrivatePage(manifest,index,privateMangaId!,asked,signal);
    }catch(error){
      if(!(error instanceof ChangedMediaError))throw error;
      if(revision.current===asked){
        if(!refreshing.current){
          const task=fetchPrivateChapter(privateMangaId!,manifest.chapterId,signal).then(fresh=>{
            if(signal.aborted)return;
            if(JSON.stringify(fresh.manifest.pages)===JSON.stringify(manifest.pages))revision.current=fresh.revision;
            else setChanged(true);
          }).finally(()=>{if(refreshing.current===task)refreshing.current=null;});
          refreshing.current=task;
        }
        await refreshing.current;
      }
      if(revision.current===asked)throw error;
      return resolvePrivatePage(manifest,index,privateMangaId!,revision.current,signal);
    }
  }

  /** Fill nearby gaps first, then failed pages waiting for another attempt. */
  function loadOnDemand(){
    const idle=(index:number)=>!privateInFlight.current.has(index)&&!retrying.current.has(index);
    while(retrying.current.size<MAX_DEMAND_LOADS){
      const wanted=[...nearby.current.filter(index=>!images.current.has(index)&&!privateFailed.current.has(index)),
        ...queued.current].filter(idle);
      if(!wanted.length)return;
      const index=wanted.reduce((best,item)=>
        Math.abs(item-visible.current)<Math.abs(best-visible.current)?item:best);
      queued.current.delete(index);
      void retryPrivatePage(index);
    }
  }
  function retryFailedPages(){
    if(!privateFailed.current.size)return;
    pageRetry.current.resume();
    for(const index of privateFailed.current)queued.current.add(index);
    loadOnDemand();
  }

  async function retryPrivatePage(index:number){
    if(!privateMangaId||!privateRevision||retrying.current.has(index))return;
    const controller=privateController.current;
    if(!controller||controller.signal.aborted)return;
    retrying.current.add(index);
    setRetryingPages(new Set(retrying.current));
    try{
      const source=await pageRetry.current.run(()=>loadPrivatePage(index,controller.signal),controller.signal);
      if(controller.signal.aborted){source.release();return;}
      images.current.get(index)?.release();
      images.current.delete(index);
      if(nearby.current.includes(index))
        images.current.set(index,source);
      else source.release();
      privateFailed.current.delete(index);
      privateReady.current.add(index);
      setExpired(false);
      setErrors(previous=>{const next={...previous};delete next[index];return next;});
      setSources(Object.fromEntries([...images.current].map(([i,item])=>[i,item.src])));
      publishPreload();
    }catch(error){
      if(!controller.signal.aborted){
        if(error instanceof SessionExpiredError)setExpired(true);
        privateFailed.current.add(index);
        privateReady.current.delete(index);
        setErrors(previous=>({...previous,[index]:true}));
        publishPreload();
      }
    }finally{
      // A restarted chapter owns these sets again; a cancelled one must not touch them.
      if(!controller.signal.aborted){
        retrying.current.delete(index);
        setRetryingPages(new Set(retrying.current));
        loadOnDemand();
      }
    }
  }

  function reportViewed(index: number) {
    if (loaded.current.has(index) && index === visible.current && lastReported.current !== index) {
      lastReported.current = index;
      callbacks.current.onViewedPage(index);
    }
  }

  useEffect(() => {
    // The demo remains lightweight. Real pages are downloaded by a separate
    // chapter-wide queue, independent of scroll position.
    if(privateMangaId&&privateRevision)return;
    let cancelled = false;
    const wanted = pageWindow;
    const prior = images.current;
    const fetches = wanted.map(async index => {
      if (prior.has(index) && retry === 0) return { index, source: prior.get(index)!, error: false, fresh: false };
      try {
        const source = privateMangaId && privateRevision
          ? await resolvePrivatePage(manifest,index,privateMangaId,privateRevision)
          : await resolveSyntheticPage(manifest, index);
        return { index, source, error: false, fresh: true };
      } catch {
        return { index, source: null, error: true, fresh: false };
      }
    });
    void Promise.all(fetches).then(results => {
      if (cancelled) {
        for (const result of results) if (result.fresh) result.source?.release();
        return;
      }
      const next = new Map<number, PageSource>();
      const failed: Record<number, boolean> = {};
      for (const result of results) {
        if (result.source) next.set(result.index, result.source);
        if (result.error) { failed[result.index] = true; loaded.current.delete(result.index); }
      }
      for (const [index, source] of prior) if (!next.has(index) || next.get(index) !== source) source.release();
      images.current = next;
      for (const index of Array.from(loaded.current)) if (!next.has(index)) loaded.current.delete(index);
      setSources(Object.fromEntries([...next].map(([index, source]) => [index, source.src])));
      setErrors(failed);
    });
    return () => { cancelled = true; };
  }, [manifest, pageWindow, retry, privateMangaId, privateRevision]);

  useEffect(() => {
    if(!privateMangaId||!privateRevision)return;
    const controller=new AbortController();
    privateController.current=controller;
    const inFlight=new Set<number>();
    privateInFlight.current=inFlight;
    visible.current=activeIndex;
    nearby.current=pagePrefetchWindow(activeIndex,manifest.pages.length);setPageWindow(nearby.current);
    revision.current=privateRevision;refreshing.current=null;preloadDone.current=false;
    queued.current.clear();pageRetry.current.resume();
    for(const source of images.current.values())source.release();
    images.current.clear();
    privateReady.current.clear();privateFailed.current.clear();retrying.current.clear();
    loaded.current.clear();lastReported.current=-1;
    setSources({});setErrors({});setExpired(false);setChanged(false);setRetryingPages(new Set());
    setPreload({ready:0,failed:0,attempted:0,done:false});
    // Queue every page immediately. No scroll event is required to start,
    // and a failed page does not stop the remaining downloads.
    void preloadChapterPages(
      manifest.pages.length,
      (index,signal)=>{
        inFlight.add(index);
        return pageRetry.current.run(()=>loadPrivatePage(index,signal),signal)
          .finally(()=>inFlight.delete(index));
      },
      (index,source)=>{
        privateReady.current.add(index);
        privateFailed.current.delete(index);
        // The entire chapter is downloaded/verified, but only nearby pages
        // retain blob URLs. Other pages are re-fetched when read.
        if(nearby.current.includes(index)
          &&!images.current.has(index)){
          images.current.set(index,source);
          setSources(previous=>({...previous,[index]:source.src}));
        }else source.release();
        setErrors(previous=>{if(!previous[index])return previous;
          const next={...previous};delete next[index];return next;});
        // For 1,000-page chapters, avoid 1,000 full reader re-renders
        // solely to change the progress counter by one.
        if(shouldPublishChapterProgress(
          privateReady.current.size+privateFailed.current.size,manifest.pages.length))
          publishPreload();
      },
      (index,error)=>{
        if(error instanceof SessionExpiredError)setExpired(true);
        if(!images.current.has(index)){
          privateFailed.current.add(index);
          privateReady.current.delete(index);
          setErrors(previous=>({...previous,[index]:true}));
        }
        publishPreload();
      },
      controller.signal,
      3,
    ).finally(()=>{
      if(!controller.signal.aborted){preloadDone.current=true;publishPreload();}
    });
    window.addEventListener('online',retryFailedPages);
    return ()=>{
      window.removeEventListener('online',retryFailedPages);
      controller.abort();
      if(privateController.current===controller)privateController.current=null;
      for(const source of images.current.values())source.release();
      images.current.clear();
    };
  // Avoid restarting the whole chapter when a page becomes visible.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[manifest,privateMangaId,privateRevision]);

  useEffect(() => {
    if(!privateMangaId||!privateRevision)return;
    const controller=privateController.current;
    if(!controller||controller.signal.aborted)return;
    const released=discardDistantPageSources(images.current,visible.current,manifest.pages.length,pageWindow);
    if(released){
      for(const index of loaded.current)if(!images.current.has(index))loaded.current.delete(index);
      setSources(Object.fromEntries([...images.current].map(([i,item])=>[i,item.src])));
    }
    // A page verified during the chapter-wide pass may already have had its
    // blob released. Restore only nearby pages, with at most three demand
    // requests, without restarting the chapter-wide preload.
    loadOnDemand();
  // Async requests are cancelled by the chapter lifecycle's AbortController.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  },[pageWindow,manifest,privateMangaId,privateRevision]);

  useEffect(() => () => {
    privateController.current?.abort();
    for (const source of images.current.values()) source.release();
    images.current.clear();
  }, []);

  useEffect(() => {
    let frame = 0;
    let timer = 0;
    let pending: { index: number; ratio: number } | null = null;
    const saveAnchor = () => {
      window.clearTimeout(timer); timer = 0;
      if (!pending) return;
      const { index, ratio } = pending;
      pending = null;
      anchorStamp.current = { index, ratio, at: Date.now() };
      callbacks.current.onScrollAnchor?.(index, ratio);
    };
    const checkVisible = () => {
      frame = 0;
      // All direct children are page slots. HTMLCollection avoids an O(n) selector
      // scan, and binary search reads O(log n) element rectangles per scroll.
      const slots = root.current?.children;
      if (!slots?.length) return;
      // An anchored point inside the viewport is more stable than intersection
      // ratios for unusually tall webtoon/long-strip images.
      const anchor = window.innerHeight * READING_LINE;
      const bottomAt = (index: number) => (slots[index] as HTMLElement).getBoundingClientRect().bottom;
      const candidate = anchoredPageIndex(slots.length, anchor, bottomAt);
      const wanted = pagePrefetchWindow(candidate, slots.length,
        anchoredPageIndex(slots.length, 0, bottomAt), anchoredPageIndex(slots.length, window.innerHeight, bottomAt));
      const moved = candidate !== visible.current;
      visible.current = candidate;
      if (wanted[0] !== nearby.current[0] || wanted.at(-1) !== nearby.current.at(-1)) {
        nearby.current = wanted;
        setPageWindow(wanted);
      }
      if (moved) callbacks.current.onActivePage(candidate);
      reportViewed(candidate);
      const slot = slots[candidate] as HTMLElement;
      const bounds = slot.getBoundingClientRect();
      const ratio = Math.max(0, Math.min(1, (anchor - bounds.top) / Math.max(1, bounds.height)));
      const last = anchorStamp.current;
      if (!loaded.current.has(candidate)) return;
      if (candidate === last.index && Math.abs(ratio - last.ratio) * bounds.height < ANCHOR_STEP_PX) {
        pending = null;
        return;
      }
      // Save now, or once the interval has passed, so the final position is kept too.
      pending = { index: candidate, ratio };
      const wait = last.at + ANCHOR_SAVE_MS - Date.now();
      if (wait <= 0) saveAnchor();
      else if (!timer) timer = window.setTimeout(saveAnchor, wait);
    };
    const schedule = () => {
      if (!frame) frame = window.requestAnimationFrame(checkVisible);
    };
    // Capturing scroll also supports scrolling inside the Fullscreen API host.
    document.addEventListener('scroll', schedule, true);
    window.addEventListener('resize', schedule);
    window.addEventListener('pagehide', saveAnchor);
    measure.current = schedule;
    schedule();
    return () => {
      saveAnchor();
      window.removeEventListener('pagehide', saveAnchor);
      document.removeEventListener('scroll', schedule, true);
      window.removeEventListener('resize', schedule);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [manifest.chapterId]);

  useEffect(() => {
    const slot = root.current?.children.item(activeIndex) as HTMLElement | null;
    if (!slot) return;
    const height = slot.getBoundingClientRect().height, line = window.innerHeight * READING_LINE;
    // Put the saved point back on the reading line. Without one, start at the page
    // top, unless the page is so short that the line would fall on a later page.
    const offset = initialOffsetRatio > 0 && initialOffsetRatio <= 1 ? height * initialOffsetRatio - line :
      height > line ? 0 : height / 2 - line;
    // A scroll margin works for both the document and the fullscreen scroller.
    if (offset) slot.style.scrollMarginTop = -offset + 'px';
    slot.scrollIntoView({ block: 'start', behavior: 'instant' });
    slot.style.scrollMarginTop = '';
  // A scroll-tracked page update must NOT jump the viewport back to the top.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [manifest.chapterId, jumpToken]);

  useEffect(() => {
    // The status panel above the pages changes height. Browsers without scroll
    // anchoring (Safari) would move the pages, so keep them in place here.
    const element = root.current;
    if (!element) return;
    const shift = element.offsetTop - (readerTop.current ?? element.offsetTop);
    readerTop.current = element.offsetTop;
    if (shift && element.getBoundingClientRect().top < 0 && !CSS.supports('overflow-anchor', 'auto'))
      (document.fullscreenElement ?? window).scrollBy({ top: shift, behavior: 'instant' });
  }, [preload, expired, changed]);

  return <>
    {privateMangaId&&<section className={'chapter-preload-progress'+
      (preload.done?' is-finished':'')} aria-label="Chapter download status">
      <div className="chapter-preload-heading">
        <span className="chapter-preload-emblem" aria-hidden="true"><BookOpenIcon size={19}/></span>
        <div className="chapter-preload-message">
          <span className="chapter-preload-eyebrow">YOUR READING ROOM</span>
          <strong>{preload.done
            ? preload.failed?'Chapter checked with missing pages':'Chapter verified'
            : 'Checking the entire chapter'}</strong>
        </div>
        <span className="chapter-preload-count" aria-live="polite">
          <b>{preload.ready}</b><span> / {manifest.pages.length} pages verified</span>
        </span>
      </div>
      {(!preload.done||preload.failed>0)&&
        <div className="chapter-preload-track" role="progressbar" aria-label="Chapter pages verified"
          aria-valuemin={0} aria-valuemax={manifest.pages.length}
          aria-valuenow={preload.ready}
          aria-valuetext={preload.ready+' of '+manifest.pages.length+' pages verified'}>
          <div className="chapter-preload-fill"
            style={{width:(100*preload.ready/Math.max(1,manifest.pages.length))+'%'}}/>
        </div>}
      <p className="chapter-preload-note" role={preload.failed?'alert':undefined}>
        {preload.done
          ? preload.failed?preload.failed+' page(s) could not be loaded. Retry them together here, or one at a time in the chapter.'
            :'All pages were verified. Distant pages are loaded again as you read to save memory.'
          : 'The whole chapter is downloaded and checked in reading order. You can start reading now.'}
      </p>
      {preload.failed>0&&<button className="secondary" type="button" onClick={retryFailedPages}>Retry all</button>}
      {changed&&<p className="chapter-preload-note" role="alert">This chapter changed in your private library. Open it again from Series details to read the current pages.</p>}
      {expired&&<p className="chapter-preload-note" role="alert">{SESSION_EXPIRED} Your place is saved on this device. <SignInAgain/></p>}
    </section>}
    <div ref={root} className={"vertical-reader reader-fit-" + fit}
      aria-label="Complete manga chapter, continuous vertical scroll">
    {manifest.pages.map((page, index) =>
      <div key={page.id} data-vertical-page={index} className="vertical-page"
        style={{ aspectRatio: `${page.width} / ${page.height}` }}
        aria-label={`Page ${index + 1} of ${manifest.pages.length}`}>
        {errors[index] ?
          <div className="vertical-page-error" role="alert">
            <p>Page {index + 1} could not be loaded.</p>
            <button className="secondary" type="button" disabled={retryingPages.has(index)}
              onClick={() => {
                if(privateMangaId&&privateRevision){
                  pageRetry.current.resume();
                  void retryPrivatePage(index);
                  return;
                }
                images.current.get(index)?.release();
                images.current.delete(index);
                loaded.current.delete(index);
                lastReported.current = -1;
                setRetry(value => value + 1);
              }}>{retryingPages.has(index)?'Retrying…':'Retry page'}</button>
          </div> :
          sources[index] &&
          (!privateMangaId || pageWindow.includes(index)) ?
          <img className="vertical-page-image" src={sources[index]}
            alt={privateMangaId ? `Manga page ${index + 1} of ${manifest.pages.length}` :
              `Original synthetic manga illustration, page ${index + 1}`}
            decoding="async" onLoad={() => {
              loaded.current.add(index);
              reportViewed(index);
              measure.current();
            }}
            onError={() => {
              loaded.current.delete(index);
              setErrors(previous => ({ ...previous, [index]: true }));
            }} /> :
          <div className="vertical-page-placeholder" aria-hidden="true">
            Page {index + 1}{privateMangaId&&sources[index]?' · ready':''}
          </div>}
      </div>)}
    </div>
  </>;
}
