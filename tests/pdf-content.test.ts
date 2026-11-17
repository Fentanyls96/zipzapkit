import {expect,it} from 'vitest';
import {contentOperations} from '../packages/tools/pdf-kit/src/engine/content';
const encode=(value:string)=>new TextEncoder().encode(value);
it('finds placement operators while keeping comments, escaped strings, hex, arrays and dictionaries opaque',()=>{
 const result=[...contentOperations(encode('% ignored /No Do\n q 100 0 0 200 0 0 cm (inside\\) /Fake Do) Tj [<4142> (q /Fake Do)] TJ << /Key (bad) /Array [0] >> BDC /Im#31 Do Q'))];
 expect(result.filter(op=>op.name==='Do')).toEqual([{name:'Do',args:[{type:'name',value:'Im1'}]}]);expect(result[1]).toEqual({name:'cm',args:[100,0,0,200,0,0]});
});
it.each([')','>','>>',']','{','(unterminated','[1 2','<invalid>','<< /K 1','['.repeat(100)+']'.repeat(100),'1e99 cm','/'.concat('a'.repeat(1025)),'1 '.repeat(100)+'cm'])('terminates on hostile content %s',value=>{expect(()=>[...contentOperations(encode(value))]).toThrow();});
it('stops at binary inline data so callers keep the affected page image streams intact',()=>{
 expect(()=>[...contentOperations(encode('q BI /W 1 /H 1 /BPC 8 ID \x00 ) /Fake Do EI Q'))]).toThrow();
});
