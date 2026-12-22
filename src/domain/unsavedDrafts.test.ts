import {expect,it} from 'vitest';
import {holdDraft,unsavedDrafts} from './unsavedDrafts';
it('holds typed text until released and leaves out empty fields',()=>{
 const synopsis=holdDraft('Synopsis','My words');
 const journal=holdDraft('Journal entry',{title:'Test',notes:'Line one\nLine two',rating:8,tags:['Drama'],authors:[],type:null,favourite:false});
 expect(unsavedDrafts()).toEqual([
  {label:'Synopsis',text:'My words'},
  {label:'Journal entry',text:'title: Test\nnotes: Line one\nLine two\nrating: 8\ntags: ["Drama"]'},
 ]);
 synopsis();expect(unsavedDrafts()).toHaveLength(1);
 journal();expect(unsavedDrafts()).toEqual([]);
});
