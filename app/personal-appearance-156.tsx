
'use client';

import { useEffect, useState } from 'react';
import { getSupabase } from '../lib/supabase';
import {
  applyAppearance,
  defaultAppearance,
  loadAppearance,
  type Appearance
} from './office-theme';



const presets = [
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
;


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
        Personal colours for your account only.{' '}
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
        <div
          className="crm-form-grid"
          style={{
            display: 'grid',
            gridTemplateColumns:
              'repeat(auto-fit, minmax(min(100%, 160px), 1fr))',
            gap: 10
          }}
        >
          {presets.map(
            ([name, primary, accent, panel, bg]) => (
              <button
                type="button"
                className="btn"
                key={name}
                onClick={() =>
                  update({
                    ...defaultAppearance,
                    primary_color: primary,
                    accent_color: accent,
                    panel_color: panel,
                    background_color: bg
                  })
                }
              >
                <span
                  style={{
                    display: 'inline-flex',
                    width: 30,
                    height: 24,
                    borderRadius: 5,
                    background: panel,
                    padding: 3,
                    gap: 2,
                    overflow: 'hidden',
                    flexShrink: 0
                  }}
                >
                  <span
                    style={{
                      flex: 1,
                      borderRadius: 2,
                      background: primary
                    }}
                  />
                  <span
                    style={{
                      flex: 1,
                      borderRadius: 2,
                      background: accent
                    }}
                  />
                </span>

                {name}
              </button>
            )
          )}
        </div>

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
