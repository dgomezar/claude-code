import { SendEmailCommand, SESv2Client } from '@aws-sdk/client-sesv2';

export interface MailAttachment {
  filename: string;
  contentType: string;
  content: string;
}

export interface Mailer {
  send(msg: { to: string; subject: string; text: string; attachment: MailAttachment }): Promise<void>;
}

/** Intestazione MIME con caratteri non ASCII (RFC 2047). */
function encodeHeader(v: string): string {
  return /^[\x20-\x7e]*$/.test(v) ? v : `=?UTF-8?B?${Buffer.from(v, 'utf8').toString('base64')}?=`;
}

/** Base64 a righe da 76 caratteri, come vuole MIME. */
function b64(content: string): string {
  return Buffer.from(content, 'utf8').toString('base64').replace(/.{1,76}/g, '$&\r\n');
}

/** Messaggio MIME con testo e un allegato. Esportato per i test. */
export function buildMime(from: string, msg: Parameters<Mailer['send']>[0], boundary = `b-${Date.now().toString(36)}`): string {
  const safe = (v: string) => v.replace(/[\r\n"]/g, '');
  return [
    `From: ${safe(from)}`,
    `To: ${safe(msg.to)}`,
    `Subject: ${encodeHeader(safe(msg.subject))}`,
    'MIME-Version: 1.0',
    `Content-Type: multipart/mixed; boundary="${boundary}"`,
    '',
    `--${boundary}`,
    'Content-Type: text/plain; charset=UTF-8',
    'Content-Transfer-Encoding: base64',
    '',
    b64(msg.text),
    `--${boundary}`,
    `Content-Type: ${msg.attachment.contentType}; name="${safe(msg.attachment.filename)}"`,
    `Content-Disposition: attachment; filename="${safe(msg.attachment.filename)}"`,
    'Content-Transfer-Encoding: base64',
    '',
    b64(msg.attachment.content),
    `--${boundary}--`,
    '',
  ].join('\r\n');
}

/** Invio con Amazon SES dall'indirizzo verificato in MAIL_FROM. */
export class SesMailer implements Mailer {
  private client = new SESv2Client({});
  constructor(private from: string) {}

  async send(msg: Parameters<Mailer['send']>[0]): Promise<void> {
    await this.client.send(new SendEmailCommand({
      FromEmailAddress: this.from,
      Destination: { ToAddresses: [msg.to] },
      Content: { Raw: { Data: Buffer.from(buildMime(this.from, msg), 'utf8') } },
    }));
  }
}
