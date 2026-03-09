import nodemailer from 'nodemailer';
import { IEmailService, SendEmailOptions } from '../../domain/ports/IEmailService.js';

export interface NodemailerConfig {
  host?: string;
  port?: number;
  user?: string;
  pass?: string;
  from?: string;
  oauth2?: {
    clientId: string;
    clientSecret: string;
    refreshToken: string;
  };
}

export class NodemailerEmailAdapter implements IEmailService {
  private transporter: nodemailer.Transporter;
  private from: string;

  constructor(config: NodemailerConfig) {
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
    await this.transporter.sendMail({
      from: this.from,
      to: options.to,
      subject: options.subject,
      text: options.text,
      html: options.html,
    });
  }
}
