// Audio chunks are accepted only for the current turn and played once, in index order.
export class OrderedAudio {
 private chunks=new Map<number,string>();
 private next=0;
 private id=0;
 private playing=false;
 private pendingBytes=0;
 private expectedChunks:number|null=null;
 private drained=false;
 private limited=false;
 private readonly maxBytes=32*1024*1024;
 private readonly maxChunks=16;
 private generation=0;
 private play:(wav:string)=>Promise<void>;
 private stop:()=>void;
 private state:(active:boolean,error?:string)=>void;
 private onDrained:(turn:number)=>void;
 constructor(play:(wav:string)=>Promise<void>,stop:()=>void,state:(active:boolean,error?:string)=>void,onDrained:(turn:number)=>void=()=>{}){this.play=play;this.stop=stop;this.state=state;this.onDrained=onDrained;}
 finishInput(id:number,expected:number){if(id===this.id&&Number.isSafeInteger(expected)&&expected>=0&&expected<=this.maxChunks){this.expectedChunks=expected;this.maybeDrain();}}
 private maybeDrain(){if(this.expectedChunks!==null&&!this.drained&&!this.limited&&!this.playing&&!this.chunks.size&&this.next>0&&this.next===this.expectedChunks){this.drained=true;this.onDrained(this.id);}}
 reset(id:number){
   this.generation++;this.id=id;this.chunks.clear();this.pendingBytes=0;this.expectedChunks=null;this.drained=false;this.limited=false;this.next=0;this.playing=false;this.stop();this.state(false);
 }
 enqueue(id:number,index:number,wav:string):'ignored'|'queued'|'limited'{
   if(id!==this.id||!Number.isSafeInteger(index)||index<0||index<this.next||this.chunks.has(index))return 'ignored';
   if(index>=this.maxChunks||wav.length>this.maxBytes-this.pendingBytes){this.limited=true;return 'limited';}
   this.chunks.set(index,wav);this.pendingBytes+=wav.length;void this.pump();return 'queued';
 }
 private async pump(){
   if(this.playing)return;
   const wav=this.chunks.get(this.next);if(wav==null)return;
   const generation=this.generation;this.playing=true;this.state(true);
   try{await this.play(wav);}
   catch(e){if(generation===this.generation){this.playing=false;this.state(false,String(e));}return;}
   if(generation!==this.generation)return;
   this.chunks.delete(this.next);this.pendingBytes-=wav.length;this.next++;this.playing=false;this.state(false);this.maybeDrain();void this.pump();
 }
 retry(){void this.pump();}
}
