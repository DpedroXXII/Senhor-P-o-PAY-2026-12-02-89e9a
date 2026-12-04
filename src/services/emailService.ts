import nodemailer from 'nodemailer';

export interface EmailSendResult {
  delivered: boolean;
  provider: 'resend' | 'smtp' | 'dev_console';
  devPreviewCode?: string;
}

const isProduction =
  process.env.NODE_ENV === 'production' || Boolean(process.env.K_SERVICE);

export async function sendTransactionalOtpEmail(params: {
  to: string;
  code: string;
  purpose: 'email_verify' | 'password_reset' | 'admin_2fa';
  recipientName?: string;
}): Promise<EmailSendResult> {
  const to = params.to.trim().toLowerCase();
  const name = params.recipientName?.trim() || 'cliente';
  const fromAddress =
    process.env.SMTP_FROM?.trim() || 'Senhor Pão PAY <no-reply@senhorpao.com.br>';

  const subject =
    params.purpose === 'admin_2fa'
      ? `Código de verificação Admin (2FA): ${params.code}`
      : params.purpose === 'password_reset'
        ? `Código para redefinir sua senha: ${params.code}`
        : `Confirme seu e-mail no Clube Senhor Pão: ${params.code}`;

  const headline =
    params.purpose === 'admin_2fa'
      ? 'Verificação em 2 etapas — Painel Administrativo'
      : params.purpose === 'password_reset'
        ? 'Recuperação de senha — Clube Senhor Pão'
        : 'Confirme seu e-mail no Clube Senhor Pão';

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 520px; margin: 0 auto; background: #FFFBF5; border: 1px solid #ECCD99; border-radius: 16px; padding: 24px; color: #3F120C;">
      <p style="font-size: 12px; font-weight: bold; color: #D80607; text-transform: uppercase; letter-spacing: 1px; margin: 0 0 8px;">Senhor Pão PAY</p>
      <h2 style="margin: 0 0 12px; font-size: 20px;">${headline}</h2>
      <p style="font-size: 14px; line-height: 1.5; margin: 0 0 16px;">Olá, ${name}. Use o código de 6 dígitos abaixo (válido por 15 minutos):</p>
      <div style="background: #FDF2E2; border: 1px solid #ECCD99; border-radius: 12px; padding: 16px; text-align: center; font-size: 28px; font-weight: bold; letter-spacing: 6px; font-family: monospace; color: #7A0404;">
        ${params.code}
      </div>
      <p style="font-size: 12px; color: #7A4F38; margin: 16px 0 0;">Se você não solicitou este código, ignore esta mensagem.</p>
    </div>
  `;

  // 1. Resend HTTP API
  const resendKey = process.env.RESEND_API_KEY?.trim();
  if (resendKey) {
    try {
      const resp = await fetch('https://api.resend.com/emails', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${resendKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          from: fromAddress,
          to: [to],
          subject,
          html,
        }),
      });
      if (resp.ok) {
        return { delivered: true, provider: 'resend' };
      }
      console.warn('Resend email failed with status:', resp.status);
    } catch (err) {
      console.warn('Resend email error:', err);
    }
  }

  // 2. Nodemailer SMTP
  const smtpHost = process.env.SMTP_HOST?.trim();
  if (smtpHost) {
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: Number(process.env.SMTP_PORT || 587),
        secure: process.env.SMTP_SECURE === 'true',
        auth:
          process.env.SMTP_USER && process.env.SMTP_PASS
            ? {
                user: process.env.SMTP_USER.trim(),
                pass: process.env.SMTP_PASS,
              }
            : undefined,
      });

      await transporter.sendMail({
        from: fromAddress,
        to,
        subject,
        html,
        text: `${headline}\nSeu código: ${params.code} (válido por 15 minutos).`,
      });
      return { delivered: true, provider: 'smtp' };
    } catch (err) {
      console.warn('SMTP email error:', err);
    }
  }

  // 3. Development preview fallback (never exposes OTP in production HTTP responses)
  console.info(
    `[MAIL DEV PREVIEW] purpose=${params.purpose} to=${to} code=${params.code}`
  );
  return {
    delivered: false,
    provider: 'dev_console',
    devPreviewCode: isProduction ? undefined : params.code,
  };
}
