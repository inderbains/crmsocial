import type {Metadata} from 'next';
import RealVoltLogo from '../../components/rv-brand/RealVoltLogo';
import RealVoltFooter from '../../components/rv-brand/RealVoltFooter';
import styles from './help.module.css';
import {realVoltSupportEmail,realVoltSupportLink} from '../../lib/realvolt-public-contact';

export const metadata: Metadata = {
  title:'Help & information | RealVolt',
  description:'Find RealVolt workspace help, support and policy information.',
};

export default function HelpPage() {
  return <div className={styles.page} id="top">
    <header className={styles.header}>
      <a href="/" aria-label="RealVolt homepage"><RealVoltLogo size="medium"/></a>
      <a href="/login/">Log in</a>
    </header>
    <main className={styles.main}>
      <h1>Help & information</h1>
      <section className={styles.section} aria-labelledby="getting-started">
        <h2 id="getting-started">Using RealVolt</h2>
        <dl className={styles.answers}>
          <dt>How do I open an application?</dt>
          <dd>Sign in, choose My workspace, then select an application card. Each application has its own navigation and a route back to My workspace.</dd>
          <dt>Where do I manage my account?</dt>
          <dd>Select the profile icon in the workspace header to open My profile & billing. Appearance & Theme is in the profile navigation.</dd>
          <dt>Where can I manage email and social accounts?</dt>
          <dd>Open Email Centre for email settings. Social Studio contains social account Connections.</dd>
          <dt>Where do I find agent reports?</dt>
          <dd>Brokerage agents can open Transactions for Agent earnings & fees and the Yearly GST report. Independent agents keep billing in their profile.</dd>
        </dl>
      </section>
      <section className={styles.section} aria-labelledby="tutorials">
        <h2 id="tutorials">Getting started guides</h2>
        <div className={styles.guides}>
          <article><h3>Set up your workspace</h3><ol><li>Open My workspace and follow the getting started checklist.</li><li>Open My profile &amp; billing to complete your details and branding.</li><li>Brokerage administrators can invite agents from Back Office → Agent Management.</li></ol></article>
          <article><h3>Build your CRM</h3><ol><li>Open CRM and select All Contacts.</li><li>Add a new contact and set their stage.</li><li>Use Follow-ups to schedule the next action.</li></ol><video controls preload="none" poster="/realvolt-workspace-poster.webp" aria-label="CRM product overview video" src="/realvolt-crm-motion.mp4"/><p>CRM product overview</p></article>
          <article><h3>Manage a transaction</h3><ol><li>Open Transactions and create a listing or sale.</li><li>Complete required dates and upload the relevant documents.</li><li>Submit the completed package to your brokerage for review. Upcoming milestones appear in your workspace.</li></ol><video controls preload="none" aria-label="Transactions product overview video" src="/realvolt-transactions-motion.mp4"/><p>Transactions product overview</p></article>
          <article><h3>Request a signature</h3><ol><li>Open SignVolt and prepare a document.</li><li>Add signers and place signature fields.</li><li>Send the signing request and track its status.</li></ol><video controls preload="none" aria-label="SignVolt product overview video" src="/realvolt-signvolt-motion.mp4"/><p>SignVolt product overview</p></article>
        </div>
      </section>
      <section className={styles.section} id="contact">
        <h2>Contact Support</h2>
        <p>Signed-in users can open My workspace → Help &amp; Support → Support tickets to report a problem, ask a question or track a response.</p>
        <p>Email <a href={realVoltSupportLink('RealVolt support request')}>{realVoltSupportEmail}</a> for platform support. Do not send passwords, verification codes or client documents by email.</p>
        <p>For brokerage-managed account invitations, office access or transaction approvals, contact your brokerage administrator.</p>
      </section>
      <section className={styles.section} id="privacy">
        <h2>Privacy information</h2>
        <p>An approved platform Privacy Policy has not yet been published on this website.</p>
        <a href={realVoltSupportLink('RealVolt privacy policy request')}>Request privacy information</a>
      </section>
      <section className={styles.section} id="terms">
        <h2>Terms of Service information</h2>
        <p>Approved platform Terms of Service have not yet been published on this website. This page does not replace any agreement you have already accepted.</p>
        <a href={realVoltSupportLink('RealVolt terms of service request')}>Request Terms of Service</a>
      </section>
      <section className={styles.section} id="cookies">
        <h2>Cookie information</h2>
        <p>Approved cookie information has not yet been published on this website.</p>
        <a href={realVoltSupportLink('RealVolt cookie information request')}>Request cookie information</a>
      </section>
    </main>
    <RealVoltFooter variant="public"/>
  </div>;
}
