import test from 'node:test';
import assert from 'node:assert/strict';
import {checkpointDimensions,checkpointState} from '../src/checkpoints.js';
import {defaults} from '../src/engine.js';
test('checkpoint dimensions follow successive cropped and rotated inputs',()=>{
  const f={image:{width:1600,height:1000},settings:defaults(),checkpoints:[{settings:{...defaults(),crop:{w:.5,h:.8},rotation:90}},{settings:{...defaults(),crop:{w:.25,h:.5}}}]};
  assert.deepEqual(checkpointDimensions(f),{width:200,height:400});
  const state=checkpointState(f);state.checkpoints[0].settings.crop.w=1;
  assert.equal(f.checkpoints[0].settings.crop.w,.5,'history does not share nested settings');
});
