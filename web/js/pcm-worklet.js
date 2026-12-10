// Cattura l'audio del microfono e lo passa al programma principale.
class Cattura extends AudioWorkletProcessor {
  process(inputs) {
    const ch = inputs[0] && inputs[0][0];
    if (ch) this.port.postMessage(ch.slice(0));
    return true;
  }
}
registerProcessor('cattura-pcm', Cattura);
