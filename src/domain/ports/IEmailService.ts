export interface SendEmailOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
}

/**
 * Interface para serviço de envio de e-mails.
 */
export interface IEmailService {
  sendEmail(options: SendEmailOptions): Promise<void>;
}
