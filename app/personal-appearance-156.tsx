
'use client';

import { useEffect, useState } from 'react';
import { getSupabase } from '../lib/supabase';
import {
  applyAppearance,
  defaultAppearance,
  loadAppearance,
  type Appearance
} from './office-theme';



const originalPresets = [
  ['Classic Green', '#193e32', '#da2c00', '#e7eddf', '#f6f7f2'],
  ['Royal Blue', '#194b8c', '#194b8c', '#e2ebf8', '#f4f7fb'],
  ['Midnight', '#303b4c', '#303b4c', '#e0e5ed', '#f4f5f7'],
  ['Warm Sand', '#795a37', '#795a37', '#eee4d3', '#faf7f2'],
  ['Modern Purple', '#63438c', '#63438c', '#ede5f5', '#f8f5fb'],
  ['Ocean Teal', '#17666b', '#17666b', '#deeeee', '#f3f8f8'],
  ['Luxury Gold', '#292929', '#b38b36', '#eee7d6', '#faf9f5'],
  ['Burgundy', '#722f46', '#963e5b', '#f0e1e6', '#fcf6f8'],
  ['Executive Navy', '#172c49', '#47688e', '#e0e7f0', '#f3f6fa']
];
const glassPresets = [
  ['Silver Glass', '#303947', '#586579', '#e9edf3', '#f6f7fa'],
  ['Glacier Blue', '#245884', '#487eaf', '#dbeaf7', '#f2f7fc'],
  ['Lavender Glass', '#654b92', '#8671ba', '#e9e2f7', '#f9f6ff'],
  ['Rose Quartz', '#875066', '#b67187', '#f4e0e8', '#fff6f9'],
  ['Emerald Glass', '#216653', '#349379', '#ddf2e9', '#f1fbf7'],
  ['Copper Glass', '#805139', '#bc7953', '#f2e2d4', '#fdf7f1'],
  ['Graphite Glass', '#34313e', '#777285', '#e4e1e9', '#f6f5f8']
];


const fields = [
  ['primary_color', 'Primary colour'],
  ['accent_color', 'Accent colour'],
  ['background_color', 'Page background'],
  ['panel_color', 'Workspace panel colour']
] as const;

const valid = (v: string) => /^#[0-9a-f]{6}$/i.test(v);

export default function PersonalAppearance({
  userId,
  notify
}: {
  userId: string;
  notify: (s: string) => void;
}) {
  const [value, setValue] =
    useState<Appearance>(defaultAppearance);

  const [busy, setBusy] = useState(false);
  const [ready, setReady] = useState(false);
  const [error, setError] = useState('');
  const [custom, setCustom] = useState(false);

  useEffect(() => {
    let live = true;

    loadAppearance(userId)
      .then(a => {
        if (!live) return;

        if (a.error) {
          setError(
            'Personal theme storage is unavailable. Check migration 156.'
          );
          return;
        }

        setValue(a.personal || a.base);
        setCustom(!!a.personal);
        setReady(true);
      })
      .catch(() => {
        if (live) {
          setError(
            'Unable to load theme settings. Refresh to retry.'
          );
        }
      });

    return () => {
      live = false;
      window.dispatchEvent(new Event('realvolt:theme'));
    };
  }, [userId]);

  const update = (a: Appearance) => {
    setValue(a);
    applyAppearance(a);
  };

  async function save(reset = false) {
    if (!ready || busy) return;

    const db = getSupabase();
    if (!db) return;

    setBusy(true);

    try {
      const r = reset
        ? await db
            .from('rv_personal_appearance')
            .delete()
            .eq('user_id', userId)
        : await db
            .from('rv_personal_appearance')
            .upsert({
              user_id: userId,
              ...value,
              panel_color: value.panel_color || null
            });

      if (r.error) throw r.error;

      const a = await loadAppearance(userId);

      setValue(a.personal || a.base);
      setCustom(!!a.personal);

      window.dispatchEvent(new Event('realvolt:theme'));

      notify(
        reset
          ? 'Using brokerage or RealVolt default theme.'
          : 'Personal theme saved.'
      );
    } catch {
      notify('Could not save appearance. Please retry.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="panel">
      <h2>Appearance &amp; Theme</h2>

      <p>
        Personal glass colours across your entire workspace.{' '}
        {custom
          ? 'Using your personal override.'
          : 'Using brokerage or RealVolt defaults.'}
      </p>

      {error && <p role="alert">{error}</p>}

      <fieldset
        disabled={!ready || busy}
        style={{
          border: 0,
          padding: 0,
          minWidth: 0
        }}
      >
        {[
          { title: 'Glass palettes', options: glassPresets },
          { title: 'Original palettes', options: originalPresets }
        ].map(group => (
          <div className="rv-theme-group" key={group.title}>
            <h3>{group.title}</h3>
            <div className="rv-theme-grid">
              {group.options.map(([name, primary, accent, panel, bg]) => {
                const selected = value.primary_color.toLowerCase() === primary &&
                  value.accent_color.toLowerCase() === accent &&
                  value.background_color.toLowerCase() === bg &&
                  (value.panel_color || (primary === defaultAppearance.primary_color ? '#e7eddf' : '')).toLowerCase() === panel;
                return (
                  <button type="button" className="btn rv-theme-option" key={name}
                    aria-pressed={selected}
                    onClick={() => update({primary_color: primary, accent_color: accent, panel_color: panel, background_color: bg})}>
                    <span className="rv-theme-swatch" aria-hidden="true"
                      style={{ background: `linear-gradient(145deg, ${bg}, ${panel})`, borderColor: panel }}>
                      <span style={{background: primary}} />
                      <span style={{background: accent}} />
                    </span>
                    <span>{name}</span>
                    {selected && <span className="rv-theme-selected" aria-hidden="true">✓</span>}
                  </button>
                );
              })}
            </div>
          </div>
        ))}

        <div
          className="crm-form-grid"
          style={{ marginTop: 20 }}
        >
          {fields.map(([key, label]) => (
            <label key={key}>
              {label}

              <input
                type="color"
                aria-label={label}
                value={
                  value[key] && valid(value[key]!)
                    ? value[key]!
                    : key === 'panel_color'
                      ? '#e7eddf'
                      : (defaultAppearance as Appearance)[key]
                        || '#e7eddf'
                }
                onChange={e =>
                  update({
                    ...value,
                    [key]: e.target.value
                  })
                }
              />
            </label>
          ))}
        </div>

        <div
          className="actions"
          style={{ marginTop: 16 }}
        >
          <button
            className="btn primary"
            type="button"
            onClick={() => void save()}
          >
            Save personal theme
          </button>

          <button
            className="btn"
            type="button"
            onClick={() => void save(true)}
          >
            Use brokerage / default theme
          </button>

          <button
            className="btn"
            type="button"
            onClick={() => update(defaultAppearance)}
          >
            Preview original RealVolt
          </button>
        </div>
      </fieldset>

      <p className="hint">
        Preview changes are temporary until saved.
        Your theme follows your account, not your brokerage.
        Transaction status colours remain unchanged.
      </p>
    </section>
  );
}
