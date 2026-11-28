// Audio chunks are accepted only for the current turn and played once, in index order.
export class OrderedAudio {
 private chunks=new Map<number,string>();
 private next=0;
 private id=0;
 private playing=false;
 private generation=0;
 private play:(wav:string)=>Promise<void>;
 private stop:()=>void;
 private state:(active:boolean,error?:string)=>void;
 constructor(play:(wav:string)=>Promise<void>,stop:()=>void,state:(active:boolean,error?:string)=>void){this.play=play;this.stop=stop;this.state=state;}
 reset(id:number){
   this.generation++;this.id=id;this.chunks.clear();this.next=0;this.playing=false;this.stop();this.state(false);
 }
 enqueue(id:number,index:number,wav:string){
   if(id!==this.id||!Number.isSafeInteger(index)||index<0||index<this.next||this.chunks.has(index))return;
   this.chunks.set(index,wav);void this.pump();
 }
 private async pump(){
   if(this.playing)return;
   const wav=this.chunks.get(this.next);if(wav==null)return;
   const generation=this.generation;this.playing=true;this.state(true);
   try{await this.play(wav);}
   catch(e){if(generation===this.generation){this.playing=false;this.state(false,String(e));}return;}
   if(generation!==this.generation)return;
   this.chunks.delete(this.next);this.next++;this.playing=false;this.state(false);void this.pump();
 }
 retry(){void this.pump();}
}
