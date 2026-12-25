import { CHAPTERS } from '../film/chapters';

/** Real document outline. The visible headlines are rendered as geometry, these stay readable for assistive technology. */
export function FilmCopy() {
  return (
    <>
      <main className="sr" id="story">
        <h1>AETHER 01. Beyond Gravity</h1>
        {CHAPTERS.map((c) => <section key={c.id} aria-label={c.name}><h2>{c.headline.join(' ')}</h2>{c.copy && <p>{c.copy}</p>}</section>)}
        <p>Concept specifications: 1,200 horsepower. 0 to 100 kilometres per hour in 2.1 seconds. 350 kilometres per hour. 900 volt architecture.</p>
      </main>
      <div className="copy" aria-hidden="true">
        <p data-copy="beginning">Before motion, there was possibility.</p>
        <p data-copy="origin">Precision begins at the smallest scale.</p>
        <p data-copy="creation">Nine systems. One exact position each.</p>
      </div>
      <div className="notes" aria-hidden="true">
        <Note id="power" count={1200} unit="HP" label="Dual motor rear axle" />
        <Note id="architecture" count={900} unit="V Architecture" label="Hairpin windings, copper" />
        <Note id="range" count={350} unit="KM/H" label="Structural cell pack" />
        <Note id="acceleration" pre="0–100 KM/H in" count={2.1} dec={1} unit="S" label="Front axle drive unit" />
      </div>
    </>
  );
}

function Note({ id, count, dec, unit, label, pre }: { id: string; count: number; dec?: number; unit: string; label: string; pre?: string }) {
  return (
    <div className="note" id={`note-${id}`}>
      <i className="note__dot" /><i className="note__line" />
      <div className="note__body">
        <p className="note__val">{pre && <small>{pre}</small>}<span data-count={count} data-dec={dec ?? 0}>0</span><small>{unit}</small></p>
        <p className="tech">{label}</p>
        <p className="tech dim">Concept figure</p>
      </div>
    </div>
  );
}
