import type {ReactNode} from 'react';
import RealVoltLogo from './RealVoltLogo';
import styles from './RealVoltFooter.module.css';
import {realVoltSupportEmail,realVoltSupportLink} from '../../lib/realvolt-public-contact';

const supportLinks = [
  {label:'Help Centre',href:'/help/'},
  {label:'Support',href:'/help/#contact'},
  {label:'Privacy',href:'/help/#privacy'},
  {label:'Terms',href:'/help/#terms'},
] as const;

const publicGroups = [
  {heading:'Platform', links:[
    {label:'CRM & Pipeline',href:'/technology/crm/'},
    {label:'Transactions',href:'/technology/transactions/'},
    {label:'SignVolt',href:'/technology/signvolt/'},
    {label:'Social Studio & Websites',href:'/technology/marketing/'},
    {label:'Brokerage Operations',href:'/technology/brokerage/'},
  ]},
  {heading:'Company', links:[
    {label:'Explore the platform',href:'/#platform'},
    {label:'Solutions',href:'/#solutions'},
    {label:'Plans & Pricing',href:'/#pricing'},
    {label:'Log in',href:'/login/'},
    {label:'Help Centre',href:'/help/'},
    {label:'Contact Support',href:'/help/#contact'},
  ]},
  {heading:'Privacy & legal', links:[
    {label:'Privacy information',href:'/help/#privacy'},
    {label:'Terms of Service information',href:'/help/#terms'},
    {label:'Cookie information',href:'/help/#cookies'},
  ]},
] as const;

export default function RealVoltFooter({variant,workspaceActions}:{variant:'public'|'workspace';workspaceActions?:ReactNode}) {
  const copyright = '© '+new Date().getUTCFullYear()+' RealVolt. All rights reserved.';
  if (variant === 'workspace') {
    return <footer className={styles.workspaceFooter} aria-label="Workspace footer">
      <span suppressHydrationWarning>{copyright}</span>
      <nav aria-label="Workspace help and legal">
        {workspaceActions}
        {supportLinks.map(link=><a key={link.href} href={link.href} target="_blank" rel="noopener noreferrer" aria-label={link.label+' (opens in a new tab)'}>{link.label}</a>)}
      </nav>
    </footer>;
  }

  return <footer className={styles.publicFooter} aria-label="RealVolt footer">
    <div className={styles.inner}>
      <div className={styles.columns}>
        <div className={styles.brand}>
          <a className={styles.wordmark} href="/" aria-label="RealVolt homepage"><RealVoltLogo size="medium" onDark/></a>
          <p>Real estate. Powerhouse.</p>
          <a className={styles.email} href={realVoltSupportLink('RealVolt support request')}>{realVoltSupportEmail}</a>
        </div>
        {publicGroups.map(group=><nav key={group.heading} className={styles.group} aria-label={'Footer '+group.heading}>
          <h2>{group.heading}</h2>
          <ul>{group.links.map(link=><li key={link.href}><a href={link.href}>{link.label}</a></li>)}</ul>
        </nav>)}
      </div>
      <div className={styles.bottom}>
        <span suppressHydrationWarning>{copyright}</span>
        <a href="#top">Back to top ↑</a>
      </div>
    </div>
  </footer>;
}
