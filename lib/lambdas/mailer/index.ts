import { SESClient, SendEmailCommand } from '@aws-sdk/client-ses';

const ses = new SESClient({});

interface Article {
  title: string;
  url: string;
  summary: string;
}

interface InterestDigest {
  label: string;
  articles: Article[];
}

interface MailerEvent {
  recipientEmail: string;
  digest: InterestDigest[];
}

function buildHtml(digest: InterestDigest[]): string {
  const today = new Date().toLocaleDateString('es-AR', {
    weekday: 'long', year: 'numeric', month: 'long', day: 'numeric',
  });

  const sections = digest
    .filter((d) => d.articles.length > 0)
    .map((d) => {
      const items = d.articles.map((a) => `
        <tr>
          <td style="padding:0 0 24px">
            <a href="${escHtml(a.url)}"
               style="font-size:15px;font-weight:600;color:#1a1a2e;text-decoration:none;line-height:1.4;display:block">
              ${escHtml(a.title)}
            </a>
            <p style="margin:6px 0 8px;color:#4a4a4a;font-size:14px;line-height:1.6">
              ${escHtml(a.summary)}
            </p>
            <a href="${escHtml(a.url)}" style="font-size:13px;color:#4361ee;text-decoration:none;font-weight:500">
              Leer artículo →
            </a>
          </td>
        </tr>`).join('');

      return `
        <tr>
          <td style="padding:0 0 32px">
            <table width="100%" cellpadding="0" cellspacing="0" border="0">
              <tr>
                <td style="padding:0 0 14px;border-bottom:2px solid #4361ee;margin-bottom:16px">
                  <span style="font-size:17px;font-weight:700;color:#4361ee">${escHtml(d.label)}</span>
                </td>
              </tr>
              <tr><td style="padding:14px 0 0">${'<table width="100%" cellpadding="0" cellspacing="0" border="0"><tbody>' + items + '</tbody></table>'}</td></tr>
            </table>
          </td>
        </tr>`;
    }).join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width,initial-scale=1">
  <meta name="x-apple-disable-message-reformatting">
  <title>Tu Digest Diario</title>
</head>
<body style="margin:0;padding:0;background:#f0f2f8;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif">
  <table width="100%" cellpadding="0" cellspacing="0" border="0" style="background:#f0f2f8;padding:32px 16px">
    <tr>
      <td align="center">
        <table width="600" cellpadding="0" cellspacing="0" border="0" style="max-width:600px;width:100%">

          <!-- Header -->
          <tr>
            <td style="background:linear-gradient(135deg,#4361ee,#7209b7);border-radius:10px 10px 0 0;padding:28px 32px">
              <p style="margin:0;font-size:11px;font-weight:600;color:rgba(255,255,255,.6);text-transform:uppercase;letter-spacing:1px">Digest diario</p>
              <h1 style="margin:4px 0 0;font-size:22px;font-weight:700;color:#fff">${today}</h1>
            </td>
          </tr>

          <!-- Body -->
          <tr>
            <td style="background:#fff;padding:32px;border-radius:0 0 10px 10px">
              <table width="100%" cellpadding="0" cellspacing="0" border="0">
                ${sections}
              </table>
            </td>
          </tr>

          <!-- Footer -->
          <tr>
            <td style="padding:20px 0;text-align:center">
              <p style="margin:0;font-size:12px;color:#999">Generado con Amazon Bedrock Claude · Bedrock Smart Digest</p>
            </td>
          </tr>

        </table>
      </td>
    </tr>
  </table>
</body>
</html>`;
}

function escHtml(str: string): string {
  return str
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export const handler = async (event: MailerEvent): Promise<{ status: string }> => {
  const { recipientEmail, digest } = event;

  const totalArticles = digest.reduce((sum, d) => sum + d.articles.length, 0);

  if (totalArticles === 0) {
    console.log('No articles found, skipping email');
    return { status: 'skipped' };
  }

  const today = new Date().toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' });

  await ses.send(new SendEmailCommand({
    Source:      process.env.SENDER_EMAIL!,
    Destination: { ToAddresses: [recipientEmail] },
    Message: {
      Subject: { Data: `Tu Digest Diario — ${today}`, Charset: 'UTF-8' },
      Body:    { Html: { Data: buildHtml(digest), Charset: 'UTF-8' } },
    },
  }));

  console.log(`Sent to ${recipientEmail}: ${totalArticles} articles across ${digest.length} categories`);
  return { status: 'sent' };
};
