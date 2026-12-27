'use client';

import {useEffect, useId, useRef, useState} from 'react';
import {ChevronDown, LogOut, UserRound} from 'lucide-react';
import {getSupabase} from '../lib/supabase';
import {agentMediaUrl} from '../lib/agent-profile';
import {ownWorkspaceMediaPath, workspaceInitials, workspaceOfficeLogo} from '../lib/workspace-header-243';

type Identity = {name: string; headshot: string; office: string; logo: string};
type Profile = {full_name?: string; headshot_path?: string; logo_path?: string};
type Office = {name?: string};
type Props = {
  userId: string;
  name: string;
  isBrokerageAdmin: boolean;
  onProfile: () => void;
  onSignOut: () => void | Promise<void>;
};

function BrandImage({src, alt, fallback}: {src: string; alt: string; fallback: string}) {
  const [failed, setFailed] = useState('');
  return src && failed !== src
    ? <img src={src} alt={alt} onError={() => setFailed(src)} />
    : <span>{fallback}</span>;
}

/** The existing signed-in user's display identity; never controls authorization. */
export default function WorkspaceAccountMenu({userId, name, isBrokerageAdmin, onProfile, onSignOut}: Props) {
  const [identity, setIdentity] = useState<Identity>({name, headshot: '', office: '', logo: ''});
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const trigger = useRef<HTMLButtonElement>(null);
  const menuId = useId();

  useEffect(() => {
    const db = getSupabase();
    if (!db) return;
    let live = true;
    let sequence = 0;
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
    async function load() {
      if (!db) return;
      const request = ++sequence;
      try {
        const [profile, membership] = await Promise.all([
          db.from('agent_workspace_profiles').select('full_name,headshot_path,logo_path').eq('user_id', userId).maybeSingle(),
          db.from('brokerage_members').select('brokerage_id,brokerages(name)').eq('user_id', userId).maybeSingle(),
        ]);
        if (!live || request !== sequence) return;
        const p = (profile.error ? null : profile.data) as Profile | null;
        const member = membership.error ? null : membership.data;
        const officeData = member?.brokerages as unknown as Office | Office[] | null | undefined;
        const office = (Array.isArray(officeData) ? officeData[0]?.name : officeData?.name) || '';
        // Agent logo is the existing approved branding image, not a new upload or shared account lookup.
        const next = {
          name: p?.full_name?.trim() || name,
          headshot: agentMediaUrl(url, ownWorkspaceMediaPath(userId, p?.headshot_path)),
          office,
          logo: member?.brokerage_id ? agentMediaUrl(url, ownWorkspaceMediaPath(userId, p?.logo_path)) : '',
        };
        setIdentity(next);
        // Office branding is already restricted to verified administrators. Do not extend that access.
        if (isBrokerageAdmin && member?.brokerage_id) {
          const brand = await db.rpc('rv188_brand_get', {p_brokerage: member.brokerage_id});
          if (!live || request !== sequence || brand.error) return;
          const logo = workspaceOfficeLogo(brand.data);
          if (logo) setIdentity({...next, logo});
        }
      } catch {
        // Cosmetic branding must never prevent opening the authenticated workspace.
      }
    }
    void load();
    window.addEventListener('realvolt:agent-marketing-profile-updated', load);
    window.addEventListener('focus', load);
    return () => {
      live = false;
      window.removeEventListener('realvolt:agent-marketing-profile-updated', load);
      window.removeEventListener('focus', load);
    };
  }, [userId, name, isBrokerageAdmin]);

  useEffect(() => {
    if (!open) return;
    const outside = (event: PointerEvent) => {
      if (event.target instanceof Node && !root.current?.contains(event.target)) setOpen(false);
    };
    const escape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        setOpen(false);
        trigger.current?.focus();
      }
    };
    document.addEventListener('pointerdown', outside);
    document.addEventListener('keydown', escape);
    return () => {
      document.removeEventListener('pointerdown', outside);
      document.removeEventListener('keydown', escape);
    };
  }, [open]);

  function closeAnd(action: () => void | Promise<void>) {
    setOpen(false);
    trigger.current?.focus();
    void action();
  }

  return <>
    {(identity.office || identity.logo) && <div className="rv-header-brokerage" title={identity.office || 'Brokerage branding'}>
      <BrandImage src={identity.logo} alt={identity.office ? identity.office + ' logo' : 'Brokerage logo'} fallback={identity.office || 'Brokerage'} />
    </div>}
    <div className="rv-header-account" ref={root} onBlur={event => {
      if (event.relatedTarget instanceof Node && !event.currentTarget.contains(event.relatedTarget)) setOpen(false);
    }}>
      <button ref={trigger} type="button" className="rv-profile-trigger" aria-label="Account menu" aria-expanded={open} aria-controls={menuId} onClick={() => setOpen(value => !value)}>
        <span className="rv-header-avatar" aria-hidden="true"><BrandImage src={identity.headshot} alt="" fallback={workspaceInitials(identity.name)} /></span>
        <ChevronDown size={15} aria-hidden="true" />
      </button>
      <div id={menuId} className="rv-profile-dropdown" hidden={!open}>
        <div className="rv-account-name">{identity.name}</div>
        <button type="button" className="rv-profile-action" onClick={() => closeAnd(onProfile)}><UserRound size={17} aria-hidden="true" /> My profile &amp; billing</button>
        <button type="button" className="rv-profile-action rv-logout-action" onClick={() => closeAnd(onSignOut)}><LogOut size={17} aria-hidden="true" /> Logout</button>
      </div>
    </div>
  </>;
}
