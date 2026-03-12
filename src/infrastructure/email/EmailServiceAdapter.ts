import nodemailer from 'nodemailer';
import { ImapFlow, SearchObject } from 'imapflow';
import { simpleParser } from 'mailparser';
import { 
  IEmailService, 
  SendEmailOptions, 
  EmailHeader, 
  EmailDetail, 
  ListEmailsOptions, 
  SearchEmailsOptions,
  MailFolder 
} from '../../domain/ports/IEmailService.js';

export interface EmailConfig {
  host?: string;
  port?: number;
  user?: string;
  pass?: string;
  from?: string;
  toDefault?: string;
  imapHost?: string;
  imapPort?: number;
  imapTls?: boolean;
  oauth2?: {
    clientId: string;
    clientSecret: string;
    refreshToken: string;
  };
}

export class EmailServiceAdapter implements IEmailService {
  private transporter: nodemailer.Transporter;
  private from: string;
  private config: EmailConfig;

  constructor(config: EmailConfig) {
    this.config = config;
    const auth: any = config.oauth2 ? {
      type: 'OAuth2',
      user: config.user,
      clientId: config.oauth2.clientId,
      clientSecret: config.oauth2.clientSecret,
      refreshToken: config.oauth2.refreshToken,
    } : {
      user: config.user,
      pass: config.pass,
    };

    this.transporter = nodemailer.createTransport({
      host: config.host,
      port: config.port,
      secure: config.port === 465,
      auth,
    });
    this.from = config.from || config.user || '';
  }

  async sendEmail(options: SendEmailOptions): Promise<void> {
    const to = options.to?.trim() || this.config.toDefault?.trim();
    if (!to) throw new Error('sendEmail: missing "to" and no EMAIL_TO_DEFAULT configured');
    await this.transporter.sendMail({
      from: this.from,
      to,
      subject: options.subject,
      text: options.text,
      html: options.html,
      attachments: options.attachments,
    });
  }

  private createImapClient(): ImapFlow {
    const auth: any = this.config.oauth2 ? {
      user: this.config.user,
      accessToken: '', 
    } : {
      user: this.config.user,
      pass: this.config.pass,
    };

    return new ImapFlow({
      host: this.config.imapHost || '',
      port: this.config.imapPort || 993,
      secure: this.config.imapTls ?? true,
      auth: auth,
      logger: false,
    });
  }

  async listEmails(options: ListEmailsOptions = {}): Promise<EmailHeader[]> {
    const client = this.createImapClient();
    await client.connect();
    
    try {
      const lock = await client.getMailboxLock(options.folder || 'INBOX');
      try {
        const emails: EmailHeader[] = [];
        const limit = options.limit || 10;
        
        const mailbox = client.mailbox;
        if (!mailbox) return [];
        
        const total = mailbox.exists;
        if (total === 0) return [];
        
        const start = Math.max(1, total - limit + 1);
        const range = `${start}:${total}`;

        for await (const message of client.fetch(range, { envelope: true, uid: true })) {
          emails.push({
            id: message.uid.toString(),
            uid: message.uid,
            subject: message.envelope?.subject || '(Sem Assunto)',
            from: message.envelope?.from?.map(f => `${f.name || ''} <${f.address}>`).join(', ') || '(Desconhecido)',
            date: message.envelope?.date || new Date(),
          });
        }
        
        return emails.reverse();
      } finally {
        lock.release();
      }
    } finally {
      await client.logout();
    }
  }

  async getEmail(id: string): Promise<EmailDetail | null> {
    const client = this.createImapClient();
    await client.connect();
    
    try {
      const lock = await client.getMailboxLock('INBOX');
      try {
        const uid = parseInt(id, 10);
        const message = await client.fetchOne(uid.toString(), { source: true, envelope: true, uid: true }, { uid: true });
        
        if (!message || !message.source) return null;

        const parsed = await simpleParser(message.source);
        
        return {
          id: message.uid.toString(),
          uid: message.uid,
          subject: message.envelope?.subject || '(Sem Assunto)',
          from: message.envelope?.from?.map(f => `${f.name || ''} <${f.address}>`).join(', ') || '(Desconhecido)',
          date: message.envelope?.date || new Date(),
          text: parsed.text,
          html: parsed.html || undefined,
        };
      } finally {
        lock.release();
      }
    } finally {
      await client.logout();
    }
  }

  async searchEmails(options: SearchEmailsOptions): Promise<EmailHeader[]> {
    const client = this.createImapClient();
    await client.connect();
    
    try {
      const lock = await client.getMailboxLock('INBOX');
      try {
        const searchQuery: SearchObject = {};
        if (options.subject) searchQuery.subject = options.subject;
        if (options.from) searchQuery.from = options.from;
        if (options.body) searchQuery.body = options.body;
        if (options.query) {
          searchQuery.subject = options.query;
        }

        const uids = await client.search(searchQuery);
        if (!uids || uids.length === 0) return [];

        const sortedUids = [...uids].sort((a, b) => b - a);
        const limitedUids = sortedUids.slice(0, options.limit || 10);

        const emails: EmailHeader[] = [];
        for (const uid of limitedUids) {
          const message = await client.fetchOne(uid.toString(), { envelope: true, uid: true }, { uid: true });
          if (message) {
            emails.push({
              id: message.uid.toString(),
              uid: message.uid,
              subject: message.envelope?.subject || '(Sem Assunto)',
              from: message.envelope?.from?.map(f => `${f.name || ''} <${f.address}>`).join(', ') || '(Desconhecido)',
              date: message.envelope?.date || new Date(),
            });
          }
        }
        return emails;
      } finally {
        lock.release();
      }
    } finally {
      await client.logout();
    }
  }

  async listFolders(): Promise<MailFolder[]> {
    const client = this.createImapClient();
    await client.connect();
    
    try {
      const folders = await client.list();
      return folders.map(f => ({
        path: f.path,
        name: f.name,
        delimiter: f.delimiter,
      }));
    } finally {
      await client.logout();
    }
  }
}
