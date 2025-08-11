class PCMProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
  }
  process(inputs, outputs) {
    const inputChannels = inputs[0];
    const outputChannels = outputs[0];

    if (inputChannels.length > 0 && outputChannels.length > 0) {
      const input = inputChannels[0];
      const output = outputChannels[0];
      // Copy input samples to output for playback
      output.set(input);
      // Also post raw PCM to main thread for resampling/transmission
      this.port.postMessage(input);
    }
    return true;
  }
}
registerProcessor('pcm-processor', PCMProcessor);