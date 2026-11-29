// Standard keeps its owned child-service IPC; Pro uses an in-process bridge.
const {requestCaptureSources}=require('./capture-sources.cjs');
function requestRecordingSources(){return requestCaptureSources()}
function publishRecordingState(state){if(process.connected&&typeof process.send==='function')process.send({recordingControl:state},()=>{})}
function registerRecordingStop(handler){const receive=message=>{const stop=message?.recordingStop;if(stop&&typeof stop.projectId==='string'&&typeof stop.id==='string')Promise.resolve().then(()=>handler(stop.projectId,stop.id)).catch(error=>console.error('停止录制失败：',error.message))};process.on('message',receive);return ()=>process.off('message',receive)}
module.exports={requestRecordingSources,publishRecordingState,registerRecordingStop};
