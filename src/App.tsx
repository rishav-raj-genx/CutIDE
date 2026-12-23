import type { ReactElement } from 'react';
import { useState, useEffect } from 'react';
import { probeCapabilities, type Capabilities } from './capabilities';

function probeRow(label: string, probe: { state: string; reason?: string }): ReactElement {
  const icon = probe.state === 'available' ? '✓' : probe.state === 'unavailable' ? '✗' : '?';
  return (
    <div key={label} className="flex items-center justify-between py-0.5 px-2 text-xs border-b border-border-charcoal last:border-0">
      <span className="text-text-muted">{label}</span>
      <div className="flex items-center gap-1">
        <span className="text-text">{icon}</span>
        {probe.reason && <span className="text-text-muted">{probe.reason}</span>}
      </div>
    </div>
  );
}

function DiagnosticsPane({ capabilities }: { capabilities: Capabilities }): ReactElement {
  const { webcodecs } = capabilities;
  return (
    <section
      aria-label="Capability diagnostics"
      className="mt-3 p-3 border-t border-border-charcoal bg-charcoal-2"
    >
      <h3 className="sr-only">Capability diagnostics</h3>
      <dl className="grid grid-cols-2 gap-1 text-xs">
        <dt className="text-text-muted">Secure context</dt>
        <dd>{probeRow('secure context', capabilities.secureContext)}</dd>
        <dt className="text-text-muted">Video decoder</dt>
        <dd>{probeRow('video decoder', webcodecs.videoDecoder)}</dd>
        <dt className="text-text-muted">Video encoder</dt>
        <dd>{probeRow('video encoder', webcodecs.videoEncoder)}</dd>
        <dt className="text-text-muted">Audio decoder</dt>
        <dd>{probeRow('audio decoder', webcodecs.audioDecoder)}</dd>
        <dt className="text-text-muted">Audio encoder</dt>
        <dd>{probeRow('audio encoder', webcodecs.audioEncoder)}</dd>
        <dt className="text-text-muted">WebGL2</dt>
        <dd>{probeRow('webgl2', capabilities.webgl2)}</dd>
        <dt className="text-text-muted">WebGPU</dt>
        <dd>{probeRow('webgpu', capabilities.webgpu)}</dd>
        <dt className="text-text-muted">OffscreenCanvas</dt>
        <dd>{probeRow('offscreen canvas', capabilities.offscreenCanvas)}</dd>
        <dt className="text-text-muted">Canvas2D</dt>
        <dd>{probeRow('canvas2d', capabilities.canvas2d)}</dd>
        <dt className="text-text-muted">IndexedDB</dt>
        <dd>{probeRow('indexeddb', capabilities.indexedDB)}</dd>
        <dt className="text-text-muted">OPFS</dt>
        <dd>{probeRow('opfs', capabilities.opfs)}</dd>
        <dt className="text-text-muted">File picker</dt>
        <dd>{probeRow('picker', capabilities.picker)}</dd>
        <dt className="text-text-muted">Web Audio</dt>
        <dd>{probeRow('webaudio', capabilities.webAudio)}</dd>
        <dt className="text-text-muted">MediaRecorder</dt>
        <dd>{probeRow('mediarecorder', capabilities.mediaRecorder)}</dd>
        <dt className="text-text-muted">Speech recognition</dt>
        <dd>{probeRow('speech', capabilities.speechRecognition)}</dd>
      </dl>
    </section>
  );
}

export function App(): ReactElement {
  const [capabilities, setCapabilities] = useState<Capabilities | null>(null);

  useEffect(() => {
    let mounted = true;
    probeCapabilities().then((result) => {
      if (mounted) {
        setCapabilities(result.capabilities);
      }
    });
    return () => {
      mounted = false;
    };
  }, []);

  return (
    <div className="workbench">
      <header className="border-b border-border-charcoal bg-charcoal-2 p-3">
        <h2 className="sr-only">Command header</h2>
        <div className="flex items-center gap-2">
          <button
            type="button"
            className="focus-visible-ring text-text-muted hover:text-text"
            aria-label="Open commands"
          >
            K
          </button>
        </div>
      </header>

      <div className="body">
        <nav
          aria-label="Library"
          className="library p-3 border-b border-border-charcoal"
        >
          <h3 className="sr-only">Library</h3>
          <p className="text-sm text-text-muted">
            No media imported. Import assets to build the library.
          </p>
        </nav>

        <main aria-label="Stage" className="stage p-4">
          <h3 className="sr-only">Stage</h3>
          <p className="text-sm text-text-muted">
            Empty stage. Select an asset from the library to begin editing.
          </p>
        </main>

        <aside
          aria-label="Inspector"
          className="inspector p-3 border-b border-border-charcoal"
        >
          <h3 className="sr-only">Inspector</h3>
          <p className="text-sm text-text-muted">
            No selection. Select a clip or the stage to inspect properties.
          </p>
          {capabilities !== null && <DiagnosticsPane capabilities={capabilities} />}
          {capabilities === null && (
            <p className="text-sm text-text-muted">
              Probing capabilities…
            </p>
          )}
        </aside>
      </div>

      <footer
        aria-label="Timeline"
        className="timeline p-3 border-t border-border-charcoal"
      >
        <h3 className="sr-only">Timeline</h3>
        <p className="text-sm text-text-muted tabular-nums">
          00:00.000 &mdash; 00:00.000
        </p>
      </footer>
    </div>
  );
}
