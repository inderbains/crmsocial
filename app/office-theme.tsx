
'use client';

import './workspace-theme-157.css';
import './workspace-theme-158.css';
import './workspace-glass-266.css';

import { useEffect } from 'react';
import type {SupabaseClient} from '@supabase/supabase-js';
import { getSupabase } from '../lib/supabase';

export const defaultAppearance = {
  primary_color: '#193e32',
  accent_color: '#da2c00',
  background_color: '#f6f7f2'
};

export type Appearance = typeof defaultAppearance & {
  panel_color?: string | null;
};

export function applyAppearance(a: Appearance) {
  const root = document.documentElement;

  const safe = (s: string, f: string) =>
    /^#[0-9a-f]{6}$/i.test(s) ? s : f;

  const primary = safe(
    a.primary_color,
    defaultAppearance.primary_color
  );

  const accent = safe(
    a.accent_color,
    defaultAppearance.accent_color
  );

  const bg = safe(
    a.background_color,
    defaultAppearance.background_color
  );

  const soft =
    primary.toLowerCase() === '#193e32'
      ? '#e7eddf'
      : '#' +
        [1, 3, 5]
          .map(i =>
            Math.round(
              parseInt(primary.slice(i, i + 2), 16) * 0.1 +
              255 * 0.9
            )
              .toString(16)
              .padStart(2, '0')
          )
          .join('');

  const panel = safe(a.panel_color || '', soft);

  function ink(hex: string) {
    const [r, g, b] = [1, 3, 5].map(i => {
      const v = parseInt(hex.slice(i, i + 2), 16) / 255;

      return v <= 0.04045
        ? v / 12.92
        : ((v + 0.055) / 1.055) ** 2.4;
    });

    return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.179
      ? '#13221e'
      : '#ffffff';
  }

  // Keep the actual selected accent for existing brand and non-app controls.
  const icon = accent;

  // Application tiles use a darker theme colour with a white symbol.
  // Classic Green keeps RealVolt's original orange-red app icons.
  // Luxury Gold uses the gold accent instead of its nearly black primary.
  const classic = primary.toLowerCase() === '#193e32';
  const gold = primary.toLowerCase() === '#292929' && accent.toLowerCase() === '#b38b36';
  const appIconSource = gold ? accent : primary;
  const darken = (hex: string, factor: number) => '#' + [1, 3, 5]
    .map(i => Math.floor(parseInt(hex.slice(i, i + 2), 16) * factor).toString(16).padStart(2, '0'))
    .join('');
  let appIcon = classic ? '#da2c00' : darken(appIconSource, 0.86);
  // Custom light palettes must also have enough contrast for a white symbol.
  while (ink(appIcon) !== '#ffffff') appIcon = darken(appIcon, 0.86);

  const variables = {
    '--rv-module-icon': icon,
    '--rv-module-icon-ink': ink(icon),
    '--rv-glass-app-icon': appIcon,

    '--green': primary,
    '--orange': accent,

    '--primary-ink': ink(primary),
    '--accent-ink': ink(accent),

    '--bg': bg,
    '--theme-soft': panel,
    '--rv-workspace-sage': panel,

    '--brand-dark': primary,
    '--brand-accent': accent,

    '--rv-panel-ink': ink(panel),
    '--workspace-ink': ink(bg)
  };

  for (const [key, value] of Object.entries(variables)) {
    root.style.setProperty(key, value);
  }

  root.classList.add('office-theme');
}

export async function loadAppearance(userId: string,database?:SupabaseClient) {
  const db = database??getSupabase();

  if (!db || !userId) {
    return {
      personal: null,
      base: defaultAppearance as Appearance
    };
  }

  const [p, m] = await Promise.all([
    db
      .from('rv_personal_appearance')
      .select(
        'primary_color,accent_color,background_color,panel_color'
      )
      .eq('user_id', userId)
      .maybeSingle(),

    db
      .from('brokerage_members')
      .select('brokerage_id')
      .eq('user_id', userId)
      .maybeSingle()
  ]);

  if (m.error) throw m.error;

  const a = m.data
    ? await db
        .from('office_appearance')
        .select(
          'primary_color,accent_color,background_color'
        )
        .eq('brokerage_id', m.data.brokerage_id)
        .maybeSingle()
    : null;

  if (a?.error) throw a.error;

  return {
    personal: p.data as Appearance | null,
    base: (a?.data || defaultAppearance) as Appearance,
    error: p.error
  };
}

export default function OfficeTheme({
  userId,database
}: {
  userId: string | null;
  database?:SupabaseClient;
}) {
  useEffect(() => {
    let live = true;
    let seq = 0;

    applyAppearance(defaultAppearance);

    async function load() {
      const n = ++seq;

      try {
        const a = await loadAppearance(userId || '',database);

        if (live && n === seq) {
          applyAppearance(a.personal || a.base);
        }
      } catch {
        if (live && n === seq) {
          applyAppearance(defaultAppearance);
        }
      }
    }

    void load();

    window.addEventListener('realvolt:theme', load);
    window.addEventListener('focus', load);

    return () => {
      live = false;

      window.removeEventListener('realvolt:theme', load);
      window.removeEventListener('focus', load);

      applyAppearance(defaultAppearance);
    };
  }, [userId,database]);

  return null;
}
