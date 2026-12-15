/** A single shader upload or a paused tab must not ratchet quality down.
 * Respond to sustained frame times, keeping a wider margin for recovery
 * than for a reduction. High/low presets bypass this policy. */
export class ResolutionPolicy{
  scale=1
  private previous=0
  private frames=0
  private slow=0
  private total=0
  private stable=0
  reset(){
    this.previous=this.stable=0
    this.clear()
    this.scale=1
  }
  private clear(){
    this.total=this.frames=this.slow=0
  }
  sample(now:number){
    const dt=now-this.previous
    const first=this.previous===0
    this.previous=now
    if(first||dt<=0)return false
    if(dt>250){this.stable=0;this.clear();return false}
    this.total+=Math.min(dt,80)
    this.frames++
    if(dt>28)this.slow++
    if(this.total<1350)return false
    const mean=this.total/this.frames,fraction=this.slow/this.frames
    this.clear()
    const previous=this.scale
    if(mean>31&&fraction>.4){
      this.stable=0
      this.scale=Math.max(64,Math.round(previous*100)-12)/100
    }else if(previous<1&&mean<21.5&&fraction<.08){
      if(++this.stable>=3){
        this.stable=0
        this.scale=Math.min(100,Math.round(previous*100)+12)/100
      }
    }else this.stable=0
    return previous!==this.scale
  }
}
