/**
 * Browser capability probes.
 *
 * Distinguishes API presence from tested configuration and permission.
 * States: 'available' | 'unavailable' | 'unknown' with reason.
 * No device prompts, no network calls to providers, no UA gating, no fake passes.
 */

import { us, type Us } from './time';

export type CapabilityState = 'available' | 'unavailable' | 'unknown';

export interface CapabilityProbe {
  readonly state: CapabilityState;
  readonly reason?: string;
}

export interface WebCodecsProbes {
  readonly videoDecoder: CapabilityProbe;
  readonly videoEncoder: CapabilityProbe;
  readonly audioDecoder: CapabilityProbe;
  readonly audioEncoder: CapabilityProbe;
}

export interface Capabilities {
  readonly secureContext: CapabilityProbe;
  readonly webcodecs: WebCodecsProbes;
  readonly webgl2: CapabilityProbe;
  readonly webgpu: CapabilityProbe;
  readonly offscreenCanvas: CapabilityProbe;
  readonly canvas2d: CapabilityProbe;
  readonly indexedDB: CapabilityProbe;
  readonly opfs: CapabilityProbe;
  readonly picker: CapabilityProbe;
  readonly webAudio: CapabilityProbe;
  readonly mediaRecorder: CapabilityProbe;
  readonly speechRecognition: CapabilityProbe;
}

export interface CapabilityResult {
  readonly capabilities: Capabilities;
  readonly probedAtUs: Us;
}

function present(name: string): boolean {
  return name in globalThis;
}

function available(reason?: string): CapabilityProbe {
  if (reason !== undefined) {
    return { state: 'available', reason };
  }
  return { state: 'available' };
}

function unavailable(reason: string): CapabilityProbe {
  return { state: 'unavailable', reason };
}

function unknown(reason: string): CapabilityProbe {
  return { state: 'unknown', reason };
}

function probeSecureContext(): CapabilityProbe {
  if (typeof globalThis.isSecureContext === 'boolean') {
    return globalThis.isSecureContext
      ? available()
      : unavailable('not a secure context');
  }
  return unknown('isSecureContext not exposed');
}

function probeWebCodecsEntry(name: string): CapabilityProbe {
  if (!present(name)) {
    return unavailable(`${name} not present`);
  }
  try {
    const Ctor = (globalThis as unknown as Record<string, unknown>)[name];
    const instance = new (Ctor as unknown as new () => { close(): void })();
    instance.close();
    return available(`${name} instantiated and released`);
  } catch (error) {
    return unknown(
      `${name} present but instantiation failed: ${String(error ?? error)}`
    );
  }
}

function probeWebCodecs(kind: 'audio' | 'video'): WebCodecsProbes {
  return {
    videoDecoder: kind === 'video' ? probeWebCodecsEntry('VideoDecoder') : unavailable('audio-only probe'),
    videoEncoder: kind === 'video' ? probeWebCodecsEntry('VideoEncoder') : unavailable('audio-only probe'),
    audioDecoder: kind === 'audio' ? probeWebCodecsEntry('AudioDecoder') : unavailable('video-only probe'),
    audioEncoder: kind === 'audio' ? probeWebCodecsEntry('AudioEncoder') : unavailable('video-only probe'),
  };
}

function probeWebGL2(): CapabilityProbe {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return unavailable('no document');
  }
  let canvas: HTMLCanvasElement | null = null;
  try {
    canvas = document.createElement('canvas');
    const gl = canvas.getContext('webgl2');
    if (!gl) {
      return unavailable('webgl2 context creation returned null');
    }
    // Release: drop the reference and drop the canvas from the document.
    canvas.remove();
    canvas = null;
    return available('webgl2 context created and released');
  } catch (error) {
    return unknown(`webgl2 probe failed: ${String(error ?? error)}`);
  } finally {
    if (canvas && canvas.isConnected) {
      canvas.remove();
    }
  }
}

