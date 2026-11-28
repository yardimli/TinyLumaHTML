// Checkpoints store edit recipes, not reduced preview pixels.
export function checkpointState(frame) {
  return structuredClone({settings:frame.settings,checkpoints:frame.checkpoints||[]});
}
export function checkpointDimensions(frame) {
  let {width,height}=frame.image;
  for(const {settings:s} of frame.checkpoints||[]) {
    const crop=s.crop||{w:1,h:1};
    width=Math.max(1,Math.round(width*crop.w));height=Math.max(1,Math.round(height*crop.h));
    if(s.rotation%180!==0)[width,height]=[height,width];
  }
  return {width,height};
}
export function checkpointUI({current,save,remove,isBusy}) {
  const panel=document.createElement('section');panel.id='checkpoints';
  panel.innerHTML='<h2>CHECKPOINTS</h2><button id="saveCheckpoint" class="w-full">＋ Save checkpoint</button><ol id="checkpointList" class="mt-3 space-y-2"></ol><p id="checkpointHelp" class="help mt-3"></p>';
  document.querySelector('.right .export').before(panel);
  panel.querySelector('#saveCheckpoint').onclick=save;
  function sync() {
    const f=current(),list=panel.querySelector('ol');list.replaceChildren();
    panel.querySelector('button').disabled=!f||isBusy();
    for(const checkpoint of f?.checkpoints||[]) {
      const row=document.createElement('li');row.className='flex items-center justify-between gap-2';
      const label=document.createElement('span');label.className='text-sm';label.textContent=checkpoint.name;
      const button=document.createElement('button');button.textContent='Delete';button.setAttribute('aria-label','Delete '+checkpoint.name);button.disabled=isBusy();button.onclick=()=>remove(checkpoint.id);
      row.append(label,button);list.append(row);
    }
    panel.querySelector('#checkpointHelp').textContent=f?.checkpoints.length?'New edits build on these stages in order. Compare shows the latest checkpoint before your current edits. Delete a stage to rebuild without it. Checkpoints last for this session.':'Save your edits as a stage, then keep editing its result. Sliders reset after saving; the image stays the same.';
  }
  return {sync};
}
