import {CloudIcon} from './SharedLibraryIcons';

/** Same closed Lucide 0.577.0 Cloud glyph and dimensions as Novel Library.
 * Status is a separate dot and never alters the outline. */
export function CloudConnectionIndicator({connected}:{connected:boolean}){
  return <span className="cloud-status-icon" aria-hidden="true">
    <CloudIcon size={25}/>
    <span className={'cloud-status-dot '+(connected?'is-connected':'is-disconnected')}/>
  </span>;
}
