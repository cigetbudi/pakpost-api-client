import {sandboxNativeCryptoGuest} from './sandboxNativeCryptoGuest.js';
import {sandboxCryptoGuest} from './sandboxCryptoGuest.js';
/** Narrow, synchronous entropy capability for the isolated QuickJS runtime.
 * CryptoJS 4.x calls crypto.getRandomValues(new Uint32Array(1)).
 * Only random uint32 values cross the boundary; no host object is exposed.
 */
export const MAX_RANDOM_WORDS = 16384; // 64 KiB per script phase.

export function installSandboxRandom(vm, hostCrypto = globalThis.crypto, native=false) {
  let remaining = MAX_RANDOM_WORDS;
  const word = new Uint32Array(1);
  const bridge = vm.newFunction('pakpostRandomWord', () => {
    if (remaining <= 0) return vm.newNumber(-1);
    remaining--;
    try {
      // Always use the worker's native cryptographic RNG. Never Math.random.
      hostCrypto.getRandomValues(word);
      return vm.newNumber(word[0]);
    } catch {
      // Return an out-of-range sentinel, never a predictable random value.
      return vm.newNumber(-1);
    }
  });
  try {
    vm.setProp(vm.global, '__pakpostRandomWord', bridge);
  } finally {
    bridge.dispose();
  }
  const result = vm.evalCode(`(function(randomWord,nativeBridge){
    delete globalThis.__pakpostRandomWord;
    const getRandomValues = function(target) {
      if (!ArrayBuffer.isView(target) || target instanceof DataView ||
          target instanceof Float32Array || target instanceof Float64Array ||
          !/^(?:Uint|Int|BigInt|BigUint)(?:8|16|32|64)(?:Clamped)?Array$/.test(target.constructor.name)) {
        throw new TypeError('PakPost crypto expects an integer TypedArray');
      }
      const bytes = new Uint8Array(target.buffer,target.byteOffset,target.byteLength);
      if (bytes.length > ${MAX_RANDOM_WORDS}*4) throw new RangeError('Random value limit exceeded');
      for (let i = 0; i < bytes.length;) {
        const value = randomWord();
        if (value === -1) throw new Error('Secure random unavailable or quota exhausted');
        for(let j=0;j<4&&i<bytes.length;j++,i++)bytes[i]=(value>>>(j*8))&255;
      }
      return target;
    };
    ${native?sandboxNativeCryptoGuest:sandboxCryptoGuest}
    Object.defineProperty(globalThis, 'crypto', {
      value: Object.freeze({getRandomValues,randomUUID,subtle}), writable: false, configurable: false
    });
  })(globalThis.__pakpostRandomWord,globalThis.__pakpostAsyncBridge);`, 'pakpost-random.js');
  if (result.error) {
    let message;
    try { message = vm.dump(result.error); }
    finally { result.error.dispose(); }
    throw new Error('Cannot initialize sandbox random: ' + JSON.stringify(message));
  }
  result.value.dispose();
}
