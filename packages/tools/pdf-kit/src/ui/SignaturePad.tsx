import { useEffect, useRef } from 'react';
import type { PointerEvent } from 'react';
type Point={x:number;y:number};
export default function SignaturePad({value,onChange,label,disabled}:{value:string;onChange:(value:string)=>void;label:string;disabled:boolean}) {
  const painted=useRef(false);
  const pointCount=useRef(0);
  const canvas=useRef<HTMLCanvasElement>(null),strokes=useRef<Point[][]>([]),pointer=useRef<number|undefined>(undefined);
  useEffect(()=>{
    try{strokes.current=value?JSON.parse(value):[];}catch{strokes.current=[];}
    pointCount.current=strokes.current.reduce((sum,stroke)=>sum+stroke.length,0);
    if(value||painted.current)paint();
  },[value]);
  function paint(){
    const context=canvas.current?.getContext('2d');if(!context)return;
    painted.current=true;context.clearRect(0,0,600,200);context.strokeStyle='#0F172A';context.fillStyle='#0F172A';context.lineWidth=3;context.lineCap='round';context.lineJoin='round';
    for(const points of strokes.current){
      if(!points.length)continue;
      if(points.length===1){context.beginPath();context.arc(points[0]!.x,points[0]!.y,1.5,0,Math.PI*2);context.fill();continue;}
      context.beginPath();context.moveTo(points[0]!.x,points[0]!.y);
      for(let i=1;i<points.length;i++){const a=points[i-1]!,b=points[i]!;context.quadraticCurveTo(a.x,a.y,(a.x+b.x)/2,(a.y+b.y)/2);}
      context.lineTo(points.at(-1)!.x,points.at(-1)!.y);context.stroke();
    }
  }
  function point(event:{clientX:number;clientY:number}){const rect=canvas.current!.getBoundingClientRect();return {x:Math.max(0,Math.min(600,(event.clientX-rect.left)*600/rect.width)),y:Math.max(0,Math.min(200,(event.clientY-rect.top)*200/rect.height))};}
  function move(event:PointerEvent<HTMLCanvasElement>){
    if(disabled||pointer.current!==event.pointerId)return;
    const samples=event.nativeEvent.getCoalescedEvents?.()??[event.nativeEvent],stroke=strokes.current.at(-1)!;
    const context=canvas.current?.getContext('2d');
    for(const sample of samples){
      const p=point(sample),last=stroke.at(-1)!;
      if(Math.hypot(p.x-last.x,p.y-last.y)<=0.4||pointCount.current>=10000)continue;
      const previous=stroke.at(-2),start=previous?{x:(previous.x+last.x)/2,y:(previous.y+last.y)/2}:last;
      // Paint only the new curve. Long drawings never replay on each pointer sample.
      if(context){context.beginPath();context.moveTo(start.x,start.y);context.quadraticCurveTo(last.x,last.y,(last.x+p.x)/2,(last.y+p.y)/2);context.stroke();}
      stroke.push(p);pointCount.current++;
    }
  }
  function end(event:PointerEvent<HTMLCanvasElement>){if(pointer.current!==event.pointerId)return;pointer.current=undefined;onChange(JSON.stringify(strokes.current));}
  return <canvas ref={canvas} width={600} height={200} role="img" aria-label={label} style={{width:'100%',maxWidth:600,height:'auto',touchAction:'none',border:'1px solid var(--line)',borderRadius:10}} onPointerDown={event=>{
    if(disabled||pointer.current!==undefined||strokes.current.length>=1000||pointCount.current>=10000)return;pointer.current=event.pointerId;event.currentTarget.setPointerCapture(event.pointerId);strokes.current.push([point(event)]);pointCount.current++;
    const context=canvas.current?.getContext('2d'),p=strokes.current.at(-1)![0]!;
    if(context){context.strokeStyle='#0F172A';context.fillStyle='#0F172A';context.lineWidth=3;context.lineCap='round';context.lineJoin='round';context.beginPath();context.arc(p.x,p.y,1.5,0,Math.PI*2);context.fill();painted.current=true;}
  }} onPointerMove={move} onPointerUp={end} onPointerCancel={end} onLostPointerCapture={end}/>;
}
