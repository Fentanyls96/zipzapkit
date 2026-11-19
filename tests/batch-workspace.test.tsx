// @vitest-environment jsdom
import React from 'react';
import {afterEach,expect,it,vi} from 'vitest';
import {act,cleanup,fireEvent,render,screen,waitFor} from '@testing-library/react';
import BatchWorkspace from '../apps/web/src/components/BatchWorkspace';
import {toolCatalog} from '../apps/web/src/catalog';
import {independentFormat,isIndependentAction} from '@repo/core';
import {messages as m} from '../apps/web/src/messages/en';
import {MemoryFileStore} from '@repo/core/memory';
import type {OperationResult,WorkspaceHost} from '@repo/core/contract';
afterEach(cleanup);
const actions=toolCatalog.flatMap(({manifest})=>manifest.actions.filter(action=>isIndependentAction(manifest.id,action.id)).map(action=>({manifest,action,name:`${manifest.id}:${action.id}`})));
it.each(actions)('$name shows its format, per-file progress, individual failure and explicit downloads',async({manifest,action})=>{
 let finish!:(result:OperationResult)=>void;
 const inputs=[{id:'first',type:action.accepts[0]!,name:'first',bytes:1},{id:'second',type:action.accepts[0]!,name:'second',bytes:0}];
 const output={id:'result',name:'first.result',type:'text/plain',bytes:1},zip={id:'zip',name:'results.zip',type:'application/zip',bytes:1};
 const host:WorkspaceHost={manifest,locale:'en',initialParams:action.params,inputs,intakeSource:'picker',files:new MemoryFileStore(),entitlements:{has:()=>false},telemetry:{track:vi.fn()},requestUnlock:vi.fn(),reset:vi.fn(),download:vi.fn(async()=>{}),run:vi.fn(async(_,__,progress)=>{progress?.({stage:'files',done:0,total:2});return new Promise<OperationResult>(resolve=>{finish=resolve;});})};
 render(<BatchWorkspace host={host} action={action}/>);
 const format=m.batchFormats[independentFormat(manifest.id,action.id)! as keyof typeof m.batchFormats];
 const validating=manifest.id==='text-kit'&&action.params.jsonMode==='validate';
 expect(document.querySelector('.step-question')!.textContent).toBe(validating?manifest.content.en.ui.validationResult:m.batchQuestion.replace('{format}',format));expect(document.querySelector('.step-outcome')!.textContent).toContain(validating?manifest.content.en.ui.validationHelp!:`2 ${format} results`);expect(screen.getByRole('status').textContent).toContain('File 1 of 2: first');
 expect(host.run).toHaveBeenCalledOnce();expect(host.run).toHaveBeenCalledWith('__for-each',{inputs,params:{operation:action.operation,options:action.params}},expect.any(Function));expect(host.download).not.toHaveBeenCalled();
 await act(async()=>finish({outputs:[output,zip],summary:{completed:1,failed:1,archive:zip.id,files:[{input:'first',outputs:['result']},{input:'second',outputs:[],error:'malformed'}]}}));
 expect(document.querySelector('.step-outcome')!.textContent).toContain(validating?manifest.content.en.ui.validationHelp!:`1 ${format} result`);expect(screen.getAllByRole('status').some(node=>node.textContent?.includes('second'))).toBe(true);
 const primary=screen.getByRole('button',{name:m.batchZip});expect(primary.className).toBe('primary');expect(host.download).not.toHaveBeenCalled();fireEvent.click(primary);await waitFor(()=>expect(host.download).toHaveBeenCalledWith(zip));
 fireEvent.click(screen.getByRole('button',{name:'Download first.result'}));await waitFor(()=>expect(host.download).toHaveBeenCalledWith(output));
});
