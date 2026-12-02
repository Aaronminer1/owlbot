/* A lease is supervision, never permission to begin or resume motion.
 * Independent of the serialized ACK lane: a slow preview/status reply must
 * not prevent renewing a live run. Run identity is enforced again by Pico.
 * Status polls still own fault detection and recovery; this sends no poses. */
const NAMED_MOTION_LEASES=new Set();
function stopNamedMotionLeases(kind){
  for(const lease of [...NAMED_MOTION_LEASES])if(!kind||lease.kind===kind)lease.stop();
}
function startNamedMotionLease(kind,runId,guard,signal){
  if(!['walk','turn'].includes(kind)||!Number.isInteger(runId)||runId<1)throw Error('Invalid named motion lease');
  stopNamedMotionLeases(kind);
  let timer=null;
  const lease={kind,stop(){
    if(timer!==null)clearInterval(timer);
    timer=null;NAMED_MOTION_LEASES.delete(lease);
    signal?.removeEventListener('abort',lease.stop);
  }};
  const beat=()=>{
    if(!NAMED_MOTION_LEASES.has(lease))return;
    try{
      if(signal?.aborted)throw Error('Lease cancelled');
      guard();
      if(!wsSend({t:'dog_cal',channel_action:kind+'_keepalive',run_id:runId,rid:++S.rid}))lease.stop();
    }catch(e){lease.stop();}
  };
  if(signal?.aborted)return lease.stop;
  NAMED_MOTION_LEASES.add(lease);
  signal?.addEventListener('abort',lease.stop,{once:true});
  timer=setInterval(beat,500);
  return lease.stop;
}
