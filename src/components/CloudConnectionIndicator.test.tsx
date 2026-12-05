import {describe,expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import {CloudConnectionIndicator} from './CloudConnectionIndicator';

describe('Novel Library cloud connection indicator parity',()=>{
  it('renders the exact 25px Lucide Cloud glyph with a 1.9 stroke',()=>{
    const html=renderToStaticMarkup(<CloudConnectionIndicator connected/>);
    expect(html).toContain('width="25"');
    expect(html).toContain('height="25"');
    expect(html).toContain('stroke-width="1.9"');
    expect(html).toContain('viewBox="0 0 24 24"');
    expect(html).toContain('d="M17.5 19H9a7 7 0 1 1 6.71-9h1.79a4.5 4.5 0 1 1 0 9Z"');
    expect(html.match(/<path\b/g)).toHaveLength(1);
    expect(html).not.toContain('M8 16h12');
    expect(html).toContain('cloud-status-dot is-connected');
  });
  it('changes only the dot status, not the cloud geometry',()=>{
    const green=renderToStaticMarkup(<CloudConnectionIndicator connected/>);
    const red=renderToStaticMarkup(<CloudConnectionIndicator connected={false}/>);
    expect(red).toContain('cloud-status-dot is-disconnected');
    expect(red.replace('is-disconnected','is-connected')).toBe(green);
  });
});
