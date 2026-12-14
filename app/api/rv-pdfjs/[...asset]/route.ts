import { readFile } from 'node:fs/promises';
import path from 'node:path';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Only public, pinned PDF.js distribution files are exposed. No user PDFs,
// storage records, environment variables, or arbitrary file paths are served.
const version = '6.5.438';
const mime: Record<string, string> = {
  '.mjs': 'text/javascript; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.wasm': 'application/wasm',
  '.bcmap': 'application/octet-stream',
  '.pfb': 'application/octet-stream',
  '.ttf': 'font/ttf',
  '.otf': 'font/otf',
  '.bin': 'application/octet-stream',
  '.icc': 'application/octet-stream',
};
function missing() {
  return new Response('PDF.js asset not found', { status: 404, headers: {'Cache-Control':'no-store'} });
}
export async function GET(_request: Request, { params }: { params: Promise<{ asset: string[] }> }) {
  const [v, ...parts] = (await params).asset;
  if (v !== version) return missing();
  let relative: string;
  let generated: string;
  if (parts.length === 1 && ['pdf.js','pdf.worker.js','pdf.min.mjs','pdf.worker.min.mjs'].includes(parts[0])) {
    generated = parts[0].includes('worker') ? 'pdf.worker.min.mjs' : 'pdf.min.mjs';
    relative = 'build/' + generated;
  } else if (parts.length === 2 && ['cmaps','standard_fonts','wasm','iccs'].includes(parts[0]) &&
             /^[A-Za-z0-9_-]+(?:\.[A-Za-z0-9_-]+)*\.(?:bcmap|pfb|ttf|otf|bin|wasm|mjs|js|icc)$/.test(parts[1])) {
    relative = parts.join('/');
    generated = relative;
  } else return missing();
  const type = mime[path.extname(relative)];
  if (!type) return missing();
  const candidates = [path.join(process.cwd(),'node_modules','pdfjs-dist',relative),
                      path.join(process.cwd(),'public','vendor','pdfjs',generated)];
  for (const file of candidates) {
    try {
      const bytes = await readFile(file);
      return new Response(new Uint8Array(bytes), { headers: {
        'Content-Type': type,
        'X-Content-Type-Options': 'nosniff',
        'Cache-Control': 'public, max-age=3600',
      }});
    } catch (error) {
      if (!['ENOENT','ENOTDIR'].includes((error as NodeJS.ErrnoException).code || '')) {
        return new Response('PDF.js asset unavailable', {status: 503, headers: {'Cache-Control':'no-store'}});
      }
    }
  }
  return missing();
}
