import test from "node:test";
import assert from "node:assert/strict";
import { acquireExecutionLease, appendExecutionTransition } from "../src/lib/orbitDistributedCoordinator.js";

test("requires atomic fenced leases and appends valid transitions",async()=>{
  const store={
    acquireLease:async()=>({acquired:true,fencingToken:7}),
    appendEvent:async e=>({committed:e.fencingToken===7,eventSequence:1}),
    readExecution:async()=>({executionId:"exec-0001",events:[]})
  };
  const lease=await acquireExecutionLease({store,executionId:"exec-0001",workerId:"worker-a",now:1000});
  assert.equal(lease.acquired,true);
  const event=await appendExecutionTransition({store,lease,expectedState:"created",nextState:"quoted",eventId:"event-0001",now:1100});
  assert.equal(event.state,"quoted");
});
test("rejects invalid state transitions and missing store atomicity contract",async()=>{
  await assert.rejects(()=>acquireExecutionLease({store:{},executionId:"e",workerId:"w"}),/atomic_execution_store_required/);
  const store={acquireLease:async()=>({acquired:true,fencingToken:1}),appendEvent:async()=>({committed:true,eventSequence:1}),readExecution:async()=>({})};
  const lease=await acquireExecutionLease({store,executionId:"exec-0002",workerId:"w",now:1000});
  await assert.rejects(()=>appendExecutionTransition({store,lease,expectedState:"created",nextState:"settled",eventId:"event-0002"}),/execution_state_transition_invalid/);
});
