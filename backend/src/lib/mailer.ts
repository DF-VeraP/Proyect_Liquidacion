import nodemailer from 'nodemailer';

interface SendCodeOptions {
  to: string;
  name: string;
  code: string;
  purpose: 'WELCOME' | 'RESET';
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

export function generateFourDigitCode(): string {
  const num = Math.floor(1000 + Math.random() * 9000);
  return String(num);
}

export async function sendTempCodeEmail({ to, name, code, purpose }: SendCodeOptions): Promise<void> {
  const isWelcome = purpose === 'WELCOME';
  const subject = isWelcome
    ? 'Bienvenido - Tu código de acceso temporal'
    : 'Recuperación de contraseña - Código temporal';

  const expiryText = isWelcome ? '24 horas' : '55 segundos';

  const html = `
    <div style="font-family: Arial, sans-serif; max-width: 480px; margin: 0 auto; padding: 24px; border: 1px solid #e5e7eb; border-radius: 12px;">
      <h2 style="color: #0f172a; margin-top: 0;">${isWelcome ? '¡Bienvenido a Liquidación Diaria!' : 'Recuperación de contraseña'}</h2>
      <p style="color: #334155;">Hola <strong>${name}</strong>,</p>
      <p style="color: #334155;">
        ${
          isWelcome
            ? 'El administrador ha creado tu cuenta de vendedor. Usa la siguiente contraseña temporal de 4 dígitos para ingresar por primera vez:'
            : 'Has solicitado recuperar tu contraseña. Usa el siguiente código temporal de 4 dígitos para ingresar:'
        }
      </p>
      <div style="background: #f1f5f9; border-radius: 8px; padding: 16px; text-align: center; margin: 20px 0;">
        <span style="font-size: 32px; font-weight: bold; letter-spacing: 8px; color: #0f766e;">${code}</span>
      </div>
      <p style="color: #64748b; font-size: 14px;">
        Este código expira en <strong>${expiryText}</strong>. Al ingresar, deberás cambiar tu contraseña de inmediato.
      </p>
    </div>
  `;

  const transporter = createTransporter();
  if (!transporter) {
    console.log('\n================ [MODO CONSOLA SMTP] ================');
    console.log(`Para: ${to} (${name})`);
    console.log(`Asunto: ${subject}`);
    console.log(`Código temporal (4 dígitos): ${code}`);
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
