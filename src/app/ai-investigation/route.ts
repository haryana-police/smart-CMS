import { sessionUser } from '@/lib/serverSession';
import { isDeveloperAdmin } from '@/lib/developerAdmin';
import { AiInvestigationError, launchAiInvestigation } from '@/services/aiInvestigationService';

export const runtime = 'nodejs';
export const maxDuration = 60;

function escapeHtml(text: string): string {
  return String(text || '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

function renderErrorHtml(message: string, backHref: string, backLabel: string): string {
  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>AI Investigation — smart-CMS</title>
  <style>
    body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;background:#f8fafc;font-family:system-ui,-apple-system,sans-serif;color:#0f172a;padding:24px;}
    .card{max-width:440px;width:100%;background:#fff;border:1px solid #e2e8f0;border-radius:16px;padding:28px;text-align:center;box-shadow:0 10px 25px rgba(15,23,42,.08);}
    h1{font-size:18px;margin:0 0 8px;}
    p{font-size:13px;color:#475569;line-height:1.55;margin:0 0 20px;}
    .actions{display:flex;gap:10px;justify-content:center;flex-wrap:wrap;}
    .btn{padding:9px 16px;border-radius:8px;font-size:13px;font-weight:700;text-decoration:none;cursor:pointer;border:1px solid #cbd5e1;background:#fff;color:#0f172a;}
    .btn-primary{background:#4f46e5;border-color:#4f46e5;color:#fff;}
  </style>
</head>
<body>
  <div class="card">
    <h1>Could not open AI Investigation</h1>
    <p>${escapeHtml(message)}</p>
    <div class="actions">
      <button type="button" class="btn btn-primary" onclick="window.location.reload()">Retry Connection</button>
      <a href="${escapeHtml(backHref)}" class="btn">${escapeHtml(backLabel)}</a>
    </div>
  </div>
</body>
</html>`;
}

export async function GET(req: Request): Promise<Response> {
  const user = await sessionUser(req);
  if (!user) {
    return new Response(null, {
      status: 307,
      headers: {
        Location: '/login',
        'Cache-Control': 'no-store',
      },
    });
  }

  if (!isDeveloperAdmin(user)) {
    return new Response(
      renderErrorHtml('AI Investigation is restricted strictly to Developer Admin.', '/', 'Back to smart-CMS'),
      {
        status: 403,
        headers: {
          'Content-Type': 'text/html; charset=utf-8',
          'Cache-Control': 'no-store',
        },
      }
    );
  }

  const url = new URL(req.url);
  const firId = url.searchParams.get('firId')?.trim() || undefined;
  const view = url.searchParams.get('view')?.trim() || undefined;

  try {
    const result = await launchAiInvestigation(user, { firId, view, req });
    return new Response(null, {
      status: 307,
      headers: {
        Location: result.embedUrl,
        'Cache-Control': 'no-store',
      },
    });
  } catch (error) {
    const status = error instanceof AiInvestigationError ? error.status : 500;
    const message =
      error instanceof Error ? error.message : 'Failed to connect to AI Investigation.';
    const backHref = firId ? `/fir/${encodeURIComponent(firId)}` : '/';
    const backLabel = firId ? 'Back to FIR' : 'Back to smart-CMS';

    return new Response(renderErrorHtml(message, backHref, backLabel), {
      status,
      headers: {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-store',
      },
    });
  }
}
