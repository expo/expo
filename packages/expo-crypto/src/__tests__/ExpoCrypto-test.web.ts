import { webcrypto } from 'crypto';

import * as Crypto from '../Crypto';
import ExpoCrypto from '../ExpoCrypto.web';

// SHA-256 of the ASCII string "abc", from FIPS 180-2 appendix B.1.
const ABC_SHA256 = 'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad';
const ABC = new Uint8Array([0x61, 0x62, 0x63]);

function toHex(buffer: ArrayBuffer): string {
  return Array.from(new Uint8Array(buffer), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

let originalCrypto: PropertyDescriptor | undefined;

// jsdom has no `crypto.subtle`, so each test sets the `subtle` it needs.
function setSubtle(subtle: SubtleCrypto | undefined) {
  const { getRandomValues, randomUUID } = globalThis.crypto;
  Object.defineProperty(globalThis, 'crypto', {
    configurable: true,
    value: {
      getRandomValues: getRandomValues.bind(globalThis.crypto),
      randomUUID: randomUUID.bind(globalThis.crypto),
      subtle,
    },
  });
}

beforeEach(() => {
  originalCrypto = Object.getOwnPropertyDescriptor(globalThis, 'crypto');
});

afterEach(() => {
  if (originalCrypto) {
    Object.defineProperty(globalThis, 'crypto', originalCrypto);
  } else {
    delete (globalThis as any).crypto;
  }
});

describe('digestAsync', () => {
  it('resolves with the digest when WebCrypto is available', async () => {
    setSubtle(webcrypto.subtle as SubtleCrypto);
    const result = await ExpoCrypto.digestAsync('SHA-256', ABC.buffer);
    expect(toHex(result)).toBe(ABC_SHA256);
  });

  describe('on an insecure origin, where crypto.subtle is undefined', () => {
    beforeEach(() => {
      setSubtle(undefined);
    });

    // Callers chain `.then`/`.catch` on the result, so the error must arrive as a rejection.
    it('rejects with ERR_CRYPTO_UNAVAILABLE instead of throwing synchronously', async () => {
      let promise: Promise<ArrayBuffer> | undefined;
      expect(() => {
        promise = ExpoCrypto.digestAsync('SHA-256', ABC.buffer);
      }).not.toThrow();
      await expect(promise).rejects.toMatchObject({
        code: 'ERR_CRYPTO_UNAVAILABLE',
        message: 'Access to the WebCrypto API is restricted to secure origins (localhost/https).',
      });
    });

    it('makes Crypto.digest() reject with ERR_CRYPTO_UNAVAILABLE', async () => {
      await expect(Crypto.digest(Crypto.CryptoDigestAlgorithm.SHA256, ABC)).rejects.toMatchObject({
        code: 'ERR_CRYPTO_UNAVAILABLE',
      });
    });
  });
});
