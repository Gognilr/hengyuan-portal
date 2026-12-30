export function depthField(canvas:HTMLCanvasElement):Promise<{
  resize(width:number,height:number,dpr:number):void
  draw(t:number,x:number,y:number,zoom:number):void
  dispose():void
}>
