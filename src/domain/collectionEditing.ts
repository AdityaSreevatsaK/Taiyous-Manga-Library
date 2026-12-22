import { cleanCollectionName, COLLECTION_ID, requireCollection, withItems,
  type CollectionState } from './personalCollections';

/** Edits used only by the lazy Master Controls route. They live apart from
 * personalCollections, which the home route loads, to stay out of Core. */
export function createCollection(state:CollectionState,id:string,name:string,
  parentId:string|null=null):CollectionState {
  if(!COLLECTION_ID.test(id)||state.items.some(item=>item.id===id)) throw Error('Collection ID already exists or is invalid.');
  if(parentId!==null) requireCollection(state,parentId);
  return withItems(state,[...state.items,{id,name:cleanCollectionName(name),parentId,mangaIds:[]}]);
}
export function renameCollection(state:CollectionState,id:string,name:string):CollectionState {
  requireCollection(state,id);
  return withItems(state,state.items.map(item=>item.id===id?
    {...item,name:cleanCollectionName(name)}:item));
}
export function moveCollection(state:CollectionState,id:string,parentId:string|null):CollectionState {
  requireCollection(state,id);
  if(parentId!==null) requireCollection(state,parentId);
  return withItems(state,state.items.map(item=>item.id===id?{...item,parentId}:item));
}
/** Explicitly confirmed removal of a collection subtree, never manga or their progress. */
export function deleteCollectionTree(state:CollectionState,id:string):CollectionState {
  requireCollection(state,id);
  const removed=new Set<string>([id]);
  let changed=true;
  while(changed) {
    changed=false;
    for(const item of state.items) if(item.parentId && removed.has(item.parentId) && !removed.has(item.id)) {
      removed.add(item.id);changed=true;
    }
  }
  return withItems(state,state.items.filter(item=>!removed.has(item.id)));
}
export function countCollectionDescendants(state:CollectionState,id:string):number {
  return state.items.filter(item=>{
    let parent=item.parentId;
    while(parent) {
      if(parent===id)return true;
      parent=state.items.find(ancestor=>ancestor.id===parent)?.parentId??null;
    }
    return false;
  }).length;
}
