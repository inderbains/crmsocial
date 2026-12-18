export const technologyProducts = [
  {
    slug: 'crm', name: 'CRM & Pipeline', eyebrow: 'Relationships, organized.',
    heading: 'From first hello to your next closing.',
    description: 'Keep the people behind every opportunity in focus. See your leads, follow-ups and deals together, with a workspace that belongs to you.',
    benefits: ['Private contacts and lead pipeline', 'Follow-up tasks and reminders', 'A clear view of your next opportunity'],
    detail: 'Your day starts with clarity: know who to call, what needs attention and which conversations are moving forward. Keep your personal CRM separate from brokerage operations.',
    plan: 'agent',
  },
  {
    slug: 'transactions', name: 'Transactions', eyebrow: 'Clarity at every step.',
    heading: 'Move a deal forward with confidence.',
    description: 'Follow the transaction from listing or offer through document submission, review and completion — without losing track of the details.',
    benefits: ['Organized transaction milestones', 'Document requirements and submissions', 'Brokerage review and closing workflows'],
    detail: 'Connect your transaction records with required documents and the brokerage review process. Keep deal milestones and outstanding work visible so you know what comes next.',
    plan: 'brokerage',
  },
  {
    slug: 'signvolt', name: 'SignVolt', eyebrow: 'Signatures, simplified.',
    heading: 'The next signature is one step away.',
    description: 'Prepare your documents, send signature requests and follow the signing process in a dedicated digital workspace.',
    benefits: ['Prepare and send signature requests', 'Track signing progress', 'Keep completed documents organized'],
    detail: 'SignVolt brings document preparation and signing requests into your RealVolt workspace. Stay organized from the first document to its completed copy.',
    plan: 'agent',
  },
  {
    slug: 'marketing', name: 'Marketing & Websites', eyebrow: 'Make your brand move.',
    heading: 'Turn every listing into an experience.',
    description: 'Create social content, publish your agent website and capture open house visitors, all while keeping your own professional brand front and centre.',
    benefits: ['Social Studio and content calendar', 'Agent website and property pages', 'Open house visitor capture with QR registration'],
    detail: 'Bring your listing photos, professional profile and marketing activity together. Create branded content and use your open house registration to keep visitor details organized.',
    plan: 'agent',
  },
  {
    slug: 'brokerage', name: 'Brokerage Operations', eyebrow: 'A connected office.',
    heading: 'Give your brokerage a clearer picture.',
    description: 'Manage your agent roster, submitted transactions, back-office workflows, trust and commission records. Agents keep their own private workspaces.',
    benefits: ['Agent management and onboarding', 'Transaction compliance and Back Office', 'Trust and commission workflows'],
    detail: 'Support your office from one place while preserving each agent’s private workspace. Review submitted transactions, maintain brokerage records and coordinate the closing process.',
    plan: 'brokerage',
  },
] as const;

export type TechnologyProduct = (typeof technologyProducts)[number];
export type TechnologySlug = TechnologyProduct['slug'];
