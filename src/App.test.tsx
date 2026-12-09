import {describe,expect,it} from 'vitest';
import {renderToStaticMarkup} from 'react-dom/server';
import App from './App';

describe('accessible initial library bootstrap',()=>{
  for(const initialDemo of [true,false]){
    it('renders only the opening screen before session discovery (initialDemo='+initialDemo+')',()=>{
      const html=renderToStaticMarkup(<App initialDemo={initialDemo}/>);
      expect(html).toContain('library-bootstrap');
      expect(html).toContain('role="status"');
      expect(html).toContain('Opening your library');
      expect(html).toContain('Taiyou&#x27;s Manga Library');
      expect(html).not.toContain('Sign in with Hugging Face');
      expect(html).not.toContain('The Lantern Archive');
      expect(html).not.toContain('manga-nav-links');
    });
  }
});
