import { CHAPTERS } from '../film/chapters';
import { setState } from '../lib/store';
import { Wordmark } from './Wordmark';

/** Shown without WebGL2: the same story as large stills rendered from the real scene. */
export function Fallback() {
  return (
    <main className="fallback">
      <header><Wordmark /><p>Your browser cannot open the 3D film, so here are its key frames.</p></header>
      <h1 className="sr">AETHER 01. Beyond Gravity</h1>
      {CHAPTERS.map((c, i) => (
        <section key={c.id}>
          <img src={`${import.meta.env.BASE_URL}stills/${c.id}.jpg`} width={1600} height={900} alt={ALT[i]} loading={i ? 'lazy' : 'eager'} />
          <p className="tech">{c.index} {c.name}</p>
          <h2>{c.headline.join(' ')}</h2>
          {c.copy && <p>{c.copy}</p>}
        </section>
      ))}
      <button type="button" className="btn btn--solid" onClick={() => setState({ form: true })}>Request an invitation</button>
    </main>
  );
}
const ALT = ['A titanium fragment floats in dark space', 'Precision components form a vortex', 'The assembled AETHER 01 floats in darkness', 'Copper windings of the rear drive unit', 'The car faces the camera with its lights on, an eclipse behind it', 'The car crosses a reflective plain below silver mountains', 'The car stands on a white circular platform'];
