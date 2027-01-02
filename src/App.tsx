import { lazy, Suspense, useEffect, useLayoutEffect, useMemo, useRef, useState, type MouseEvent } from 'react';
import { entries as realEntries } from './data/catalogue';
import { fetchPrivateLibrary, withCloudAuthLock, type CloudRead } from './data/privateLibrary';
import { SESSION_EXPIRED } from './data/sessionFetch';
import { openSignOutChannel } from './data/signOutChannel';
import { beginMangaSignIn, restoreMangaSignInRoute, clearMangaSignIn } from './domain/signIn';
import { holdDraft, unsavedDrafts, type UnsavedDraft } from './domain/unsavedDrafts';
import { fetchPrivateChapter } from './data/privateMedia';
import { demoEntries, demoManifests, fixtureStatement } from './data/fixtures';
import { verifyOfflineChapter,removeOfflineChapter } from './data/offlineChapters';
import { OfflineChapterControl } from './components/OfflineChapterControl';
import { LocalBackupControl } from './components/LocalBackupControl';
import { MangaCloudMenu } from './components/MangaCloudMenu';
import { MangaBrandMark } from './components/MangaBrandMark';
import { MangaBackToTop } from './components/MangaBackToTop';
import { MangaSuccessToast, type MangaToastNotice } from './components/MangaSuccessToast';
import { MangaOwnerTools } from './components/MangaOwnerTools';
const MangaJournal=lazy(()=>import('./components/MangaJournal'));
const MangaMasterControls=lazy(()=>import('./components/MangaMasterControls').then(module=>({default:module.MangaMasterControls})));
import { SearchIcon, HashIcon, LibraryIcon, BookOpenIcon, ChevronDownIcon, BookmarkIcon, InfoIcon, TagIcon, StarIcon, LockKeyholeIcon } from './components/SharedLibraryIcons';
import { MangaThemeSwatches } from './components/MangaThemeSwatches';
import { VerticalReader } from './components/VerticalReader';
import { MangaChapterPicker } from './components/MangaChapterPicker';
import { MangaChapterBrowser } from './components/MangaChapterBrowser';
import { MangaHeroBackdrop } from './components/MangaHeroBackdrop';
import { MangaDetailsQuickNav } from './components/MangaDetailsQuickNav';
import { MangaCollectionPicker } from './components/MangaCollectionPicker';
import { MangaCoverArtwork } from './components/MangaCoverArtwork';
import MangaEditorialHome from './components/MangaEditorialHome';
import {MangaHomeCover} from './components/MangaHomeCover';
import type {HomeBook,HomeCollection} from './domain/mangaHomeCuration';
import { MangaSynopsisCard } from './components/MangaSynopsisCard';
import { SignInAgain } from './components/SignInAgain';
import { LazyRouteBoundary } from './components/LazyRouteBoundary';
import { UnsavedDraftCopies } from './components/UnsavedDraftCopies';
import {clearMangaCoverCache,isCurrentCatalogueRevision} from './data/coverCache';
import {ratingLabel,ratingSummary,ratingToneClass} from './domain/ratings';
import { CATALOGUE_SECTIONS, PRIMARY_NAV_SECTIONS, parseAppRoute, resolveAppRoute, routeHref, type AppRoute, type CatalogueSection } from './domain/routes';
import { loadShelves, saveShelf, type PersonalShelf, type ShelfSelection } from './domain/personalShelves';
import { collectionBreadcrumb, loadCollections, saveCollections, setCollectionMembership,
  type CollectionState } from './domain/personalCollections';
import { addPersonalTag, loadAnnotations, saveAnnotation, type AnnotationPatch,
  type PersonalAnnotation } from './domain/personalAnnotations';
import { defaultReaderPreferences, readerThemes, laterProgress, loadAllProgress, loadPreferences, loadProgress,
  nextProgressTimestamp, savePreferences, saveProgress, setAsideProgress, progressKey, browserStorage, type ReaderPreferences } from './domain/localReaderStorage';
import { filterCatalogue, type SortMode } from './domain/filters';
import {installMangaUsageTracker,recordMangaAction} from './domain/usageAnalytics';
import { applyAdvancedDiscovery, computeLocalReadingAnalytics, defaultAdvancedCriteria,
  type AdvancedCriteria } from './domain/advancedDiscovery';
import { orderedChapters, restoreProgress, savedPlace, stepChapter, type ReaderLocation } from './domain/reader';
import type { ChapterManifest, MangaEntry, MangaProgress, PublicationStatus } from './domain/types';
import './styles.css';
import './editorial.css';
import './novel-parity.css';
import './novel-details-parity.css';
import './ported-novel-chapters.css';
import './ported-novel-quick-navigation.css';

/** These ribbons describe publication status, never the reader's Finished shelf. */
function roleNames(item:MangaEntry,role:'author'|'artist'):string[]{
 return item.creatorRoles?.filter(person=>person.role===role).map(person=>person.name) ?? [];
}
/** Use source-authored roles when available; otherwise treat legacy creators as authors. */
function authorNames(item:MangaEntry):string[]{
 const names=roleNames(item,'author');
 return names.length?names:!item.creatorRoles?.length?item.creators:[];
}
function creditLine(item:MangaEntry):string{
 const authors=roleNames(item,'author').join(', ');
 const artists=roleNames(item,'artist').join(', ');
 if(authors&&artists&&authors!==artists)return authors+' · Art: '+artists;
 return authors||artists||item.creators.join(', ')||'Creator unknown';
}
const publicationCaption:Record<PublicationStatus,string>={
  completed:'Completed',ongoing:'Ongoing',hiatus:'On Hiatus',dropped:'Dropped',unknown:'Unknown',
};
/** Cover ribbons deliberately use editorial wording, not the metadata status. */
const ribbonCaption:Record<PublicationStatus,string>={
  completed:'Story Complete',ongoing:'Updating',hiatus:'On Hiatus',dropped:'Dropped',unknown:'Unknown',
};
type Screen = { kind: 'catalogue'; section: CatalogueSection } | {kind:'master';view?:'analytics'} | {kind:'journal'} | { kind: 'details' | 'reader'; id: string } | { kind: 'not-found' };
function currentBrowserRoute(): AppRoute {
  return typeof window === 'undefined' ? { kind: 'home' } :
    parseAppRoute(window.location.pathname, window.location.search, import.meta.env.BASE_URL);
}
// Avoid the server-render warning in static markup tests. The browser needs
// a layout effect so a new details screen starts at its hero before paint.
const useBrowserLayoutEffect=typeof window==='undefined'?useEffect:useLayoutEffect;
function syncRouteScrollRestoration(route:AppRoute){
  // History entries for details always open at the top. Other entries retain
  // native restoration, including the catalogue when going Back.
  if('scrollRestoration' in window.history)
    window.history.scrollRestoration=route.kind==='details'?'manual':'auto';
}
/** Keep catalogue filters bookmarkable, but never include private notes or rating data. */
function readCatalogueQuery() {
  const params=typeof window==='undefined'?new URLSearchParams():new URLSearchParams(window.location.search);
  const status=params.get('status')??'all';
  const sort=params.get('sort')??'title';
  return {
    query:(params.get('q')??'').slice(0,150),
    tag:(params.get('tag')??'').slice(0,80),
    collection:(params.get('collection')??'').slice(0,150),
    status:(['all','unknown','ongoing','completed','hiatus','dropped'].includes(status)?status:'all') as PublicationStatus|'all',
    sort:(['title','rating','chapters'].includes(sort)?sort:'title') as SortMode,
  };
}

