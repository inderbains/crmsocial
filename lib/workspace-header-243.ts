/** Display-only helpers for the authenticated account header. */
export function workspaceInitials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return 'RV';
  if (parts.length > 1) return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  return Array.from(parts[0].replace(/@.*$/, '')).slice(0, 2).join('').toUpperCase() || 'RV';
}

/** Use only the current user's approved branding/headshot paths. */
export function ownWorkspaceMediaPath(userId: string, path: unknown): string {
  if (typeof path !== 'string' || !userId || !path.startsWith(userId + '/')) return '';
  const parts = path.split('/');
  if (parts.some(part => !part || part === '.' || part === '..') || !/\.(jpe?g|png|webp)$/i.test(path)) return '';
  return path;
}

/** Existing office-brand RPC returns a validated PNG or JPEG as base64. */
export function workspaceOfficeLogo(brand: unknown): string {
  if (!brand || typeof brand !== 'object') return '';
  const {logo, mime} = brand as {logo?: unknown; mime?: unknown};
  if (typeof logo !== 'string' || !logo || logo.length > 699052 ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(logo) || (mime !== 'image/jpeg' && mime !== 'image/png')) return '';
  return 'data:' + mime + ';base64,' + logo;
}
