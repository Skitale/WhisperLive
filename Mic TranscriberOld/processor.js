class PCMProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
  }
  process(inputs) {
    // inputs is [ [ Float32Array channel0, ... ], ... ]
    const channelData = inputs[0][0];
    if (channelData) {
      // Post the raw PCM frame to main thread
      this.port.postMessage(channelData);
    }
    return true;
  }
}
registerProcessor('pcm-processor', PCMProcessor);