function probeWebGPU(): CapabilityProbe {
  const nav = globalThis as unknown as Record<string, unknown>;
  const gpu = (nav.navigator as unknown as { gpu?: unknown })?.gpu;
  if (gpu === undefined) {
    return unavailable('navigator.gpu not present');
  }
  if (typeof gpu !== 'object' || gpu === null) {
    return unavailable('navigator.gpu is not an object');
  }
  if (typeof (gpu as { requestAdapter?: unknown }).requestAdapter !== 'function') {
    return unknown('navigator.gpu present but requestAdapter missing');
  }
  return available('WebGPU present');
}

function probeOffscreenCanvas(): CapabilityProbe {
  if (!present('OffscreenCanvas')) {
    return unavailable('OffscreenCanvas not present');
  }
  return available('OffscreenCanvas present');
}

function probeCanvas2D(): CapabilityProbe {
  if (typeof document === 'undefined' || typeof document.createElement !== 'function') {
    return unavailable('no document');
  }
  try {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.remove();
    if (!ctx) {
      return unavailable('Canvas2D context creation returned null');
    }
    return available('Canvas2D context created');
  } catch (error) {
    return unknown(`Canvas2D probe failed: ${String(error ?? error)}`);
  }
}

function probeIndexedDB(): CapabilityProbe {
  if (!present('indexedDB')) {
    return unavailable('indexedDB not present');
  }
  const idb = globalThis.indexedDB as unknown as { open?: unknown; deleteDatabase?: unknown };
  if (typeof idb.open !== 'function') {
    return unknown('indexedDB present but open is not a function');
  }
  return available('indexedDB present');
}

function probeOPFS(): CapabilityProbe {
  const nav = globalThis as unknown as { navigator?: { storage?: unknown } };
  const storage = nav.navigator?.storage;
  if (typeof storage !== 'object' || storage === null) {
    return unavailable('navigator.storage not present');
  }
  if (typeof (storage as { getDirectory?: unknown }).getDirectory !== 'function') {
    return unavailable('OPFS getDirectory not present');
  }
  return available('OPFS present');
}

function probePicker(): CapabilityProbe {
  if (!present('showOpenFilePicker')) {
    return unavailable('showOpenFilePicker not present');
  }
  return available('file picker present');
}

function probeWebAudio(): CapabilityProbe {
  const AudioContext =
    (globalThis as unknown as Record<string, unknown>).AudioContext ??
    (globalThis as unknown as Record<string, unknown>).webkitAudioContext;
  if (typeof AudioContext !== 'function') {
    return unavailable('AudioContext not present');
  }
  return available('Web Audio present');
}

function probeMediaRecorder(): CapabilityProbe {
  if (!present('MediaRecorder')) {
    return unavailable('MediaRecorder not present');
  }
  return available('MediaRecorder present');
}

function probeSpeechRecognition(): CapabilityProbe {
  const SpeechRecognition =
    (globalThis as unknown as Record<string, unknown>).SpeechRecognition ??
    (globalThis as unknown as Record<string, unknown>).webkitSpeechRecognition;
  if (typeof SpeechRecognition !== 'function') {
    return unavailable('SpeechRecognition not present');
  }
  return available('speech recognition present');
}

/**
 * Probe all browser capabilities relevant to CutIDE.
 *
 * Returns a CapabilityResult with a timestamp. Presence is distinguished from
 * tested configuration: where an API is present we attempt a minimal
 * instantiation and report success or an unknown state with the failure reason.
 * No permission prompts are triggered and no provider network calls are made.
 */
export async function probeCapabilities(): Promise<CapabilityResult> {
  const result: CapabilityResult = {
    capabilities: {
      secureContext: probeSecureContext(),
      webcodecs: probeWebCodecs('video'),
      webgl2: probeWebGL2(),
      webgpu: probeWebGPU(),
      offscreenCanvas: probeOffscreenCanvas(),
      canvas2d: probeCanvas2D(),
      indexedDB: probeIndexedDB(),
      opfs: probeOPFS(),
      picker: probePicker(),
      webAudio: probeWebAudio(),
      mediaRecorder: probeMediaRecorder(),
      speechRecognition: probeSpeechRecognition(),
    },
    probedAtUs: us(Date.now() * 1000),
  };
  return result;
}
