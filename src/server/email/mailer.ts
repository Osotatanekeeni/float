import nodemailer from "nodemailer";

export interface MagicLink {
  to: string;
  url: string;
  expires: Date;
}

export interface PlainEmail {
  to: string;
  subject: string;
  text: string;
}

export interface Mailer {
  sendMagicLink(link: MagicLink): Promise<void>;
  send(email: PlainEmail): Promise<void>;
}

type MailEnv = { NODE_ENV?: string; SMTP_HOST?: string; SMTP_PORT?: string; SMTP_USER?: string; SMTP_PASS?: string; MAIL_FROM?: string };

const magicLinkEmail = ({ to, url, expires }: MagicLink): PlainEmail => ({
  to,
  subject: "Your Float sign-in link",
  text: `Sign in to Float with this link. It works once and expires at ${expires.toUTCString()}.\n\n${url}\n\nIf you didn't ask for it, you can ignore this email.`,
});

/** Development stand-in when no SMTP server is configured: prints instead of sending. */
export function createConsoleMailer(write: (line: string) => void = (line) => console.info(line)): Mailer {
  return {
    async sendMagicLink({ to, url, expires }) {
      write(`[float] Email not sent (development transport). Sign-in link for ${to}, valid until ${expires.toISOString()}:`);
      write(url);
    },
    async send({ to, subject }) {
      write(`[float] Email not sent (development transport): "${subject}" to ${to}`);
    },
  };
}

/** Any SMTP server through Nodemailer (Gmail with an app password, Zoho, a domain mailbox). */
export function createSmtpMailer(env: MailEnv): Mailer {
  const port = Number(env.SMTP_PORT ?? 587);
  const transport = nodemailer.createTransport({
    host: env.SMTP_HOST,
    port,
    secure: port === 465, // 465 is TLS from the start; 587 upgrades with STARTTLS
    auth: env.SMTP_USER ? { user: env.SMTP_USER, pass: env.SMTP_PASS } : undefined,
  });
  const from = env.MAIL_FROM ?? env.SMTP_USER ?? "Float <no-reply@float.test>";
  const send = async ({ to, subject, text }: PlainEmail) => {
    await transport.sendMail({ from, to, subject, text });
  };
  return { send, sendMagicLink: (link) => send(magicLinkEmail(link)) };
}

// The link is a credential, so the console transport must never run where logs are retained.
export function getMailer(env: MailEnv): Mailer {
  if (env.SMTP_HOST) return createSmtpMailer(env);
  if (env.NODE_ENV === "production") {
    throw new Error("No email transport is configured for production: set SMTP_HOST and friends");
  }
  return createConsoleMailer();
}

/** Picks the transport when mail is sent, not when the auth config is built, so sessions keep working
 * even where no transport is configured; only sending fails. */
export function createLazyMailer(env: MailEnv): Mailer {
  return {
    sendMagicLink: async (link) => getMailer(env).sendMagicLink(link),
    send: async (email) => getMailer(env).send(email),
  };
}
