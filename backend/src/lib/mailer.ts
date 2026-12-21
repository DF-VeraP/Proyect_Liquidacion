import crypto from 'crypto';
import nodemailer from 'nodemailer';

interface SendCodeOptions {
  to: string;
  name: string;
  code: string;
  purpose: 'WELCOME' | 'RESET';
}

export function escapeHtml(unsafe: string): string {
  return unsafe
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

function createTransporter() {
  const host = process.env.SMTP_HOST?.trim();
  if (!host) return null;

  return nodemailer.createTransport({
    host,
    port: Number(process.env.SMTP_PORT || 587),
    secure: process.env.SMTP_SECURE === 'true',
    auth: process.env.SMTP_USER
      ? {
          user: process.env.SMTP_USER,
          pass: process.env.SMTP_PASS || '',
        }
      : undefined,
  });
}

// Generación criptográficamente segura (reemplaza Math.random)
export function generateFourDigitCode(): string {
  return String(crypto.randomInt(1000, 10000));
}

export async function sendTempCodeEmail({ to, name, code, purpose }: SendCodeOptions): Promise<void> {
  const isWelcome = purpose === 'WELCOME';
  const subject = isWelcome
    ? 'Bienvenido - Tu código de acceso temporal'
    : 'Recuperación de contraseña - Código temporal';

  const expiryText = isWelcome ? '24 horas' : '55 segundos';
  const safeName = escapeHtml(name);
  const safeCode = escapeHtml(code);

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px;">
      <h2 style="color: #171717; margin-top: 0;">${isWelcome ? '¡Bienvenido a Liquidación Diaria!' : 'Recuperación de contraseña'}</h2>
      <p style="color: #404040;">Hola <strong>${safeName}</strong>,</p>
      <p style="color: #404040;">
        ${
          isWelcome
            ? 'El administrador ha creado tu cuenta de vendedor. Usa la siguiente contraseña temporal de 4 dígitos para ingresar por primera vez:'
            : 'Has solicitado recuperar tu contraseña. Usa el siguiente código temporal de 4 dígitos para ingresar:'
        }
      </p>
      <div style="background: #f5f5f5; border-radius: 8px; padding: 16px; text-align: center; margin: 20px 0;">
        <span style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #171717;">${safeCode}</span>
      </div>
      <p style="color: #737373; font-size: 14px;">
        Este código expira en <strong>${expiryText}</strong> y es de un solo uso. Al ingresar, deberás cambiar tu contraseña de inmediato.
      </p>
    </div>
  `;

  const transporter = createTransporter();
  if (!transporter) {
    console.log('\n================ [MODO CONSOLA SMTP] ================');
    console.log(`Para: ${to} (${safeName})`);
    console.log(`Asunto: ${subject}`);
    console.log(`Código temporal (4 dígitos): ${safeCode}`);
    console.log(`Expira en: ${expiryText}`);
    console.log('=====================================================\n');
    return;
  }

  await transporter.sendMail({
    from: process.env.SMTP_FROM || process.env.SMTP_USER,
    to,
    subject,
    html,
  });
}
