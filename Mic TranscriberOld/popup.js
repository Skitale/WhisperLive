const startBtn = document.getElementById('start');
const stopBtn  = document.getElementById('stop');
const statusEl = document.getElementById('status');
const transcriptEl = document.getElementById('transcript');

let audioContext, micStream, workletNode, socket;
let isRecording = false;
const SAMPLE_RATE = 16000;
const uid = crypto.randomUUID();

// Resample Float32Array to 16kHz
function resampleTo16kHz(input, origRate) {
  const targetLen = Math.round(input.length * (SAMPLE_RATE / origRate));
  const out = new Float32Array(targetLen);
  const factor = (input.length - 1) / (targetLen - 1);
  for (let i = 0; i < targetLen; i++) {
    const idx = i * factor;
    const lo = Math.floor(idx);
    const hi = Math.min(Math.ceil(idx), input.length - 1);
    out[i] = input[lo] + (input[hi] - input[lo]) * (idx - lo);
  }
  return out;
}

function resampleTo16kHZOld(data, origSampleRate = 44100) {
  // Calculate the desired length of the resampled data
  const targetLength = Math.round(data.length * (16000 / origSampleRate));

  // Create a new Float32Array for the resampled data
  const resampledData = new Float32Array(targetLength);

  // Calculate the spring factor and initialize the first and last values
  const springFactor = (data.length - 1) / (targetLength - 1);
  resampledData[0] = data[0];
  resampledData[targetLength - 1] = data[data.length - 1];

  // Resample the audio data
  for (let i = 1; i < targetLength - 1; i++) {
    const index = i * springFactor;
    const leftIndex = Math.floor(index).toFixed();
    const rightIndex = Math.ceil(index).toFixed();
    const fraction = index - leftIndex;
    resampledData[i] = data[leftIndex] + (data[rightIndex] - data[leftIndex]) * fraction;
  }

  // Return the resampled data
  return resampledData;
}


async function startCapture() {
  if (isRecording) return;
  try {
    micStream = await navigator.mediaDevices.getUserMedia({ audio: true });
  } catch (err) {
    statusEl.textContent = 'Mic permission denied';
    return;
  }

  audioContext = new AudioContext();
  // Load the worklet processor
  await audioContext.audioWorklet.addModule(chrome.runtime.getURL('processor.js'));
  workletNode = new AudioWorkletNode(audioContext, 'pcm-processor');
  const source = audioContext.createMediaStreamSource(micStream);
  source.connect(workletNode);
  workletNode.connect(audioContext.destination); // optional

  // WebSocket setup
  let isServerReady = false;
  socket = new WebSocket('ws://localhost:9090/');  // ← update host:port
  socket.binaryType = 'arraybuffer';
  socket.onopen = () => {
    transcriptEl.textContent += 'Open with uid=' + uid + ", sr="+ audioContext.sampleRate + '\n';
    socket.send(JSON.stringify({ uid: uid, task: 'transcribe', language: 'en', model: 'small', use_vad: false }));
    statusEl.textContent = 'Connected, waiting…';
  };
  socket.onmessage = async (evt) => {
    const msg = JSON.parse(evt.data);
    
    if (msg.uid !== uid) return;

    if (msg.status === 'WAIT') {
        transcriptEl.textContent += 'Waiting...' + '\n';
        return;
    }

    if (isServerReady === false){
        isServerReady = true;
        return;
    }

    if (msg.message === "DISCONNECT"){
        transcriptEl.textContent += 'Disconnected...' + '\n';
        return;
    }
    

    message = msg["segments"];
    transcriptEl.textContent += JSON.stringify(message) + '\n';

    let text = '';
    for (var i = 0; i < message.length; i++) {
        text += message[i].text + ' ';
    }
    text = text.replace(/(\r\n|\n|\r)/gm, "");

    // transcriptEl.textContent = text + '\n';
  };
  socket.onerror = (e) => {
    console.error('WebSocket error', e);
    statusEl.textContent = 'WS error';
  };

  // Handle raw PCM frames from worklet
  workletNode.port.onmessage = (event) => {
    if (socket.readyState !== WebSocket.OPEN) return;
    try {
        const pcmFrame = event.data; // Float32Array
        // const chunk = resampleTo16kHz(pcmFrame, audioContext.sampleRate);
        const chunk = resampleTo16kHZOld(pcmFrame, audioContext.sampleRate);
        socket.send(chunk);
    } catch (err) {
        statusEl.textContent = 'error' + JSON.stringify(err);
        return;
    }
  };

  isRecording = true;
  startBtn.disabled = true;
  stopBtn.disabled = false;
  statusEl.textContent = 'Recording…';
}

function stopCapture() {
  if (!isRecording) return;
  workletNode.disconnect();
  micStream.getTracks().forEach(t => t.stop());
  socket.close();
  audioContext.close();

  isRecording = false;
  startBtn.disabled = false;
  stopBtn.disabled = true;
  statusEl.textContent = 'Stopped';
}

startBtn.addEventListener('click', () => {
  transcriptEl.textContent = '';
  startCapture();
});
stopBtn.addEventListener('click', stopCapture);