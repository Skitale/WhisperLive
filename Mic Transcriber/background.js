let socket, context, recorder, micStream;
const SAMPLE_RATE = 16000;
let isRecording = false;

// Resample Float32Array to 16kHz
function resampleTo16kHz(input, origRate) {
  const data = input;
  const targetLength = Math.round(data.length * (SAMPLE_RATE / origRate));
  const resampled = new Float32Array(targetLength);
  const factor = (data.length - 1) / (targetLength - 1);
  for (let i = 0; i < targetLength; i++) {
    const idx = i * factor;
    const lo = Math.floor(idx);
    const hi = Math.min(Math.ceil(idx), data.length - 1);
    resampled[i] = data[lo] + (data[hi] - data[lo]) * (idx - lo);
  }
  return resampled;
}

async function startRecording(options) {
  if (isRecording) return;
  micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  context = new AudioContext();
  const source = context.createMediaStreamSource(micStream);
  recorder = context.createScriptProcessor(4096, 1, 1);

  socket = new WebSocket(`ws://${options.host}:${options.port}/`);
  socket.onopen = () => {
    socket.send(JSON.stringify({
      uid: options.uid,
      language: options.language,
      task: options.task,
      model: options.modelSize,
      use_vad: options.useVad
    }));
  };

  socket.onmessage = (event) => {
    const msg = JSON.parse(event.data);
    if (msg.uid !== options.uid) return;
    // Forward transcript messages to popup
    chrome.runtime.sendMessage({ type: 'transcript', data: msg });
  };

  recorder.onaudioprocess = (e) => {
    if (socket.readyState !== WebSocket.OPEN) return;
    const input = e.inputBuffer.getChannelData(0);
    const out = resampleTo16kHz(input, context.sampleRate);
    socket.send(out);
  };

  source.connect(recorder);
  recorder.connect(context.destination);
  isRecording = true;
}

function stopRecording() {
  if (!isRecording) return;
  recorder.disconnect();
  micStream.getTracks().forEach(t => t.stop());
  if (socket) socket.close();
  context.close();
  isRecording = false;
}

chrome.runtime.onMessage.addListener((req, sender, sendRes) => {
  if (req.type === 'start') startRecording(req.options);
  if (req.type === 'stop') stopRecording();
  sendRes({});
  return true;
});