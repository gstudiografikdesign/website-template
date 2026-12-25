import { useEffect, useRef, useState } from 'react';
import { DEMO, submit, validate, type Errors, type Invitation } from '../lib/invitation';
import { lock } from '../lib/scroll';
import { getState, setState, useStore } from '../lib/store';
import { PAINTS, WHEELS } from '../vehicle/vehicle.config';

const EMPTY: Invitation = { name: '', email: '', country: '', message: '', consent: false };

export function InvitationForm() {
  const open = useStore((s) => s.form), paint = useStore((s) => s.paint), wheel = useStore((s) => s.wheel);
  const ref = useRef<HTMLDialogElement>(null), done = useRef<HTMLHeadingElement>(null);
  const [v, setV] = useState(EMPTY), [err, setErr] = useState<Errors>({}), [state, setSt] = useState<'idle' | 'busy' | 'sent' | 'failed'>('idle'), [trap, setTrap] = useState('');

  useEffect(() => {
    const d = ref.current!;
    if (open && !d.open) { d.showModal(); lock(true); }
    if (!open && d.open) { d.close(); if (getState().mode === 'film') lock(false); if (state === 'sent') { setSt('idle'); setV(EMPTY); } }
  }, [open, state]);
  useEffect(() => { if (state === 'sent') done.current?.focus(); }, [state]);

  const set = <K extends keyof Invitation>(k: K, x: Invitation[K]) => { const n = { ...v, [k]: x }; setV(n); if (err[k]) setErr((e) => ({ ...e, [k]: validate(n)[k] })); };
  const send = async (e: React.FormEvent) => {
    e.preventDefault();
    const x = validate(v); setErr(x);
    const first = Object.keys(x)[0];
    if (first) { ref.current?.querySelector<HTMLElement>(`[name="${first}"]`)?.focus(); return; }
    setSt('busy');
    try { await submit({ ...v, finish: PAINTS[paint].name, wheel: WHEELS[wheel].name, website: trap }); setSt('sent'); } catch { setSt('failed'); }
  };
  const field = (k: 'name' | 'email' | 'country', label: string, type: string, auto: string, max: number) => (
    <div className="field">
      <label htmlFor={`f-${k}`}>{label}</label>
      <input id={`f-${k}`} name={k} type={type} autoComplete={auto} maxLength={max} value={v[k]} onChange={(e) => set(k, e.target.value)} onBlur={() => v[k] && setErr((q) => ({ ...q, [k]: validate(v)[k] }))} aria-invalid={!!err[k]} aria-describedby={err[k] ? `e-${k}` : undefined} />
      <p className="field__err" id={`e-${k}`} role={err[k] ? 'alert' : undefined}>{err[k]}</p>
    </div>
  );
  return (
    <dialog ref={ref} className="invite" aria-labelledby="invite-title" data-lenis-prevent onClose={() => setState({ form: false })}>
      <button type="button" className="invite__close tech" onClick={() => setState({ form: false })}>Close</button>
      {state === 'sent' ? (
        <div className="invite__done">
          <h2 id="invite-title" ref={done} tabIndex={-1}>{DEMO ? 'Demo complete.' : 'Thank you.'}</h2>
          <p>{DEMO ? 'The form works, but no backend is connected. Your details were not sent or stored.' : 'Your request has reached us. We will reply by email.'}</p>
        </div>
      ) : (
        <form onSubmit={send} noValidate>
          <h2 id="invite-title">Request an invitation</h2>
          {DEMO && <p className="invite__demo" role="note"><strong>Demo mode.</strong> No backend is connected. Nothing you enter leaves this page.</p>}
          <p className="invite__spec">Your configuration: {PAINTS[paint].name} with {WHEELS[wheel].name} wheels.</p>
          {field('name', 'Full name', 'text', 'name', 80)}
          {field('email', 'Email', 'email', 'email', 160)}
          {field('country', 'Country', 'text', 'country-name', 80)}
          <div className="field">
            <label htmlFor="f-message">Message, optional</label>
            <textarea id="f-message" name="message" rows={2} maxLength={600} value={v.message} onChange={(e) => set('message', e.target.value)} />
          </div>
          <div className="trap" aria-hidden="true"><label>Website<input tabIndex={-1} autoComplete="off" value={trap} onChange={(e) => setTrap(e.target.value)} /></label></div>
          <label className="check"><input type="checkbox" name="consent" checked={v.consent} onChange={(e) => set('consent', e.target.checked)} aria-invalid={!!err.consent} aria-describedby={err.consent ? 'e-consent' : undefined} /><span>You may use these details to reply to my request.</span></label>
          <p className="field__err" id="e-consent" role={err.consent ? 'alert' : undefined}>{err.consent}</p>
          {state === 'failed' && <p className="field__err" role="alert">The request could not be delivered. Please try again.</p>}
          <button className="btn btn--solid" type="submit" disabled={state === 'busy'}>{state === 'busy' ? 'Sending' : DEMO ? 'Send demo request' : 'Send request'}</button>
        </form>
      )}
    </dialog>
  );
}
