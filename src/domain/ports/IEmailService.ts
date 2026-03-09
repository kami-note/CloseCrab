export interface Attachment {
  filename: string;
  path?: string;
  content?: string | Buffer;
  contentType?: string;
}

export interface SendEmailOptions {
  to: string;
  subject: string;
  text: string;
  html?: string;
  attachments?: Attachment[];
}

export interface EmailHeader {
  id: string;
  uid: number;
  subject: string;
  from: string;
  date: Date;
}

export interface EmailDetail extends EmailHeader {
  text?: string;
  html?: string;
}

export interface ListEmailsOptions {
  limit?: number;
  folder?: string;
}

export interface SearchEmailsOptions {
  query?: string;
  subject?: string;
  from?: string;
  body?: string;
  limit?: number;
}

export interface MailFolder {
  path: string;
  name: string;
  delimiter: string;
}

/**
 * Interface para serviço de e-mails (envio e leitura).
 */
export interface IEmailService {
  /** Envia um e-mail. */
  sendEmail(options: SendEmailOptions): Promise<void>;
  
  /** Lista os e-mails mais recentes de uma pasta. */
  listEmails(options?: ListEmailsOptions): Promise<EmailHeader[]>;
  
  /** Obtém o conteúdo completo de um e-mail pelo ID/UID. */
  getEmail(id: string): Promise<EmailDetail | null>;
  
  /** Pesquisa e-mails com base em critérios. */
  searchEmails(options: SearchEmailsOptions): Promise<EmailHeader[]>;

  /** Lista as pastas disponíveis na conta de e-mail. */
  listFolders(): Promise<MailFolder[]>;
}
