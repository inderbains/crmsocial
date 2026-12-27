// Public, owner-approved platform support address. Never use as a sender credential.
export const realVoltSupportEmail = 'info@realvolt.ca';
export function realVoltSupportLink(subject: string): string {
  return 'mailto:'+realVoltSupportEmail+'?subject='+encodeURIComponent(subject);
}