/** Advanced filters are query-string values, never stored user annotations. */
function readAdvancedQuery():AdvancedCriteria {
  const params=typeof window==='undefined'?new URLSearchParams():new URLSearchParams(window.location.search);
  const numeric=(key:string,lowest:number,highest:number)=>{
    const raw=params.get(key);
    if(raw===null||!/^\d{1,5}$/.test(raw))return null;
    const value=Number(raw);return value>=lowest&&value<=highest?value:null;
  };
  const reading=params.get('reading');
  const offline=params.get('offline');
  return {
    creator:(params.get('creator')??'').slice(0,100),
    minChapters:numeric('minChapters',0,10000),
    maxChapters:numeric('maxChapters',0,10000),
    minPersonalRating:numeric('minRating',1,10),
    readingState: (['reading','trying','finished','to-read','unstarted'].includes(reading??'') ? reading : 'any') as AdvancedCriteria['readingState'],
    offlineState: (['downloaded','not-downloaded'].includes(offline??'') ? offline : 'any') as AdvancedCriteria['offlineState'],
  };
}
export default function App({ initialDemo = true, allowDemo = initialDemo }: { initialDemo?: boolean; allowDemo?: boolean } = {}) {
  const initialRoute = useMemo(()=>resolveAppRoute(currentBrowserRoute(),initialDemo?demoEntries:realEntries), [initialDemo]);
  const initialFilters = useMemo(readCatalogueQuery, []);
  const [demo, setDemo] = useState(initialDemo);
  const [remoteEntries, setRemoteEntries] = useState<MangaEntry[]>([]);
  const [privateManifests, setPrivateManifests] = useState<ReadonlyMap<string,ChapterManifest>>(()=>new Map());
  const [privateRevision, setPrivateRevision] = useState('');
  const [chapterLoading, setChapterLoading] = useState<string | null>(null);
  const chapterOpenRequest = useRef(0);
  const cloudSignedOut=useRef(false);
  const signedOutElsewhere=useRef(()=>{});
  const signOutChannel=useRef<ReturnType<typeof openSignOutChannel>|null>(null);
  const [recoveredDrafts,setRecoveredDrafts]=useState<UnsavedDraft[]>([]);
  const [openingLibrary,setOpeningLibrary]=useState(true);
  const lastAutoCatalogueCheck = useRef(Date.now());
  const [cloud, setCloud] = useState<CloudRead | {status:'checking';message:string}>({
    status:'checking',message:'Checking private library connection…',
  });
  const [screen, setScreen] = useState<Screen>(() => {
    if(initialRoute.kind==='journal')return {kind:'journal'};
    if(initialRoute.kind==='master')return {kind:'master',view:initialRoute.view};
    if (initialRoute.kind !== 'details' && initialRoute.kind !== 'reader' && initialRoute.kind !== 'not-found') {
      return { kind: 'catalogue', section: initialRoute.kind };
    }
    if (initialRoute.kind === 'not-found') return { kind: 'not-found' };
    const source = initialDemo ? demoEntries : realEntries;
    const item = source.find(candidate => candidate.id === initialRoute.mangaId);
    if (!item) return { kind: 'not-found' };
    if (initialRoute.kind === 'details') return { kind: 'details', id: item.id };
    const verified = initialDemo ? demoManifests.get(initialRoute.chapterId) : undefined;
    return item.chapters.some(chapter => chapter.id === initialRoute.chapterId) &&
      verified && initialRoute.pageIndex < verified.pages.length ?
      { kind: 'reader', id: item.id } : { kind: 'not-found' };
  });
  const [query, setQuery] = useState(initialRoute.kind==='library'?initialFilters.query:'');
  const [status, setStatus] = useState<PublicationStatus | 'all'>(initialRoute.kind==='library'?initialFilters.status:'all');
  const [tag, setTag] = useState(initialRoute.kind==='library'?initialFilters.tag:'');
  const [collection, setCollection] = useState(initialRoute.kind==='library'?initialFilters.collection:'');
  const [sort, setSort] = useState<SortMode>(initialRoute.kind==='library'?initialFilters.sort:'title');
  const [advanced, setAdvanced] = useState<AdvancedCriteria>(() =>
    initialRoute.kind==='library'?readAdvancedQuery():defaultAdvancedCriteria());
  const [advancedOpen, setAdvancedOpen] = useState(() => {
    const current=readAdvancedQuery();
    return Object.entries(current).some(([key,value])=>value!==null&&value!==''&&value!=='any'&&
      key!=='unused');
  });
  const [chapterPickerOpen,setChapterPickerOpen] = useState(false);
  const [collectionPickerOpen,setCollectionPickerOpen] = useState(false);
  useEffect(()=>{
    if(screen.kind!=='details')setCollectionPickerOpen(false);
  },[screen.kind]);
  const [compactNav, setCompactNav] = useState(() => typeof window !== 'undefined' &&
    window.matchMedia?.('(max-width: 740px)').matches || false);
  const [personalShelves, setPersonalShelves] = useState<Record<string, PersonalShelf>>(() =>
    loadShelves(initialDemo ? demoEntries : realEntries).shelves);
  const [collections, setCollections] = useState<CollectionState>(() => {
    const read=loadCollections();return read.status==='ok' ? read.value : {
      schemaVersion:1,mediaKind:'manga',revision:0,items:[],
    };
  });
  const [confirmMembershipRemoval, setConfirmMembershipRemoval] =
    useState<{collectionId:string;mangaId:string}|null>(null);
  const [annotations, setAnnotations] = useState<Record<string, PersonalAnnotation>>(() =>
    loadAnnotations(initialDemo ? demoEntries : realEntries).annotations);
  // Unsaved comments by manga. They outlive the details page, but never this tab.
  const [noteDrafts, setNoteDrafts] = useState<Record<string,string>>({});
  const [tagDraft, setTagDraft] = useState('');
  const [personalTagDraft,setPersonalTagDraft]=useState<string[]>([]);
  const [ratingDraft,setRatingDraft]=useState<number|undefined>(undefined);
  const [confirmSaveTags,setConfirmSaveTags]=useState(false);
  const [confirmRemoveTag,setConfirmRemoveTag]=useState<string|null>(null);
  const [preferences, setPreferences] = useState<ReaderPreferences>(() => {
    const read = loadPreferences();
    return read.status === 'ok' ? read.value : defaultReaderPreferences;
  });
  const [immersive, setImmersive] = useState(false);
  const [jumpToken, setJumpToken] = useState(0);
  const [location, setLocation] = useState<ReaderLocation | null>(() =>
    initialRoute.kind === 'reader' ?
      { chapterId: initialRoute.chapterId, pageIndex: initialRoute.pageIndex } : null);
  const [progress, setProgress] = useState<Record<string, MangaProgress>>(() =>
    loadAllProgress(initialDemo ? demoEntries : realEntries, initialDemo ? demoManifests : new Map()).progress);
  const [shelfToasts,setShelfToasts] = useState<MangaToastNotice[]>([]);
  const nextToastId=useRef(0);
  function notifyShelf(message:string,warning?:string){
    const id=++nextToastId.current;
    setShelfToasts(previous=>[{id,message,warning},...previous].slice(0,3));
  }
  // Novel Library notifications expire independently and leave with the page.
  const screenToastKey=screen.kind==='catalogue'?screen.kind+':'+screen.section:
    screen.kind==='details'||screen.kind==='reader'?screen.kind+':'+screen.id:screen.kind;
  const [storageNotice, setStorageNotice] = useState(() => {
    const snapshot = loadAllProgress(initialDemo ? demoEntries : realEntries, initialDemo ? demoManifests : new Map());
    return snapshot.invalid > 0 ? 'Some saved reading records could not be verified. They were preserved for recovery.' : '';
  });
  const [notice, setNotice] = useState('');
  const [online, setOnline] = useState(() => typeof navigator === 'undefined' ? true : navigator.onLine);
  const [inventoryRevision, setInventoryRevision] = useState(0);
  const [refreshingMetadata,setRefreshingMetadata]=useState(false);
  const [offlineChapterIds, setOfflineChapterIds] = useState<ReadonlySet<string>>(() => new Set());
  const readerRef = useRef<HTMLElement | null>(null);
  // One tracker for the app lifetime, reading the currently displayed series from a ref.
  const usageContext=useRef<{mangaId:string|null;online:boolean}>({mangaId:null,online:true});
  usageContext.current={mangaId:screen.kind==='reader'?screen.id:null,online};
  useEffect(()=>installMangaUsageTracker(()=>usageContext.current),[]);
  const catalogue = demo ? demoEntries : remoteEntries;
  const manifests: ReadonlyMap<string, ChapterManifest> = demo ? demoManifests : privateManifests;
  const entry = screen.kind === 'reader' || screen.kind === 'details' ? catalogue.find(item => item.id === screen.id) : undefined;
  const savedNotes = entry ? annotations[entry.id]?.notes ?? '' : '';
  const noteDraft = entry ? noteDrafts[entry.id] ?? savedNotes : '';
  function setNoteDraft(mangaId: string, value: string | null) {
    setNoteDrafts(previous => {
      const { [mangaId]: _replaced, ...others } = previous;
      return value === null || value === (annotations[mangaId]?.notes ?? '') ? others : { ...others, [mangaId]: value };
    });
  }
  useEffect(() => {
    const releases = Object.entries(noteDrafts).map(([id, text]) =>
      holdDraft('Comments for ' + (catalogue.find(item => item.id === id)?.title ?? 'a manga'), text));
    return () => releases.forEach(release => release());
  }, [noteDrafts, catalogue]);
  const detailsLeft = useRef<MangaEntry | undefined>(undefined);
  useEffect(() => {
    setShelfToasts([]);
    const left = detailsLeft.current;
    detailsLeft.current = undefined;
    if (left && noteDrafts[left.id] !== undefined)
      notifyShelf('Your comments on ' + left.title + ' are not saved yet',
        'They are kept until this tab is closed or reloaded. Open its details page to save them.');
  // Only leaving a page matters here, not each typed character.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [screenToastKey]);
  useEffect(() => {
    if (screen.kind === 'details' && entry) detailsLeft.current = entry;
  }, [screen.kind, entry]);
  const manifest = location ? manifests.get(location.chapterId) : undefined;
  const chapters = entry ? orderedChapters(entry) : [];
  const activeChapter = chapters.find(chapter => chapter.id === location?.chapterId);
  const allTags = [...new Set(catalogue.flatMap(item =>
    [...item.tags, ...(annotations[item.id]?.tags ?? [])]))].sort((a,b)=>a.localeCompare(b));
  const allCollections = [...new Set(catalogue.flatMap(item => item.collections ?? []))].sort();
  const sortedPersonalCollections = [...collections.items].sort((a,b)=>
    collectionBreadcrumb(collections,a.id).localeCompare(collectionBreadcrumb(collections,b.id)));
  const labels: Record<CatalogueSection, string> = {
    home: 'Home', reading: 'Currently Reading', trying: 'Trying Out',
    offline: 'Available Offline', finished: 'Finished', 'to-read': 'To Be Read',
    library: 'All Manga', analytics: 'Analytics',
  };
  const tabTitle=screen.kind==='catalogue'?(screen.section==='home'?'Home Page':screen.section==='library'&&advancedOpen?'Advanced Search':labels[screen.section]):
    screen.kind==='master'?(screen.view==='analytics'?'Analytics':'Master Controls'):
    screen.kind==='journal'?'Reading Journal':screen.kind==='not-found'?'Page unavailable':entry?.title??'Manga Library';
  useEffect(()=>{document.title='TML - '+(openingLibrary?'Opening library':tabTitle);},[tabTitle,openingLibrary]);
  const detailsReady=screen.kind==='details'&&!openingLibrary&&(allowDemo||cloud.status==='connected');
  useBrowserLayoutEffect(()=>{
    syncRouteScrollRestoration(currentBrowserRoute());
    if(detailsReady)window.scrollTo({top:0,left:0,behavior:'instant'});
    // Depend on the screen identity, not catalogue/cover/progress updates.
    // The chapter reader owns its own page/offset scrolling.
  },[screenToastKey,openingLibrary,detailsReady]);
  const onShelf = (item: MangaEntry, section: CatalogueSection) => {
    if (section === 'reading') return !!progress[item.id] && personalShelves[item.id] !== 'finished' &&
      personalShelves[item.id] !== 'trying' && personalShelves[item.id] !== 'to-read';
    if (section === 'trying') return personalShelves[item.id] === 'trying';
    if (section === 'finished') return personalShelves[item.id] === 'finished';
    if (section === 'to-read') return personalShelves[item.id] === 'to-read';
    if (section === 'offline') return item.chapters.some(chapter => offlineChapterIds.has(chapter.id));
    return true;
  };
  const counts: Record<CatalogueSection, number> = Object.fromEntries(CATALOGUE_SECTIONS.map(section =>
    [section, section === 'offline' ? offlineChapterIds.size :
      section === 'analytics' || section === 'home' ? 0 : catalogue.filter(item => onShelf(item, section)).length],
  )) as Record<CatalogueSection, number>;
  const selectedSection = screen.kind === 'catalogue' ? screen.section : null;
  const currentNav = compactNav ? PRIMARY_NAV_SECTIONS.filter(section =>
    ['reading','trying','offline'].includes(section)) : PRIMARY_NAV_SECTIONS;
  const moreNav = compactNav ? PRIMARY_NAV_SECTIONS.filter(section => !currentNav.includes(section)) : [];

  const filtered = useMemo(() => {
    const personalId=collection.startsWith('personal:')?collection.slice('personal:'.length):null;
    const builtInCollection=personalId?'':collection;
    return filterCatalogue(catalogue, query, status, '', builtInCollection, sort,
      item => annotations[item.id]?.rating ?? item.rating)
      .filter(item => (!tag || [...item.tags,...(annotations[item.id]?.tags ?? [])]
        .some(value => value.toLocaleLowerCase('en') === tag.toLocaleLowerCase('en'))) &&
        (!personalId || collections.items.some(folder=>
          folder.id===personalId && folder.mangaIds.includes(item.id))));
  }, [catalogue, query, status, tag, collection, sort, annotations, collections]);
  const contextForDiscovery={progress,shelves:personalShelves,annotations,offlineChapterIds};
  // A previous private reading position is known before its manifest loads. Opening
  // the chapter still validates the exact page ID.
  useEffect(()=>{
    if(demo||remoteEntries.length===0)return;
    const saved=loadAllProgress(remoteEntries,manifests);
    setProgress(previous=>{
      const updated={...previous};
      for(const [id,record]of Object.entries(saved.progress)){
        const newer=laterProgress(updated[id],record);
        if(newer)updated[id]=newer;
      }
      return updated;
    });
    if(saved.invalid)setStorageNotice('The saved reading place could not be used for '+
      saved.invalidTitles.slice(0,3).join(', ')+(saved.invalid>3?' and '+(saved.invalid-3)+' more':'')+
      '. It was preserved. Open the manga\'s details page to continue without it.');
  },[demo,remoteEntries]);
  const advancedResults=useMemo(() => applyAdvancedDiscovery(filtered,advanced,{
    progress,shelves:personalShelves,annotations,offlineChapterIds,
  }),[filtered,advanced,progress,personalShelves,annotations,offlineChapterIds]);
  const filtersActive=!!(query||tag||collection)||status!=='all'||(screen.kind==='catalogue'&&screen.section==='library'&&
    JSON.stringify(advanced)!==JSON.stringify(defaultAdvancedCriteria()));
  const analytics=computeLocalReadingAnalytics(catalogue,contextForDiscovery);
  const offlineSeries = catalogue.filter(item => item.chapters.some(chapter => offlineChapterIds.has(chapter.id)));
  const displayed = screen.kind === 'catalogue' ? (() => {
    const items = (screen.section==='library'?advancedResults:filtered)
      .filter(item => onShelf(item, screen.section));
    // Home is curated by this device's favourites; All Manga stays alphabetical.
    return screen.section==='home' ? [...items].sort((a,b)=>
      Number(!!annotations[b.id]?.favourite)-Number(!!annotations[a.id]?.favourite)).slice(0,4) : items;
  })() : filtered;
  // Adapt immutable manga records to the Novel Library's curated editorial home.
  // These estimates use chapter/page positions, never invented reading times.
  const homeBooks:HomeBook[]=useMemo(()=>catalogue.map(item=>{
    const ordered=orderedChapters(item);
    const saved=progress[item.id];
    const index=saved?ordered.findIndex(ch=>ch.id===saved.chapterId):-1;
    const pageCount=index>=0?ordered[index]?.pageCount:undefined;
    const within=pageCount&&pageCount>0
      ?Math.min(1,Math.max(0,(saved!.pageIndex+1)/pageCount)):0.1;
    const percentage=index>=0?Math.min(99,Math.max(1,
      Math.round((index+within)*100/Math.max(1,ordered.length)))):0;
    const time=saved?Date.parse(saved.updatedAt):NaN;
    const shelf=personalShelves[item.id]??null;
    return {
      id:item.id,title:item.title,author:creditLine(item),
      coverPath:item.cover?.assetPath,
      description:item.synopsis,progress:percentage,
      chapterCount:ordered.length,
      currentChapterNumber:index>=0?index+1:undefined,
      currentChapter:index>=0?ordered[index]?.label:undefined,
      shelfStatus:shelf,
      sourceTags:item.tags,personalTags:annotations[item.id]?.tags??[],
      personalRating:annotations[item.id]?.rating??undefined,
      progressUpdatedAt:Number.isFinite(time)?time:undefined,
    };
  }),[catalogue,progress,personalShelves,annotations]);
  const homeCollections:HomeCollection[]=useMemo(()=>collections.items.map(folder=>({
    id:folder.id,name:folder.name,bookIds:folder.mangaIds
  })),[collections]);
  const continueReading = catalogue
    .map(item => ({ item, saved: progress[item.id], resume: restoreProgress(item, manifests, progress[item.id]) }))
    .filter((value): value is { item: MangaEntry; saved: MangaProgress; resume: ReaderLocation } =>
      value.saved !== undefined && value.resume !== null)
    .sort((a, b) => Date.parse(b.saved.updatedAt) - Date.parse(a.saved.updatedAt))
    .slice(0, 4);

  useEffect(() => {
    let controller:AbortController|undefined;
    let live = true;
    const oauthFailure = new URL(window.location.href).searchParams.get('oauth_error');
    let running=false,connectedOnce=false;
    const connect=()=>{
    if(!live||running||connectedOnce||cloudSignedOut.current)return;
    if(!navigator.onLine){setCloud({status:'unavailable',message:allowDemo?'Device offline. Your sample reader remains available.':'Device offline. Reconnect to open your private library.'});setOpeningLibrary(false);return;}
     if(!allowDemo)setOpeningLibrary(true);
    running=true;
    const request=new AbortController();controller=request;
    const timer=window.setTimeout(()=>request.abort(),30_000);
    void fetchPrivateLibrary(request.signal).then(async result => {
      if (!live||cloudSignedOut.current) return;
      if(request.signal.aborted)throw Error('Startup timed out');
      setCloud(oauthFailure && result.status!=='connected'
        ? {...result,message:'Hugging Face sign-in was not completed (' + oauthFailure.slice(0,40) + '). Please try again.'}
        : result);
      if (result.status==='connected') {
        connectedOnce=true;
        setRemoteEntries([...result.entries]);
        setDemo(false);
        setPersonalShelves(loadShelves(result.entries).shelves);
        setAnnotations(loadAnnotations(result.entries).annotations);
        setProgress(loadAllProgress(result.entries,new Map()).progress);
        if(!allowDemo&&restoreMangaSignInRoute()){
          const filters=readCatalogueQuery();setQuery(filters.query);setTag(filters.tag);setCollection(filters.collection);
          setStatus(filters.status);setSort(filters.sort);
          const nextAdvanced=readAdvancedQuery();setAdvanced(nextAdvanced);
          setAdvancedOpen(Object.values(nextAdvanced).some(value=>value!==null&&value!==''&&value!=='any'));
        }
        const bookmarked=resolveAppRoute(currentBrowserRoute(),result.entries);
        if(bookmarked.kind==='details'){
          const item=result.entries.find(value=>value.id===bookmarked.mangaId);
          setScreen(item?{kind:'details',id:item.id}:{kind:'not-found'});
        }else if(bookmarked.kind==='reader'){
          const item=result.entries.find(value=>value.id===bookmarked.mangaId);
          if(!item||!item.chapters.some(ch=>ch.id===bookmarked.chapterId)){
            setScreen({kind:'not-found'});
          }else{
            const operation=++chapterOpenRequest.current;
            const superseded=()=>!live||cloudSignedOut.current||operation!==chapterOpenRequest.current;
            setChapterLoading(bookmarked.chapterId);
            await fetchPrivateChapter(item.id,bookmarked.chapterId,request.signal).then(loaded=>{
              if(superseded()||request.signal.aborted)return;
              if(bookmarked.pageIndex>=loaded.manifest.pages.length){
                setScreen({kind:'not-found'});return;
              }
              setPrivateManifests(new Map([[loaded.manifest.chapterId,loaded.manifest]]));
              setPrivateRevision(loaded.revision);
              setLocation({chapterId:bookmarked.chapterId,pageIndex:bookmarked.pageIndex});
              setScreen({kind:'reader',id:item.id});
              recordMangaAction({kind:'chapter-opened',mangaId:item.id,chapterId:bookmarked.chapterId});
            }).catch(error=>{
              if(superseded())return;
              setScreen({kind:'details',id:item.id});
              setNotice(request.signal.aborted?'Opening this chapter took too long. Please try again.':error instanceof Error?error.message:'Unable to open the bookmarked chapter.');
            }).finally(()=>{if(!superseded())setChapterLoading(null);});
          }
        }else if(bookmarked.kind==='not-found'){
          setScreen({kind:'not-found'});
        }else if(bookmarked.kind==='journal'){
          setScreen({kind:'journal'});
        }else if(bookmarked.kind==='master'){
          setScreen({kind:'master',view:bookmarked.view});
        }else{
          setScreen({kind:'catalogue',section:bookmarked.kind});
        }
      }
    }).catch(() => { if (live&&!cloudSignedOut.current) setCloud({status:'unavailable',message:'Unable to reach private library. Please retry the connection.'}); }).finally(()=>{window.clearTimeout(timer);running=false;if(live)setOpeningLibrary(false);});
    };
    connect();
    window.addEventListener('online',connect);
    return () => { live=false; controller?.abort();window.removeEventListener('online',connect); };
  }, []);
  useEffect(()=>{
    const channel=signOutChannel.current=openSignOutChannel(()=>signedOutElsewhere.current());
    return ()=>channel.close();
  },[]);
  useEffect(()=>{
    if(!allowDemo&&!openingLibrary&&cloud.status==='disconnected'&&!cloudSignedOut.current)beginMangaSignIn(true);
  },[allowDemo,openingLibrary,cloud.status]);
  useEffect(()=>{
    if(!allowDemo&&cloud.status!=='connected')return;
    const route=resolveAppRoute(currentBrowserRoute(),catalogue);
    if(route.kind!=='details'&&route.kind!=='reader'&&route.kind!=='master'&&
      !(route.kind==='library'&&window.location.pathname.endsWith('/to-read')))return;
    const canonical=routeHref(route,import.meta.env.BASE_URL,catalogue);
    if(window.location.pathname+window.location.search!==canonical)
      window.history.replaceState(null,'',canonical);
  },[catalogue,demo,allowDemo,cloud.status]);
  useEffect(() => {
    const media = window.matchMedia?.('(max-width: 740px)');
    if (!media) return;
    const update = () => setCompactNav(media.matches);
    update(); media.addEventListener('change', update);
    return () => media.removeEventListener('change', update);
  }, []);
  useEffect(() => {
    const dark = ['charcoal', 'midnight', 'plum', 'night'].includes(preferences.theme);
    const icon = document.querySelector<HTMLLinkElement>('#taiyou-favicon');
    if (icon) icon.href = import.meta.env.BASE_URL + 'branding/favicon-transparent-' + (dark ? 'dark' : 'light') + '.svg';
    const meta = document.querySelector<HTMLMetaElement>('meta[name="theme-color"]');
    if (meta) meta.content = preferences.theme === 'night' ? '#000000' : preferences.theme === 'sage' ? '#dce7d7' : dark ? '#171b25' : preferences.theme === 'ocean' ? '#e3f1fa' : '#ede1cd';
  }, [preferences.theme]);
  useEffect(() => {
    if (!import.meta.env.PROD || !('serviceWorker' in navigator)) return;
    void navigator.serviceWorker.register(import.meta.env.BASE_URL + 'sw.js', {
      scope: import.meta.env.BASE_URL,
      updateViaCache: 'none',
    }).catch(() => setStorageNotice('The offline app shell could not be installed on this browser.'));
  }, []);
  useEffect(() => {
    let cancelled = false;
    void (async () => {
      const ids: string[] = [];
      for (const item of catalogue) for (const chapter of item.chapters) {
        const verified = manifests.get(chapter.id);
        if (verified && (await verifyOfflineChapter(verified)).status === 'complete') ids.push(chapter.id);
      }
      if (!cancelled) setOfflineChapterIds(new Set(ids));
    })();
    return () => { cancelled = true; };
  // Only reload offline metadata when the selected source or inventory changes.
  }, [demo, inventoryRevision]);

  useEffect(() => {
    setRatingDraft(entry ? annotations[entry.id]?.rating??undefined : undefined);
    setTagDraft('');
    setPersonalTagDraft(entry ? annotations[entry.id]?.tags??[] : []);
    setConfirmSaveTags(false);
    setConfirmRemoveTag(null);
  // Changing a rating must not erase unsaved tags; only change drafts when the manga changes.
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [entry?.id]);
  useEffect(() => {
    const onStorageCollections=(event:StorageEvent)=>{
      if(event.key===null||event.key==='taiyou-manga:personal-collections:v1') {
        const result=loadCollections();
        if(result.status==='ok')setCollections(result.value);
        else setStorageNotice('Collection storage is damaged or unavailable; existing data was preserved.');
      }
    };
    window.addEventListener('storage',onStorageCollections);
    return ()=>window.removeEventListener('storage',onStorageCollections);
  }, []);
  useEffect(() => {
    const onStorageAnnotations = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith('taiyou-manga:personal-annotation:v1:')) {
        setAnnotations(loadAnnotations(catalogue).annotations);
      }
    };
    window.addEventListener('storage', onStorageAnnotations);
    return () => window.removeEventListener('storage', onStorageAnnotations);
  }, [catalogue]);
  useEffect(() => {
    const onStorageShelf = (event: StorageEvent) => {
      if (event.key === null || event.key.startsWith('taiyou-manga:personal-shelf:v1:'))
        setPersonalShelves(loadShelves(catalogue).shelves);
    };
    window.addEventListener('storage', onStorageShelf);
    return () => window.removeEventListener('storage', onStorageShelf);
  }, [catalogue]);
  useEffect(() => {
    const onStorage = (event: StorageEvent) => {
      if (event.key === null || !event.key.startsWith('taiyou-manga:progress:v1:')) return;
      const stored = loadAllProgress(catalogue, manifests);
      setProgress(previous => {
        const merged = { ...previous };
        for (const [id, record] of Object.entries(stored.progress)) {
          const newer = laterProgress(merged[id], record);
          if (newer) merged[id] = newer;
        }
        return merged;
      });
      if (stored.invalid) setStorageNotice('Some saved reading records are invalid. Existing records have been preserved.');
    };
    window.addEventListener('storage', onStorage);
    return () => window.removeEventListener('storage', onStorage);
  }, [catalogue, manifests]);

  useEffect(() => {
    const onBackForward = () => {
      syncRouteScrollRestoration(currentBrowserRoute());
      if(!allowDemo&&cloud.status!=='connected')return;
      const filters=readCatalogueQuery();
      setQuery(filters.query);setTag(filters.tag);setCollection(filters.collection);
      setStatus(filters.status);setSort(filters.sort);
      const nextAdvanced=readAdvancedQuery();
      setAdvanced(nextAdvanced);
      setAdvancedOpen(Object.values(nextAdvanced).some(value=>
        value!==null&&value!==''&&value!=='any'));
      applyRoute(currentBrowserRoute());
    };
    window.addEventListener('popstate', onBackForward);
    return () => window.removeEventListener('popstate', onBackForward);
  }, [screen, demo,allowDemo,cloud.status]);
  useEffect(() => {
    if(!allowDemo&&cloud.status!=='connected')return;
    if(screen.kind!=='catalogue'||screen.section!=='library')return;
    const params=new URLSearchParams();
    if(query)params.set('q',query);
    if(tag)params.set('tag',tag);
    if(collection)params.set('collection',collection);
    if(status!=='all')params.set('status',status);
    if(sort!=='title')params.set('sort',sort);
    if(advanced.creator)params.set('creator',advanced.creator);
    if(advanced.minChapters!==null)params.set('minChapters',String(advanced.minChapters));
    if(advanced.maxChapters!==null)params.set('maxChapters',String(advanced.maxChapters));
    if(advanced.minPersonalRating!==null)params.set('minRating',String(advanced.minPersonalRating));
    if(advanced.readingState!=='any')params.set('reading',advanced.readingState);
    if(advanced.offlineState!=='any')params.set('offline',advanced.offlineState);
    const suffix=params.toString();
    const url=routeHref({kind:'library'},import.meta.env.BASE_URL,catalogue)+(suffix?'?'+suffix:'');
    if(window.location.pathname+window.location.search!==url)
      window.history.replaceState(null,'',url);
  }, [screen,query,tag,collection,status,sort,advanced,allowDemo,cloud.status]);
  useEffect(() => {
    const update = () => setOnline(navigator.onLine);
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => { window.removeEventListener('online', update); window.removeEventListener('offline', update); };
  }, []);
  useEffect(() => {
    if (!openingLibrary&&screen.kind === 'reader') readerRef.current?.focus();
  }, [screen.kind,openingLibrary]);
  useEffect(() => {
    const syncFullscreen = () => { if (!document.fullscreenElement) setImmersive(false); };
    document.addEventListener('fullscreenchange', syncFullscreen);
    return () => document.removeEventListener('fullscreenchange', syncFullscreen);
  }, []);
  function updateLocation(next: ReaderLocation) {
    // Selecting a page is not proof it was successfully loaded or read.
    // Progress is committed only after the active image has loaded.
    setLocation(next);
    if (screen.kind === 'reader') {
      const url = routeHref({ kind: 'reader', mangaId: screen.id,
        chapterId: next.chapterId, pageIndex: next.pageIndex }, import.meta.env.BASE_URL,catalogue);
      if (window.location.pathname + window.location.search !== url) window.history.pushState(null, '', url);
    }
    setJumpToken(value => value + 1);
    setNotice('');
  }
  function markPageViewed(item: MangaEntry, viewed: ReaderLocation, verticalOffsetRatio?: number) {
    const viewedManifest = manifests.get(viewed.chapterId);
    const pageId = viewedManifest?.pages[viewed.pageIndex]?.id;
    if (!pageId || viewedManifest?.chapterId !== viewed.chapterId) return;
    const saved = loadProgress(item, manifests);
    const prior = laterProgress(progress[item.id], saved.status === 'ok' ? saved.value : undefined);
    const record: MangaProgress = {
      mangaId: item.id, chapterId: viewed.chapterId, pageIndex: viewed.pageIndex, pageId,
      updatedAt: nextProgressTimestamp(prior), readingMode: 'vertical',
      ...(verticalOffsetRatio !== undefined ? { verticalOffsetRatio } :
        prior?.chapterId === viewed.chapterId && prior?.pageId === pageId
          ? { verticalOffsetRatio: prior.verticalOffsetRatio } : {}),
    };
    const stored = saveProgress(record, item, manifests);
    if (stored.status === 'unavailable')
      setStorageNotice('Browser storage is unavailable or full. Reading progress is only retained in this session.');
    if (stored.status === 'stale') {
      const refreshed = loadProgress(item, manifests);
      if (refreshed.status === 'ok') setProgress(previous => {
        const newer = laterProgress(previous[item.id], refreshed.value);
        return newer ? { ...previous, [item.id]: newer } : previous;
      });
      return;
    }
    if(stored.status==='ok')recordMangaAction({kind:'page-viewed',mangaId:item.id,
      chapterId:viewed.chapterId,page:viewed.pageIndex+1});
    setProgress(previous => {
      const newer = laterProgress(previous[item.id], record);
      return newer ? { ...previous, [item.id]: newer } : previous;
    });
  }
  function updatePreferences(next: ReaderPreferences) {
    const normalised = { ...next, direction: 'vertical' as const };
    setPreferences(normalised);
    if (!savePreferences(normalised))
      setStorageNotice('Reader settings could not be saved. Changes are only active in this session.');
    else setStorageNotice('');
  }
  /** The server refuses pages from a superseded revision, so once the library
   * has moved on, cached manifests are dropped and fetched again. */
  function cachedPrivateManifest(chapterId:string){
    return isCurrentCatalogueRevision(privateRevision)?privateManifests.get(chapterId):undefined;
  }
  async function openChapter(item: MangaEntry, chapterId?: string, resume = false) {
    if (demo) {
      const target = resume ? restoreProgress(item,manifests,progress[item.id]) :
        {chapterId:chapterId ?? orderedChapters(item)[0]?.id ?? '',pageIndex:0};
      if (!target || !manifests.has(target.chapterId)) {
        setNotice('No verified pages are available for this chapter yet.');
        return;
      }
      navigateTo({kind:'reader',mangaId:item.id,chapterId:target.chapterId,pageIndex:target.pageIndex});
      recordMangaAction({kind:'chapter-opened',mangaId:item.id,chapterId:target.chapterId});
      return;
    }
    const selected=chapterId ?? (resume ? savedPlace(item,progress[item.id])?.chapterId : undefined) ?? orderedChapters(item)[0]?.id ?? '';
    if (!item.chapters.some(chapter=>chapter.id===selected)) {
      setNotice('This chapter is not in your private library.');
      return;
    }
    const operation=++chapterOpenRequest.current;
    setChapterLoading(selected);
    setNotice('');
    try{
      const existing=cachedPrivateManifest(selected);
      const loaded=existing && privateRevision ?
        {manifest:existing,revision:privateRevision} :
        await fetchPrivateChapter(item.id,selected);
      if(operation!==chapterOpenRequest.current)return;
      const next=new Map(privateRevision===loaded.revision?privateManifests:new Map());
      next.set(selected,loaded.manifest);
      setPrivateManifests(next);
      setPrivateRevision(loaded.revision);
      const local=loadProgress(item,next);
      if(local.status==='ok')setProgress(previous=>({...previous,[item.id]:local.value}));
      const saved=laterProgress(progress[item.id],local.status==='ok'?local.value:undefined);
      const index=resume && saved?.chapterId===selected ?
        Math.max(0,loaded.manifest.pages.findIndex(page=>page.id===saved.pageId)) : 0;
      setLocation({chapterId:selected,pageIndex:index});
      setJumpToken(value=>value+1);
      setScreen({kind:'reader',id:item.id});
      recordMangaAction({kind:'chapter-opened',mangaId:item.id,chapterId:selected});
      const url=routeHref({kind:'reader',mangaId:item.id,chapterId:selected,pageIndex:index},import.meta.env.BASE_URL,catalogue);
      if(window.location.pathname+window.location.search!==url)window.history.pushState(null,'',url);
    }catch(error){
      if(operation===chapterOpenRequest.current)
        setNotice(error instanceof Error?error.message:'Could not load the private chapter.');
    }finally{
      if(operation===chapterOpenRequest.current)setChapterLoading(null);
    }
  }
  function move(delta: -1 | 1) {
    if (!entry || !location || !manifest) return;
    if(!demo){
      const ordered=orderedChapters(entry);
      const next=ordered[ordered.findIndex(ch=>ch.id===location.chapterId)+delta];
      if(next)void openChapter(entry,next.id);
      else setNotice(delta===1?'You have reached the final chapter.':'You are at the first chapter.');
      return;
    }
    const next=stepChapter(entry,manifests,location,delta);
    if(next)updateLocation(next);
    else setNotice(delta===1?'You have reached the final chapter.':'You are at the first chapter.');
  }
  function exitImmersive() {
    if (document.fullscreenElement) void document.exitFullscreen().catch(() => {});
    setImmersive(false);
  }
  async function toggleImmersive() {
    if (document.fullscreenElement) {
      await document.exitFullscreen();
      return;
    }
    const reader = readerRef.current;
    if (reader?.requestFullscreen) {
      try {
        await reader.requestFullscreen();
        setImmersive(true);
        return;
      } catch { /* CSS focus mode remains available when fullscreen is blocked. */ }
    }
    setImmersive(value => !value);
  }
  function applyRoute(input: AppRoute) {
    const route=resolveAppRoute(input,catalogue);
    if(route.kind==='details'||route.kind==='reader'){
      const canonical=routeHref(route,import.meta.env.BASE_URL,catalogue);
      if(window.location.pathname+window.location.search!==canonical)
        window.history.replaceState(null,'',canonical);
    }
    // Any navigation replaces a chapter that is still opening.
    ++chapterOpenRequest.current;setChapterLoading(null);
    setNotice('');
    if(route.kind==='journal'){
      exitImmersive();setLocation(null);setScreen({kind:'journal'});return;
    }
    if(route.kind==='master'){
      const canonical=routeHref(route,import.meta.env.BASE_URL,catalogue);
      if(window.location.pathname+window.location.search!==canonical)
        window.history.replaceState(null,'',canonical);
      exitImmersive();setLocation(null);setScreen({kind:'master',view:route.view});
      return;
    }
    if (route.kind !== 'details' && route.kind !== 'reader' && route.kind !== 'not-found') {
      exitImmersive();
      setLocation(null);
      setScreen({ kind: 'catalogue', section: route.kind });
      return;
    }
    if (route.kind === 'not-found') {
      exitImmersive();
      setLocation(null);
      setScreen({ kind: 'not-found' });
      return;
    }
    const item = catalogue.find(value => value.id === route.mangaId);
    if (!item) {
      setScreen({ kind: 'not-found' }); setLocation(null); return;
    }
    if (route.kind === 'details') {
      exitImmersive();
      setScreen({ kind: 'details', id: item.id });
      return;
    }
    const verified = demo?manifests.get(route.chapterId):cachedPrivateManifest(route.chapterId);
    if(!demo&&!verified&&item.chapters.some(chapter=>chapter.id===route.chapterId)){
      const operation=++chapterOpenRequest.current;
      setChapterLoading(route.chapterId);
      void fetchPrivateChapter(item.id,route.chapterId).then(loaded=>{
        if(operation!==chapterOpenRequest.current)return;
        if(route.pageIndex>=loaded.manifest.pages.length){
          setScreen({kind:'not-found'});return;
        }
        setPrivateManifests(previous=>new Map(privateRevision===loaded.revision?previous:new Map<string,ChapterManifest>())
          .set(route.chapterId,loaded.manifest));
        setPrivateRevision(loaded.revision);
        setLocation({chapterId:route.chapterId,pageIndex:route.pageIndex});
        setScreen({kind:'reader',id:item.id});
      }).catch(error=>{
        if(operation!==chapterOpenRequest.current)return;
        setScreen({kind:'details',id:item.id});
        setNotice(error instanceof Error?error.message:'Chapter cannot be opened.');
      }).finally(()=>{
        if(operation===chapterOpenRequest.current)setChapterLoading(null);
      });
      return;
    }
    if (!item.chapters.some(chapter => chapter.id === route.chapterId) ||
        !verified || route.pageIndex >= verified.pages.length) {
      exitImmersive(); setScreen({ kind: 'not-found' }); setLocation(null); return;
    }
    setLocation({ chapterId: route.chapterId, pageIndex: route.pageIndex });
    setJumpToken(value => value + 1);
    setScreen({ kind: 'reader', id: item.id });
  }
  function navigateTo(route: Exclude<AppRoute, { kind: 'not-found' }>) {
    const url = routeHref(route, import.meta.env.BASE_URL,catalogue);
    if (window.location.pathname + window.location.search !== url) window.history.pushState(null, '', url);
    syncRouteScrollRestoration(route);
    applyRoute(route);
  }
  function followLink(event: MouseEvent<HTMLAnchorElement>, action: () => void) {
    // Modified clicks, new tabs and the native context menu remain browser-owned.
    if (event.defaultPrevented || event.button !== 0 ||
        event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    action();
  }
  function goCatalogue(section: CatalogueSection = 'library') {
    navigateTo({ kind: section });
  }
  /** Clear private content from this tab, keeping only text the user has not saved. */
  function showSignedOut(message:string){
    setRecoveredDrafts(unsavedDrafts());setNoteDrafts({});
    setCloud({status:'disconnected',message});
    setRemoteEntries([]);
    setPrivateManifests(new Map());setPrivateRevision('');
    if(allowDemo)changeDemo(true);
    else{
      ++chapterOpenRequest.current;setChapterLoading(null);exitImmersive();setDemo(false);setLocation(null);
      clearMangaSignIn();
      const signedOut=new URL(window.location.href);signedOut.searchParams.set('auth','signed-out');
      window.history.replaceState(null,'',signedOut.pathname+signedOut.search);
    }
  }
  signedOutElsewhere.current=()=>{
    if(cloudSignedOut.current)return;
    cloudSignedOut.current=true;
    void clearMangaCoverCache();
    setOpeningLibrary(false);
    showSignedOut('Signed out in another tab.');
  };
  /** Replacing the page would discard unsaved text, so offer sign-in beside it. */
  function sessionLost(result:CloudRead){
    if(unsavedDrafts().length)setNotice(SESSION_EXPIRED+' Your unsaved text is still here.');
    else setCloud(result);
  }
  async function disconnectCloud() {
    try {
      const result=await withCloudAuthLock(()=>fetch('/api/auth/logout',{
        method:'POST',credentials:'same-origin',cache:'no-store',
        headers:{'X-Taiyou-Request':'logout'},
      }));
      if(!result.ok)throw Error('logout failed');
      cloudSignedOut.current=true;
      signOutChannel.current?.announce();
      const logoutStatus=await result.json().catch(()=>null) as {revoked?:boolean}|null;
      const coversCleared=await clearMangaCoverCache();
      showSignedOut('Signed out of your private Hugging Face library.');
      if(!coversCleared)setStorageNotice('Signed out, but this browser could not clear its locally saved cover images. Clear this site\'s storage on a shared device.');
      if(logoutStatus?.revoked===false)setStorageNotice('Signed out locally, but Hugging Face session revocation could not be confirmed. Revoke the Manga application in Hugging Face settings if this device is shared or compromised.');
    } catch {setStorageNotice('Could not sign out. Check your connection and try again.');}
  }
  function changeDemo(value: boolean) {
    if(!allowDemo)return;
    ++chapterOpenRequest.current;setChapterLoading(null);
    exitImmersive();
    setDemo(value); setLocation(null); setNotice(''); goCatalogue('home');
    if(value){setPrivateManifests(new Map());setPrivateRevision('');}

    setPersonalShelves(loadShelves(value ? demoEntries : remoteEntries).shelves);
    setAnnotations(loadAnnotations(value ? demoEntries : remoteEntries).annotations);
    setQuery(''); setTag(''); setCollection(''); setStatus('all');
    setAdvanced(defaultAdvancedCriteria());setAdvancedOpen(false);
  }
  function changeShelf(item: MangaEntry, shelf: ShelfSelection) {
    const outcome = saveShelf(item.id, shelf);
    if (outcome === 'ok') {
      setPersonalShelves(previous => {
        const next = { ...previous };
        if (shelf === null) delete next[item.id]; else next[item.id] = shelf;
        return next;
      });
      notifyShelf(shelf ? 'Saved to ' + labels[shelf === 'trying' ? 'trying' : shelf === 'finished' ? 'finished' : 'to-read'] : 'Removed from personal shelf');
      recordMangaAction({kind:'shelf-changed',mangaId:item.id,detail:shelf??'No personal shelf'});
    } else setStorageNotice(outcome === 'invalid' ?
      'The saved shelf record is invalid and was preserved. Please export your data before recovery.' :
      'Browser storage is unavailable. Your shelf selection was not saved.');
  }
  function commitCollections(next:CollectionState,message:string):boolean {
    const result=saveCollections(next,collections.revision);
    if(result.status==='ok') {
      setCollections(result.value);
      notifyShelf(message);
      if(collection.startsWith('personal:') && !result.value.items.some(item=>
        item.id===collection.slice('personal:'.length)))setCollection('');
      return true;
    }
    if(result.status==='stale') {
      const fresh=loadCollections();
      if(fresh.status==='ok')setCollections(fresh.value);
    }
    setStorageNotice(result.status==='stale' ?
      'Collections changed in another tab. Review the refreshed list and try again.' :
      result.status==='invalid' ?
      'Saved collections are invalid and were preserved for recovery.' :
      'Browser storage is unavailable or full; collection changes were not saved.');
    return false;
  }
  function updateMembership(item:MangaEntry,collectionId:string,add:boolean):void {
    try {
      const next=setCollectionMembership(collections,collectionId,item.id,add);
      if(commitCollections(next,add?'Added manga to collection':'Removed manga from collection'))
        setConfirmMembershipRemoval(null);
    } catch(e) {
      setStorageNotice(e instanceof Error?e.message:'Collection membership could not be changed.');
    }
  }
  function filterPersonalCollection(collectionId:string) {
    setCollection('personal:'+collectionId);
    setTag('');
    goCatalogue('library');
  }
  function changeAnnotation(item: MangaEntry, patch: AnnotationPatch, message: string): boolean {
    const saved = saveAnnotation(item.id, patch);
    if (saved.status === 'ok') {
      setAnnotations(previous => ({...previous, [item.id]:saved.value}));
      notifyShelf(message);
      recordMangaAction({kind:'personal-edit',mangaId:item.id,detail:message});
      return true;
    }
    setStorageNotice(saved.status === 'invalid' ?
      'The personal annotation is invalid or corrupt. Its original data was preserved.' :
      'Browser storage is unavailable or full. The annotation was not saved.');
    return false;
  }
  async function removeVerifiedOffline():Promise<{removed:number;kept:number}>{
    let removed=0,kept=0;
    for(const id of offlineChapterIds){
      const target=demoManifests.get(id);
      if(!target||(await verifyOfflineChapter(target)).status!=='complete'){kept++;continue;}
      try{await removeOfflineChapter(target);removed++;}
      catch{kept++;}
    }
    setInventoryRevision(previous=>previous+1);
    return {removed,kept};
  }
  function resetMangaProgress(item:MangaEntry):boolean{
    const store=browserStorage();
    if(!store){setStorageNotice('Browser storage is unavailable.');return false;}
    try{
      if(loadProgress(item,manifests,store).status==='invalid'){
        if(!setAsideProgress(item.id,store))throw Error('Recovery copy failed');
      }else store.removeItem(progressKey(item.id));
      setProgress(previous=>{const updated={...previous};delete updated[item.id];return updated;});
      notifyShelf('Reading progress reset for '+item.title);
      recordMangaAction({mangaId:item.id,kind:'personal-edit',detail:'Reading progress reset'});
      return true;
    }catch{setStorageNotice('Unable to clear the saved progress on this device.');return false;}
  }
  /** Keep the unusable record under a recovery key, then save this session's place. */
  function replaceUnusableProgress(item:MangaEntry){
    if(!setAsideProgress(item.id)){
      setStorageNotice('The old reading record could not be set aside, so nothing was changed. Check browser storage.');return;
    }
    const current=progress[item.id];
    const kept=!!current&&saveProgress(current,item,manifests).status==='ok';
    // Always a new object: the notice is read from storage, so this must render again.
    setProgress(previous=>{const updated={...previous};if(!kept)delete updated[item.id];return updated;});
    setStorageNotice('The old reading record was set aside as a recovery copy in this browser. Reading progress can be saved again.');
  }
  function toggleChapterComplete(item: MangaEntry, chapterId: string) {
    // Explicit reader choice, not an automatic consequence of opening a page.
    if (!item.chapters.some(chapter => chapter.id === chapterId)) {
      setStorageNotice('This chapter is not part of the selected manga.');
      return;
    }
    const existing = annotations[item.id]?.completedChapterIds ?? [];
    const done = existing.includes(chapterId);
    if(changeAnnotation(item, {completedChapterIds: done ?
      existing.filter(id=>id!==chapterId) : [...existing,chapterId]},
      done ? 'Chapter marked incomplete' : 'Chapter marked completed'))
      recordMangaAction({kind:done?'chapter-reopened':'chapter-completed',
        mangaId:item.id,chapterId});
  }
  /** Match Novel Library: stage changes, then save all personal tags after review. */
  function addTag(item: MangaEntry) {
    try {
      const tags=addPersonalTag(personalTagDraft,tagDraft);
      if(tags.length===personalTagDraft.length||
        item.tags.some(value=>value.toLocaleLowerCase('en')===tagDraft.trim().toLocaleLowerCase('en'))){
        notifyShelf('That tag is already on this manga.');return;
      }
      setPersonalTagDraft(tags);setTagDraft('');
    }catch(error){setStorageNotice(error instanceof Error?error.message:'Invalid personal tag.');}
  }
  /** Detect Controller uploads both on tab return and periodically while
   * browsing the catalogue. Never poll while reading or replace local progress. */
  useEffect(()=>{
    if(demo||cloud.status!=='connected'||screen.kind==='reader')return;
    let active=true;
    let running=false;
    const refresh=()=>{
      if(!active||running||Date.now()-lastAutoCatalogueCheck.current<60_000||
        document.hidden)return;
      lastAutoCatalogueCheck.current=Date.now();running=true;
      void fetchPrivateLibrary().then(result=>{
        if(!active||cloudSignedOut.current)return;
        if(result.status!=='connected'){
          if(!allowDemo&&result.status==='disconnected')sessionLost(result);
          return;
        }
        setRemoteEntries(previous=>{
          const next=[...result.entries];
          return JSON.stringify(previous)===JSON.stringify(next)?previous:next;
        });
      }).catch(()=>{}).finally(()=>{running=false;});
    };
    const interval=window.setInterval(refresh,90_000);
    window.addEventListener('focus',refresh);
    document.addEventListener('visibilitychange',refresh);
    refresh();
    return ()=>{active=false;window.clearInterval(interval);
      window.removeEventListener('focus',refresh);
      document.removeEventListener('visibilitychange',refresh);};
  },[demo,cloud.status,screen.kind]);

  /** A single metadata-only reload shared by Details and Cloud settings. */
  async function refreshPrivateCatalogue(){
    if(refreshingMetadata)return;
    setRefreshingMetadata(true);
    try{
      const result=await fetchPrivateLibrary();
      if(cloudSignedOut.current)return;
      if(result.status!=='connected'){
        if(!allowDemo&&result.status==='disconnected'){sessionLost(result);return;}
        throw new Error(result.message);
      }
      setRemoteEntries([...result.entries]);
      setCloud(result);
      lastAutoCatalogueCheck.current=Date.now();
      setNotice('Publication metadata refreshed. Your saved reading data is unchanged.');
    }catch(error){
      setNotice(error instanceof Error?error.message:'Unable to refresh publication metadata.');
    }finally{setRefreshingMetadata(false);}
  }
  function savePersonalTags(item:MangaEntry){
    // Port Novel BookDetails add-only contract. Concurrent/stale drafts cannot
    // silently remove tags; deletion belongs to dedicated Master Controls.
    const existing=annotations[item.id]?.tags??[];
    const additions=personalTagDraft.filter(tag=>!existing.some(saved=>
      saved.toLocaleLowerCase('en')===tag.toLocaleLowerCase('en')));
    if(changeAnnotation(item,{tags:[...existing,...additions]},'Personal tags saved'))
      setConfirmSaveTags(false);
  }
  /** Author links are real, bookmarkable catalogue links. */
  function browseByAuthor(name:string){
    setQuery('');setStatus('all');setTag('');setCollection('');setSort('title');
    setAdvanced({...defaultAdvancedCriteria(),creator:name});
    setAdvancedOpen(true);
    goCatalogue('library');
  }
  function authorHref(name:string){
    return routeHref({kind:'library'},import.meta.env.BASE_URL,catalogue)+
      '?creator='+encodeURIComponent(name);
  }
  function jumpToFilter(kind: 'tag' | 'collection', value: string) {
    setTag(kind === 'tag' ? value : '');
    setCollection(kind === 'collection' ? value : '');
    goCatalogue('library');
  }
  const tagChanges=entry!==undefined &&
    JSON.stringify(personalTagDraft)!==JSON.stringify(annotations[entry.id]?.tags??[]);
  const progressForEntry = entry ? savedPlace(entry, progress[entry.id]) : null;
  // Storage is the authority here: another tab may have changed or repaired it.
  const unusableProgress = !!entry && loadProgress(entry, manifests).status === 'invalid';

  const noticeContent=<>{notice}{notice.startsWith(SESSION_EXPIRED)&&<> <SignInAgain/></>}</>;

  if(openingLibrary)return <div className={'app-shell theme-'+preferences.theme}>
    <main className="library-bootstrap" role="status" aria-live="polite">
      <span aria-hidden="true" className="library-bootstrap-mark">✦</span>
      <strong>Taiyou's Manga Library</strong>
      <span>{cloud.status==='connected'?'Opening your chapter…':'Opening your library…'}</span>
    </main>
  </div>;

  if(!allowDemo&&cloud.status!=='connected')return <div className={'app-shell theme-'+preferences.theme}>
    <main className="library-bootstrap" aria-labelledby="private-library-title">
      <span aria-hidden="true" className="library-bootstrap-mark">✦</span>
      <strong id="private-library-title">Taiyou's Manga Library</strong>
      <span role="status">{cloud.message}</span>
      {storageNotice&&<span role="status">{storageNotice}</span>}
      <UnsavedDraftCopies drafts={recoveredDrafts} before="closing the page"/>
      {cloud.status==='disconnected'?<SignInAgain className="primary manga-oauth-link" label="Sign in with Hugging Face" keepPage={recoveredDrafts.length>0}/>:<button type="button" className="secondary" onClick={()=>window.location.reload()}>Retry connection</button>}
      <a className="secondary" href="https://taiyous-shared-core.pages.dev/" rel="noreferrer">Back to Taiyou Hub</a>
    </main>
  </div>;

  return <div className={'app-shell theme-' + preferences.theme +
    (immersive && screen.kind === 'reader' ? ' reading-immersive' : '') +
    (screen.kind==='details'?' is-manga-details':'')}>
    <a className="skip" href="#content">Skip to content</a>
    {screen.kind==='details'?<header className="manga-details-topbar" aria-label="Manga details header">
      <a className="manga-details-brand-link" href={routeHref({kind:'home'},import.meta.env.BASE_URL,catalogue)}
        aria-label="Taiyou's Manga Library home"
        onClick={event=>followLink(event,()=>goCatalogue('home'))}>
        <MangaBrandMark theme={preferences.theme} size={32}/>
        <span className="manga-details-brand-wordmark">
          <span className="manga-details-brand-full">Taiyou's Manga Library</span>
          <span className="manga-details-brand-short">Taiyou's Manga Library</span>
        </span>
      </a>
      {screen.kind==='details'&&
          <MangaDetailsQuickNav
            collections={sortedPersonalCollections.map(folder=>({
              id:folder.id,name:folder.name,parentId:folder.parentId,
              path:collectionBreadcrumb(collections,folder.id),count:folder.mangaIds.length,
            }))}
            readingHref={routeHref({kind:'reading'},import.meta.env.BASE_URL,catalogue)}
            allHref={routeHref({kind:'library'},import.meta.env.BASE_URL,catalogue)}
            searchHref={routeHref({kind:'library'},import.meta.env.BASE_URL,catalogue)}
            collectionHref={id=>routeHref({kind:'library'},import.meta.env.BASE_URL,catalogue)+
              '?collection='+encodeURIComponent('personal:'+id)}
            onReading={()=>goCatalogue('reading')} onAll={()=>goCatalogue('library')}
            onSearch={()=>{setAdvancedOpen(true);goCatalogue('library');}}
            onCollection={filterPersonalCollection}/>}
      <div className="manga-details-top-controls">
        <MangaThemeSwatches value={preferences.theme}
          onChange={theme=>updatePreferences({...preferences,theme})}/>
      </div>
    </header>:<header className="site-header">
      <div className="manga-topbar">
        <a className="wordmark" href={routeHref({kind:'home'},import.meta.env.BASE_URL,catalogue)}
          onClick={event=>followLink(event,()=>goCatalogue('home'))} aria-label="Taiyou Manga home">
          <span className="manga-logo-frame"><MangaBrandMark theme={preferences.theme} size={36}/></span>
          <span className="manga-wordmark-text"><strong>TAIYOU'S</strong><small>MANGA LIBRARY</small></span>
        </a>
        <MangaCloudMenu cloud={cloud} online={online} demo={demo} allowDemo={allowDemo} count={remoteEntries.length}
          onSample={()=>changeDemo(true)} onPrivate={()=>changeDemo(false)}
          onLogout={()=>{void disconnectCloud();}}
          onRefresh={()=>{void refreshPrivateCatalogue();}} refreshing={refreshingMetadata}>
          <LocalBackupControl entries={catalogue} manifests={manifests}
            onRestored={()=>{
              setProgress(loadAllProgress(catalogue, manifests).progress);
              setPersonalShelves(loadShelves(catalogue).shelves);
              setAnnotations(loadAnnotations(catalogue).annotations);
              const restoredCollections=loadCollections();
              if(restoredCollections.status==='ok')setCollections(restoredCollections.value);
              const saved=loadPreferences();
              if(saved.status==='ok')setPreferences(saved.value);
            }} />
        </MangaCloudMenu>
        <div className="manga-top-actions">
          <label className="manga-global-search">
            <SearchIcon size={16}/>
            <input type="search" aria-label="Search all manga" placeholder="Search all manga…"
              value={query} onChange={event=>{
                setQuery(event.target.value);
                if(screen.kind!=='catalogue'||screen.section!=='library')goCatalogue('library');
              }}/>
          </label>
          <button type="button" className="manga-advanced-button" aria-label="Advanced search"
            title="Advanced search" aria-expanded={advancedOpen&&selectedSection==='library'}
            onClick={()=>{setAdvancedOpen(value=>!value);goCatalogue('library');}}>
            <SearchIcon size={16}/><span>Advanced search</span>
          </button>
          <MangaThemeSwatches value={preferences.theme}
            onChange={theme=>updatePreferences({...preferences,theme})}/>
        </div>
      </div>
      <nav className="site-nav" aria-label="Main navigation">
        <div className="manga-nav-links">
          {currentNav.map(section=>
            <a key={section} className="site-nav-link"
              aria-label={['reading','trying','offline','finished','to-read'].includes(section)
                ? labels[section]+' ('+counts[section]+')' : labels[section]}
              aria-current={selectedSection===section?'page':undefined}
              href={routeHref({kind:section},import.meta.env.BASE_URL,catalogue)}
              onClick={event=>followLink(event,()=>goCatalogue(section))}>
              <span className="manga-nav-desktop">{labels[section]}</span>
              <span className="manga-nav-mobile">{section==='reading'?'Reading':section==='trying'?'Trying':
                section==='offline'?'Offline':labels[section]}</span>
              {['reading','trying','offline','finished','to-read'].includes(section)&&
                <span className="nav-count">{counts[section]}</span>}
            </a>)}
          {!compactNav&&<span className="manga-journal-nav-item"><a className="site-nav-link" aria-current={screen.kind==='journal'?'page':undefined}
            href={routeHref({kind:'journal'},import.meta.env.BASE_URL,catalogue)}
            onClick={event=>followLink(event,()=>navigateTo({kind:'journal'}))}>Journal</a></span>}
          {compactNav&&<details className="nav-more"><summary>More</summary>
            <div className="nav-more-menu">{moreNav.map(section=>
              <a key={section} className="site-nav-link"
                aria-current={selectedSection===section?'page':undefined}
                href={routeHref({kind:section},import.meta.env.BASE_URL,catalogue)}
                onClick={event=>followLink(event,()=>{
                   goCatalogue(section);
                   event.currentTarget.closest('details')?.removeAttribute('open');
                 })}>{labels[section]}</a>)}
              <a className="site-nav-link" aria-current={screen.kind==='journal'?'page':undefined}
                href={routeHref({kind:'journal'},import.meta.env.BASE_URL,catalogue)}
                onClick={event=>followLink(event,()=>{
                  navigateTo({kind:'journal'});event.currentTarget.closest('details')?.removeAttribute('open');
                })}>Journal</a>
            </div>
          </details>}
        </div>
        <div className="manga-nav-tools">
          <details className="header-menu"><summary><HashIcon size={15}/> Tags <ChevronDownIcon size={13}/></summary>
            <div className="header-menu-content">
              <button type="button" onClick={event=>{setTag('');goCatalogue('library');event.currentTarget.closest('details')?.removeAttribute('open');}}>All tags</button>
              {allTags.map(value=><button type="button" key={value}
                onClick={event=>{jumpToFilter('tag',value);event.currentTarget.closest('details')?.removeAttribute('open');}}>{value}</button>)}
            </div>
          </details>
          <details className="header-menu"><summary><LibraryIcon size={15}/> Collections <ChevronDownIcon size={13}/></summary>
            <div className="header-menu-content">
              <button type="button" onClick={event=>{setCollection('');goCatalogue('library');event.currentTarget.closest('details')?.removeAttribute('open');}}>All collections</button>
              {sortedPersonalCollections.map(folder=><button type="button" key={folder.id}
                onClick={event=>{filterPersonalCollection(folder.id);event.currentTarget.closest('details')?.removeAttribute('open');}}>
                {collectionBreadcrumb(collections,folder.id)}</button>)}
              {allCollections.map(name=><button type="button" key={'source:'+name}
                onClick={event=>{jumpToFilter('collection',name);event.currentTarget.closest('details')?.removeAttribute('open');}}>{name} (source)</button>)}
            </div>
          </details>
          <MangaOwnerTools connected={cloud.status==='connected'}
            href={routeHref({kind:'master'},import.meta.env.BASE_URL,catalogue)}
            active={screen.kind==='master'}
            onOpen={event=>followLink(event,()=>navigateTo({kind:'master'}))}/>
        </div>
      </nav>
    </header>}
    <main id="content" className="main-area">
      {entry && unusableProgress && <div className="storage-notice" role="status">
        <p>The saved reading place for {entry.title} no longer matches this library or is damaged, so new progress is not being saved.
          You can keep the old record as a recovery copy in this browser and carry on.</p>
        <button className="secondary" type="button"
          onClick={()=>replaceUnusableProgress(entry)}>Set aside and continue</button>
      </div>}
      {screen.kind==='journal'&&<LazyRouteBoundary key="journal" label="Reading Journal"><Suspense fallback={<p role="status">Loading Journal…</p>}>
        <MangaJournal archiveEntries={cloud.status==='connected'?remoteEntries:undefined}
          localAnnotations={annotations}
          hrefFor={id=>routeHref({kind:'details',mangaId:id},import.meta.env.BASE_URL,remoteEntries)}/>
      </Suspense></LazyRouteBoundary>}
      {screen.kind==='master'&&<LazyRouteBoundary key="master" label="Master Controls"><Suspense fallback={<p role="status">Loading Master Controls…</p>}><MangaMasterControls
        connected={cloud.status==='connected'} checking={cloud.status==='checking'}
        owner={cloud.status==='connected'?cloud.owner:undefined}
        revision={cloud.status==='connected'?cloud.revision:undefined}
        refreshing={refreshingMetadata} entries={remoteEntries}
        analytics={analytics} view={screen.view==='analytics'?'analytics':'overview'}
        overviewHref={routeHref({kind:'master'},import.meta.env.BASE_URL,catalogue)}
        analyticsHref={routeHref({kind:'master',view:'analytics'},import.meta.env.BASE_URL,catalogue)}
        onView={(event,view)=>followLink(event,()=>navigateTo(view==='analytics'
          ?{kind:'master',view:'analytics'}:{kind:'master'}))}
        onReading={()=>goCatalogue('reading')}
        analyticsDetailHref={id=>routeHref({kind:'details',mangaId:id},import.meta.env.BASE_URL,catalogue)}
        onOpenAnalyticsDetails={(event,id)=>followLink(event,()=>navigateTo({kind:'details',mangaId:id}))}
        progress={progress} annotations={annotations} offlineChapterIds={offlineChapterIds}
        personalShelves={personalShelves}
        onSaveAnnotation={(item,patch,message)=>changeAnnotation(item,patch,message)}
        onSetShelf={changeShelf}
        onResetProgress={resetMangaProgress}
        onRemoveOffline={removeVerifiedOffline}
        collections={collections} onCommitCollections={commitCollections}
        onFilterCollection={filterPersonalCollection}
        onRefresh={refreshPrivateCatalogue}
        backHref={routeHref({kind:'library'},import.meta.env.BASE_URL,catalogue)}
        onBack={event=>followLink(event,()=>goCatalogue('library'))}
        hrefFor={item=>routeHref({kind:'details',mangaId:item.id},import.meta.env.BASE_URL,remoteEntries)}
        onOpenDetails={(event,item)=>followLink(event,()=>navigateTo({kind:'details',mangaId:item.id}))}
      /></Suspense></LazyRouteBoundary>}
      {screen.kind === 'catalogue' && <>
        {screen.section==='home' && (catalogue.length>0 ? <MangaEditorialHome
          key={demo?'home-demo':'home-private'}
          books={homeBooks} allBooks={homeBooks} collections={homeCollections}
          onBrowseAll={()=>goCatalogue('library')}
          onBrowseShelf={section=>goCatalogue(section)}
          onBrowseTag={value=>jumpToFilter('tag',value)}
          onBrowseCollection={filterPersonalCollection}
          onOpen={book=>navigateTo({kind:'details',mangaId:book.id})}
          onRead={book=>{
            const item=catalogue.find(entry=>entry.id===book.id);
            if(!item)return;
            if(!item.chapters.length){navigateTo({kind:'details',mangaId:item.id});return;}
            void openChapter(item,undefined,!!progress[item.id]);
          }}
          hrefFor={book=>routeHref({kind:'details',mangaId:book.id},
            import.meta.env.BASE_URL,catalogue)}
          readHrefFor={book=>{
            const item=catalogue.find(entry=>entry.id===book.id);
            const first=item?orderedChapters(item)[0]:undefined;
            const saved=progress[book.id];
            return first?routeHref({kind:'reader',mangaId:book.id,
              chapterId:saved&&item?.chapters.some(ch=>ch.id===saved.chapterId)
                ?saved.chapterId:first.id,
              pageIndex:saved&&item?.chapters.some(ch=>ch.id===saved.chapterId)
                ?saved.pageIndex:0},import.meta.env.BASE_URL,catalogue)
              :routeHref({kind:'details',mangaId:book.id},import.meta.env.BASE_URL,catalogue);
          }}
          cover={(book,featured,onArtworkStateChange)=>{
            const item=catalogue.find(entry=>entry.id===book.id);
            return item?<MangaHomeCover entry={item} featured={featured}
              onArtworkStateChange={onArtworkStateChange}/>:null;
          }}/>
          :<section className="empty-state manga-home-empty" aria-label="Your library front page">
            <h1>Your manga library awaits</h1>
            <p>{cloud.status==='connected'
              ?'Your private collection is connected and ready for its first manga.'
              :'Sign in with Hugging Face to view your private manga collection.'}</p>
            <button className="secondary" type="button" onClick={()=>goCatalogue('library')}>Browse All Manga</button>
          </section>)}
        {screen.section === 'home' ? null : screen.section === 'offline' ? <section className="offline-shelf" aria-label="Offline manga chapters">
          <p className="eyebrow">READY WHEN DISCONNECTED</p>
          <h1>Offline chapters</h1>
          <p>Only chapters you explicitly saved appear here. Removing a copy never clears reading progress.</p>
          <p aria-live="polite">{offlineChapterIds.size} verified {offlineChapterIds.size === 1 ? 'chapter' : 'chapters'} available on this device.</p>
          {offlineSeries.length ?
            <div className="offline-list">{offlineSeries.flatMap(item => item.chapters.filter(ch => offlineChapterIds.has(ch.id))
              .map(chapter => <a className="offline-series-link" key={chapter.id}
                href={routeHref({kind:'reader',mangaId:item.id,chapterId:chapter.id,pageIndex:0},import.meta.env.BASE_URL,catalogue)}
                onClick={event=>followLink(event,()=>openChapter(item,chapter.id))}>
                <strong>{item.title}</strong><span>{chapter.label}</span><span>Read chapter ↗</span>
              </a>))}</div> :
            <div className="empty-state"><h2>No downloaded chapters yet</h2>
              <p>{demo?'Open a sample series and choose Download chapter. No entire series is downloaded automatically.'
                :'Chapters in your private library can only be read online for now, so there is nothing to download yet.'}</p>
              <a className="secondary" href={routeHref({kind:'library'},import.meta.env.BASE_URL,catalogue)}
                onClick={event=>followLink(event,()=>goCatalogue('library'))}>Browse the library</a>
            </div>}
        </section> : <>
        <section className="shelf" aria-label="Manga catalogue">
          <div className="shelf-heading"><div><p className="eyebrow">DISCOVER / THE SHELF</p>
              <h2>{labels[screen.section]}</h2>
            </div><p>{displayed.length} {displayed.length === 1 ? 'series' : 'series'} shown</p></div>
          {<div className="toolbar">
            <label className="search-label">Search manga
              <input id="catalogue-search" type="search" autoComplete="off" value={query} onChange={e=>setQuery(e.target.value)} placeholder="Search titles or aliases…" /></label>
            <label>Publication
              <select value={status} onChange={e=>setStatus(e.target.value as PublicationStatus | 'all')}>
                <option value="all">All statuses</option><option value="ongoing">Ongoing</option><option value="completed">Completed</option>
                <option value="hiatus">Hiatus</option><option value="dropped">Dropped</option><option value="unknown">Unknown</option>
              </select></label>
            <label>Genre
              <select value={tag} onChange={e=>setTag(e.target.value)}><option value="">All tags</option>
                {allTags.map(value=><option key={value} value={value}>{value}</option>)}</select></label>
            <label>Collection
              <select value={collection} onChange={e=>setCollection(e.target.value)}>
                <option value="">All collections</option>
                <optgroup label="My collections">
                  {sortedPersonalCollections.map(item=><option key={item.id} value={'personal:'+item.id}>
                    {collectionBreadcrumb(collections,item.id)}</option>)}
                </optgroup>
                <optgroup label="Imported collection labels">
                  {allCollections.map(value=><option key={value} value={value}>{value}</option>)}
                </optgroup>
              </select></label>
            <label>Sort
              <select value={sort} onChange={e=>setSort(e.target.value as SortMode)}>
                <option value="title">Title A to Z</option><option value="rating">Rating</option><option value="chapters">Chapter count</option>
              </select></label>
          </div>}
          {screen.section==='library' && <>
            {advancedOpen && <section className="advanced-search" aria-label="Advanced manga search">
              <div className="shelf-heading"><h3>Advanced Search</h3>
                <button className="secondary" type="button" onClick={()=>setAdvancedOpen(false)}>Close</button></div>
              <div className="advanced-fields">
                <label>Creator
                  <input type="search" value={advanced.creator} maxLength={100} placeholder="Search creator"
                    onChange={event=>setAdvanced(previous=>({...previous,creator:event.target.value}))}/>
                </label>
                <label>Minimum chapters
                  <input type="number" min={0} max={10000} value={advanced.minChapters??''}
                    onChange={event=>setAdvanced(previous=>({...previous,minChapters:event.target.value===''?
                      null:Number(event.target.value)}))}/>
                </label>
                <label>Maximum chapters
                  <input type="number" min={0} max={10000} value={advanced.maxChapters??''}
                    onChange={event=>setAdvanced(previous=>({...previous,maxChapters:event.target.value===''?
                      null:Number(event.target.value)}))}/>
                </label>
                <label>Minimum personal rating
                  <select value={advanced.minPersonalRating??''}
                    onChange={event=>setAdvanced(previous=>({...previous,minPersonalRating:event.target.value===''?
                      null:Number(event.target.value)}))}>
                    <option value="">Any personal rating</option>
                    {Array.from({length:10},(_,i)=>i+1).map(value=><option key={value} value={value}>{value} / 10 or higher</option>)}
                  </select>
                </label>
                <label>My reading state
                  <select value={advanced.readingState}
                    onChange={event=>setAdvanced(previous=>({...previous,readingState:event.target.value as AdvancedCriteria['readingState']}))}>
                    <option value="any">Any reading state</option>
                    <option value="reading">Currently Reading</option><option value="trying">Trying Out</option>
                    <option value="finished">Finished</option><option value="to-read">To Be Read</option>
                    <option value="unstarted">No saved progress</option>
                  </select>
                </label>
                <label>Offline availability
                  <select value={advanced.offlineState}
                    onChange={event=>setAdvanced(previous=>({...previous,offlineState:event.target.value as AdvancedCriteria['offlineState']}))}>
                    <option value="any">Any availability</option><option value="downloaded">Has offline chapters</option>
                    <option value="not-downloaded">No offline chapters</option>
                  </select>
                </label>
              </div>
              {advanced.minChapters!==null&&advanced.maxChapters!==null&&
                advanced.minChapters>advanced.maxChapters &&
                <p role="alert" className="advanced-warning">Minimum chapters must not exceed maximum chapters.</p>}
              <div className="advanced-actions">
                <p>{displayed.length} series match your current filters</p>
                <button className="secondary" type="button"
                  onClick={()=>setAdvanced(defaultAdvancedCriteria())}>Reset advanced filters</button>
              </div>
            </section>}
            
          </>}
          {displayed.length ? <div className="book-grid">{displayed.map((item, index) =>
            <article className="book-card" key={item.id}
              onClick={event=>{if(!(event.target as HTMLElement).closest('a,button'))
                navigateTo({kind:'details',mangaId:item.id});}}>
              <a className="book-card-cover-link" href={routeHref({kind:'details',mangaId:item.id},import.meta.env.BASE_URL,catalogue)}
                aria-label={'View '+item.title}
                onClick={event=>followLink(event,()=>navigateTo({kind:'details',mangaId:item.id}))}>
              <span className={'book-cover cover-'+(demoEntries.findIndex(d=>d.id===item.id)%3+1)}>
                {!demo && <MangaCoverArtwork key={item.cover?.sha256??'none'} entry={item}/>}
                {item.publicationStatus !== 'unknown' &&
                  <span className={'status-ribbon status-'+item.publicationStatus}
                    aria-label={'Publication: '+ribbonCaption[item.publicationStatus]}>
                    {ribbonCaption[item.publicationStatus]}</span>}
                <span className="cover-number">TAIYOU / {String(index+1).padStart(2,'0')}</span>
                <span className="cover-illustration" aria-hidden="true"><i /><b /></span>
                <span className="cover-title">{item.title}</span>
                <span className="cover-creator">{roleNames(item,'author')[0] || item.creators[0] || 'CREATOR UNKNOWN'}</span>
                <span className="cover-foot">{demo?'READER DEMONSTRATION':'YOUR PRIVATE ARCHIVE'}</span>
              </span></a>
              <span className="book-details"><a className="book-title-link"
                  href={routeHref({kind:'details',mangaId:item.id},import.meta.env.BASE_URL,catalogue)}
                  onClick={event=>followLink(event,()=>navigateTo({kind:'details',mangaId:item.id}))}>
                  <strong>{item.title}</strong></a>
                {annotations[item.id]?.favourite && <span className="book-favourite">★ Favourite</span>}
                <span className="book-author">{authorNames(item).length
                  ? authorNames(item).map((name,authorIndex)=><span key={name}>
                    {authorIndex>0?', ':''}<a className="manga-author-link" href={authorHref(name)}
                    aria-label={'Show manga by '+name}
                    onClick={event=>followLink(event,()=>browseByAuthor(name))}>{name}</a></span>)
                  : creditLine(item)}</span>
                <span className="book-tags" aria-label="Genres">{item.tags.slice(0,3).map(value=>
                  <span key={value} className="book-tag">{value}</span>)}
                  {item.tags.length>3&&<span className="book-tag book-tag-extra">+{item.tags.length-3}</span>}
                </span>
                <span className="book-chapter-count">{item.chapters.length} chapters</span>
                {savedPlace(item,progress[item.id]) &&
                  <span className="book-progress">In progress · Chapter {orderedChapters(item)
                    .findIndex(chapter=>chapter.id===progress[item.id]!.chapterId) + 1} of {item.chapters.length}</span>}
                {collections.items.some(folder=>folder.mangaIds.includes(item.id)) &&
                  <span className="book-collection">In {collections.items.filter(folder=>
                    folder.mangaIds.includes(item.id)).length} personal collection(s)</span>}
                {(annotations[item.id]?.rating||item.rating) && <span className="book-micro">
                  {annotations[item.id]?.rating
                    ? '★ '+annotations[item.id]!.rating+'/10 · Mine'
                    : '★ '+item.rating+'/10 · Source'}
                </span>}
              </span>
            </article>)}</div> :
            <div className="empty-state"><span className="empty-icon" aria-hidden="true">◇</span>
              <h3>{demo ? (screen.section === 'library' ?
                'Nothing matches these filters' : 'No manga in ' + labels[screen.section] + ' yet') : cloud.status!=='connected' ? 'Your collection is not connected yet' :
                !catalogue.length ? 'Your private library is empty' : filtersActive ? 'Nothing matches these filters' : 'No manga in ' + labels[screen.section] + ' yet'}</h3>
              <p>{demo ? 'Change a personal shelf on a manga details page, or try different filters.' :
                cloud.status==='connected'
                  ? !catalogue.length ? 'Your private dataset is connected, but no manga are listed yet.'
                    : filtersActive ? 'Clear the filters, or try a different search.' : 'Manga appear here as you read them or add them to this shelf.'
                  : 'Sign in with Hugging Face to connect your private manga library.'}</p>
              {(demo||(catalogue.length>0&&filtersActive)) && <button className="secondary" type="button" onClick={()=>{setQuery('');setTag('');setStatus('all');setCollection('');setAdvanced(defaultAdvancedCriteria());}}>Clear filters</button>}
            </div>}
        </section></>}
      </>}
      {screen.kind === 'details' && entry && <>
      <div className="manga-detail-page">
        <section className="series-detail manga-details-hero novel-photographic-hero">
          {!demo&&<MangaHeroBackdrop key={entry.id} mangaId={entry.id}/>}
          {collections.items.some(folder=>folder.mangaIds.includes(entry.id))&&
            <nav className="details-hero-memberships" aria-label="Collections containing this manga">
              <span>IN COLLECTIONS</span>
              {sortedPersonalCollections.filter(folder=>folder.mangaIds.includes(entry.id)).map(folder=>
                <button key={folder.id} className="details-hero-membership" type="button"
                  onClick={()=>filterPersonalCollection(folder.id)}>
                  {collectionBreadcrumb(collections,folder.id)}
                </button>)}
            </nav>}
          <div className={'detail-cover cover-'+(demoEntries.findIndex(d=>d.id===entry.id)%3+1)} aria-hidden="true">
            {!demo && <MangaCoverArtwork key={entry.cover?.sha256??'none'} entry={entry} priority/>}
            <span className="cover-illustration"><i /><b /></span><span className="cover-title">{entry.title}</span>
          </div>
          <div className="detail-content">
            <div className="manga-hero-title-panel">
              <p className="eyebrow">MANGA DETAILS</p>
              <h1>{entry.title}</h1>
              <p className="detail-sub">by {creditLine(entry)}</p>
            </div>
            <div className="stat-strip details-meta-row">
              <span className="manga-chapter-stat"><BookOpenIcon size={15}/> {entry.chapters.length.toLocaleString()} chapters</span>
              {entry.publicationStatus!=='unknown'&&
                <span className={'manga-publication-pill status-'+entry.publicationStatus}>
                  {publicationCaption[entry.publicationStatus]}
                </span>}
            </div>
            <div className="tag-row details-hero-tags">
              {entry.tags.map(value=><button type="button" className="tag" key={value}
                onClick={()=>jumpToFilter('tag',value)} title={'Filter All Manga by '+value}>{value}</button>)}
            </div>
            <form className="hero-rating manga-hero-rating" aria-label="Personal manga rating"
              onSubmit={event=>{
                event.preventDefault();
                if(changeAnnotation(entry,{rating:ratingDraft??null},
                  ratingDraft===undefined?'Personal rating cleared':'Rating saved'))
                  notifyShelf(ratingDraft===undefined?'Personal rating cleared':
                    'Rating saved: '+ratingSummary(ratingDraft));
              }}>
              <fieldset className="hero-rating-fieldset">
                <legend><span className={'rating-star '+ratingToneClass(ratingDraft)} aria-hidden="true">★</span>
                  My rating {annotations[entry.id]?.rating!==undefined &&
                    <span className="hero-rating-saved">· {ratingSummary(annotations[entry.id]?.rating??undefined)}</span>}
                </legend>
                <div className="hero-rating-choices" role="group" aria-label="Select personal rating">
                  {Array.from({length:10},(_,index)=>index+1).map(value=>
                    <button key={value} className={'hero-rating-choice'+(ratingDraft===value?' selected':'')}
                      type="button" aria-pressed={ratingDraft===value}
                      aria-label={'Rate '+value+' out of 10: '+ratingLabel(value)}
                      title={ratingLabel(value)} onClick={()=>setRatingDraft(value)}>{value}</button>)}
                  <button type="button" className="hero-rating-clear"
                    disabled={ratingDraft===undefined} onClick={()=>setRatingDraft(undefined)}>Clear</button>
                  <button type="submit" className="hero-rating-save"
                    disabled={ratingDraft===(annotations[entry.id]?.rating)}>Save rating</button>
                </div>
              </fieldset>
            </form>
            <div className="detail-actions">
              {demo ? <>
              <a className="primary" href={routeHref({kind:'reader',mangaId:entry.id,
                chapterId:progressForEntry?.chapterId ?? chapters[0]?.id ?? 'unavailable',
                pageIndex:progressForEntry?.pageIndex ?? 0},import.meta.env.BASE_URL,catalogue)}
                onClick={event=>followLink(event,()=>openChapter(entry,undefined,!!progressForEntry))}>
                {progressForEntry ? 'Continue reading' : 'Read from beginning'} <span aria-hidden="true">↗</span></a>
              {progressForEntry && <a className="secondary"
                href={routeHref({kind:'reader',mangaId:entry.id,chapterId:chapters[0]?.id ?? 'unavailable',pageIndex:0},import.meta.env.BASE_URL,catalogue)}
                onClick={event=>followLink(event,()=>openChapter(entry,chapters[0]?.id))}>Start from chapter one</a>}
              </> : <>
                <button type="button" className="primary" disabled={chapterLoading!==null||!chapters.length}
                  onClick={()=>{void openChapter(entry,undefined,!!progressForEntry);}}>
                  {chapterLoading?'Loading chapter…':progressForEntry?'Continue reading':'Read from beginning'} <span aria-hidden="true">↗</span>
                </button>
                
              </>}
              <button type="button" className="secondary" aria-pressed={!!annotations[entry.id]?.favourite}
                onClick={()=>changeAnnotation(entry,{favourite:!annotations[entry.id]?.favourite},
                  annotations[entry.id]?.favourite?'Removed from favourites':'Added to favourites')}>
                {annotations[entry.id]?.favourite?'★ Remove from favourites':'☆ Add to favourites'}
              </button><button className="secondary manga-trying-button" type="button"
              aria-pressed={personalShelves[entry.id]==='trying'}
              onClick={()=>changeShelf(entry,personalShelves[entry.id]==='trying'?null:'trying')}>
              {personalShelves[entry.id]==='trying'?'✓ Trying Out':'Add to Trying Out'}</button>
            <button className="secondary manga-collection-jump" type="button"
              onClick={()=>setCollectionPickerOpen(true)}>+ Add to collection</button></div>
            
          </div>
        </section>
        
        <div className="manga-details-columns">
          <aside className="manga-details-sidebar" aria-label="Your reading journey">
            <section className="manga-detail-card manga-journey-card">
              <div className="details-section-header manga-section-header">
                <div><p className="manga-card-overline">YOUR JOURNEY</p><h2>Reading progress</h2></div>
                <BookmarkIcon size={20} className="details-section-icon"/>
              </div>
              <strong className="manga-progress-percent">{progressForEntry
                ? Math.round(100*(Math.max(0,chapters.findIndex(ch=>ch.id===progressForEntry.chapterId))+1)
                  /Math.max(1,chapters.length)) : 0}<small>%</small></strong>
              <progress aria-label="Manga reading progress" max={Math.max(1,chapters.length)}
                value={progressForEntry
                  ? Math.max(0,chapters.findIndex(ch=>ch.id===progressForEntry.chapterId))+1 : 0}/>
              <p>{progressForEntry?'Reading':'Not yet started'}</p>
              <div className="manga-progress-last"><span>Last-read chapter</span>
                <strong>{progressForEntry
                  ? (chapters.findIndex(ch=>ch.id===progressForEntry.chapterId)+1)+' / '+chapters.length
                  : 'Not started'}</strong></div>
              <button type="button" className="primary manga-journey-resume"
                disabled={!chapters.length||chapterLoading!==null}
                onClick={()=>{void openChapter(entry,undefined,!!progressForEntry);}}>
                {progressForEntry?'Resume at saved position':'Start reading'} →
              </button>
              {personalShelves[entry.id]==='finished'
                ? <button type="button" className="secondary manga-mark-finished"
                    onClick={()=>changeShelf(entry,null)}>✓ Completed · Undo</button>
                : <button type="button" className="secondary manga-mark-finished"
                    onClick={()=>changeShelf(entry,'finished')}>✓ Mark as completed</button>}
            </section>
            <section className="manga-detail-card manga-info-card">
              <div className="details-section-header manga-section-header">
                <div><p className="manga-card-overline">MANGA INFORMATION</p><h2>Details</h2></div>
                <InfoIcon size={20} className="details-section-icon"/>
              </div>
              <dl>
                {roleNames(entry,'author').length>0 &&
                  <div><dt>Author{roleNames(entry,'author').length>1?'s':''}</dt><dd>
                    {roleNames(entry,'author').map((name,i)=><span key={name}>
                      {i>0?', ':''}<a className="manga-author-link" href={authorHref(name)}
                        onClick={event=>followLink(event,()=>browseByAuthor(name))}>{name}</a>
                    </span>)}
                  </dd></div>}
                {roleNames(entry,'artist').length>0 &&
                  <div><dt>Artist{roleNames(entry,'artist').length>1?'s':''}</dt><dd>{roleNames(entry,'artist').join(', ')}</dd></div>}
                {!entry.creatorRoles?.length &&
                  <div><dt>Creators</dt><dd>{entry.creators.length
                    ? entry.creators.map((name,i)=><span key={name}>
                      {i>0?', ':''}<a className="manga-author-link" href={authorHref(name)}
                        onClick={event=>followLink(event,()=>browseByAuthor(name))}>{name}</a>
                    </span>) : 'Not supplied'}</dd></div>}
                {entry.aliases.length>0&&<div><dt>Also known as</dt><dd className="manga-alias-value">
                  {entry.aliases.length===1?entry.aliases[0]:
                    <details className="manga-alias-list">
                      <summary>{entry.aliases[0]} <span>+{entry.aliases.length-1} more</span></summary>
                      <ul>{entry.aliases.slice(1).map(alias=><li key={alias}>{alias}</li>)}</ul>
                    </details>}</dd></div>}
                <div><dt>Chapters</dt><dd>{chapters.length}</dd></div>
                <div><dt>Publication</dt><dd>{publicationCaption[entry.publicationStatus]}</dd></div>
                
              </dl>
              
            
            </section>
            <section className="manga-detail-card manga-tags-card" aria-label="Publication genres and tags">
              <div className="details-section-header manga-section-header">
                <div><p className="manga-card-overline">ORGANISE YOUR READING</p><h2>Tags &amp; genres</h2></div>
                <TagIcon size={20} className="details-section-icon"/>
              </div>
              <p>Browse all tags together and add personal tags here. To remove personal tags, use Manage this manga below. Imported genres are protected.</p>
              <div className="tag-row details-tag-row" aria-label="All manga tags">
                {entry.tags.map(value=><button key={'source:'+value} type="button" className="tag imported-tag"
                  title="Imported publication genre" onClick={()=>jumpToFilter('tag',value)}>{value}</button>)}
                {personalTagDraft.filter(value=>!entry.tags.some(imported=>
                  imported.toLocaleLowerCase('en')===value.toLocaleLowerCase('en')))
                  .map(value=><button key={'personal:'+value} className="tag" type="button"
                    onClick={()=>jumpToFilter('tag',value)}>{value}</button>)}
                {!entry.tags.length&&!personalTagDraft.length&&<span className="manga-metadata-missing">No tags yet.</span>}
              </div>
              <form className="tag-entry details-tag-form" onSubmit={event=>{event.preventDefault();addTag(entry);}}>
                <label htmlFor="new-manga-tag" className="visually-hidden">Tag name</label>
                <input id="new-manga-tag" type="text" value={tagDraft} maxLength={48}
                  autoComplete="off" onChange={event=>setTagDraft(event.target.value)}
                  placeholder="New tag…" />
                <button type="submit" className="primary" disabled={!tagDraft.trim()}>+ Add tag</button>
              </form>
              {tagChanges&&<div className="tag-draft-actions">
                <span>Unsaved tag changes</span>
                  <button className="secondary" type="button"
                    onClick={()=>{setPersonalTagDraft(annotations[entry.id]?.tags??[]);setTagDraft('');}}>Discard changes</button>
                  <button className="primary" type="button"
                    onClick={()=>setConfirmSaveTags(true)}>Review &amp; save tags</button>
              </div>}
            </section>
            <section className="personal-annotations manga-detail-card" aria-label="Personal manga annotations">
              <div className="details-section-header manga-section-header">
                <div><p className="manga-card-overline">YOUR PERSONAL IMPRESSIONS</p><h2>Comments &amp; reading notes</h2></div>
                <StarIcon size={20} className="details-section-icon"/>
              </div>
              <p>Private notes for this manga (on this device).</p>
              <form className="personal-notes-editor personal-review-form" onSubmit={event=>{
                event.preventDefault();
                if(changeAnnotation(entry,{notes:noteDraft},'Comments saved'))setNoteDraft(entry.id,null);
              }}>
                <label htmlFor="manga-personal-review">My comments / reading notes</label>
                <textarea id="manga-personal-review" value={noteDraft} maxLength={5000} rows={5}
                  onChange={event=>setNoteDraft(entry.id,event.target.value)}
                  placeholder="Memorable scenes, characters or your thoughts..." />
                <div className="notes-actions personal-review-actions">
                  <button className="primary" type="submit"
                    disabled={noteDraft===savedNotes}>Save comments</button>
                  {noteDraft!==savedNotes&&<button className="secondary" type="button"
                    onClick={()=>setNoteDraft(entry.id,null)}>Discard edits</button>}
                </div>
              </form>
            </section>
            <section className="manga-detail-card manga-management-card">
              <div className="details-section-header manga-section-header">
                <div><p className="manga-card-overline">MANGA STORAGE</p><h2>Manage this manga</h2></div>
                <LockKeyholeIcon size={19} className="details-section-icon"/>
              </div>
              <p>Your private original cover and chapter pages stay in protected storage.
                Use Master Controls for authorised metadata changes and storage management.</p>
              <a className="secondary manga-open-master" href={routeHref({kind:'master'},import.meta.env.BASE_URL,catalogue)}
                onClick={event=>followLink(event,()=>navigateTo({kind:'master'}))}>
                Open Master Controls →
              </a>
              <p className="manga-storage-note">Offline chapter saving is currently limited to the demonstration reader.</p>
              <details className="manga-reading-shelf-management">
                <summary>Reading shelf options</summary>
                <p>Personal reading shelves do not change the manga's publication status.</p>
                <div className="manga-reading-shelf-buttons">
                  <button className="secondary" type="button"
                    onClick={()=>changeShelf(entry,personalShelves[entry.id]==='to-read'?null:'to-read')}>
                    {personalShelves[entry.id]==='to-read'?'Remove from To Be Read':'Move to To Be Read'}
                  </button>
                  {personalShelves[entry.id]==='finished'&&
                    <button className="secondary" type="button"
                      onClick={()=>changeShelf(entry,null)}>Remove from Finished</button>}
                </div>
              </details>
              {(annotations[entry.id]?.tags??[]).length>0&&
                <details className="manga-personal-tag-management">
                  <summary>Manage personal tags</summary>
                  <p>Removing a tag does not alter the imported genres or the manga itself.</p>
                  <div className="manga-tag-management-actions">
                    {(annotations[entry.id]?.tags??[]).map(tag=>
                      <button type="button" className="secondary" key={tag}
                        onClick={()=>setConfirmRemoveTag(tag)}
                        aria-label={'Remove personal tag '+tag}>Remove {tag}</button>)}
                  </div>
                </details>}
            </section>
          </aside>
          <section className="manga-detail-card manga-mobile-rating" aria-label="Personal manga rating on mobile">
            <div className="manga-mobile-rating-title"><span aria-hidden="true">★</span>
              <strong>My rating</strong>
              {ratingSummary(ratingDraft)&&<span aria-live="polite">{ratingSummary(ratingDraft)}</span>}
            </div>
            <form className="manga-mobile-rating-controls" onSubmit={event=>{
              event.preventDefault();
              changeAnnotation(entry,{rating:ratingDraft??null},
                ratingDraft===undefined?'Personal rating cleared':'Rating saved');
            }}>
              <label htmlFor="manga-mobile-rating">Rate this manga</label>
              <select id="manga-mobile-rating" value={ratingDraft??''}
                onChange={event=>setRatingDraft(event.target.value?Number(event.target.value):undefined)}>
                <option value="">Not rated</option>
                {Array.from({length:10},(_,index)=>index+1).map(value=>
                  <option key={value} value={value}>{ratingSummary(value)}</option>)}
              </select>
              <button className="primary" type="submit"
                disabled={ratingDraft===annotations[entry.id]?.rating}>Save rating</button>
            </form>
          </section>
          <div className="manga-details-main">
            <MangaSynopsisCard key={entry.id+':'+demo} entry={entry} demo={demo}/>
            <MangaChapterBrowser mangaId={entry.id} chapters={chapters}
              currentChapterId={progressForEntry?.chapterId} busy={chapterLoading!==null}
              onReadChapter={chapterId=>{void openChapter(entry,chapterId);}}
              completedChapterIds={annotations[entry.id]?.completedChapterIds??[]}
              onToggleComplete={chapterId=>toggleChapterComplete(entry,chapterId)}
              renderOfflineControl={demo?chapter=>{
                const sample=manifests.get(chapter.id);
                return sample?<OfflineChapterControl manifest={sample}
                  onChange={()=>setInventoryRevision(value=>value+1)}/>:null;
              }:undefined}/>
          </div>
        </div>
      </div>
      <MangaCollectionPicker open={collectionPickerOpen} title={entry.title}
        items={sortedPersonalCollections.map(folder=>({
          id:folder.id,label:collectionBreadcrumb(collections,folder.id),
          selected:folder.mangaIds.includes(entry.id),
        }))}
        onToggle={(collectionId,selected)=>updateMembership(entry,collectionId,selected)}
        onClose={()=>setCollectionPickerOpen(false)}
        onManage={()=>{setCollectionPickerOpen(false);goCatalogue('library');}}/>
      </>}
      {screen.kind === 'reader' && entry && location && <section className="reader-shell" ref={readerRef} tabIndex={0}
        aria-label="Manga reader, continuous chapter view">
        <div className="reader-topline">
          <a className="back" href={routeHref({kind:'details',mangaId:entry.id},import.meta.env.BASE_URL,catalogue)}
            onClick={event=>followLink(event,()=>navigateTo({kind:'details',mangaId:entry.id}))}>← Series details</a>
          <a className="back" href={routeHref({kind:'library'},import.meta.env.BASE_URL,catalogue)}
            onClick={event=>followLink(event,()=>goCatalogue())}>Shelf ↗</a>
        </div>
        <div className="reader-controls">
          <div className="reader-heading"><h1>{entry.title}</h1><p>{activeChapter?.label ?? 'Unknown chapter'}</p></div>
          <div className="reader-options"><div className="reader-mode">
            <p className="scroll-mode-note">Continuous chapter scroll · One chapter per view</p>
            {/* Not in the sticky bar: entering fullscreen starts at the top of the chapter. */}
            <button className="secondary focus-toggle" type="button" aria-pressed={immersive}
              onClick={()=>{void toggleImmersive();}}>{immersive ? 'Exit focus view' : 'Focus view'}</button></div>
            <div className="reader-selectors">
              <label>Image fit
                <select value={preferences.fit} onChange={event=>updatePreferences({
                  ...preferences, fit: event.target.value as ReaderPreferences['fit'],
                })}>
                  <option value="page">Standard width</option><option value="width">Wide view</option>
                </select></label>
              <label>Reader theme
                <select value={preferences.theme} onChange={event=>updatePreferences({
                  ...preferences, theme: event.target.value as ReaderPreferences['theme'],
                })}>
                  {readerThemes.map(theme =>
                    <option key={theme} value={theme}>{theme.charAt(0).toUpperCase()+theme.slice(1)}</option>)}
                </select></label>
              <div className="reader-chapter-shortcut">
                <span>Chapter navigation</span>
                <button type="button" className="reader-open-chapter-picker" aria-label="Choose chapter"
                  disabled={chapterLoading!==null} aria-haspopup="dialog"
                  aria-expanded={chapterPickerOpen} onClick={()=>setChapterPickerOpen(true)}>
                  {activeChapter?.label??'Choose chapter'} <span aria-hidden="true">⌄</span>
                </button>
              </div>
              {manifest && <label>Jump within chapter
                <select value={location.pageIndex} onChange={event=>{
                  const pageIndex = Number(event.target.value);
                  if (Number.isSafeInteger(pageIndex) && pageIndex >= 0 && pageIndex < manifest.pages.length)
                    updateLocation({chapterId:location.chapterId, pageIndex});
                }}>
                  {manifest.pages.map((page,index)=><option value={index} key={page.id}>Page {index + 1} of {manifest.pages.length}</option>)}
                </select>
              </label>}
            </div></div>
        </div>
        {manifest ?
          <VerticalReader key={manifest.chapterId + ':' + inventoryRevision} manifest={manifest}
            privateMangaId={demo?undefined:entry.id} privateRevision={demo?undefined:privateRevision}
            fit={preferences.fit} activeIndex={location.pageIndex} jumpToken={jumpToken}
            initialOffsetRatio={progress[entry.id]?.chapterId === location.chapterId &&
              progress[entry.id]?.pageId === manifest.pages[location.pageIndex]?.id
                ? progress[entry.id]?.verticalOffsetRatio ?? 0 : 0}
            onScrollAnchor={(index,ratio)=>markPageViewed(entry,{chapterId:manifest.chapterId,pageIndex:index},ratio)}
            onActivePage={index => {
              const url = routeHref({kind:'reader',mangaId:entry.id,chapterId:manifest.chapterId,pageIndex:index},import.meta.env.BASE_URL,catalogue);
              if (window.location.pathname + window.location.search !== url) window.history.replaceState(null, '', url);
              setLocation(previous => previous?.chapterId === manifest.chapterId && previous.pageIndex === index
                ? previous : { chapterId: manifest.chapterId, pageIndex: index });
            }}
            onViewedPage={index => markPageViewed(entry, { chapterId: manifest.chapterId, pageIndex: index })} /> :
          <div className="page-error" role="alert">Chapter pages are not available.</div>}
        <div className="page-navigation">
          <button className="secondary" type="button" disabled={chapterLoading!==null||
              (demo?!stepChapter(entry,manifests,location,-1):chapters[0]?.id===location.chapterId)}
            onClick={()=>move(-1)}>← Previous chapter</button>
          <div className="bottom-chapter-picker">
            <button type="button" className="reader-footer-jump" aria-label="Jump to chapter"
              aria-haspopup="dialog" aria-expanded={chapterPickerOpen}
              disabled={chapterLoading!==null||!chapters.length}
              onClick={()=>setChapterPickerOpen(true)}>
              <span>{chapters.findIndex(chapter=>chapter.id===location.chapterId)+1} / {chapters.length}
                <span aria-hidden="true"> · </span> {activeChapter?.label??'Choose chapter'}</span>
              <span aria-hidden="true">⌄</span>
            </button>
            <p aria-live="polite">Chapter {chapters.findIndex(chapter=>chapter.id===location.chapterId)+1} of {chapters.length}
              <span aria-hidden="true"> · </span> Page {location.pageIndex+1} of {manifest?.pages.length ?? '?'}</p>
          </div>
          <button className="primary" type="button" disabled={chapterLoading!==null||
              (demo?!stepChapter(entry,manifests,location,1):chapters.at(-1)?.id===location.chapterId)}
            onClick={()=>move(1)}>Next chapter →</button>
        </div>
        <MangaChapterPicker open={chapterPickerOpen} chapters={chapters}
          currentChapterId={location.chapterId} disabled={chapterLoading!==null}
          onClose={()=>setChapterPickerOpen(false)}
          onSelect={chapterId=>{void openChapter(entry,chapterId);}}/>
        {notice && <p className="reader-notice" role="status">{noticeContent}</p>}
        <p className="reader-hint">Scroll down to read every page in this chapter. Previous and Next move between chapters only.</p>
        <p className="fine-print">{demo
          ? 'You can download synthetic sample chapters for offline reading.'
          : 'The whole chapter is downloaded securely and checked when you open it. Offline copies of private chapters are not yet supported.'}</p>
      </section>}
      {screen.kind === 'not-found' && <div className="empty-state" role="alert"><h2>Page unavailable</h2>
        <p>This link does not point to an available manga, chapter or page.</p>
        <a className="secondary" href={routeHref({kind:'library'},import.meta.env.BASE_URL,catalogue)}
          onClick={event=>followLink(event,()=>goCatalogue())}>Open the library</a></div>}
      {(screen.kind === 'details' || screen.kind === 'reader') && !entry && <div className="empty-state" role="alert"><h2>Series unavailable</h2>
        <p>This series is no longer in the selected catalogue.</p><button className="secondary" onClick={()=>goCatalogue()}>Return to the shelf</button></div>}
      {notice && screen.kind !== 'reader' && <p className="reader-notice" role="status">{noticeContent}</p>}
      {confirmMembershipRemoval && entry && screen.kind==='details' && <div className="dialog-scrim">
        <div role="dialog" className="app-dialog" aria-modal="true" aria-labelledby="remove-member-title">
          <h2 id="remove-member-title">Remove from this collection?</h2>
          <p>This removes the manga from the selected collection, not from your library or offline downloads.</p>
          <div className="dialog-actions">
            <button className="secondary" autoFocus type="button"
              onClick={()=>setConfirmMembershipRemoval(null)}>Cancel</button>
            <button className="primary" type="button"
              onClick={()=>updateMembership(entry,confirmMembershipRemoval.collectionId,false)}>Remove manga</button>
          </div>
        </div>
      </div>}
      {confirmRemoveTag && entry && screen.kind==='details' && <div className="dialog-scrim"
        onKeyDown={event=>{if(event.key==='Escape')setConfirmRemoveTag(null);}}>
        <div className="app-dialog" role="dialog" aria-modal="true" aria-labelledby="remove-personal-tag-title">
          <h2 id="remove-personal-tag-title">Remove this personal tag?</h2>
          <p>Remove “{confirmRemoveTag}” from this manga only? The imported publication genres remain unchanged.</p>
          <div className="dialog-actions">
            <button className="secondary" type="button" autoFocus
              onClick={()=>setConfirmRemoveTag(null)}>Cancel</button>
            <button className="primary" type="button" onClick={()=>{
              const updated=(annotations[entry.id]?.tags??[]).filter(tag=>tag!==confirmRemoveTag);
              if(changeAnnotation(entry,{tags:updated},'Personal tag removed')){
                setPersonalTagDraft(updated);setTagDraft('');setConfirmRemoveTag(null);
              }
            }}>Remove personal tag</button>
          </div>
        </div>
      </div>}
      {confirmSaveTags && entry && screen.kind==='details' && <div className="dialog-scrim"
        onKeyDown={event=>{if(event.key==='Escape')setConfirmSaveTags(false);}}>
        <div className="app-dialog" role="dialog" aria-modal="true" aria-labelledby="confirm-tag-title">
          <h2 id="confirm-tag-title">Save tag changes?</h2>
          <p>Your personal tag additions will be saved together. Existing tags and imported genres remain unchanged.</p>
          <div className="dialog-actions">
            <button autoFocus className="secondary" type="button"
              onClick={()=>setConfirmSaveTags(false)}>Cancel</button>
            <button className="primary" type="button"
              onClick={()=>savePersonalTags(entry)}>Save tags</button>
          </div>
        </div>
      </div>}
      {storageNotice && <p className="storage-notice" role="status">{storageNotice}</p>}
      {shelfToasts.length>0 && <div className="collection-toast-stack" aria-label="Recent personal library updates">
        {shelfToasts.map(toast=><MangaSuccessToast key={toast.id} toast={toast}
          onDismiss={()=>setShelfToasts(previous=>previous.filter(item=>item.id!==toast.id))}/>)}
      </div>}
    </main>
    <footer className="site-credit-footer">
      {screen.kind!=='reader'&&<a className="site-hub-link" href="https://taiyous-shared-core.pages.dev/" rel="noreferrer">
        <svg width="15" height="15" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M19 12H5m7 7-7-7 7-7"/></svg>
        Back to Taiyou Hub
      </a>}
      <span className="site-credit-text">© {new Date().getFullYear()} Taiyou's Manga Library <span aria-hidden="true">·</span> Created by Taiyou</span>
    </footer>
    <MangaBackToTop/>
  </div>;
}
